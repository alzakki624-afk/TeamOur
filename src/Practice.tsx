import { useState } from 'react'
import { CheckCircle2, FileText, GitFork, RotateCcw } from 'lucide-react'
import { useApp } from './app'
import { Sheet } from './ui'
import { initialData, updateSpace } from './store'
import { review } from './work/workflow'
import { affected, stats } from './insights/engine'
import type { Session } from './model'

export function Practice({ close }: { close: () => void }) {
  const app = useApp()
  const [db, update] = useState(() => initialData().spaces[0])
  const [step, show] = useState(0)
  const project = db.projects[0]
  const me = db.users.find((u) => u.id === 'andi')!
  const task = db.tasks.find((t) => t.id === 'plan')!
  const proof = db.evidence.find((e) => e.taskId === task.id)!
  const affectedList = affected(db.tasks, 'api')
  const result = stats(db, project)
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
      title="Latihan Project Aurora"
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
                update(initialData().spaces[0])
                show(0)
              }}
            >
              <RotateCcw /> Ulangi
            </button>
          )}
        </>
      }
    >
      <p className="muted">Anda berperan sebagai Andi. Latihan ini terpisah dari ruang kerja Anda.</p>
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
              Backend API menahan {affectedList.length} tugas. Format respons autentikasi perlu
              disepakati sebelum tim melanjutkan integrasi.
            </p>
            <section className="card stack">
              {affectedList.map((t) => (
                <div className="row" key={t.id}>
                  <GitFork size={16} />
                  {t.title}
                </div>
              ))}
            </section>
            <p>Sambil menunggu perbaikan, Anda bisa memeriksa bukti Test Plan dari Deni.</p>
          </>
        ) : step === 1 ? (
          <>
            <h3>
              <FileText /> 2. Tinjau hasil Deni
            </h3>
            <p>{proof.description}</p>
            <a className="btn" href={proof.url} target="_blank" rel="noreferrer">
              Baca dokumen Test Plan
            </a>
            <p>Jika skenario uji sudah lengkap, setujui bukti untuk memperbarui progres.</p>
          </>
        ) : (
          <>
            <h3>
              <CheckCircle2 /> 3. Periksa perubahan
            </h3>
            <p>
              Test Plan terverifikasi. Progres naik dari 25% menjadi {result.progress}%. Hambatan Backend
              API masih perlu ditangani.
            </p>
            <section className="card stack">
              <strong>
                {result.verified} dari {db.tasks.length} tugas terverifikasi
              </strong>
              <p>Andi {db.events[0].text}.</p>
            </section>
          </>
        )}
      </div>
    </Sheet>
  )
}
