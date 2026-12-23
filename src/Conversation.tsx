import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, Check, CornerDownLeft, Trash2 } from 'lucide-react'
import { AssistantActions, localAction } from './AssistantActions'
import { useApp } from './app'
import { catalog, counts, requestChat } from './dattio.mjs'
import { api, shared } from './shared'

type Turn = { question: string; answer: string; withCounts: boolean }
type Answer = { text: string; model: string; action?: string }
type Model = { name: string; available: boolean }

function historyFor(turns: Turn[], question: string, withCounts: boolean) {
  const messages: { role: 'user' | 'assistant'; content: string }[] = []
  for (const turn of turns.slice(-4)) {
    if (turn.withCounts !== withCounts) {
      messages.length = 0
      continue
    }
    messages.push({ role: 'user', content: turn.question }, { role: 'assistant', content: turn.answer })
  }
  return [...messages, { role: 'user' as const, content: question }]
}

export function Conversation({ visible }: { visible: boolean }) {
  const { adviceRevision, project, tasks, db } = useApp()
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, write] = useState('')
  const [action, suggest] = useState<string>()
  const [model, choose] = useState('')
  const [checked, include] = useState(false)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const request = useRef<AbortController | null>(null)
  const key = useRef<HTMLInputElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const output = useRef<HTMLDivElement>(null)
  const question = draft.trim()
  const command = localAction(question)
  const available = !shared || !!adviceRevision
  const withCounts = !!(checked && project && !db.archived)
  const stats = counts(tasks)
  function stop() {
    request.current?.abort()
    request.current = null
    wait(false)
  }
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!visible) stop()
  }, [visible])
  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight
  }, [turns])
  function reset() {
    stop()
    setTurns([])
    write('')
    choose('')
    suggest(undefined)
    include(false)
    warn('')
    if (key.current) key.current.value = ''
    editor.current?.focus()
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || action) return
    warn('')
    if (command) {
      suggest(command)
      write('')
      return
    }
    if (!available) return warn('Gunakan perintah lokal seperti “Buka laporan”.')
    if (model && !question) {
      editor.current?.focus()
      return warn('Tulis pertanyaan terlebih dahulu.')
    }
    const token = key.current?.value.trim()
    if (model && !shared && !token) {
      key.current?.focus()
      return warn('Isi kunci pribadi untuk mengirim pertanyaan.')
    }
    if ((token && question.includes(token)) || /\bsk-[a-z\d-]{18,}/i.test(question)) {
      editor.current?.focus()
      return warn('Hapus kunci akses dari pertanyaan sebelum mengirim.')
    }
    const controller = new AbortController()
    const signal = controller.signal
    request.current = controller
    wait(true)
    const transport: typeof fetch = (input, init) =>
      fetch(input, {
        ...init,
        signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal,
      })
    try {
      if (!model) {
        const options = shared
          ? (await api<{ models: Model[] }>('chat-models', { revision: adviceRevision }, signal)).models
          : (await catalog(transport)).models.map((m) => ({ name: m.name, available: !!m.id }))
        if (signal.aborted) return
        const next = options.find((m) => m.available)
        if (!next) return warn('Model yang didukung belum tersedia. Periksa kembali nanti.')
        choose(next.name)
        return
      }
      const messages = historyFor(turns, question, withCounts)
      const result = shared
        ? await api<Answer>(
            'chat',
            {
              revision: adviceRevision,
              messages,
              model,
              projectId: withCounts ? project?.id : undefined,
            },
            signal,
          )
        : await requestChat(messages, {
            name: model,
            token: token!,
            request: transport,
            stats: withCounts ? stats : undefined,
          })
      if (signal.aborted) return
      setTurns((prev) => [...prev.slice(-11), { question, answer: result.text, withCounts }])
      write('')
      suggest(result.action)
    } catch (cause) {
      if (!signal.aborted)
        warn(
          shared && cause instanceof Error && cause.name === 'Error'
            ? cause.message
            : model
              ? 'Jawaban belum diterima. Cek koneksi, model, kunci dan kuota Dattio.'
              : 'Katalog belum dapat dibuka. Periksa koneksi lalu coba lagi.',
        )
    } finally {
      if (request.current === controller) {
        wait(false)
        request.current = null
      }
    }
  }
  return (
    <div className="conversation">
      <div className="row conversation-heading">
        <h3>{model || 'Tanya apa saja'}</h3>
        {(turns.length > 0 || model || draft || action) && (
          <button type="button" className="text-link" onClick={reset}>
            <Trash2 size={15} /> Hapus sesi
          </button>
        )}
      </div>
      {turns.length ? (
        <div
          role="log"
          tabIndex={0}
          aria-label="Percakapan dengan Dattio"
          className="conversation-log"
          ref={output}
        >
          {turns.map(({ question, answer, withCounts }, i) => (
            <div key={i}>
              <p className="conversation-question">
                <span className="sr-only">Anda. </span>
                {question}
              </p>
              {withCounts && <small className="muted">Dengan hitungan tugas</small>}
              <p>
                <span className="sr-only">Dattio. </span>
                {answer}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">Tanya Dattio tentang pekerjaan, penggunaan TeamOur, atau topik lain.</p>
      )}
      {action && (
        <AssistantActions
          action={action}
          clear={() => {
            suggest(undefined)
            requestAnimationFrame(() => editor.current?.focus())
          }}
        />
      )}
      <form hidden={!!action} onSubmit={submit}>
        {!turns.length && (
          <div className="conversation-examples">
            {['Buka laporan', 'Buka profil', 'Buka pencarian'].map((item) => (
              <button
                key={item}
                type="button"
                className="text-link"
                disabled={busy}
                onClick={() => {
                  write(item)
                  warn('')
                  editor.current?.focus()
                }}
              >
                {item}
              </button>
            ))}
          </div>
        )}
        <label className="field">
          Pertanyaan
          <textarea
            ref={editor}
            rows={3}
            maxLength={2000}
            placeholder="Contoh, bagaimana menyiapkan serah terima?"
            value={draft}
            disabled={busy}
            onChange={(e) => {
              write(e.target.value)
              warn('')
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                matchMedia('(pointer:fine)').matches
              ) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
        </label>
        <div hidden={!!command}>
          {model && !shared && (
            <label className="field">
              Kunci Dattio pribadi
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                ref={key}
                disabled={busy}
                placeholder="Hanya selama panel ini terbuka"
              />
            </label>
          )}
          {available && model && project && !db.archived && (
            <div className="conversation-context">
              <label>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={busy}
                  onChange={(e) => include(e.target.checked)}
                />
                Sertakan hitungan tugas
              </label>
              {withCounts && (
                <p className="small muted">
                  {project.name} · {stats.total} tugas, {stats.selesai} selesai, {stats.terhambat}{' '}
                  terhambat, {stats.ditinjau} ditinjau, {stats.revisi} perlu revisi.
                </p>
              )}
            </div>
          )}
        </div>
        <p className="small muted">
          {command
            ? 'Perintah ini diperiksa di perangkat. Anda bisa menolaknya sebelum halaman dibuka.'
            : !available
              ? 'Dattio belum aktif di server. Perintah lokal tetap tersedia.'
              : !model
                ? 'Pemeriksaan hanya membaca katalog. Pertanyaan belum dikirim.'
                : 'Dattio menerima pesan ini dan hingga 4 tanya jawab terakhir dengan izin data yang sama. Pengiriman memakai kuota. Tutup panel untuk menghapus sesi.'}
        </p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {busy ? (
          <div className="row">
            <span role="status">{model ? 'Menunggu jawaban...' : 'Memeriksa model...'}</span>
            <button type="button" className="btn" onClick={stop}>
              Hentikan
            </button>
          </div>
        ) : (
          <button type="submit" className="btn primary" disabled={!available && !command}>
            {command ? (
              <>
                <Check size={17} />
                Tinjau tindakan
              </>
            ) : model ? (
              <>
                <ArrowUp size={17} />
                Kirim pertanyaan
              </>
            ) : (
              <>
                <CornerDownLeft size={17} />
                Periksa model Dattio
              </>
            )}
          </button>
        )}
        {model && error && !busy && (
          <button
            type="button"
            className="text-link"
            onClick={() => {
              choose('')
              warn('')
            }}
          >
            Periksa ulang model
          </button>
        )}
      </form>
    </div>
  )
}
