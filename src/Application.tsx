import { startPage } from './display/StartPreference'
import { canSeeRequestEvent, suggestedHours } from './community/requests'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CircleCheck, CircleAlert, X } from 'lucide-react'
import { AppContext, DisplayContext, useDisplay } from './app'
import { uid, canManageProject, type Session, type Page, type Space } from './model'
import {
  initialData,
  readData,
  read,
  remember,
  visibleProjects,
  updateSpace,
  dataKey,
  type Data,
} from './store'
import { Splash } from './access/Welcome'
import { lastSpaceKey, leaveAccount, localAccount, watchAccountSession } from './access/localAccounts'
import { Shell } from './Shell'
import { Sheet } from './ui'
import { ModePicker } from './community'
import { Recovery } from './BackupTools'
import { syncRisks } from './insights/engine'
import { isManifest, parts, validateSpace } from './validation'
import { writeSnapshot } from './segments'
import { afterSave, type SharedSession } from './shared'
import { markNotices } from './community/inbox'
import { ReadingPreferences } from './display/ReadingPreferences'
import { appearanceScope, updateMode, useAppearanceMode } from './display/adaptive'

const LocalAccess = lazy(() => import('./access/LocalAccess').then((m) => ({ default: m.LocalAccess })))
const query = matchMedia('(prefers-color-scheme: dark)')
const getRoute = () => location.hash.slice(1).replace(/^\//, '')
const details = ['project', 'board', 'timeline', 'members']

function useTheme(scope: string, remote?: SharedSession) {
  const mode = useAppearanceMode(scope, remote?.appearance)
  const [dark, setDark] = useState(query.matches)
  const theme: Session['theme'] = mode === 'system' ? (dark ? 'tinted' : 'clear') : mode
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  useEffect(() => {
    const sync = () => setDark(query.matches)
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])
  return { mode, theme }
}

function ThemeSheet({ close }: { close: () => void }) {
  const { setMode } = useDisplay()
  return (
    <Sheet
      title="Tampilan adaptif"
      onClose={close}
      footer={
        <button type="button" className="btn primary" onClick={close}>
          Selesai
        </button>
      }
    >
      <ModePicker />
      <ReadingPreferences onResetMode={() => setMode('system')} />
    </Sheet>
  )
}

// A signed-out tab can set its appearance but has no workspace context.
function Access({ splash }: { splash: boolean }) {
  const { mode, theme } = useTheme('')
  const [register, showRegistration] = useState(getRoute() === 'daftar')
  const [settings, showSettings] = useState(false)
  const [temporary, warn] = useState(false)
  useLayoutEffect(() => {
    function sync() {
      const path = getRoute()
      if (path.startsWith('app/')) remember('teamour.destination', path, true)
      if (path !== 'daftar' && path !== 'login') history.replaceState(null, '', '#/login')
      showRegistration(path === 'daftar')
    }
    sync()
    addEventListener('popstate', sync)
    return () => removeEventListener('popstate', sync)
  }, [])
  function navigate(path: string) {
    const target = path === 'daftar' ? 'daftar' : 'login'
    if (getRoute() !== target) history.pushState(null, '', '#/' + target)
    showRegistration(target === 'daftar')
  }
  return (
    <DisplayContext.Provider
      value={{
        mode,
        theme,
        setMode: (value) => warn(!updateMode(value)),
        open: (type) => {
          if (type === 'theme') showSettings(true)
        },
      }}
    >
      {splash ? (
        <Splash />
      ) : (
        <Suspense fallback={<Splash />}>
          <LocalAccess key={String(register)} register={register} navigate={navigate} />
        </Suspense>
      )}
      {settings && <ThemeSheet close={() => showSettings(false)} />}
      {temporary && (
        <p role="alert" className="storage-warning">
          Tema hanya berlaku sampai halaman dimuat ulang.
        </p>
      )}
    </DisplayContext.Provider>
  )
}

export function Application({ remote }: { remote?: SharedSession }) {
  const [splash, setSplash] = useState(() => !read('teamour.ready', true))
  useLayoutEffect(() => {
    if (history.state?.panel || history.state?.localSheet) history.replaceState(null, '', location.href)
  }, [])
  useEffect(() => {
    if (!splash) return
    let mounted = true
    const asset = new Image()
    asset.src = './mark.svg'
    const ready = () => {
      if (!mounted) return
      mounted = false
      clearTimeout(timeout)
      remember('teamour.ready', '1', true)
      setSplash(false)
    }
    Promise.allSettled([asset.decode(), document.fonts.ready]).then(() => requestAnimationFrame(ready))
    const timeout = window.setTimeout(ready, 1200)
    return () => {
      mounted = false
      clearTimeout(timeout)
    }
  }, [splash])
  if (!remote && !localAccount) return <Access splash={splash} />
  return <AccountWorkspace remote={remote} splash={splash} />
}

function AccountWorkspace({ remote, splash }: { remote?: SharedSession; splash: boolean }) {
  useEffect(() => {
    if (!remote) return watchAccountSession()
  }, [remote])
  const [local, setData] = useState(() => remote?.data ?? readData())
  const data = remote?.data ?? local
  if (!data.spaces.length) {
    return (
      <main className="splash">
        <button className="btn primary" onClick={() => (remote ? remote.logout() : leaveAccount())}>
          Sesi berakhir. Masuk kembali
        </button>
      </main>
    )
  }
  return <Workspace remote={remote} splash={splash} data={data} setData={setData} />
}

function Workspace({
  remote,
  splash,
  data,
  setData,
}: {
  remote?: SharedSession
  splash: boolean
  data: Data
  setData: (data: Data) => void
}) {
  const [userId, setUser] = useState(() => remote?.userId ?? read('teamour.user', true))
  const [spaceId, setSpace] = useState(() => read('teamour.space', true))
  const [selection, setSelected] = useState<{ key: string; value: string }>()
  const [route, setRoute] = useState(getRoute)
  const [, setMinute] = useState(0)
  const [sheet, setSheet] = useState<Session['sheet']>(null)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const timer = useRef(0)
  const linkedSpace = route.startsWith('app/board/')
    ? new URLSearchParams(route.split('?')[1]).get('space')
    : null
  const db =
    data.spaces.find((s) => s.id === linkedSpace && s.users.some((u) => u.id === userId)) ??
    data.spaces.find((s) => s.id === spaceId && s.users.some((u) => u.id === userId)) ??
    data.spaces.find((s) => s.users.some((u) => u.id === userId)) ??
    data.spaces[0]
  const user = db.users.find((u) => u.id === userId && !u.pending)
  const me = user ?? db.users[0]
  const scope = user ? appearanceScope(db.id, user.id, !!remote) : ''
  const { mode, theme } = useTheme(scope, remote)
  const selectionKey = ['teamour.project', db.id, me.id].join('.')
  const selected = selection?.key === selectionKey ? selection.value : read(selectionKey, true)
  function select(id: string) {
    remember(selectionKey, id, true)
    setSelected({ key: selectionKey, value: id })
  }
  const [, key, param = ''] = route
    .split('?')[0]
    .replace(/^app\/settings\/profile$/, 'app/profile')
    .split('/')
  const page = (route.startsWith('app/') ? key || 'dashboard' : 'missing') as Page
  const projects = visibleProjects(db, me)
  const reportById = page === 'reports' && param && !['review', 'plan'].includes(param)
  const targetProject =
    details.includes(page) || reportById
      ? param
      : page === 'risks'
        ? db.risks[param.replace(/^plan_/, '')]?.projectId
        : (page === 'evidence' || page === 'intelligence') && param
          ? (db.tasks.find((t) => t.id === param.split('~')[0])?.projectId ??
            (page === 'evidence'
              ? new URLSearchParams(route.split('?')[1]).get('project') || undefined
              : undefined))
          : undefined
  const project =
    targetProject &&
    (details.includes(page) || reportById || projects.some((p) => p.id === targetProject))
      ? projects.find((p) => p.id === targetProject)
      : (projects.find((p) => p.id === selected && p.status !== 'Diarsipkan') ??
        projects.find((p) => p.status !== 'Diarsipkan'))
  const close = () => {
    setSheet(null)
    if (history.state?.panel) history.back()
  }
  const open = useCallback<Session['open']>((type, id) => {
    const panel = history.state?.panel
    const owner = type === 'notifications' ? read('teamour.searchOwner', true) : undefined
    const entry = { panel: type, id, owner }
    if (!panel || (type === 'task' && ['search', 'notifications'].includes(panel)))
      history.pushState(entry, '', location.href)
    else history.replaceState(entry, '', location.href)
    setSheet({ type, id })
  }, [])
  const navigate = (path: string, replace = false) => {
    setSheet(null)
    const state = { from: replace ? history.state?.from : getRoute() }
    if (
      !replace &&
      ((history.state?.panel === 'search' && history.state.returnSearch) ||
        history.state?.panel === 'notifications')
    )
      history.pushState(state, '', '#/' + path)
    else if (replace || history.state?.panel || history.state?.localSheet)
      history.replaceState(state, '', '#/' + path)
    else if (getRoute() !== path) history.pushState(state, '', '#/' + path)
    setRoute(path)
  }
  const selectProject = (id: string) => {
    if (history.state?.returnSearch) {
      select(id)
      return
    }
    if (
      page === 'reports' &&
      (reportById || projects.some((p) => p.id === id && p.status === 'Diarsipkan'))
    ) {
      navigate('app/reports/' + id, true)
    } else if (['evidence', 'risks', 'intelligence', 'reports'].includes(page) && param)
      navigate('app/' + page, true)
    select(id)
  }
  const go: Session['go'] = (next, id, replace = false) => {
    if (next === 'notifications') return open('notifications', id)
    if (next === 'settings' && page === 'settings' && param === (id ?? ''))
      window.dispatchEvent(new Event('teamour-settings-jump'))
    if (details.includes(next) && id && !id.includes('/')) select(id.split('?')[0])
    if (next === 'evidence' && id) {
      const task = db.tasks.find((t) => t.id === id.split('~')[0])
      if (task && projects.some((p) => p.id === task.projectId)) select(task.projectId)
    }
    navigate('app/' + next + (id ? '/' + id : ''), replace)
  }
  const signIn = (id: string, ws: string) => {
    if (remote || !user) return
    const next = data.spaces.find((s) => s.id === ws)?.users.find((u) => u.id === id)
    if (!next || next.pending) return
    remember('teamour.user', id, true)
    remember(lastSpaceKey, ws)
    remember('teamour.space', ws, true)
    dismiss()
    setUser(id)
    setSpace(ws)
    navigate('app/' + startPage(ws, id, next.role), true)
  }
  const logout = () => (remote ? remote.logout() : leaveAccount())
  const readTime = (text: string) =>
    Math.min(14000, Math.max(3500, 1700 + text.split(/\s+/).length * 440))
  function dismiss() {
    clearTimeout(timer.current)
    setNotice(null)
    document.dispatchEvent(new CustomEvent('teamour-notice', { detail: '' }))
  }
  const toast: Session['toast'] = (text, error = false) => {
    clearTimeout(timer.current)
    setNotice({ text, error })
    document.dispatchEvent(new CustomEvent('teamour-notice', { detail: text }))
    if (!error) timer.current = window.setTimeout(dismiss, readTime(text))
  }
  useEffect(() => {
    const pop = () => {
      if (!window.dispatchEvent(new Event('teamour-before-back', { cancelable: true }))) return
      setRoute(getRoute())
      if (
        history.state?.panel === 'notifications' &&
        history.state.owner === read('teamour.searchOwner', true)
      ) {
        if (history.state.notificationReminder)
          history.replaceState({ ...history.state, notificationReminder: false }, '', location.href)
        setSheet({ type: 'notifications', id: history.state.id })
        return
      }
      const previous = history.state?.returnSearch
      if (previous && previous.account === read('teamour.searchOwner', true)) {
        setSheet({ type: 'search', id: previous.id })
        return
      }
      setSheet(null)
      if (history.state?.panel) history.replaceState(null, '', location.href)
    }
    const synced = (e: StorageEvent) => {
      if (!remote && e.key === dataKey) {
        setData(readData())
      }
    }
    let day = new Date().toDateString()
    const refresh = () => {
      setMinute(Math.floor(Date.now() / 60000))
      if (!remote && day !== new Date().toDateString()) {
        day = new Date().toDateString()
        setData(readData())
      }
    }
    const daily = window.setInterval(refresh, 60000)
    addEventListener('focus', refresh)
    addEventListener('popstate', pop)
    addEventListener('storage', synced)
    return () => {
      clearInterval(daily)
      removeEventListener('focus', refresh)
      removeEventListener('popstate', pop)
      removeEventListener('storage', synced)
    }
  }, [])
  useEffect(() => {
    if (getRoute() !== route) {
      setRoute(getRoute())
      return
    }
    if (!route.startsWith('app/') && user) {
      navigate('app/' + startPage(db.id, me.id, me.role), true)
      return
    } else if (page === 'notifications' && user && !splash) {
      const target = 'app/dashboard'
      history.replaceState(null, '', '#/' + target)
      setRoute(target)
      open('notifications', param)
      return
    } else if (targetProject && project && project.id !== selected) {
      select(project.id)
    }
    if (linkedSpace === db.id && db.id !== spaceId && user) {
      remember('teamour.space', db.id, true)
      setSpace(db.id)
    }
    if (page === 'evidence' && document.activeElement?.closest('.wk-evidence-filter')) return
    window.scrollTo(0, 0)
    const main = document.querySelector<HTMLElement>('.app-main')
    main?.scrollTo(0, 0)
    if (main && !document.querySelector('dialog[open]')) {
      const target = page === 'profile' ? document.getElementById('cm-settings-profile') : null
      ;(target ?? main).focus({ preventScroll: true })
    }
  }, [route, userId, splash])
  useEffect(() => {
    remember('teamour.searchOwner', user ? selectionKey : '', true)
    if (!sheet) return
    if (!user && sheet.type !== 'theme') setSheet(null)
  }, [userId, db.id])
  useEffect(() => {
    const focus = (event: FocusEvent) => {
      const el = event.target
      if (
        !(el instanceof HTMLElement) ||
        el.closest('dialog,.mobile-nav,.mobile-header') ||
        !el.closest('.app-main') ||
        el.classList.contains('app-main')
      )
        return
      requestAnimationFrame(() => {
        if (!el.isConnected || !el.matches(':focus-visible')) return
        const header = document.querySelector('.mobile-header')?.getBoundingClientRect()
        const nav = document.querySelector('.mobile-nav')?.getBoundingClientRect()
        const box = el.getBoundingClientRect()
        if (nav?.height && header && (box.bottom > nav.top - 6 || box.top < header.bottom + 6))
          el.scrollIntoView({ block: 'center', behavior: 'instant' })
      })
    }
    document.addEventListener('focusin', focus)
    return () => document.removeEventListener('focusin', focus)
  }, [])
  function persist(next: Data) {
    if (remote) return remote.commit(next)
    if (data.isolated) return false
    const latest = read(dataKey)
    if (!latest && !data.recovery) {
      toast('Penyimpanan berubah. Muat ulang untuk memeriksa data terbaru.', true)
      return false
    }
    if (latest) {
      try {
        if (JSON.parse(latest).revision !== data.revision) {
          setData(readData())
          toast('Data di tab lain berubah. Periksa perubahan lalu coba lagi.', true)
          return false
        }
      } catch {
        toast('Data lokal tidak terbaca. Periksa penyimpanan browser.', true)
        return false
      }
    }
    try {
      writeSnapshot(localStorage, dataKey, latest, next)
    } catch {
      if (latest !== read(dataKey)) {
        setData(readData())
        toast('Data di tab lain berubah. Periksa perubahan lalu coba lagi.', true)
        return false
      }
      toast('Gagal menyimpan. Periksa ruang penyimpanan browser, lalu coba lagi.', true)
      return false
    }
    setData(next)
    return true
  }
  const save: Session['save'] = (mutate, event, message) => {
    if (!user) return false
    try {
      const draft = updateSpace(db, me, mutate, event)
      if (!persist({ revision: uid(), spaces: data.spaces.map((s) => (s.id === db.id ? draft : s)) }))
        return false
      if (message) afterSave(() => toast(message))
      return true
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan perubahan.', true)
      return false
    }
  }
  const switchSpace = (id: string) => {
    remember('teamour.space', id, true)
    if (!remote) remember(lastSpaceKey, id)
    setSpace(id)
    go('workspace', undefined, param === '~create')
  }
  function addSpace(space: Space, account: string, enter = true) {
    if (remote) return false
    if (data.spaces.some((s) => s.name.trim().toLowerCase() === space.name.trim().toLowerCase())) {
      toast('Nama ruang kerja sudah digunakan. Pilih nama lain.', true)
      return false
    }
    try {
      validateSpace(space)
      syncRisks(space)
    } catch {
      toast('Ruang kerja belum lengkap. Periksa data Anda.', true)
      return false
    }
    if (!persist({ revision: uid(), spaces: [...data.spaces, space] })) return false
    if (!enter) {
      toast('Salinan tersimpan. Buka dari menu akun Anda.')
      return true
    }
    remember('teamour.user', account, true)
    setUser(account)
    switchSpace(space.id)
    toast('Ruang kerja siap digunakan.')
    return true
  }
  const events = db.events.filter(
    (e) => (!e.projectId || projects.some((p) => p.id === e.projectId)) && canSeeRequestEvent(e, db, me),
  )
  const session: Session = {
    adviceRevision: remote && window.__TEAMOUR_ADVICE__ ? data.revision : undefined,
    db,
    me,
    canManage: !db.archived && (canManageProject(me) || projects.some((p) => canManageProject(me, p))),
    projects,
    project,
    tasks: db.tasks.filter((t) => t.projectId === project?.id),
    events,
    page,
    param,
    go,
    selectProject,
    sheet,
    open,
    close,
    save,
    toast,
    logout,
    theme,
    mode,
    setMode: (value) => {
      if (!updateMode(value)) toast('Tema hanya berlaku sampai halaman dimuat ulang.', true)
    },
    spaces: data.spaces
      .filter((s) => s.users.some((u) => u.id === me.id))
      .map(({ id, name }) => ({ id, name })),
    switchSpace,
    restore: (space, enter = false) => {
      if (me.role !== 'Owner') return false
      const owner = space.users.find((u) => u.role === 'Owner')
      if (!owner) return false
      return addSpace({ ...space, id: uid() }, owner.id, enter)
    },
    createSpace: (name, description, type = 'Umum', capacity = suggestedHours(type)) => {
      if (me.role !== 'Owner' || !name.trim()) return false
      const space: Space = {
        id: uid(),
        name,
        description,
        type,
        users: [
          {
            id: me.id,
            name: me.name,
            email: me.email,
            role: 'Owner',
            capacity,
          },
        ],
        tasks: [],
        projects: [],
        evidence: [],
        events: [],
        risks: {},
      }
      return addSpace(space, me.id)
    },
    showEvent: (event) => {
      if (!event.readBy.includes(me.id))
        save((d) => {
          markNotices(d, new Set([event.id]), me.id, true)
        })
      if (event.commentId && event.projectId && event.taskId && !event.evidenceId) {
        go(
          'board',
          event.projectId +
            '/catatan/' +
            event.taskId +
            '/' +
            event.commentId +
            '?space=' +
            encodeURIComponent(db.id),
        )
        return
      }
      if (event.target) {
        if (event.projectId) select(event.projectId)
        const [target, id] = event.target.split('/')
        go(target as Page, id)
        return
      }
      if (event.kind === 'Bukti' && db.tasks.some((t) => t.id === event.taskId)) {
        const version =
          event.evidenceId ??
          db.evidence.find(
            (e) => e.taskId === event.taskId && (e.at === event.at || e.reviewedAt === event.at),
          )?.id
        go('evidence', event.taskId + (version ? '~' + version : ''))
        return
      }
      if (event.taskId && db.tasks.some((t) => t.id === event.taskId)) open('task', event.taskId)
      else if (event.kind === 'Tim') go('workspace')
      else if (event.projectId) go('project', event.projectId)
      else go('activity')
    },
  }
  if (!remote && (data.recovery === 'invalid' || data.isolated))
    return (
      <Recovery
        healthy={data.isolated ? data.spaces : []}
        errors={data.isolated}
        resume={() => {
          const current = read(dataKey)
          try {
            if (JSON.parse(current).revision !== data.revision) {
              setData(readData())
              return
            }
            const next = { revision: uid(), spaces: data.spaces }
            writeSnapshot(localStorage, dataKey, current, next)
            setData(next)
          } catch {
            window.alert('Tidak dapat memisahkan data. Salinan asli tetap tersedia.')
          }
        }}
        retry={() => setData(readData())}
        clean={() => {
          const next = initialData()
          if (!next.spaces.length) return leaveAccount()
          let retired: string[] = []
          try {
            const old = JSON.parse(read(dataKey))
            if (isManifest(old)) retired = parts(old)
          } catch {}
          if (remember(dataKey, JSON.stringify(next))) {
            for (const key of retired) localStorage.removeItem(key)
            setData(next)
            logout()
          } else window.alert('Penyimpanan penuh. Unduh data lama sebelum mencoba lagi.')
        }}
      />
    )
  const notification = notice && (
    <div
      className={'toast' + (notice.error ? ' is-error' : '')}
      onMouseEnter={() => clearTimeout(timer.current)}
      onFocus={() => clearTimeout(timer.current)}
      onMouseLeave={(e) => {
        if (!notice.error && !e.currentTarget.matches(':focus-within'))
          timer.current = window.setTimeout(dismiss, readTime(notice.text))
      }}
      onBlur={(e) => {
        if (
          !notice.error &&
          !e.currentTarget.matches(':hover') &&
          !e.currentTarget.contains(e.relatedTarget as Node | null)
        )
          timer.current = window.setTimeout(dismiss, readTime(notice.text))
      }}
      role={notice.error ? 'alert' : 'status'}
    >
      {notice.error ? <CircleAlert /> : <CircleCheck />}
      {notice.text}
      <button className="icon-btn" aria-label="Tutup pemberitahuan" onClick={dismiss}>
        <X size={18} />
      </button>
    </div>
  )
  return (
    <AppContext.Provider value={session}>
      {data.recovery === 'quota' && (
        <div className="storage-warning" role="alert">
          Penyimpanan tidak tersedia. Aktifkan penyimpanan browser agar perubahan dapat disimpan.
        </div>
      )}
      {splash ? (
        <Splash />
      ) : user ? (
        <Shell signIn={signIn} allSpaces={data.spaces} notification={notification} />
      ) : (
        <button className="btn primary" onClick={logout}>
          Sesi berakhir. Masuk kembali
        </button>
      )}
      {user && sheet?.type === 'theme' && <ThemeSheet close={close} />}
      {(!user || splash) && notification}
    </AppContext.Provider>
  )
}
