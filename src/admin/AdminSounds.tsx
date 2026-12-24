import { useState } from 'react'
import { useApp } from '../app'
import { Sheet } from '../ui'
import { useSoundSettings } from '../notifications/SoundSettings'
export function AdminSounds({ close }: { close: () => void }) {
  const { me, db } = useApp()
  const sound = useSoundSettings(db.id, me.id)
  const [error, failed] = useState(false)
  return (
    <Sheet
      title="Suara laporan"
      onClose={close}
      footer={
        <>
          <button className="btn ghost" onClick={close}>
            Batal
          </button>
          <button
            className="btn"
            disabled={!sound.changed}
            onClick={() => {
              if (sound.save()) close()
              else failed(true)
            }}
          >
            Simpan
          </button>
        </>
      }
    >
      <p className="small">
        Saat pusat admin terbuka, bunyikan nada jika ada laporan baru pada pemeriksaan berikutnya.
        Pengaturan ini juga berlaku untuk notifikasi ruang kerja Anda.
      </p>
      {sound.controls}
      {error && <p role="alert">Periksa izin penyimpanan peramban.</p>}
    </Sheet>
  )
}
