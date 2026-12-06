/* Run with playwright-cli run-code --filename against a built site. */
async preview => {
  const results = []
  for (const [width,height,mode] of [[390,780,'motion'],[320,640,'reduce'],[1280,800,'fallback']]) {
    const page = await preview.context().browser().newPage({
      viewport:{width,height}, reducedMotion:mode === 'reduce' ? 'reduce' : 'no-preference',
    })
    const errors = []
    page.on('pageerror',e => errors.push(e.message))
    try {
      if (mode === 'fallback') await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function(type,...args) {
          return type.startsWith('webgl') ? null : original.call(this,type,...args)
        }
      })
      await page.goto(preview.url())
      await page.getByRole('button',{name:'Arrival',exact:true}).click()
      if (mode === 'fallback') {
        await page.locator('.arrival-plan img').waitFor()
      } else {
        await page.locator('canvas.arrival-scene').waitFor()
        if (mode === 'motion') await page.locator('.arrival-approach').waitFor({state:'visible'})
        await page.waitForTimeout(mode === 'motion' ? 10500 : 250)
        if (await page.locator('.arrival-approach').isVisible()) throw new Error('Route overlay still covers the door')
        const canvas = await page.locator('.arrival-scene').evaluate(el => ({
          width:el.width, height:el.height, webgl:!!el.getContext('webgl2'),
        }))
        if (!canvas.webgl || !canvas.height || !canvas.width) throw new Error('Arrival canvas failed to render')
        if (mode === 'motion') await page.screenshot({path:'ilink-arrival-preview.png',scale:'css'})
      }
      await page.getByRole('button',{name:'Confirm door'}).click()
      await page.getByRole('status').filter({hasText:'Preview complete'}).waitFor()
      await page.getByRole('button',{name:'Replay demo'}).click()
      if (await page.locator('.arrival-scene').count() || errors.length) throw new Error(errors.join(', ') || 'Scene survived replay')
      results.push({width,height,mode})
    } finally { await page.close() }
  }
  return results
}
