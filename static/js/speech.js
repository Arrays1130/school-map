/**
 * i-Link College Voice Guidance Engine
 * Provides authentic, high-clarity voice announcements in English and Tagalog
 * using Web Speech API with fallback synthesis.
 */

class CampusVoiceGuidance {
    constructor() {
        this.synth = window.speechSynthesis || null;
        this.enabled = true;
        this.language = 'tl'; // Default Tagalog/Filipino as requested, with EN toggle!
        this.lastSpokenText = '';
        this.hasUserInteracted = false;

        // Auto unlock audio on first touch/click
        const unlock = () => {
            this.hasUserInteracted = true;
            if (this.synth) {
                // Prime speech engine
                const dummy = new SpeechSynthesisUtterance('');
                dummy.volume = 0.01;
                this.synth.speak(dummy);
            }
            window.removeEventListener('click', unlock);
            window.removeEventListener('touchstart', unlock);
        };
        window.addEventListener('click', unlock);
        window.addEventListener('touchstart', unlock);
    }

    speak(textEn, textTl = null) {
        if (!this.synth || !this.enabled) return;

        let message = textEn;
        if (this.language === 'tl') {
            message = textTl || this.autoTranslateToTagalog(textEn);
        }

        if (message === this.lastSpokenText) return; // avoid duplicate spam

        // Cancel previous pending utterances for prompt response
        this.synth.cancel();

        const utterance = new SpeechSynthesisUtterance(message);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        const voices = this.synth.getVoices();
        if (this.language === 'tl') {
            // Find Tagalog or Filipino voice, or pleasant natural voice
            const tlVoice = voices.find(v => v.lang.startsWith('fil') || v.lang.startsWith('tl'));
            if (tlVoice) {
                utterance.voice = tlVoice;
            } else {
                utterance.lang = 'en-PH'; // Philippine English accent fallback
            }
        } else {
            const enVoice = voices.find(v => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Zira') || v.name.includes('Samantha')));
            if (enVoice) utterance.voice = enVoice;
            utterance.lang = 'en-US';
        }

        this.lastSpokenText = message;
        this.synth.speak(utterance);
    }

    autoTranslateToTagalog(text) {
        let t = text;
        t = t.replace(/Navigating to (.*?). Follow the red chevrons along the walkway./gi, 'Papuntang $1. Sundan ang mga pulang palaso sa pasilyo.');
        t = t.replace(/You have reached the stairs. Please climb up to Floor (.*?) for (.*?)./gi, 'Nasa hagdanan ka na. Umakyat sa Floor $1 papuntang $2.');
        t = t.replace(/Take the stairs up to Floor (.*?)./gi, 'Umakyat sa hagdanan patungong Floor $1.');
        t = t.replace(/Turn right beside (.*?) towards (.*?)\.?/gi, 'Lumiko pakanan sa may $1 papuntang $2.');
        t = t.replace(/Turn left beside (.*?) towards (.*?)\.?/gi, 'Lumiko pakaliwa sa may $1 papuntang $2.');
        t = t.replace(/Continue straight past (.*?) towards (.*?)\.?/gi, 'Magpatuloy nang diretso lagpas ng $1 papuntang $2.');
        t = t.replace(/Make a sharp right near (.*?) towards (.*?)\.?/gi, 'Kabigin pakanan sa tabi ng $1 papuntang $2.');
        t = t.replace(/Make a sharp left near (.*?) towards (.*?)\.?/gi, 'Kabigin pakaliwa sa tabi ng $1 papuntang $2.');
        t = t.replace(/Bear slightly right past (.*?) towards (.*?)\.?/gi, 'Bahagyang kumanan lagpas ng $1 papuntang $2.');
        t = t.replace(/Bear slightly left past (.*?) towards (.*?)\.?/gi, 'Bahagyang kumaliwa lagpas ng $1 papuntang $2.');
        t = t.replace(/Start from (.*?) and head towards (.*?)\.?/gi, 'Magsimula sa $1 at tumungo papuntang $2.');
        t = t.replace(/Turn right at the corridor./gi, 'Lumiko pakanan sa pasilyo.');
        t = t.replace(/Turn left at the corridor./gi, 'Lumiko pakaliwa sa pasilyo.');
        t = t.replace(/Continue straight along the hallway./gi, 'Magpatuloy nang diretso sa pasilyo.');
        t = t.replace(/Location calibrated at (.*?). Continuing navigation./gi, 'Na-recalibrate ang lokasyon sa $1. Ipinagpapatuloy ang gabay.');
        t = t.replace(/Checkpoint calibrated: (.*?)\.?/gi, 'Na-calibrate ang checkpoint: $1.');
        t = t.replace(/You are approaching (.*?), 10 meters ahead./gi, 'Malapit ka na sa $1, sampung metro na lang.');
        t = t.replace(/You have arrived at (.*?)!/gi, 'Nakarating ka na sa $1!');
        t = t.replace(/In case of emergency, proceed to the nearest Safety Area./gi, 'Kung may emergency, magtungo agad sa pinakamalapit na Safety Area.');
        return t;
    }

    toggle() {
        this.enabled = !this.enabled;
        if (!this.enabled && this.synth) {
            this.synth.cancel();
        }
        return this.enabled;
    }

    setLanguage(lang) {
        this.language = lang; // 'tl' or 'en'
    }
}

window.CampusVoiceGuidance = CampusVoiceGuidance;
