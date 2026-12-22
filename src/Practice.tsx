import { useState } from 'react'
import { CheckCircle2, FileText, GitFork, RotateCcw } from 'lucide-react'
import { useApp } from './app'
import { Sheet } from './ui'
import { initialData, updateSpace } from './store'
import { review } from './work/workflow'
import { affected, stats } from './insights/engine'
import type { Session } from './model'

const scenarios = {
  Aurora: [
    'Project Aurora',
    'Backend API',
    'Test Plan',
    'Format respons autentikasi perlu disepakati sebelum tim melanjutkan integrasi.',
    'Skenario uji memuat alur masuk, pembuatan proyek dan pembagian tugas.',
    'Tim sudah menyepakati format respons. Setelah Backend API diuji, perbarui statusnya agar pekerjaan dapat dilanjutkan.',
  ],
  Usaha: [
    'Usaha · Pesanan mingguan',
    'Persediaan bahan',
    'Daftar pesanan',
    'Pemasok belum memastikan jumlah bahan. Konfirmasikan persediaan sebelum produksi.',
    'Pesanan Rabu berisi 24 roti gandum dan 8 roti susu. Jumlah pada nota dan jadwal pengiriman cocok.',
    'Pemasok memastikan bahan tersedia. Lanjutkan persiapan produksi.',
  ],
  Organisasi: [
    'Organisasi · Festival buku',
    'Izin lokasi',
    'Jadwal relawan',
    'Panitia menunggu izin sebelum mengatur stan dan mengirim undangan.',
    'Dua relawan menjaga pintu masuk pukul 08.00 sampai 11.00 dan dua pengganti bertugas hingga penutupan. Semua sudah mengonfirmasi.',
    'Izin lokasi sudah diterima. Lanjutkan persiapan lapangan.',
  ],
  Pendidikan: [
    'Pendidikan · Riset lapangan',
    'Persetujuan lokasi',
    'Daftar pertanyaan',
    'Kelompok belum mendapat jadwal dari narasumber. Pastikan jadwal sebelum membagi sesi.',
    'Enam pertanyaan terbuka mencakup kebiasaan, kendala dan saran. Formulir persetujuan telah disertakan.',
    'Narasumber sudah memilih jadwal. Lanjutkan persiapan wawancara.',
  ],
} as const
const followUps = {
  Usaha: ['Siapkan adonan', 'Panggang roti', 'Kemas pesanan', 'Kirim ke pelanggan'],
  Organisasi: ['Atur stan', 'Bagikan undangan', 'Pasang petunjuk', 'Buka pendaftaran'],
  Pendidikan: ['Bagi kelompok', 'Kirim undangan', 'Siapkan alat rekam', 'Adakan wawancara'],
}
type Example = keyof typeof scenarios
function sandbox(example: Example) {
  const db = initialData().spaces[0]
  if (example === 'Aurora') return db
  const [project, block, title, reason, body] = scenarios[example]
  db.type = example
  db.projects[0].name = project
  const source = db.tasks.find((t) => t.id === 'api')!
  source.title = block
  source.blocker = reason
  const check = db.tasks.find((t) => t.id === 'plan')!
  check.title = title
  check.description = body
  db.evidence.find((e) => e.taskId === check.id)!.description = body
  affected(db.tasks, 'api').forEach((t, i) => {
    t.title = followUps[example][i] ?? 'Langkah ' + (i + 1)
  })
  return db
}

