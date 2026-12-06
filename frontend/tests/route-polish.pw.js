/* Run with playwright-cli run-code --filename against the campus build. */
async preview => {
  const results = []
  for (const [width, height] of [[390,780], [320,568], [320,640], [740,390], [1280,900]]) {
    const context = await preview.context().browser().newContext({ viewport: { width, height }, hasTouch: true })
    try {
      const page = await context.newPage()
      const check = (ok, message) => { if (!ok) throw new Error(width + 'px: ' + message) }
      await page.goto(preview.url())
      await page.getByRole('button', { name: 'Route', exact: true }).click()
      check(await page.locator('.demo-route-base path[stroke="#1767d8"]').isVisible(), 'Missing persistent blue route')
      await page.getByRole('button', { name: 'Open campus map' }).click()
      await page.waitForFunction(() => window.app?.graph)
      const chipLayout = await page.evaluate(async () => {
        const row = document.querySelector('#category-filter-scroll')
        const restroom = row.querySelector('[data-category="restrooms"]')
        restroom.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' })
        await new Promise(requestAnimationFrame)
        const clip = row.getBoundingClientRect(), chip = restroom.getBoundingClientRect()
        const backing = getComputedStyle(document.querySelector('#student-search-bar'), '::before')
        const visible = chip.left >= clip.left && chip.right <= clip.right + 1
        row.scrollTo({left: row.scrollWidth, behavior:'instant'})
        await new Promise(requestAnimationFrame)
        const endGap = clip.right - row.lastElementChild.getBoundingClientRect().right
        row.scrollLeft = 0
        return visible && endGap >= 5 && parseFloat(getComputedStyle(row).paddingRight) > 0 &&
          !document.querySelector('.campus-map-title') && backing.backgroundColor === 'rgb(237, 242, 246)'
      })
      check(chipLayout, 'Restrooms chip, search background or static title regressed')
      await page.evaluate(() => {
        window.app.relocalizeToNode('guard_house', 'Guard House')
        window.app.selectDestination('comlab_1')
      })
      async function toastClear(message) {
        await page.waitForTimeout(320)
        const clear = await page.evaluate(message => {
          const toast = document.querySelector('#nav-toast.show')
          const actions = document.querySelector('.yt-nav-floating-controls').getBoundingClientRect()
          return toast?.textContent.includes(message) && toast.getBoundingClientRect().bottom + 5 <= actions.top
        }, message)
        check(clear, message + ' covers action buttons')
      }
      await toastClear('Route ready')
      await page.waitForTimeout(1400)
      const pitch = page.locator('#btn-map-pitch')
      for (const tilted of [false, true]) {
        if ((await pitch.getAttribute('aria-pressed') === 'true') !== tilted) await pitch.click()
        await page.evaluate(() => { window.app.leafletMap.setView([0,0],3,{animate:false}) })
        await page.locator('#btn-route-overview').click()
        await page.waitForTimeout(900)
        const finding = await page.evaluate(() => {
          const a = window.app, map = a.leafletMap
          const frame = map.getContainer().getBoundingClientRect()
          const controls = [...document.querySelectorAll('#student-search-bar, #bottom-dest-card, #map-zoom-controls, #floor-selector-bar, .map-presentation-controls, .yt-nav-floating-controls, #btn-place-me, #btn-view-mode')]
            .map(el => el.getBoundingClientRect()).filter(r => r.width && r.height)
          const clear = r => r.left >= frame.left && r.right <= frame.right && r.top >= frame.top && r.bottom <= frame.bottom &&
            controls.every(c => c.left >= r.right || c.right <= r.left || c.top >= r.bottom || c.bottom <= r.top)
          const markers = ['.route-pin-label','.walker-caption','.user-marker-dot'].map(s => document.querySelector(s).getBoundingClientRect())
          const clearPath = a.activeRoute.nodes.every(n => {
            const p = a.mapPerspective.mapToScreenPoint(map.latLngToContainerPoint([n.y,n.x]))
            return clear(new DOMRect(frame.left+p.x-2,frame.top+p.y-2,4,4))
          })
          const voice = document.getElementById('btn-toggle-voice').getBoundingClientRect()
          const caption = markers[1]
          const voiceGap = Math.max(voice.top - caption.bottom, caption.top - voice.bottom, voice.left - caption.right, caption.left - voice.right)
          const edgeGap = Math.min(...markers.flatMap(r => [r.left-frame.left, frame.right-r.right, r.top-frame.top, frame.bottom-r.bottom]))
          return {tilted:a.mapPerspective.tilted, clearMarkers:markers.map(clear), clearPath, edgeGap, voiceGap,
            captionAbove:markers[1].bottom <= markers[2].top, zoom:map.getZoom()}
        })
        check(finding.tilted === tilted && finding.clearMarkers.every(Boolean) && finding.clearPath && finding.captionAbove, JSON.stringify(finding))
        check(tilted ? finding.edgeGap >= 15 : finding.voiceGap >= 16, 'Insufficient Overview clearance ' + JSON.stringify(finding))
      }
      await page.locator('#btn-card-got-it').click()
      await toastClear('Follow the blue arrows')
      await page.locator('#btn-auto-walk').click()
      await toastClear('simulated walk')
      if (width === 390) {
        await pitch.click()
        await page.locator('#modal-arrival-screen.active').waitFor({ timeout: 18000 })
        await page.getByRole('button', { name: 'Done', exact: true }).click()
        check(await page.evaluate(() => !window.app.activeRoute && window.app.isMapExpanded &&
          !document.querySelector('#modal-destination-picker.active, #modal-arrival-screen.active') &&
          window.app.currentStartNodeId === 'guard_house'), 'Done did not restore the map and starting point')
        await page.waitForTimeout(800)
        check(await page.evaluate(() => !window.app.mapPerspective.tilted &&
          L.latLngBounds(window.CAMPUS_CONFIG.bounds).contains(window.app.leafletMap.getBounds())), 'Empty exterior margin after Done in 2D')
      }
      results.push({width, height})
    } finally { await context.close() }
  }
  return results
}
