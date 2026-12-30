import assert from 'node:assert/strict'
import { closeWelcome, launch } from './launch.mjs'

const { ctx: context, root } = await launch({})
try {
  await closeWelcome(context)
  const errors = []
  const page = context.pages()[0]
  page.setDefaultTimeout(7000)
  page.on('pageerror', (error) => errors.push(error.message))
  for (const width of [1320, 390]) {
    await page.setViewportSize({ width, height: 860 })
    await page.goto(root + 'center.html#reader/paste')
    const text = Array.from(
      { length: 60 },
      (_, index) => `第${index + 1}段。人工智能、深度学习、机器学习和自然语言处理改变了我们的日常生活。`,
    ).join('\n')
    await page.locator('[name=passage]').fill(text)
    await page.getByRole('button', { name: '开始阅读' }).click()
    await page.locator('.reading-copy.changed').first().waitFor()
    await page.evaluate(() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime)
      chrome.runtime.sendMessage = async (message) => {
        const result = await send(message)
        if (message.type === 'lines' && !window.releaseBatch)
          await new Promise((resolve) => (window.releaseBatch = resolve))
        return result
      }
      document.querySelector('[data-paragraph="39"]').scrollIntoView({ block: 'center' })
    })
    await page.waitForFunction(() => window.releaseBatch)
    const current = page.locator('.paragraph.here')
    const activeIndex = () => current.getAttribute('data-paragraph')
    const index = Number(await activeIndex())
    assert.ok(index > 30 && index <= 40, `unexpected active paragraph ${index}`)
    const anchor = page.locator(`[data-paragraph="${index}"]`)
    const top = () => anchor.evaluate((element) => element.getBoundingClientRect().top)
    const before = await top()
    await anchor.locator('.reading-copy').evaluate((element) => getSelection().selectAllChildren(element))
    await page.evaluate(() => window.releaseBatch())
    await page.waitForTimeout(300)
    assert.ok((await page.evaluate(() => getSelection().toString())).includes('人工智能'))
    assert.equal(await anchor.locator('.changed').count(), 0)
    await page.evaluate(() => getSelection().removeAllRanges())
    await anchor.locator('.reading-copy.changed').waitFor()
    await anchor.locator('.reading-copy').hover()
    await anchor.locator('.original-copy').waitFor({ state: 'visible' })
    assert.ok(Math.abs((await top()) - before) <= 1, `anchor drift at ${width}px`)
    assert.equal(Number(await activeIndex()), index)
    await page.mouse.move(1, 1)
    await anchor.locator('.original-copy').waitFor({ state: 'hidden' })
    assert.ok(Math.abs((await top()) - before) <= 1)
    // Narrow screens keep the font size in the layout panel.
    const sizes = width > 600 ? ['放大字号', '缩小字号'] : []
    for (const name of ['对照', ...sizes, '只看原文', '显示改写', '对照']) {
      const control = page.getByRole('button', { name, exact: true })
      assert.ok(await control.isEnabled())
      const box = await control.boundingBox()
      assert.ok(box && box.y >= 0 && box.y + box.height < before, `${name} must stay above the reading line`)
      await control.click()
      await page.evaluate(() => new Promise(requestAnimationFrame))
      assert.ok(Math.abs((await top()) - before) <= 1, `${name} displaced text at ${width}px`)
      assert.equal(Number(await activeIndex()), index)
    }
    await page.getByRole('button', { name: '下一段', exact: true }).click()
    await page.waitForTimeout(550)
    assert.equal(Number(await activeIndex()), index + 1)
    const notes = page.getByPlaceholder('这一段里想记住什么？')
    await notes.fill('First note')
    await page.evaluate(() => scrollBy(0, -1250))
    await page.waitForTimeout(400)
    assert.equal(await notes.inputValue(), 'First note')
    assert.equal(Number(await activeIndex()), index + 1)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    console.log(
      `PASS reader ${width}px: delayed batch, selection, hover, font, comparison, anchor, navigation, note focus`,
    )
    await page.goto('about:blank')
  }
  assert.deepEqual(errors, [])
} finally {
  await context.close()
}
