import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUp,
  History,
  Paperclip,
  SquarePen,
  Square,
  ChartColumn,
  FileText,
  Check,
  Copy,
  RotateCcw,
  X,
  ListChecks,
  ChevronLeft,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react'
import { BookOpen, ScanLine, ArrowRight } from 'lucide-react'
import { KnowledgePanel, type Focus } from './knowledge/KnowledgePanel'
import { knowledgeAnswer, type KnowledgeAction } from './knowledge/answer'
import { AssistantActions, localAction } from './AssistantActions'
import { ChatHistoryPanel } from './ChatHistoryPanel'
import {
  listChats,
  saveChat,
  deleteChat,
  clearChats,
  upsertChat,
  type ChatThread,
  type ChatTurn,
} from './chatHistory'
import { readChatFile, CHAT_ACCEPT, MAX_CHAT_FILES, formatFileSize, type ChatFile } from './chatFiles'
import { scopedAnswer } from './knowledge/library'
import { useLocalQuestions } from './chat/useLocalQuestions'
import { ContextPanel, FilePreview } from './chat/ContextPanel'
import { parsePriority } from './chat/priorities'
import { useApp } from './app'
import { api, shared } from './shared'
import { counts, type ChatMessage } from './dattio.mjs'
import { uid } from './model'
import { chatRequest } from './chatRequest'

function messagesFor(turns: ChatTurn[], question: string, projectId?: string) {
  const messages: ChatMessage[] = []
  for (const t of turns.slice(-4)) {
    if (t.projectId !== projectId) {
      messages.length = 0
      continue
    }
    if (t.model === 'TeamOur') {
      messages.length = 0
      continue
    }
    messages.push({ role: 'user', content: t.question }, { role: 'assistant', content: t.answer })
  }
  messages.push({ role: 'user', content: question })
  return messages
}

function Reply({ text }: { text: string }) {
  return (
    <div className="chat-reply">
      {text.split(/\x60\x60\x60/).map((block, i) =>
        i % 2 ? (
          <pre key={i} tabIndex={0}>
            <code>{block.replace(/^[\w+-]*\n/, '').trimEnd()}</code>
          </pre>
        ) : (
          <span key={i}>
            {block
              .split(/(\*\*[^\n*]+\*\*|\x60[^\n\x60]+\x60)/g)
              .map((s, j) =>
                s.startsWith('**') && s.endsWith('**') ? (
                  <strong key={j}>{s.slice(2, -2)}</strong>
                ) : s.startsWith('\x60') && s.endsWith('\x60') ? (
                  <code key={j}>{s.slice(1, -1)}</code>
                ) : (
                  s
                ),
              )}
          </span>
        ),
      )}
    </div>
  )
}

