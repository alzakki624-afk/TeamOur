import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

const base = process.env.TEST_URL || 'http://127.0.0.1:4173/'
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Pilih server demo lokal.')
const dir = process.env.DEMO_OUTPUT || 'public'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 910 }, reducedMotion: 'reduce' })
  const session = await page.context().newCDPSession(page)
  await page.goto(base + '#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await page.locator('.home').waitFor()
  const screens = [
    ['demo', 'dashboard', '.home'],
    ['tour-0', 'board/aurora', 'main article'],
    ['tour-1', 'intelligence/api', 'main h1'],
    ['tour-2', 'risks/plan_aurora_Ketergantungan_api', '.ins-page'],
  ]
  for (const phone of [false, true]) {
    await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 910 })
    for (const [key, route, selector] of screens) {
      await page.goto(base + '#/app/' + route)
      await page.locator(selector).first().waitFor()
      for (const colorScheme of ['light', 'dark']) {
        const name = key + '-' + (colorScheme === 'light' ? 'clear' : 'tinted') + (phone ? '-phone' : '')
        await page.emulateMedia({ colorScheme })
        await page.mouse.move(0, 0)
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(250)
        if (phone && key.startsWith('tour-')) {
          const focus = page
            .locator(
              key === 'tour-0'
                ? 'main article'
                : key === 'tour-1'
                  ? '.ins-page .card.stack'
                  : '.ins-option',
            )
            .first()
          if (await focus.count())
            await focus.evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
        }
        const { data } = await session.send('Page.captureScreenshot', { format: 'webp', quality: 91 })
        await writeFile(dir + '/' + name + '.webp', Buffer.from(data, 'base64'))
        console.log(name, await page.locator('main h1').first().innerText())
      }
    }
  }
} finally {
  await browser.close()
}
