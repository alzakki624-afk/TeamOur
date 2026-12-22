import { createHash, randomBytes } from 'node:crypto'

const fingerprint = (value) => createHash('sha256').update(value).digest('hex')
const lifetime = 15 * 60 * 1000

// Raw links are handed to the configured mail transport once, never written to disk.
export function accountLinks(sendMail, now = Date.now) {
  const tickets = new Map()
  const dispatching = new Set()
  const keyFor = (account, purpose) => account.id + '/' + purpose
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
      const signal = AbortSignal.timeout(10000)
      await Promise.race([
        sendMail({
          to: destination,
          purpose,
          expiresAt,
          url: origin + '/#' + purpose + '=' + token,
          signal,
        }),
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
        ),
      ])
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
  return { request, claim }
}
