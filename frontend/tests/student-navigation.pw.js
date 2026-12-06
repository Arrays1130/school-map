/* Run with playwright-cli run-code --filename against an open app preview. */
async preview => {
  const context = await preview.context().browser().newContext()
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const check = (pass, message) => { if (!pass) throw new Error(message) }
    await page.setViewportSize({ width: 390, height: 760 })
    await page.addInitScript(() => {
      window.pendingLocation = []
      Object.defineProperty(navigator, 'geolocation', {
        value: { getCurrentPosition(ok, fail) { window.pendingLocation.push({ ok, fail }) } }
      })
    })
    await page.goto(preview.url())
    const skip = page.getByRole('button', { name: 'Skip demo' })
    if (await skip.isVisible()) await skip.click()
    await page.waitForFunction(() => window.app?.renderSearchDirectory)
    const panel = page.locator('#start-location-panel')
    check(!await panel.isVisible(), 'Unexpected question on first open')
    await page.locator('.yt-cat-chip[data-category=labs]').click()
    await page.locator('#btn-close-picker').click()
    await page.locator('#btn-open-search').click()
    await page.locator('#dest-search-input').fill('Clinic')
    await page.getByRole('button', { name: /School Clinic/ }).click()
    await panel.waitFor()
    await page.locator('#start-location-choice').selectOption('guard_house')
    const start = page.locator('#btn-card-got-it')
    await start.click()
    await page.locator('#btn-step-forward').click()
    await page.locator('#btn-card-end-route').click()
    await page.waitForTimeout(850)
    check(await page.evaluate(() => !window.app.activeRoute && window.app.currentStartNodeId === 'guard_house'), 'Ended route continued stepping')

    const counts = await page.evaluate(async () => {
      const a = window.app
      const assert = (pass, message) => { if (!pass) throw new Error(message) }
      a.locateWithGoogle()
      a.relocalizeToNode('comlab_1', 'E107')
      for (const request of window.pendingLocation) request.fail({ code: 1 })
      assert(!a.placeMeArmed && a.currentStartNodeId === 'comlab_1', 'Old GPS request replaced manual location')

      a.selectDestination('guard_house')
      a.startAutoWalk()
      a.stepForward()
      await new Promise(resolve => setTimeout(resolve, 800))
      a.toggleAutoWalk()
      assert(!a.isAutoWalking && !a.isNavigating && a.currentStartNodeId === 'comlab_1', 'Preview changed real start')

      for (const { to } of a.graph.adjacency.get('guard_house')) a.graph.blockEdge('guard_house', to)
      a.relocalizeToNode('school_lobby', 'Lobby')
      assert(!a.activeRoute && !a.currentTargetNodeId && !a.isNavigating, 'Unreachable destination kept a stale route')
      a.graph.clearBlockedEdges()

      a.selectDestination('school_lobby')
      a.beginGuidance()
      assert(document.getElementById('btn-card-got-it').dataset.mode === 'door', 'No same-location door confirmation')
      a.doorConfirmed = true
      a.confirmedFloor = 2
      a.triggerArrivalState(a.graph.getNode('school_lobby'))
      assert(!a.hasTriggeredArrival, 'Arrival allowed on a different floor')
      a.confirmedFloor = 1
      a.triggerArrivalState(a.graph.getNode('school_lobby'))
      assert(a.hasTriggeredArrival, 'Confirmed door did not finish route')

      const places = a.graph.getAllRooms()
      let pairs = 0
      for (const from of places) {
        for (const to of places) {
          const path = a.graph.findShortestPathAStar(from.id, to.id)?.nodeIds
          assert(path?.[0] === from.id && path.at(-1) === to.id, 'Disconnected route: ' + from.id + ' / ' + to.id)
          pairs++
        }
      }
      return { destinations: places.length, orderedRoutes: pairs }
    })
    check(!errors.length, errors.join('; '))
    return counts
  } finally {
    await context.close()
  }
}
