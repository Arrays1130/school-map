import http.server
import socketserver
import urllib.request
import urllib.parse
import sys

TARGET = "http://127.0.0.1:8000"

class ReverseProxy(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        # Suppress noisy logs
        pass

    def do_GET(self):
        self.handle_proxy('GET')

    def do_POST(self):
        self.handle_proxy('POST')

    def do_HEAD(self):
        self.handle_proxy('HEAD')

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.end_headers()

    def handle_proxy(self, method):
        # Normalize path
        raw_path = self.path
        parsed = urllib.parse.urlsplit(raw_path)
        path = urllib.parse.unquote(parsed.path)

        # If user visits /school map/... or /school%20map/...
        if path.startswith('/school map'):
            path = path[len('/school map'):]
            if not path.startswith('/'):
                path = '/' + path

        target_url = TARGET + urllib.parse.quote(path)
        if parsed.query:
            target_url += '?' + parsed.query

        content_len = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(content_len) if content_len > 0 else None

        req_headers = {}
        for k, v in self.headers.items():
            if k.lower() not in ['host', 'content-length', 'connection']:
                req_headers[k] = v
        req_headers['Host'] = '127.0.0.1:8000'

        req = urllib.request.Request(target_url, data=body, headers=req_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                self.send_response(resp.status)
                for hk, hv in resp.getheaders():
                    if hk.lower() not in ['transfer-encoding', 'connection']:
                        self.send_header(hk, hv)
                self.end_headers()
                self.wfile.write(resp.read())
        except urllib.error.HTTPError as e:
            self.send_response(e.code)
            for hk, hv in e.headers.items():
                if hk.lower() not in ['transfer-encoding', 'connection']:
                    self.send_header(hk, hv)
            self.end_headers()
            self.wfile.write(e.read())
        except Exception as e:
            self.send_response(502)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.end_headers()
            msg = f"<h2>CampusNav Proxy: Unable to reach Django server at {TARGET} ({e})</h2>"
            self.wfile.write(msg.encode('utf-8'))

class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

if __name__ == '__main__':
    print("[*] Starting Port 80 Reverse Proxy -> http://127.0.0.1:8000...")
    httpd = ThreadedServer(('0.0.0.0', 80), ReverseProxy)
    print("[*] Listening on http://localhost:80/ and http://localhost/school map/")
    httpd.serve_forever()
