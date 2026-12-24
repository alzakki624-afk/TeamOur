import { sendNotification } from 'web-push'
import { requireThat, view } from './access.mjs'

function trustedEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !URL.canParse(endpoint)) return false
  const url = new URL(endpoint)
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return false
  return (
    (['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(
      url.hostname,
    ) ||
      /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname)) &&
    url.pathname.length > 1
  )
}

function quiet(user, zone, date) {
  const { quietStart, quietEnd } = user.notifications ?? {}
  if (quietStart == null || quietEnd == null || quietStart === quietEnd) return false
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: zone }).format(date),
  )
  return quietStart < quietEnd
    ? hour >= quietStart && hour < quietEnd
    : hour >= quietStart || hour < quietEnd
}

export function deviceAlerts(sessions, env = process.env, deliver = sendNotification) {
  const {
    TEAMOUR_PUSH_PUBLIC: publicKey,
    TEAMOUR_PUSH_PRIVATE: privateKey,
    TEAMOUR_PUSH_CONTACT: subject,
  } = env
  const available = !!(publicKey && privateKey && /^(mailto:|https:\/\/)/.test(subject ?? ''))
  function settings(session, me, data) {
    requireThat(session && me.id === session.id)
    if (data) {
      requireThat(me.id === data.userId)
      if (!data.subscription) delete session.push
      else {
        requireThat(available, 'Notifikasi perangkat belum diaktifkan di server.', 503)
        const { endpoint, keys } = data.subscription
        requireThat(
          trustedEndpoint(endpoint) &&
            /^[\w-]{87}$/.test(keys?.p256dh ?? '') &&
            /^[\w-]{22}$/.test(keys?.auth ?? ''),
          'Layanan notifikasi peramban tidak didukung.',
          400,
        )
        const zone = data.zone
        requireThat(typeof zone === 'string' && zone.length <= 60)
        try {
          new Intl.DateTimeFormat('en', { timeZone: zone })
        } catch {
          requireThat(false, 'Zona waktu perangkat tidak dikenali.', 400)
        }
        for (const s of sessions.values()) if (s.push?.subscription.endpoint === endpoint) delete s.push
        session.push = {
          subscription: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
          zone,
        }
      }
    }
    return {
      available,
      publicKey: available ? publicKey : undefined,
      enabled: available && !!session.push,
    }
  }
  async function notify(previous, space, date = new Date(), enqueue) {
    if (!available || !previous || space.archived) return
    const existing = new Set(previous.events.map((e) => e.id))
    const local = []
    const at = date.getTime()
    const started = Date.now()
    for (const [key, session] of sessions) {
      const push = session.push
      if (!push || session.until <= at || at - (push.last ?? 0) < 30000) continue
      const user = space.users.find((u) => u.id === session.id)
      if (!user || quiet(user, push.zone, date)) continue
      const relevant = view(space, user).events.some(
        (e) =>
          !existing.has(e.id) &&
          e.userId !== user.id &&
          !e.simulated &&
          !e.readBy.includes(user.id) &&
          !user.notifications?.muted?.includes(e.kind) &&
          (e.recipients?.includes(user.id) || e.mentions?.includes(user.id)),
      )
      if (!relevant) continue
      push.last = at
      // No project names or event contents travel to the push service.
      const send = async () => {
        try {
          await deliver(push.subscription, null, {
            TTL: 120,
            timeout: 6500,
            vapidDetails: { subject, publicKey, privateKey },
          })
        } catch (error) {
          if (session.push === push && [404, 410].includes(error?.statusCode)) delete session.push
        }
      }
      const job = { key, session, push, send }
      if (enqueue) enqueue(job)
      else local.push(job)
    }
    // Reserve every recipient before the first await. Sessions can change during delivery.
    if (!local.length) return
    let next = 0
    async function run() {
      while (next < local.length) {
        const { key, session, push, send } = local[next++]
        if (sessions.get(key) !== session || session.push !== push || push.last !== at) continue
        if (session.until <= at + (Date.now() - started)) continue
        await send()
      }
    }
    await Promise.all(Array.from({ length: Math.min(8, local.length) }, run))
  }
  return { settings, notify }
}
