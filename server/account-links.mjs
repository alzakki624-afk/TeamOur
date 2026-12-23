import { createHash, randomBytes } from 'node:crypto'

const fingerprint = (value) => createHash('sha256').update(value).digest('hex')
const lifetime = 15 * 60 * 1000

export async function deliver(sendMail, message) {
  const destination = message.to
  if (
    !sendMail ||
    typeof destination !== 'string' ||
    destination.length > 254 ||
    !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(destination) ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(destination)
  )
    return false
  const signal = AbortSignal.timeout(10000)
  try {
    const result = await Promise.race([
      sendMail({ ...message, signal }),
      new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
      ),
    ])
    return result !== false
  } catch {
    return false
  }
}

// Raw links are handed to the configured mail transport once, never written to disk.
export function accountLinks(sendMail, now = Date.now, saved = [], accounts = []) {
  const tickets = new Map()
  const dispatching = new Set()
  const keyFor = (account, purpose) => account.id + '/' + purpose
  // Bind each persisted ticket to the exact account version that requested it.
  const version = (account) =>
    fingerprint(
      JSON.stringify([
        account.id,
        account.serviceId,
        account.email,
        account.hash,
        account.verifiedAt,
        account.suspendedAt,
      ]),
    )
  for (const [key, { accountVersion, ...item }] of saved) {
    const account = accounts.find((a) => keyFor(a, item.purpose) === key)
    if (account && version(account) === accountVersion && item.expiresAt > now())
      tickets.set(key, { ...item, account })
  }
  function snapshot(current) {
    expire()
    return Array.from(tickets)
      .filter(([, item]) => current.includes(item.account))
      .map(([key, { account, ...item }]) => [key, { ...item, accountVersion: version(account) }])
  }
  function expire() {
    for (const [key, item] of tickets) if (item.expiresAt <= now()) tickets.delete(key)
  }
  async function request(account, purpose, origin, destination = account?.email) {
    if (!account || !sendMail) return false
    expire()
    const key = keyFor(account, purpose)
    const previous = tickets.get(key)
    if (dispatching.has(key)) return purpose !== 'change'
    if (previous && previous.sentAt > now() - 60000)
      return previous.account === account && previous.destination === destination
    const token = randomBytes(32).toString('base64url')
    const sentAt = now()
    const expiresAt = sentAt + lifetime
    const issued = { account, destination, sentAt, expiresAt, hash: fingerprint(token), purpose }
    dispatching.add(key)
    try {
      const accepted = await deliver(sendMail, {
        to: destination,
        purpose,
        expiresAt,
        url: origin + '/#' + purpose + '=' + token,
      })
      if (!accepted) return false
      tickets.set(key, issued)
      return true
    } catch {
      return false
    } finally {
      dispatching.delete(key)
    }
  }
  function claim(token, purpose, accounts, destination) {
    if (typeof token !== 'string' || token.length !== 43) return
    expire()
    const hash = fingerprint(token)
    const item = Array.from(tickets.values()).find((v) => v.purpose === purpose && v.hash === hash)
    if (!item || !accounts.includes(item.account)) return
    if (purpose === 'change' && item.destination !== destination) return
    tickets.delete(keyFor(item.account, purpose))
    return item.account
  }
  return { request, claim, snapshot }
}
