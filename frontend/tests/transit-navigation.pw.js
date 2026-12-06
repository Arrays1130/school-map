/* Run with playwright-cli run-code --filename against the built app. */
async preview => {
  const context = await preview.context().browser().newContext({
    viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, hasTouch: true,
  })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const check = (value, message) => { if (!value) throw new Error(message) }
    await page.goto(preview.url())
    await page.getByRole('button', { name: 'Skip demo' }).click()
    await page.waitForFunction(() => window.app?.graph)
    const pitch = page.locator('#btn-map-pitch')
    await pitch.click()
    check(await pitch.getAttribute('aria-pressed') === 'true', 'Manual tilt failed')
    await pitch.click()
    await page.evaluate(() => {
      window.app.relocalizeToNode('guard_house', 'Guard House')
      window.app.selectDestination('comlab_1')
    })
    await page.waitForFunction(() => window.app.mapPerspective.tilted)
    await page.waitForTimeout(1700)
    const summary = await page.evaluate(() => {
      const a = window.app
      const frame = a.leafletMap.getContainer().getBoundingClientRect()
      const pin = a.destMarker.getElement().querySelector('.route-pin-label').getBoundingClientRect()
      const dot = a.userMarker.getElement().getBoundingClientRect()
      const inside = r => r.left >= frame.left && r.right <= frame.right && r.top >= frame.top && r.bottom <= frame.bottom
      return {
        framed: [pin, dot].every(inside),
        drawable: a.routePolyline.getElement().getTotalLength() > 0,
        badge: document.querySelector('#transit-floor-badge').textContent,
        next: document.querySelector('#transit-distance').textContent,
        then: document.querySelector('#transit-following').textContent,
        eta: document.querySelector('#bottom-card-dest-sub').textContent,
      }
    })
    check(summary.framed && summary.drawable && summary.badge === '1F' && summary.next && summary.then && summary.eta.includes('93 m'), JSON.stringify(summary))
    await page.screenshot({ path: 'ilink-map-mobile.png', scale: 'css' })
    const start = page.getByRole('button', { name: 'Start navigation', exact: true })
    const previewWalk = page.getByRole('button', { name: 'Preview walk', exact: true })
    const step = page.locator('#btn-step-forward')
    check(await start.isVisible() && await previewWalk.isVisible() && !await step.isVisible(), 'Initial route choices are unclear')
    await previewWalk.click()
    await page.getByRole('button', { name: 'End preview' }).click()
    check(await start.isVisible() && !await step.isVisible() && !await page.locator('#modal-destination-picker').isVisible(), 'Preview did not return to route choices')
    for (const floor of [2,3,1]) {
      await page.locator('.yt-floor-btn[data-floor="' + floor + '"]').click()
      check(await page.evaluate(() => window.app.currentFloor) === floor, 'Floor switch failed')
    }
    await page.locator('#btn-route-overview').click()
    await start.click()
    check(await step.isVisible(), 'Manual step unavailable during navigation')
    check(await pitch.getAttribute('aria-pressed') === 'true', 'Guidance did not tilt')
    await pitch.click()
    await page.locator('#btn-auto-walk').click()
    await page.waitForFunction(() => window.app.isAutoWalking && window.app.mapPerspective.tilted && window.app.currentStepIndex > 0)
    check((await page.locator('#bottom-card-dest-sub').textContent()).includes('Preview'), 'Simulation lost preview label')
    await page.locator('#btn-auto-walk').click()
    await page.locator('#btn-card-end-route').click()
    check(!await page.locator('#transit-banner').isVisible(), 'Banner survived end route')
    check(!errors.length, errors.join(', '))
    return summary
  } finally {
    await context.close()
  }
}
