/* Run with playwright-cli run-code --filename against the built app. */
async preview => {
  const browser = preview.context().browser()
  const results = []
  for (const [width, height, reduced] of [[390, 760, false], [320, 640, true]]) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: 3, isMobile: true,
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    })
    try {
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      const check = (pass, message) => { if (!pass) throw new Error(message) }
      await page.goto(preview.url())
      await page.getByRole('button', { name: 'Route', exact: true }).click()
      await page.locator('.walk-marker').waitFor({ state: 'attached' })
      const scene = await page.evaluate(async reduced => {
        const animations = document.querySelector('.model-camera').getAnimations({ subtree: true })
        const orb = document.querySelector('.walk-marker')
        const arc = document.querySelector('#walk-reveal path')
        const routeLength = arc.getTotalLength()
        let maxError = 0
        if (!reduced) {
          // The beacon and reveal now share a distance-driven animation frame.
          let first = 0
          let fraction = 0
          for (let i = 0; i < 3; i++) {
            await new Promise(resolve => setTimeout(resolve, 650))
            fraction = 1 - Number(arc.getAttribute('stroke-dashoffset'))
            if (i === 0) first = fraction
            const expected = arc.getPointAtLength(routeLength * fraction)
            const position = orb.transform.baseVal.getItem(0).matrix
            maxError = Math.max(maxError, Math.hypot(position.e - expected.x, position.f - expected.y))
          }
          if (fraction <= first) throw new Error('Preview beacon did not advance')
        }
        const canvas = document.querySelector('.model-campus')
        return { loops: animations.length, maxError, hidden: getComputedStyle(orb).display === 'none',
          arrows: document.querySelectorAll('.walk-chevron').length,
          overflow: document.documentElement.scrollWidth > innerWidth,
          ratio: canvas.width / canvas.clientWidth }
      }, reduced)
      check(!scene.overflow && scene.arrows > 0 && scene.ratio <= 2.01, JSON.stringify(scene))
      check(reduced ? scene.hidden && !scene.loops : scene.loops > 0 && scene.maxError < 3, JSON.stringify(scene))
      let medianFrameMs
      if (!reduced) {
        medianFrameMs = await page.evaluate(() => new Promise(resolve => {
          const intervals = []
          let last
          function sample(time) {
            if (last) intervals.push(time - last)
            last = time
            if (intervals.length < 100) requestAnimationFrame(sample)
            else resolve(Number(intervals.sort((a, b) => a - b)[50].toFixed(1)))
          }
          requestAnimationFrame(sample)
        }))
        await page.waitForTimeout(3200)
        await page.screenshot({ path: 'ilink-diorama-preview.png', scale: 'css' })
      }
      await page.getByRole('button', { name: 'Camera', exact: true }).click()
      const phone = page.locator('.practice-phone')
      const isRaised = () => phone.evaluate(el => el.classList.contains('raised'))
      if (reduced) {
        check(!await page.locator('.chapter-cut').isVisible(), 'Chapter sweep present with reduced motion')
        await page.getByRole('button', { name: 'Raise phone' }).click()
        check(await isRaised(), 'Manual tilt did not work with reduced motion')
        await page.getByRole('button', { name: 'Arrival', exact: true }).click()
      } else {
        await page.getByRole('button', { name: 'Auto off' }).click()
        await page.locator('.practice-phone.raised').waitFor()
        await page.getByRole('button', { name: 'Lower phone' }).click()
        check(!await isRaised(), 'Manual tilt did not take over from autoplay')
        await page.getByRole('button', { name: 'Auto off' }).click()
        await page.locator('.practice-phone.raised').waitFor()
        await page.locator('.practice-phone:not(.raised)').waitFor({ timeout: 8000 })
        await page.locator('.scene-4').waitFor({ timeout: 8000 })
      }
      await page.getByRole('button', { name: 'Confirm door' }).click()
      await page.getByRole('status').filter({ hasText: 'Preview complete' }).waitFor()
      check(await page.locator('.demo-door-check .arrival-tick').isVisible(), 'Arrival check is missing')
      await page.getByRole('button', { name: 'Open campus map' }).click()
      await page.waitForFunction(() => window.app?.graph)
      const map = await page.evaluate(() => {
        const app = window.app
        app.relocalizeToNode('guard_house', 'Guard House')
        app.selectDestination('comlab_1')
        const markers = () => document.querySelectorAll('.map-route-arrow').length
        const ground = markers()
        app.switchFloor(2)
        const upstairs = markers()
        app.switchFloor(1)
        const restored = markers()
        app.clearRouteLayers()
        return { ground, upstairs, restored, cleared: markers() }
      })
      check(map.ground > 0 && map.upstairs === 0 && map.restored === map.ground && !map.cleared, JSON.stringify(map))
      check(!errors.length, errors.join(', '))
      results.push({ width, reduced, scene, map, medianFrameMs })
    } finally {
      await context.close()
    }
  }
  return results
}
