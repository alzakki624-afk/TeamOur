import { useEffect, useState } from 'react'
import { useApp } from '../app'
import { api } from '../shared'

interface Registration {
  available: boolean
  publicKey?: string
  enabled: boolean
}

export function DeviceAlerts() {
  const { me } = useApp()
  const [status, setStatus] = useState<Registration>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  useEffect(() => {
    let live = true
    api<Registration>('device-alerts')
      .then((value) => {
        if (live) setStatus(value)
      })
      .catch(() => {
        if (live) setError('Status perangkat belum dapat dimuat.')
      })
    return () => {
      live = false
    }
  }, [me.id])

  async function change() {
    if (busy || !status?.publicKey || !supported) return
    setBusy(true)
    setError('')
    try {
      if (!status.enabled && (await Notification.requestPermission()) !== 'granted') {
        setError('Izinkan notifikasi di pengaturan peramban, lalu coba lagi.')
        return
      }
      const registration = await navigator.serviceWorker.register('/teamour-notices.js')
      await navigator.serviceWorker.ready
      let subscription = await registration.pushManager.getSubscription()
      if (status.enabled) {
        setStatus(await api<Registration>('device-alerts', { userId: me.id, subscription: null }))
        await subscription?.unsubscribe()
      } else {
        const key = Uint8Array.from(
          atob(status.publicKey.replaceAll('-', '+').replaceAll('_', '/')),
          (letter) => letter.charCodeAt(0),
        )
        const previous = subscription?.options.applicationServerKey
        if (subscription && (!previous || new Uint8Array(previous).some((byte, i) => byte !== key[i]))) {
          await subscription.unsubscribe()
          subscription = null
        }
        subscription ??= await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        })
        setStatus(
          await api<Registration>('device-alerts', {
            userId: me.id,
            subscription: subscription.toJSON(),
            zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          }),
        )
      }
    } catch (err) {
      setError(
        err instanceof Error && err.name === 'Error'
          ? err.message
          : 'Periksa izin notifikasi dan koneksi perangkat, lalu coba lagi.',
      )
    } finally {
      setBusy(false)
    }
  }
  if (!status?.available)
    return error ? (
      <p role="status" className="small muted">
        {error}
      </p>
    ) : null
  return (
    <section className="cm-inset stack" aria-label="Notifikasi perangkat">
      <h3>Notifikasi perangkat</h3>
      <p className="small muted">
        {supported
          ? 'Kabar yang ditujukan kepada Anda bisa muncul meski tab ditutup, selama sesi masuk masih aktif. Jam tenang dan jenis informasi mengikuti pengaturan yang sudah disimpan.'
          : 'Peramban ini belum mendukung notifikasi. Anda tetap bisa membuka lonceng di aplikasi.'}
      </p>
      {supported && (
        <button type="button" className="btn" disabled={busy} onClick={change}>
          {busy
            ? 'Menunggu perangkat…'
            : status.enabled
              ? 'Nonaktifkan di perangkat ini'
              : 'Aktifkan di perangkat ini'}
        </button>
      )}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
