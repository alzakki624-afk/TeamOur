import { chromium } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
import { openScreen } from './qa-workspace.mjs'
mkdirSync('test-results', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const root = process.env.TEST_URL || 'http://127.0.0.1:4173/'
const all = []
try {
  const page = await browser.newPage({ baseURL: root, reducedMotion: 'reduce' })
  page.setDefaultTimeout(30000)
  for (const screen of [
    'login',
    'daftar',
    'dashboard',
    'projects',
    'board/aurora',
    'project/aurora',
    'timeline/aurora',
    'members/aurora',
    'my-tasks',
    'team',
    'evidence',
    'risks',
    'risks/plan_aurora_Ketergantungan_api',
    'reports',
    'activity',
    'notifications',
    'settings',
    'workspace',
    'intelligence',
    'profile',
  ]) {
    await openScreen(page, screen)
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await page.waitForFunction(
        (mode) => document.documentElement.dataset.theme === mode,
        colorScheme === 'dark' ? 'tinted' : 'clear',
      )
      for (const [width, height] of [
        [1366, 768],
        [390, 844],
        [320, 640],
      ]) {
        await page.setViewportSize({ width, height })
        await page.waitForFunction(() =>
          Array.from(document.images).every((img) => img.complete && img.naturalWidth > 0),
        )
        await page.evaluate(async () => {
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          await document.fonts.ready
          await Promise.all(
            [...document.images].map(async (img) => {
              const src = img.currentSrc
              try {
                await img.decode()
              } catch (error) {
                if (src === img.currentSrc) throw Error('Gambar tidak termuat: ' + src, { cause: error })
                await img.decode()
              }
            }),
          )
        })
        await page.waitForTimeout(145)
        const style = await page.addStyleTag({
          content:
            '*{-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}',
        })
        await page.evaluate(async () => {
          await document.fonts.ready
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        })
        const raw = await page.screenshot({ animations: 'disabled' })
        const items = await page.evaluate(async (raw) => {
          const image = new Image()
          image.src = 'data:image/png;base64,' + raw
          await image.decode()
          const c = document.createElement('canvas')
          c.width = innerWidth
          c.height = innerHeight
          const ctx = c.getContext('2d', { willReadFrequently: true })
          ctx.drawImage(image, 0, 0)
          const lum = (rgb) =>
            Array.from(rgb)
              .slice(0, 3)
              .map((n) => n / 255)
              .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
              .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0)
          const rows = []
          for (const e of document.querySelectorAll(
            'main *, .app-sidebar *, .desk-bar *, .mobile-header *, .mobile-nav *, dialog[open] *',
          )) {
            if (e.closest('svg,.sr-only,option,.rail-label,.avatar')) continue
            // A closed disclosure may still expose layout boxes for its unpainted contents.
            const closed = e.closest('details:not([open])')
            if (closed && !closed.querySelector(':scope > summary')?.contains(e)) continue
            for (const n of e.childNodes) {
              if (n.nodeType !== 3 || !n.textContent.trim()) continue
              const range = document.createRange()
              range.selectNode(n)
              const css = getComputedStyle(e)
              const rgb = css.color.match(/\d+(?:\.\d+)?/g)?.map(Number)
              if (!rgb || rgb.length < 3 || css.visibility !== 'visible') continue
              for (const rect of range.getClientRects()) {
                if (
                  rect.height < 9 ||
                  rect.width < 4 ||
                  rect.left < 0 ||
                  rect.right >= innerWidth ||
                  rect.top < 0 ||
                  rect.bottom >= innerHeight
                )
                  continue
                const y = Math.floor(rect.top + rect.height / 2)
                // The viewport can include the frame behind a clipped scroll container.
                const frame = e.closest('.app-main')?.getBoundingClientRect()
                if (frame && (y < frame.top || y >= frame.bottom)) continue
                let ratio = 99
                for (const offset of [0.18, 0.45, 0.72]) {
                  const x = Math.floor(rect.left + rect.width * offset)
                  if (frame && (x < frame.left || x >= frame.right)) continue
                  const hit = document.elementFromPoint(x, y)
                  const control =
                    hit?.matches('input') &&
                    hit.closest('label')?.contains(e) &&
                    getComputedStyle(hit).opacity === '0'
                  if (!hit || (!control && !e.contains(hit) && !hit.contains(e))) continue
                  const a = lum(rgb),
                    b = lum(ctx.getImageData(x, y, 1, 1).data)
                  ratio = Math.min(ratio, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))
                }
                if (ratio < 99)
                  rows.push({
                    text: n.textContent.trim().slice(0, 44),
                    ratio: +ratio.toFixed(2),
                    target:
                      parseFloat(css.fontSize) >= 24 ||
                      (parseFloat(css.fontSize) >= 18.67 && Number(css.fontWeight) >= 700)
                        ? 3
                        : 4.5,
                  })
              }
            }
          }
          return rows
        }, raw.toString('base64'))
        await style.evaluate((e) => e.remove())
        const misses = items.filter((r) => r.ratio < r.target)
        if (misses.length || !items.length) process.exitCode = 1
        console.log(
          screen,
          colorScheme,
          width,
          items.length,
          Math.min(...items.map((r) => r.ratio)),
          JSON.stringify(misses),
        )
        all.push({ screen, colorScheme, width, items })
      }
    }
  }
  writeFileSync('test-results/contrast.json', JSON.stringify(all))
} finally {
  await browser.close()
}
