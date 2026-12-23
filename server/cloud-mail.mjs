import { createHash, randomUUID } from 'node:crypto'
import { deliver } from './account-links.mjs'

// The raw URL lives only in this request. Commit its digest before calling an external mail service.
export function cloudMail(sendMail) {
  let message
  const enqueue =
    sendMail &&
    (async ({ signal, ...fields }) => {
      message = fields
      // The private invitation link is already usable if delivery later fails.
      return fields.purpose !== 'invite'
    })

  async function complete(store, id, result, waitUntil) {
    if (!message || !result.ok) return result
    const token = new URL(message.url).hash.split('=')[1]
    const hash = createHash('sha256').update(token).digest('hex')
    const sent = async () => {
      const accepted = await deliver(sendMail, message)
      if (message.purpose === 'invite') {
        if (!accepted) return result
        const status = await store.mutate(id, async (record) => {
          const invite = record.state.invites.find((item) => item.token === hash)
          if (!invite) return {}
          const log = record.state.invitationLog[invite.id]
          const history = [
            ...log.history.slice(0, -1),
            { action: 'Diterima layanan email', at: Date.now(), until: invite.until },
          ]
          const updated = { ...log, delivery: 'accepted', history }
          record.state.invitationLog[invite.id] = updated
          record.state.revision = randomUUID()
          return { record, result: updated }
        })
        if (!status)
          return Response.json(
            { error: 'Undangan sudah berubah. Muat ulang daftar anggota.' },
            { status: 409, headers: result.headers },
          )
        return Response.json({ url: message.url, status }, { headers: result.headers })
      }
      if (!accepted) {
        await store.mutate(id, async (record) => {
          const links = record.runtime.links
          record.runtime.links = links.filter(([, link]) => link.hash !== hash)
          return { record }
        })
        if (message.purpose !== 'recover')
          return Response.json(
            { error: 'Email belum terkirim. Periksa layanan email atau coba lagi.' },
            { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } },
          )
      }
      return result
    }
    if (message.purpose === 'recover' && waitUntil) {
      waitUntil(sent().catch(() => console.warn('Pengiriman pemulihan belum selesai.')))
      return result
    }
    return sent()
  }
  return { enqueue, complete }
}
