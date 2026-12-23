import { clearDemoChats } from './chatHistory'
import { startPage } from './StartPreference'
import { canSeeRequestEvent, suggestedHours } from './community/requests'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CircleCheck, CircleAlert, X } from 'lucide-react'
import { AppContext } from './app'
import { uid, type Session, type Page, type Space } from './model'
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
import { Login, Landing, Onboarding, Splash } from './Welcome'
import { LocalAccess } from './LocalAccess'
import { lastSpaceKey, leaveAccount, localAccount, watchAccountSession } from './localAccounts'
import { Shell } from './Shell'
import { Sheet } from './ui'
import { ModePicker } from './community'
import { Recovery } from './BackupTools'
import { syncRisks } from './insights/engine'
import { isManifest, parts, validateSpace } from './validation'
import { writeSnapshot } from './segments'
import { afterSave, type SharedSession } from './shared'
import { markNotices } from './community/inbox'
import { ReadingPreferences } from './ReadingPreferences'
import { appearanceScope, updateMode, useAppearanceMode } from './adaptive'

const query = matchMedia('(prefers-color-scheme: dark)')
const getRoute = () => location.hash.slice(1).replace(/^\//, '')
const details = ['project', 'board', 'timeline', 'members']
export function Application({ remote }: { remote?: SharedSession }) {
  useEffect(() => {
    if (!remote) return watchAccountSession()
  }, [remote])
  const [local, setData] = useState(() => remote?.data ?? readData())
  const data = remote?.data ?? local
  const [userId, setUser] = useState(() => remote?.userId ?? read('teamour.user', true))
  const [spaceId, setSpace] = useState(() => read('teamour.space', true))
  const [selection, setSelected] = useState<{ key: string; value: string }>()
  const [route, setRoute] = useState(getRoute)
  const [splash, setSplash] = useState(() => !read('teamour.ready', true))
  const destination = useRef(read('teamour.destination', true))
  const [, setMinute] = useState(0)
  const [sheet, setSheet] = useState<Session['sheet']>(null)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const timer = useRef(0)
  const [dark, setDark] = useState(query.matches)
  const linkedSpace = route.startsWith('app/board/')
    ? new URLSearchParams(route.split('?')[1]).get('space')
    : null
  const db =
    data.spaces.find((s) => s.id === linkedSpace && s.users.some((u) => u.id === userId)) ??
    data.spaces.find((s) => s.id === spaceId && s.users.some((u) => u.id === userId)) ??
    data.spaces.find((s) => s.users.some((u) => u.id === userId)) ??
    data.spaces[0]
  const user = db.users.find((u) => u.id === userId)
  const me = user ?? db.users[0]
  const scope =
    user && (remote || !route || route.startsWith('app/'))
      ? appearanceScope(db.id, user.id, !!remote)
      : ''
  const mode = useAppearanceMode(scope, remote?.appearance)
  const theme = mode === 'system' ? (dark ? 'tinted' : 'clear') : mode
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
    if (remote) return
    const next = data.spaces.find((s) => s.id === ws)?.users.find((u) => u.id === id)
    if (!next) return
    remember('teamour.user', id, true)
    remember(lastSpaceKey, ws)
    remember('teamour.space', ws, true)
    dismiss()
    setUser(id)
    setSpace(ws)
    const target = destination.current
    destination.current = ''
    remember('teamour.destination', '', true)
    navigate(target.startsWith('app/') ? target : 'app/' + startPage(ws, id, next.role), true)
  }
  const logout = () => {
    if (remote) {
      remote.logout()
      return
    }
    if (localAccount) return leaveAccount()
    remember('teamour.user', '', true)
    setUser('')
    destination.current = ''
    remember('teamour.destination', '', true)
    dismiss()
    navigate('login', true)
  }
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
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  useEffect(() => {
    let mounted = true
    const asset = new Image()
    asset.src = './mark.svg'
    const ready = () => {
      if (!mounted) return
      mounted = false
      window.clearTimeout(timeout)
      remember('teamour.ready', '1', true)
      setSplash(false)
    }
    Promise.allSettled([asset.decode(), document.fonts.ready]).then(() => requestAnimationFrame(ready))
    const timeout = window.setTimeout(ready, 1200)
    if (history.state?.panel || history.state?.localSheet) history.replaceState(null, '', location.href)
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
    const system = () => setDark(query.matches)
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
    query.addEventListener('change', system)
    return () => {
      mounted = false
      clearInterval(daily)
      removeEventListener('focus', refresh)
      clearTimeout(timeout)
      removeEventListener('popstate', pop)
      removeEventListener('storage', synced)
      query.removeEventListener('change', system)
    }
  }, [])
  useEffect(() => {
    if (getRoute() !== route) {
      setRoute(getRoute())
      return
    }
    if ((remote && !route.startsWith('app/')) || (user && ['login', 'daftar', 'demo'].includes(route))) {
      navigate('app/' + startPage(db.id, me.id, me.role), true)
    } else if (!user && !remote && route.startsWith('app/')) {
      destination.current = route
      remember('teamour.destination', route, true)
      navigate('login', true)
    } else if (!route) navigate(user ? 'app/' + startPage(db.id, me.id, me.role) : 'login', true)
    else if (page === 'notifications' && user && !splash) {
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
    if (route === 'beranda' || route.startsWith('panduan'))
      document.title = (route === 'beranda' ? 'Beranda' : 'Panduan demo') + ' | TeamOur'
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
    remember(lastSpaceKey, id)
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
    destination.current = ''
    remember('teamour.destination', '', true)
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
    canManage: me.role !== 'Member' && !db.archived,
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
    startSpace: (name, owner, type, capacity = suggestedHours(type)) => {
      if (!name.trim() || !owner.trim()) return false
      const id = uid()
      return addSpace(
        {
          id: uid(),
          name: name.trim(),
          description: '',
          type,
          users: [
            {
              id,
              name: owner.trim(),
              email: 'owner-' + id.slice(0, 8) + '@demo.invalid',
              capacity,
              role: 'Owner',
            },
          ],
          tasks: [],
          projects: [],
          events: [],
          risks: {},
          evidence: [],
        },
        id,
      )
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
    reset: () => {
      if (remote || db.id !== 'lab' || me.role !== 'Owner') return
      const next = initialData()
      if (!persist({ ...next, spaces: data.spaces.map((s) => (s.id === 'lab' ? next.spaces[0] : s)) }))
        return
      try {
        for (const storage of [localStorage, sessionStorage]) {
          for (const key of Object.keys(storage))
            if (
              /^teamour\.(draft|view|search|history|period|project|lastVisit|chart|terms|scope|patterns)\.lab\./.test(
                key,
              )
            )
              storage.removeItem(key)
        }
      } catch {}
      void clearDemoChats().catch(() => toast('Riwayat demo belum berhasil dihapus.'))
      const account = next.spaces[0].users.find((u) => u.id === me.id)
      if (!account) {
        logout()
        return
      }
      selectProject('aurora')
      go('dashboard')
      toast('Data demo kembali ke kondisi awal.')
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
  if ((data.recovery === 'invalid' || data.isolated) && (localAccount || user || route === 'demo'))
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
  const inApp =
    !!user &&
    !splash &&
    (!!remote || !(route === 'login' || route === 'beranda' || route.startsWith('panduan')))
  const auth = { navigate, signIn, spaces: data.spaces }
  return (
    <AppContext.Provider value={session}>
      {data.recovery === 'quota' && (
        <div className="storage-warning" role="alert">
          Penyimpanan tidak tersedia. Aktifkan penyimpanan browser agar perubahan dapat disimpan.
        </div>
      )}
      {splash ? (
        <Splash />
      ) : remote ? (
        user ? (
          <Shell signIn={signIn} allSpaces={data.spaces} notification={notification} />
        ) : (
          <button className="btn primary" onClick={logout}>
            Sesi berakhir. Masuk kembali
          </button>
        )
      ) : route === 'beranda' ? (
        <Landing navigate={navigate} />
      ) : route.startsWith('panduan') ? (
        <Onboarding navigate={navigate} />
      ) : !user && !localAccount && route === 'demo' ? (
        <Login {...auth} />
      ) : !user ? (
        <LocalAccess key={route} navigate={navigate} register={route === 'daftar'} />
      ) : (
        <Shell signIn={signIn} allSpaces={data.spaces} notification={notification} />
      )}
      {sheet?.type === 'theme' && (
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
          <ReadingPreferences />
        </Sheet>
      )}
      {!inApp && notification}
    </AppContext.Provider>
  )
}
