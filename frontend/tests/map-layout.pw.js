/* Run with playwright-cli run-code --filename against the built campus app. */
async preview => {
  const results = []
  for (const [width, height] of [[1280, 900], [390, 780], [320, 640], [740, 390]]) {
    const context = await preview.context().browser().newContext({
      viewport: { width, height }, hasTouch: width < 900, reducedMotion: 'reduce',
    })
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(5000)
      await page.goto(preview.url())
      const tabs = page.getByRole('navigation', { name: 'Walkthrough chapters' }).getByRole('button')
      await tabs.first().waitFor()
      for (const tab of await tabs.all()) {
        await tab.scrollIntoViewIfNeeded()
        const box = await tab.boundingBox()
        if (!box || box.height < 40) throw new Error('Small demo tab')
        const trackWidth = await tab.evaluate(el => parseFloat(getComputedStyle(el.parentElement).gridTemplateColumns))
        if (Math.abs(box.width - trackWidth) > 1) throw new Error('Tab does not fill its column')
        const x = box.x + box.width / 2, y = box.y + 1
        if (width < 900) await page.touchscreen.tap(x, y)
        else await page.mouse.click(x, y)
        if (await tab.getAttribute('aria-current') !== 'step') throw new Error('Tab edge did not activate')
      }
      await page.getByRole('button', { name: 'Open campus map' }).click()
      await page.waitForFunction(() => window.app?.graph)
      const findings = await page.evaluate(async () => {
        const app = window.app
        const $ = id => document.getElementById(id)
        const check = (pass, message) => { if (!pass) throw new Error(message + ' at ' + innerWidth + 'px') }
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
        async function checkMapToast(expected) {
          await wait(350)
          const toast = $('nav-toast')
          const box = toast.getBoundingClientRect()
          const frame = $('bottom-map-container').getBoundingClientRect()
          check(toast.classList.contains('show') && $('toast-message').textContent.includes(expected), 'Missing ' + expected)
          check(Math.abs(box.left + box.right - frame.left - frame.right) < 4 &&
            box.left >= frame.left && box.right <= frame.right, 'Toast outside map frame')
        }
        app.switchFloor(2)
        await checkMapToast('2nd floor')
        const map = app.leafletMap
        const markers = ['f204', 'f203', 'osas_office', 'tech_voc_office'].map(id => app.roomLayers.get(id).labelMarker)
        const baseNames = [...document.querySelectorAll('.floor-sheet-label')].map(el => el.textContent)
        check(!['F201','F202','F203','F204'].some(code => baseNames.includes(code)), 'Duplicate floor labels')
        for (let zoom = map.getMinZoom(); zoom <= map.getMaxZoom(); zoom += .25) {
          map.setView([102, 788], zoom, { animate: false })
          const boxes = markers.map(marker => {
            check(marker.options.opacity === 1, 'Hidden Building F pill')
            return marker.getElement().firstElementChild.getBoundingClientRect()
          })
          for (const [index,a] of boxes.entries()) {
            for (const b of boxes.slice(index + 1)) {
              check(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'Overlapping F pills at zoom ' + zoom)
            }
          }
        }
        app.switchFloor(1)
        check(markers.every(marker => marker.options.opacity === 0), '2F labels leaked to 1F')
        app.relocalizeToNode('guard_house', 'Guard House')
        app.selectDestination('comlab_1')
        const exit = app.graph.getNode('exit_gate')
        map.setView([exit.y, exit.x], 2, { animate: false })
        app.beginGuidance()
        await checkMapToast('Follow the blue arrows')
        await wait(550)
        const frame = $('app-container').getBoundingClientRect()
        const mapBox = $('bottom-map-container').getBoundingClientRect()
        const mapCanvas = $('leaflet-map').getBoundingClientRect()
        const sheet = $('bottom-dest-card').getBoundingClientRect()
        const toast = $('nav-toast').getBoundingClientRect()
        const title = $('bottom-card-dest-title')
        const lines = Math.round(title.clientHeight / parseFloat(getComputedStyle(title).lineHeight))
        check(title.textContent === 'Computer Laboratory 1 (E107)' && lines <= 2 && title.scrollWidth <= title.clientWidth + 1, 'Route title uses ' + lines + ' lines: ' + title.clientWidth)
        check(getComputedStyle($('nav-toast')).position === 'absolute' && $('nav-toast').offsetParent === $('app-container'), 'Toast escaped app')
        check(Math.abs((toast.right + toast.left - frame.right - frame.left) / 2) < 2 && toast.bottom <= sheet.top, 'Toast position conflicts with sheet ' + JSON.stringify({toast:toast.toJSON(),frame:frame.toJSON(),sheet:sheet.toJSON(),title:title.textContent}))
        check(Math.abs(mapCanvas.bottom - mapBox.bottom) <= 1 && mapCanvas.left <= sheet.left && mapCanvas.right >= sheet.right, 'Map does not cover sheet')
        check(getComputedStyle($('leaflet-map')).backgroundImage.includes('radial-gradient') && getComputedStyle($('leaflet-map')).backgroundColor !== 'rgb(255, 255, 255)', 'Blank canvas outside EXIT')
        app.setMapExpanded(false)
        await wait(550)
        const splitMap = $('bottom-map-container').getBoundingClientRect()
        const splitToast = $('nav-toast').getBoundingClientRect()
        check(Math.abs((splitToast.left + splitToast.right - splitMap.left - splitMap.right) / 2) < 2, 'Split-map toast off center')
        return { width: innerWidth, titleLines: lines, floorZoomLevels: 1 + (map.getMaxZoom() - map.getMinZoom()) / .25 }
      })
      results.push(findings)
    } finally {
      await context.close()
    }
  }
  return results
}
