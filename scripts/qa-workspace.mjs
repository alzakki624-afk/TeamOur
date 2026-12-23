import { createServer } from 'vite'

// Load the same Playwright account helper without serving test fixtures to the app.
async function loadAccount() {
  const vite = await createServer({
    configFile: false,
    appType: 'custom',
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
  })
  try {
    const { enterWorkspace } = await vite.ssrLoadModule('/tests/workspaceAccount.ts')
    return enterWorkspace
  } finally {
    await vite.close()
  }
}

export const enterWorkspace = await loadAccount()

export async function openScreen(page, route) {
  if (route === 'dashboard') return enterWorkspace(page)
  const access = route === 'login' || route === 'daftar'
  const path = './#/' + (access ? '' : 'app/') + route
  await page.goto(path)
  if (route === 'notifications') {
    await page.getByRole('dialog', { name: 'Notifikasi' }).waitFor()
    return
  }
  await page.waitForURL(path)
  if (access) {
    await page.locator('.access-screen[data-register="' + (route === 'daftar') + '"] form').waitFor()
  } else {
    await page.locator('main h1').first().waitFor()
  }
}