export function Practice({ close }: { close: () => void }) {
  const app = useApp()
  const [example, choose] = useState<Example>('Aurora')
  const [db, update] = useState(() => sandbox('Aurora'))
  const [name, block, label, explain, , solution] = scenarios[example]
  const [step, show] = useState(0)
  const project = db.projects[0]
  const me = db.users.find((u) => u.id === 'andi')!
  const task = db.tasks.find((t) => t.id === 'plan')!
  const proof = db.evidence.find((e) => e.taskId === task.id)!
  const affectedList = affected(db.tasks, 'api')
  const [initial] = useState(() => stats(db, project).progress)
  const result = stats(db, project)
  const [fixed, resolve] = useState(false)
  const approve = () => {
    const session: Session = {
      ...app,
      db,
      project,
      projects: db.projects,
      me,
      canManage: true,
      tasks: db.tasks,
      save: (fn, event) => {
        update(updateSpace(db, me, fn, event))
        return true
      },
    }
    if (review(session, task, proof)) show(2)
  }
  return (
    <Sheet
      title={'Latihan ' + name}
      onClose={close}
      footer={
        <>
          <button className="btn ghost" onClick={close}>
            {step === 2 ? 'Selesai' : 'Keluar latihan'}
          </button>
          {step === 0 ? (
            <button className="btn primary" onClick={() => show(1)}>
              Tinjau bukti
            </button>
          ) : step === 1 ? (
            <button className="btn primary" onClick={approve}>
              Setujui bukti
            </button>
          ) : (
            <button
              className="btn"
              onClick={() => {
                update(sandbox(example))
                show(0)
                resolve(false)
              }}
            >
              <RotateCcw /> Ulangi
            </button>
          )}
        </>
      }
    >
      <p className="muted">Anda berperan sebagai Andi. Latihan ini terpisah dari ruang kerja Anda.</p>
      {step === 0 && (
        <label className="field">
          Pilih contoh kegiatan
          <select
            value={example}
            onChange={(e) => {
              const value = e.target.value as Example
              choose(value)
              update(sandbox(value))
            }}
          >
            {Object.entries(scenarios).map(([k, v]) => (
              <option key={k} value={k}>
                {v[0]}
              </option>
            ))}
          </select>
        </label>
      )}
      <progress
        style={{ width: '100%', accentColor: 'var(--accent)' }}
        value={step + 1}
        max="3"
        aria-label="Tahap latihan"
      />
      <div aria-live="polite" className="stack">
        {step === 0 ? (
          <>
            <h3>
              <GitFork /> 1. Periksa hambatan
            </h3>
            <p>
              {block} menahan {affectedList.length} tugas. {explain}
            </p>
            <section className="card stack">
              {affectedList.map((t) => (
                <div className="row" key={t.id}>
                  <GitFork size={16} />
                  {t.title}
                </div>
              ))}
            </section>
            <p>Sambil menunggu perbaikan, Anda bisa memeriksa bukti {label} dari Deni.</p>
          </>
        ) : step === 1 ? (
          <>
            <h3>
              <FileText /> 2. Tinjau hasil Deni
            </h3>
            <p>{proof.description}</p>
            {example === 'Aurora' && (
              <a className="btn" href={proof.url} target="_blank" rel="noreferrer">
                Baca dokumen Test Plan
              </a>
            )}
            <p>Jika hasilnya sudah lengkap, setujui bukti untuk memperbarui progres.</p>
          </>
        ) : (
          <>
            <h3>
              <CheckCircle2 /> 3. Periksa perubahan
            </h3>
            <p>
              {label} terverifikasi. Progres naik dari {initial}% menjadi {result.progress}%.
            </p>
            <section className="card stack">
              <strong>
                {result.verified} dari {db.tasks.length} tugas terverifikasi
              </strong>
              <p>Andi {db.events[0].text}.</p>
              {!fixed ? (
                <>
                  <h3>Tuntaskan hambatan</h3>
                  <p>{solution}</p>
                  <button
                    className="btn"
                    onClick={() => {
                      update({
                        ...db,
                        tasks: db.tasks.map((t) =>
                          t.id === 'api' ? { ...t, status: 'Dikerjakan', blocker: undefined } : t,
                        ),
                      })
                      resolve(true)
                    }}
                  >
                    Selesaikan hambatan
                  </button>
                </>
              ) : (
                <p role="status">
                  {block} kembali dikerjakan. Tugas terkait menunggu verifikasi hasilnya.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </Sheet>
  )
}
