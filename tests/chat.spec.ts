import { expect, test, type Locator, type Page } from '@playwright/test'

type Message = { role: 'system' | 'assistant' | 'user'; content: string }
const token = 'dummy-chat-session-only'
const provider = 'https://api.dattioai.com/v1'
const question = 'Apa itu arus kas?'

async function mockDattio(page: Page, replies: string[]) {
  const calls = { catalogs: 0, chats: [] as Message[][] }
  await page.route(provider + '/**', async (route) => {
    const req = route.request()
    if (req.url() === provider + '/models') {
      calls.catalogs++
      expect(req.method()).toBe('GET')
      expect(req.postData()).toBeNull()
      expect(req.headers().authorization).toBeUndefined()
      await route.fulfill({ json: { data: [{ id: 'glm-5.3' }, { id: 'deepseek-v4-pro' }] } })
      return
    }
    expect(req.method()).toBe('POST')
    expect(req.url()).toBe(provider + '/chat/completions')
    expect(req.headers().authorization).toBe('Bearer ' + token)
    const body = req.postDataJSON()
    expect(body.model).toBe('deepseek-v4-pro')
    expect(JSON.stringify(body)).not.toContain(token)
    expect(JSON.stringify(body)).not.toMatch(/Andi|Aurora|Backend API|Test Plan|@/)
    const content = replies[calls.chats.length]
    expect(content).toBeTruthy()
    calls.chats.push(body.messages)
    await route.fulfill({
      json: { model: body.model, choices: [{ message: { content }, finish_reason: 'stop' }] },
    })
  })
  return calls
}

async function signIn(page: Page) {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home')).toBeVisible()
}

const button = (panel: Locator, name: string) => panel.getByRole('button', { name, exact: true })

async function openChat(page: Page) {
  const name = 'Asisten TeamOur'
  await page.getByRole('button', { name: 'Asisten TeamOur AI', exact: true }).click()
  const panel = page.getByRole('dialog', { name, exact: true })
  await expect(button(panel, 'Percakapan')).toHaveAttribute('aria-pressed', 'true')
  return {
    panel,
    input: panel.getByRole('textbox', { name: 'Pertanyaan' }),
    key: panel.getByLabel('Kunci Dattio pribadi'),
    stats: panel.getByRole('checkbox', { name: /Sertakan hitungan tugas/ }),
    catalog: button(panel, 'Periksa model Dattio'),
    send: button(panel, 'Kirim pertanyaan'),
    permit: button(panel, 'Izinkan dan buka'),
    cancel: button(panel, 'Batalkan'),
  }
}

test('Pertanyaan umum tidak membagikan proyek. Saran perlu izin dan kunci hilang saat ditutup', async ({
  page,
}) => {
  const answer = 'Arus kas mencatat uang masuk dan keluar.'
  const calls = await mockDattio(page, [answer + '\n[AKSI:reports]'])
  await signIn(page)
  const home = page.url()
  const chat = await openChat(page)
  await chat.input.fill(question)
  expect(calls.catalogs).toBe(0)
  await chat.catalog.click()
  await expect(chat.key).toHaveAttribute('type', 'password')
  await expect(chat.stats).toBeVisible()
  await expect(chat.stats).not.toBeChecked()
  expect(calls.catalogs).toBe(1)
  await chat.key.fill(token)
  expect(calls.chats).toHaveLength(0)
  await chat.send.click()
  await expect(chat.panel).toContainText(answer)
  await expect(chat.panel).not.toContainText('[AKSI:')
  expect(calls.chats).toHaveLength(1)
  expect(calls.chats[0].slice(1)).toEqual([{ role: 'user', content: question }])
  expect(calls.chats[0][0].content).not.toContain('"total"')
  await expect(chat.permit).toBeVisible()
  await expect(chat.panel.getByRole('region', { name: 'Persetujuan tindakan' })).toContainText(
    'Buka Laporan',
  )
  await expect(page).toHaveURL(home)
  await chat.cancel.click()
  await expect(chat.permit).toHaveCount(0)
  await expect(page).toHaveURL(home)
  await expect(chat.key).toHaveValue(token)
  await chat.stats.check()
  await page.keyboard.press('Escape')
  await expect(chat.panel).toHaveCount(0)
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]))
  expect(stored).not.toContain(token)
  expect(stored).not.toContain(question)
  const fresh = await openChat(page)
  await expect(fresh.panel).not.toContainText(answer)
  await fresh.input.fill('Apa itu biaya rutin?')
  await fresh.catalog.click()
  await expect(fresh.key).toHaveValue('')
  await expect(fresh.stats).not.toBeChecked()
  expect(calls.chats).toHaveLength(1)
})

test('Percakapan memuat empat pasangan terakhir dan memisahkan konteks saat izin hitungan berubah', async ({
  page,
}) => {
  const questions = [
    question,
    'Apa itu saldo awal?',
    'Kapan faktur diterbitkan?',
    'Apa itu piutang?',
    'Bagaimana menghitung modal kerja?',
    'Apa arti margin kotor?',
    'Berapa tugas terhambat?',
    'Apa itu laba bersih?',
  ]
  const replies = questions.map((_, index) => 'Jawaban percakapan ' + (index + 1))
  const calls = await mockDattio(page, replies)
  await signIn(page)
  const chat = await openChat(page)
  const history: Message[] = []
  for (const [index, content] of questions.entries()) {
    await chat.input.fill(content)
    if (index === 0) {
      await chat.catalog.click()
      await chat.key.fill(token)
    }
    if (index === 6) await chat.stats.check()
    if (index === 7) await chat.stats.uncheck()
    expect(calls.chats).toHaveLength(index)
    await chat.send.click()
    await expect(chat.panel).toContainText(replies[index])
    const [guide, ...messages] = calls.chats[index]
    expect(guide.role).toBe('system')
    const user = { role: 'user' as const, content }
    expect(messages).toEqual(index < 6 ? [...history.slice(-8), user] : [user])
    if (index === 6) {
      expect(guide.content).toContain('"total":12')
    } else {
      expect(guide.content).not.toContain('"total"')
    }
    history.push(user, { role: 'assistant', content: replies[index] })
  }
  await button(chat.panel, 'Hapus sesi').click()
  await expect(chat.panel.getByRole('log')).toHaveCount(0)
  await expect(chat.input).toHaveValue('')
  await expect(chat.catalog).toBeVisible()
})

for (const width of [320, 1280]) {
  test(
    'Perintah lokal menunggu izin tanpa kunci atau koneksi Dattio pada ' + width + ' px',
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 640 : 800 })
      const calls = await mockDattio(page, [])
      await signIn(page)
      const home = page.url()
      const chat = await openChat(page)
      for (const confirm of [false, true]) {
        await chat.input.fill('Buka laporan')
        await expect(chat.catalog).toBeHidden()
        await expect(chat.key).toBeHidden()
        await button(chat.panel, 'Tinjau tindakan').click()
        await expect(chat.permit).toBeVisible()
        await expect(page).toHaveURL(home)
        expect(await chat.panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        if (!confirm) {
          await chat.cancel.click()
          await expect(chat.permit).toHaveCount(0)
          await expect(page).toHaveURL(home)
        } else {
          await chat.permit.click()
          await expect(chat.panel).toHaveCount(0)
          await expect(page).toHaveURL(/#\/app\/reports(?:\/|$)/)
          await expect(page.getByRole('heading', { level: 1, name: 'Laporan', exact: true })).toHaveText(
            'Laporan',
          )
        }
      }
      expect(calls).toEqual({ catalogs: 0, chats: [] })
    },
  )
}