export function Conversation({
  scope,
  renderProject,
}: {
  scope: string
  renderProject: (ask: () => void, localOnly: boolean) => ReactNode
}) {
  const session = useApp()
  const { db, project, tasks, adviceRevision, projects } = session
  const [page, view] = useState<'chat' | 'history' | 'project' | 'knowledge'>('chat')
  const [focusArea, locate] = useState<Focus>({ type: 'learn', tab: 'analysis', scope: project?.id })
  const [planDraft, setPlanDraft] = useState(false)
  const localQuestions = useLocalQuestions()
  const retentionKey = 'teamour.chat.keep.' + scope
  const [retention, retain] = useState(() => {
    try {
      return Number(localStorage.getItem(retentionKey)) || 0
    } catch {
      return 0
    }
  })
  const [ephemeral, sessionOnly] = useState(false)
  const [scratch, hold] = useState<ChatThread>()
  const [pinned, sendPin] = useState('')
  const [now, tick] = useState(Date.now())
  const cutoff = (days = retention) => (days ? Date.now() - days * 86400000 : 0)
  const privacyKey = 'teamour.chat.local.' + scope
  const [localOnly, limitToDevice] = useState(() => {
    try {
      return localStorage.getItem(privacyKey) === '1'
    } catch {
      return true
    }
  })
  function learn(tab: Focus['tab'] = 'analysis', scope?: string) {
    warn('')
    locate({ type: 'learn', tab, scope })
    view('knowledge')
  }
  const [threads, list] = useState<ChatThread[]>([]),
    [id, select] = useState('')
  const [ready, loaded] = useState(false),
    [temporary, volatile] = useState(false)
  const [draft, write] = useState(''),
    [notice, warn] = useState(''),
    [copied, copy] = useState(-1)
  const [files, attach] = useState<ChatFile[]>([]),
    [reading, read] = useState(false)
  const [pending, wait] = useState(''),
    [action, suggest] = useState<string | KnowledgeAction>()
  const [checked, include] = useState(false),
    [drag, dragging] = useState(false)
  const editor = useRef<HTMLTextAreaElement>(null),
    fileInput = useRef<HTMLInputElement>(null)
  const output = useRef<HTMLDivElement>(null),
    request = useRef<AbortController | null>(null)
  const visible = new Set(projects.map((p) => p.id))
  const available = threads.filter(
    (t) =>
      (!retention || t.updatedAt >= now - retention * 86400000) &&
      t.turns.every(
        (turn) =>
          (!turn.context || turn.context === localQuestions.key) &&
          (!turn.projectId || visible.has(turn.projectId)) &&
          (!turn.sources || turn.sources.every((key) => visible.has(key))),
      ),
  )
  const thread = ephemeral ? scratch : available.find((t) => t.id === id),
    turns = thread?.turns ?? []
  const stats = counts(tasks)
  const question = draft.trim() || (files.length ? 'Jelaskan isi lampiran ini.' : '')
  const command = !planDraft && !files.length && (localAction(question) || parsePriority(question))
  const withCounts = !!(!localOnly && checked && project && !db.archived)
  const busy = !!pending || reading
  const pinKey = JSON.stringify([localQuestions.key, withCounts ? project?.id : ''])
  const activePin = !localOnly && thread?.pin?.key === pinKey ? thread.pin.text : ''
  const pinApproval = activePin ? JSON.stringify([thread?.id, pinKey, activePin]) : ''
  useEffect(() => {
    sendPin('')
    include(false)
    suggest(undefined)
    request.current?.abort()
  }, [localQuestions.key, localOnly])
  useEffect(() => {
    localQuestions.clear()
  }, [id, page])
  function updateRetention(days: number) {
    try {
      localStorage.setItem(retentionKey, String(days))
    } catch {
      warn('Batas umur belum tersimpan.')
      view('chat')
      return
    }
    applyRetention(days)
  }
  function applyRetention(days: number) {
    retain(days)
    const threshold = cutoff(days)
    tick(Date.now())
    if (days) {
      list((prev) => prev.filter((t) => t.updatedAt >= threshold))
      void listChats(scope, threshold).catch(() => volatile(true))
    }
  }
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === retentionKey) applyRetention(Number(e.newValue) || 0)
    }
    window.addEventListener('storage', sync)
    const timer = setInterval(() => tick(Date.now()), 30000)
    return () => {
      window.removeEventListener('storage', sync)
      clearInterval(timer)
    }
  }, [scope])

  function privacy(next: boolean) {
    limitToDevice(next)
    include(false)
    warn('')
    try {
      localStorage.setItem(privacyKey, next ? '1' : '0')
    } catch {
      warn('Pilihan hanya berlaku selama panel ini terbuka.')
    }
  }
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === privacyKey && e.newValue === '1') {
        request.current?.abort()
        limitToDevice(true)
        include(false)
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [privacyKey])
  const focus = () => requestAnimationFrame(() => editor.current?.focus({ preventScroll: true }))
  function stop() {
    request.current?.abort()
    request.current = null
    wait('')
  }
  useEffect(() => {
    let ignore = false
    listChats(scope, cutoff())
      .then((rows) => {
        if (!ignore) {
          list(rows)
          select(rows[0]?.id ?? '')
        }
      })
      .catch(() => volatile(true))
      .finally(() => {
        if (!ignore) loaded(true)
      })
    return () => {
      ignore = true
      request.current?.abort()
    }
  }, [scope])
  useEffect(() => {
    if (page !== 'chat' || !output.current) return
    const el = output.current
    const last = Array.from(el.querySelectorAll<HTMLElement>('.chat-turn')).at(-1)
    el.scrollTop = el.scrollHeight
    if (!pending && last && last.getBoundingClientRect().top < el.getBoundingClientRect().top - 10) {
      el.scrollTop += last.getBoundingClientRect().top - el.getBoundingClientRect().top - 10
    }
  }, [page, id, pending, turns.length, action, ready, localQuestions.active])
  useLayoutEffect(() => {
    const el = editor.current
    if (!el) return
    const resize = () => {
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 'px'
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [draft, page, action, ready, pending])
  function persist(t: ChatThread) {
    list((prev) => upsertChat(prev, t))
    void saveChat(scope, t).catch(() => volatile(true))
  }
  function switchTo(next = '', privateChat = false) {
    if (draft || files.length) {
      view('chat')
      focus()
      warn('Draf tetap di sini. Kirim atau kosongkan draf dan lampiran sebelum beralih.')
      return
    }
    sessionOnly(privateChat)
    hold(undefined)
    sendPin('')
    localQuestions.clear()
    setPlanDraft(false)
    stop()
    select(next)
    view('chat')
    warn('')
    write('')
    attach([])
    include(false)
    copy(-1)
    suggest(undefined)
    focus()
  }
  async function remove(key?: string) {
    try {
      if (key) await deleteChat(scope, key)
      else await clearChats(scope)
      list((rows) => (key ? rows.filter((t) => t.id !== key) : []))
      if (!key || key === id) {
        select('')
        suggest(undefined)
        include(false)
        view('chat')
        focus()
      }
    } catch {
      warn('Riwayat belum terhapus. Coba lagi.')
    }
  }
  async function pick(incoming: File[]) {
    if (busy || !incoming.length) return
    if (localOnly)
      return warn(
        'Mode lokal tidak membaca lampiran. Matikan Lokal jika ingin mengirim berkas ke Dattio.',
      )
    suggest(undefined)
    warn('')
    if (files.length + incoming.length > MAX_CHAT_FILES)
      return warn('Pilih hingga tiga lampiran per pesan.')
    read(true)
    try {
      const next: ChatFile[] = []
      for (const file of incoming) next.push(await readChatFile(file))
      attach((prev) => [...prev, ...next])
      focus()
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Berkas belum dapat dibaca.')
    } finally {
      read(false)
    }
  }
  async function send(
    message = question,
    useStats = withCounts,
    attachments = files,
    retry = false,
    external = false,
    selectedProject?: string,
  ) {
    if (request.current || busy || !ready || !message) return
    warn('')
    copy(-1)
    if (
      /\bsk-[a-z\d_-]{18,}/i.test(message) ||
      attachments.some((f) => f.kind === 'text' && /\bsk-[a-z\d_-]{18,}/i.test(f.text))
    )
      return warn('Hapus kunci akses dari pesan atau berkas sebelum mengirim.')
    localQuestions.clear()
    const dest = !external && !planDraft && !attachments.length && localAction(message)
    if (dest) {
      suggest(dest)
      write('')
      return
    }
    suggest(undefined)
    let chosen = selectedProject
    if (!external && !attachments.length && !retry && !planDraft && !selectedProject) {
      const decision = localQuestions.ask(message)
      if (decision === true) {
        write('')
        return
      }
      if (typeof decision === 'string') chosen = decision
    }
    localQuestions.clear()
    const stillFresh = ephemeral || !thread || thread.updatedAt >= cutoff()
    const history = !stillFresh ? [] : retry ? turns.slice(0, -1) : turns
    const local =
      !external && !attachments.length && !retry && !planDraft
        ? chosen
          ? scopedAnswer(message, session, chosen)
          : knowledgeAnswer(message, session)
        : undefined
    if (!local && localOnly)
      return warn(
        'Mode lokal tidak dapat menjawab pesan ini. Coba Panduan atau matikan Lokal untuk mengirim ke Dattio.',
      )
    const projectId = useStats && !local ? project?.id : undefined
    const pinIncluded = !!(
      activePin &&
      pinApproval === pinned &&
      stillFresh &&
      !external &&
      !retry &&
      !local
    )
    const payload = pinIncluded
      ? 'Ringkasan yang disetujui pengguna\n' + activePin + '\n\nPesan baru\n' + message
      : message
    if (payload.length > 6000)
      return warn('Ringkasan dan pesan melebihi 6.000 karakter. Persingkat atau lepas ringkasan.')
    const messages = messagesFor(external ? [] : history, payload, projectId)
    const controller = new AbortController()
    const signal = controller.signal
    request.current = controller
    wait(message)
    try {
      const result = local
        ? { ...local, model: 'TeamOur' }
        : shared
          ? await api<{ text: string; model: string; action?: string }>(
              'chat',
              { messages, attachments, projectId, revision: adviceRevision },
              signal,
            )
          : await chatRequest({ messages, attachments, stats: useStats ? stats : undefined }, signal)
      if (signal.aborted) return
      const turn: ChatTurn = {
        question: message,
        answer: result.text,
        model: result.model,
        context: pinIncluded ? localQuestions.key : undefined,
        sources: local?.sources,
        recorded: local ? Date.now() : undefined,
        withCounts: !!projectId,
        projectId,
        attachments: attachments.map((f) => f.name),
      }
      const next = {
        id: (stillFresh && thread?.id) || uid(),
        pin: stillFresh ? thread?.pin : undefined,
        title: (stillFresh && thread?.title) || message.replace(/\s+/g, ' ').slice(0, 60),
        turns: [...history, turn].slice(-100),
        updatedAt: Date.now(),
      }
      if (ephemeral) hold(next)
      else persist(next)
      sendPin('')
      select(next.id)
      write('')
      attach([])
      setPlanDraft(false)
      suggest(result.action)
    } catch (e) {
      if (!signal.aborted)
        warn(
          e instanceof Error && e.name === 'Error'
            ? e.message
            : 'Koneksi terputus. Pesan Anda masih di sini.',
        )
    } finally {
      if (request.current === controller) {
        request.current = null
        wait('')
        focus()
      }
    }
  }
  async function copyAnswer(t: ChatTurn, index: number) {
    try {
      await navigator.clipboard.writeText(t.answer)
      copy(index)
    } catch {
      warn('Pilih teks jawaban untuk menyalinnya secara manual.')
    }
  }
  const canSend = ready && !busy && !!question
  const blocked = !!draft || !!files.length
  function prepare(message: string) {
    if (blocked) {
      view('chat')
      warn('Selesaikan draf atau lepas lampiran sebelum membuat rencana.')
      focus()
      return
    }
    switchTo()
    setPlanDraft(true)
    write(message)
  }
  return (
    <div
      className="assistant conversation"
      onDragOver={(e) => {
        if (page === 'chat' && !busy && e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          dragging(true)
        }
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          dragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        dragging(false)
        if (page === 'chat') void pick(Array.from(e.dataTransfer.files))
      }}
    >
      <div className="chat-toolbar">
        {page !== 'chat' ? (
          <button
            className="text-link"
            onClick={() => {
              view('chat')
              focus()
            }}
          >
            <ChevronLeft size={17} />
            Kembali
          </button>
        ) : (
          <>
            <button className="text-link" disabled={!ready || busy} onClick={() => view('history')}>
              <History size={17} />
              Riwayat
            </button>
            <button className="text-link" disabled={!ready || busy} onClick={() => view('project')}>
              <ListChecks size={17} />
              Proyek
            </button>
            <button
              className="text-link chat-knowledge"
              aria-label="Smart Knowledge"
              title="Smart Knowledge"
              disabled={!ready || busy}
              onClick={() => learn('analysis', project?.id)}
            >
              <BookOpen size={17} />
              <span>Smart Knowledge</span>
            </button>
          </>
        )}
        <button
          className="icon-btn"
          title="Obrolan baru"
          aria-label="Obrolan baru"
          disabled={!ready || busy}
          onClick={() => switchTo()}
        >
          <SquarePen />
        </button>
      </div>
      {ephemeral && (
        <p className="small muted sk-temporary" role="status">
          Obrolan sementara · Hilang saat beralih atau menutup panel.
        </p>
      )}
      {temporary && (
        <p role="status" className="small muted">
          Penyimpanan tidak tersedia. Riwayat baru hanya ada selama panel terbuka.
        </p>
      )}
      {page === 'history' ? (
        <ChatHistoryPanel
          {...{
            threads: available,
            current: id,
            select: switchTo,
            rename: persist,
            remove,
            retention,
            setRetention: updateRetention,
            startPrivate: () => switchTo('', true),
          }}
        >
          {thread && !ephemeral && (
            <ContextPanel key={thread.id + pinKey} thread={thread} access={pinKey} persist={persist} />
          )}
        </ChatHistoryPanel>
      ) : page === 'knowledge' ? (
        <KnowledgePanel initial={focusArea} prepare={localOnly ? undefined : prepare} />
      ) : page === 'project' ? (
        renderProject(() => {
          if (localOnly) return learn('analysis', project?.id)
          const msg = 'Berdasarkan statistik ini, apa yang perlu saya prioritaskan hari ini?'
          view('chat')
          if (blocked) {
            warn('Kirim atau kosongkan draf sebelum meminta saran.')
            return
          }
          include(true)
          write(msg)
          void send(msg, true, [], false, true)
        }, localOnly)
      ) : (
        <>
          <div className="conversation-log" tabIndex={0} role="log" aria-label="Percakapan" ref={output}>
            {!turns.length && !pending && !action && !localQuestions.active && (
              <div className="chat-welcome">
                <span className="chat-mark">
                  <MessageCircle size={29} />
                </span>
                <h3>Apa yang bisa saya bantu?</h3>
                <p>
                  {localOnly
                    ? 'Tanya kondisi proyek atau cari cara menggunakan TeamOur.'
                    : 'Tanya tentang pekerjaan, kirim dokumen, atau tempel tangkapan layar.'}
                </p>
                <button
                  className="sk-entry"
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => learn('analysis', project?.id)}
                >
                  <ScanLine size={22} />
                  <span>
                    <strong>Smart Knowledge</strong>
                    <small>Periksa proyek dan temukan solusinya</small>
                  </span>
                  <ArrowRight size={17} />
                </button>
                <div className="conversation-examples">
                  {['Cek semua proyek', 'Cek beban tim', 'Panduan fitur'].map((label) => (
                    <button
                      type="button"
                      key={label}
                      className="text-link"
                      onClick={() => {
                        if (blocked) {
                          warn('Selesaikan draf atau lepas lampiran terlebih dahulu.')
                          return
                        }
                        if (label === 'Panduan fitur') learn('guides')
                        else {
                          write(label)
                          focus()
                        }
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((t, i) => (
              <div className="chat-turn" key={i}>
                <p className="conversation-question">
                  <span className="sr-only">Anda. </span>
                  {t.question}
                  {t.attachments?.map((s, j) => (
                    <small key={j}>
                      <Paperclip size={12} /> {s}
                    </small>
                  ))}
                </p>
                <Reply text={t.answer} />
                <div className="answer-actions">
                  <small>
                    {t.model === 'TeamOur' ? 'Smart Knowledge' : t.model}
                    {t.recorded
                      ? ' · ' +
                        new Date(t.recorded).toLocaleString('id-ID', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })
                      : ''}
                    {t.withCounts ? ' · Statistik proyek' : ''}
                  </small>
                  <button
                    className="icon-btn"
                    title="Salin jawaban"
                    aria-label={copied === i ? 'Tersalin' : 'Salin jawaban'}
                    onClick={() => copyAnswer(t, i)}
                  >
                    {copied === i ? <Check /> : <Copy />}
                  </button>
                  {i === turns.length - 1 &&
                    !busy &&
                    !action &&
                    !blocked &&
                    !localOnly &&
                    t.model !== 'TeamOur' &&
                    !t.attachments?.length &&
                    t.projectId === (withCounts ? project?.id : undefined) && (
                      <button
                        className="icon-btn"
                        aria-label="Jawab ulang"
                        title="Jawab ulang"
                        onClick={() => send(t.question, t.withCounts, [], true)}
                      >
                        <RotateCcw />
                      </button>
                    )}
                </div>
              </div>
            ))}
            {pending && (
              <div className="chat-turn">
                <p className="conversation-question">{pending}</p>
                <span role="status" className="chat-thinking">
                  Menyiapkan jawaban...
                </span>
              </div>
            )}
            {localQuestions.render(
              (line, projectId) => void send(line, false, [], false, false, projectId),
            )}
            {action && typeof action !== 'string' && action.type === 'learn' ? (
              <button className="btn" onClick={() => learn(action.tab, action.scope)}>
                Buka Smart Knowledge
              </button>
            ) : (
              action && (
                <AssistantActions
                  action={action}
                  clear={() => {
                    suggest(undefined)
                    focus()
                  }}
                />
              )
            )}
          </div>
          {drag && <div className="chat-drop">Lepas untuk melampirkan</div>}
          <form
            className="chat-editor"
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            {reading && <small role="status">Membaca lampiran...</small>}
            {!!files.length && (
              <div className="chat-files">
                {files.map((file, i) => (
                  <div key={i}>
                    {file.kind === 'image' ? (
                      <img src={file.dataUrl} alt={file.name} />
                    ) : (
                      <FileText size={18} />
                    )}
                    <span>
                      {file.name}
                      <small>{formatFileSize(file.size)}</small>
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      className="icon-btn"
                      aria-label={'Lepas ' + file.name}
                      onClick={() => attach(files.filter((_, j) => i !== j))}
                    >
                      <X />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {!!files.length && (
              <FilePreview
                files={files}
                busy={busy}
                ocr={() => {
                  const text =
                    'Baca teks pada gambar. Tandai bagian yang tidak terbaca tanpa menebak.\n' + draft
                  if (text.length > 6000) return warn('Persingkat pesan sebelum menambahkan permintaan.')
                  write(text)
                  focus()
                }}
              />
            )}
            {activePin && (
              <label className="chat-pin">
                <input
                  type="checkbox"
                  checked={pinApproval === pinned}
                  onChange={(e) => sendPin(e.target.checked ? pinApproval : '')}
                />{' '}
                Sertakan ringkasan sekali
              </label>
            )}
            {withCounts && (
              <small className="chat-stats">
                {project?.name} · {stats.total} tugas, {stats.selesai} selesai, {stats.terhambat}{' '}
                terhambat
              </small>
            )}
            <textarea
              rows={1}
              ref={editor}
              data-initial-focus
              aria-label="Pesan"
              maxLength={6000}
              placeholder={pending ? 'Menunggu jawaban...' : 'Tulis pesan...'}
              value={pending ? '' : draft}
              readOnly={!!pending}
              onChange={(e) => {
                suggest(undefined)
                localQuestions.clear()
                write(e.target.value)
                if (!e.target.value) setPlanDraft(false)
                warn('')
              }}
              onPaste={(e) => {
                const incoming = Array.from(e.clipboardData.files)
                if (incoming.length) {
                  e.preventDefault()
                  void pick(incoming)
                }
              }}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  matchMedia('(pointer:fine)').matches
                ) {
                  e.preventDefault()
                  void send()
                }
              }}
            />
            <div className="chat-compose-actions">
              <input
                ref={fileInput}
                hidden
                type="file"
                accept={CHAT_ACCEPT}
                multiple
                onChange={(e) => {
                  void pick(Array.from(e.target.files || []))
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label="Lampirkan berkas"
                title="Lampirkan foto, PDF, DOCX atau teks. Maksimal 8 MB per berkas."
                disabled={localOnly || busy || files.length >= MAX_CHAT_FILES}
                onClick={() => fileInput.current?.click()}
              >
                <Paperclip />
              </button>
              <button
                type="button"
                className="text-link chat-local"
                aria-label="Hanya lokal"
                aria-pressed={localOnly}
                disabled={busy}
                title={
                  localOnly
                    ? 'Lokal aktif. Matikan agar bisa bertanya ke Dattio.'
                    : 'Aktifkan untuk menahan pesan di perangkat ini.'
                }
                onClick={() => privacy(!localOnly)}
              >
                <ShieldCheck size={17} /> Lokal
              </button>
              {project && !db.archived && (
                <button
                  type="button"
                  className="text-link"
                  disabled={localOnly || busy}
                  aria-label="Statistik proyek"
                  title="Sertakan jumlah tugas per status"
                  aria-pressed={withCounts}
                  onClick={() => include(!checked)}
                >
                  <ChartColumn size={17} />
                  <span>Statistik</span>
                  {withCounts && <Check size={14} />}
                </button>
              )}
              {draft.length >= 5400 && <small aria-label="Sisa karakter">{6000 - draft.length}</small>}
              {pending ? (
                <button
                  type="button"
                  className="icon-btn chat-send"
                  aria-label="Hentikan"
                  onClick={stop}
                >
                  <Square size={14} fill="currentColor" />
                </button>
              ) : (
                <button
                  className="icon-btn chat-send"
                  type="submit"
                  disabled={!canSend}
                  title={command ? 'Tinjau tindakan' : 'Kirim pesan'}
                  aria-label={command ? 'Tinjau tindakan' : 'Kirim pesan'}
                >
                  <ArrowUp />
                </button>
              )}
            </div>
          </form>
          <p className="chat-privacy">
            {localOnly
              ? 'Hanya di perangkat. Pesan tidak dikirim ke Dattio.'
              : planDraft
                ? 'Draf rencana · Dattio menerima isi pesan saat dikirim.'
                : command
                  ? 'Anda akan diminta menyetujui tindakan ini.'
                  : files.length
                    ? 'Dattio menerima pesan dan lampiran saat dikirim.'
                    : 'Pesan di luar cakupan lokal dikirim ke Dattio.'}
          </p>
        </>
      )}
      {notice && (
        <div className="chat-notice" role="alert">
          {notice}
          <button className="icon-btn" onClick={() => warn('')} aria-label="Tutup pesan">
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
