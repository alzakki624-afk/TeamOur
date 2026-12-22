import { chromium } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
const base = process.env.TEST_URL || 'http://127.0.0.1:4173/'
mkdirSync('test-results', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const screens = [
  [320, 640],
  [360, 740],
  [390, 844],
  [430, 932],
  [768, 1024],
  [834, 1194],
  [844, 390],
  [1024, 700],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
]
const paths = [
  'login',
  'beranda',
  'panduan',
  'dashboard',
  'projects',
  'project/aurora',
  'board/aurora',
  'timeline/aurora',
  'members/aurora',
  'my-tasks',
  'evidence',
  'team',
  'workspace',
  'intelligence',
  'risks',
  'risks/aurora_Ketergantungan_api',
  'risks/plan_aurora_Ketergantungan_api',
  'reports',
  'activity',
  'notifications',
  'settings',
]
const failures = [],
  results = []
try {
  for (const mode of ['light', 'dark']) {
    const page = await browser.newPage({ colorScheme: mode, reducedMotion: 'reduce' })
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => failures.push(e.message))
    await page.goto(base)
    await page.getByRole('button', { name: 'Buka demo' }).waitFor()
    for (const [idx, route] of paths.entries()) {
      if (idx === 3) {
        await page.goto(base + '#/demo')
        await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
        await page.locator('.login-cta').click()
        await page.locator('.home').waitFor()
      }
      const path = '#/' + (idx < 3 ? '' : 'app/') + route
      await page.goto(base + path)
      await page.waitForURL(base + path)
      await page.locator('main').first().waitFor()
      await page.waitForTimeout(120)
      await page.evaluate(() => document.fonts.ready)
      for (const [width, height] of screens) {
        await page.setViewportSize({ width, height })
        const metric = await page.evaluate(async () => {
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          const c = document.querySelector('main')
          const fonts = Array.from(
            document.querySelectorAll('main button,.app-sidebar button,.mobile-nav button'),
          )
            .filter((el) => el.offsetWidth)
            .map((el) => parseFloat(getComputedStyle(el).fontSize))
          const scrollContainers = [
            document.documentElement,
            c,
            ...document.querySelectorAll('.nav-list,.feed,.sheet-body'),
          ].filter(Boolean)
          return {
            maxButtonRem:
              Math.max(0, ...fonts) / parseFloat(getComputedStyle(document.documentElement).fontSize),
            visibleBars: scrollContainers.filter(
              (el) =>
                el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).scrollbarWidth !== 'none',
            ).length,
            overflow: Math.max(
              document.documentElement.scrollWidth - innerWidth,
              c?.scrollWidth - c?.clientWidth || 0,
            ),
            theme: document.documentElement.dataset.theme,
            heading: c?.innerText.trim().slice(0, 60),
          }
        })
        const line = { mode, route, width, height, ...metric }
        results.push(line)
        if (
          !line.heading ||
          line.overflow > 1 ||
          line.maxButtonRem > 2.5 ||
          line.visibleBars > 0 ||
          line.theme !== (mode === 'dark' ? 'tinted' : 'clear') ||
          /tidak ditemukan|tidak tersedia/i.test(line.heading || '')
        ) {
          failures.push(line)
          console.log('CHECK', line)
        }
      }
      console.log(mode, route, results.length)
    }
    await page.close()
  }
} finally {
  await browser.close()
  writeFileSync('test-results/layout.json', JSON.stringify({ failures, results }, null, 2))
  if (failures.length || results.length !== 2 * screens.length * paths.length) process.exitCode = 1
  console.log('Total', results.length, 'check', failures.length)
}
