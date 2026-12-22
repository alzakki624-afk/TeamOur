import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CircleCheck, CircleAlert, X } from 'lucide-react'
import { AppContext } from './app'
import { uid, type Session, type Page, type Mode, type Space } from './model'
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
import { Shell } from './Shell'
import { Sheet } from './ui'
import { ModePicker } from './community'
import { Recovery } from './BackupTools'
import { syncRisks } from './insights/engine'
import { validateSpace } from './validation'
import { writeSnapshot } from './segments'
import type { SharedSession } from './shared'

const query = matchMedia('(prefers-color-scheme: dark)')
const getRoute = () => location.hash.slice(1).replace(/^\//, '')
const getMode = (raw: string | null): Mode => (raw === 'clear' || raw === 'tinted' ? raw : 'system')
const details = ['project', 'board', 'timeline', 'members']
export function Application({ remote }: { remote?: SharedSession }) {
  const [local, setData] = useState(() => remote?.data ?? readData())
  const data = remote?.data ?? local
  const [userId, setUser] = useState(() => remote?.userId ?? read('teamour.user', true))
  const [spaceId, setSpace] = useState(() => read('teamour.space', true))
  const [selected, setSelected] = useState(() => read('teamour.project', true))
  const [route, setRoute] = useState(getRoute)
  const [splash, setSplash] = useState(() => !read('teamour.ready', true))
  const destination = useRef(read('teamour.destination', true))
  const [sheet, setSheet] = useState<Session['sheet']>(null)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const timer = useRef(0)
  const [mode, changeMode] = useState<Mode>(() => getMode(read('teamour.mode')))
  const [dark, setDark] = useState(query.matches)
  const theme = mode === 'system' ? (dark ? 'tinted' : 'clear') : mode
  const db =
    data.spaces.find((s) => s.id === spaceId && s.users.some((u) => u.id === userId)) ??
    data.spaces.find((s) => s.users.some((u) => u.id === userId)) ??
    data.spaces[0]
  const user = db.users.find((u) => u.id === userId)
  const me = user ?? db.users[0]
  const [, key, param = ''] = route.split('/')
  const page = (route.startsWith('app/') ? key || 'dashboard' : 'missing') as Page
  const projects = visibleProjects(db, me)
  const project =
    details.includes(page) && param
      ? projects.find((p) => p.id === param)
      : (projects.find((p) => p.id === selected && p.status !== 'Diarsipkan') ??
        projects.find((p) => p.status !== 'Diarsipkan'))
  const close = () => {
    setSheet(null)
    if (history.state?.panel) history.back()
  }
  const open = useCallback<Session['open']>((type, id) => {
    if (!history.state?.panel) history.pushState({ panel: true }, '', location.href)
    setSheet({ type, id })
  }, [])
  const navigate = (path: string, replace = false) => {
    setSheet(null)
    if (replace || history.state?.panel) history.replaceState(null, '', '#/' + path)
    else if (getRoute() !== path) history.pushState(null, '', '#/' + path)
    setRoute(path)
  }
  const selectProject = (id: string) => {
    if (page === 'evidence' && param) navigate('app/evidence', true)
    remember('teamour.project', id, true)
    setSelected(id)
  }
  const go: Session['go'] = (next, id, replace = false) => {
    if (details.includes(next) && id) selectProject(id)
    if (next === 'evidence' && id) {
      const task = db.tasks.find((t) => t.id === id)
      if (task && projects.some((p) => p.id === task.projectId)) selectProject(task.projectId)
    }
    navigate('app/' + next + (id ? '/' + id : ''), replace)
  }
  const signIn = (id: string, ws: string) => {
    if (remote) return
    const next = data.spaces.find((s) => s.id === ws)?.users.find((u) => u.id === id)
    if (!next) return
    remember('teamour.user', id, true)
    remember('teamour.space', ws, true)
    if (ws !== db.id) selectProject('')
    setUser(id)
    setSpace(ws)
    const target = destination.current
    destination.current = ''
    remember('teamour.destination', '', true)
    navigate(target.startsWith('app/') ? target : 'app/dashboard', true)
  }
  const logout = () => {
    if (remote) {
      history.replaceState(null, '', '#/app/dashboard')
      setSheet(null)
      remote.logout()
      return
    }
    remember('teamour.user', '', true)
    setUser('')
    destination.current = ''
    remember('teamour.destination', '', true)
    selectProject('')
    navigate('login', true)
  }
  function dismiss() {
    setNotice(null)
    document.dispatchEvent(new CustomEvent('teamour-notice', { detail: '' }))
  }
  const toast: Session['toast'] = (text, error = false) => {
    clearTimeout(timer.current)
    setNotice({ text, error })
    document.dispatchEvent(new CustomEvent('teamour-notice', { detail: text }))
    timer.current = window.setTimeout(dismiss, error ? 5500 : 3200)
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
      remember('teamour.ready', '1', true)
      setSplash(false)
    }
    Promise.allSettled([asset.decode(), document.fonts.ready]).then(() => requestAnimationFrame(ready))
    const timeout = window.setTimeout(ready, 1200)
    if (history.state?.panel) history.replaceState(null, '', location.href)
    const pop = () => {
      setRoute(getRoute())
      setSheet(null)
      if (history.state?.panel) history.replaceState(null, '', location.href)
    }
    const system = () => setDark(query.matches)
    const synced = (e: StorageEvent) => {
      if (!remote && e.key === dataKey) {
        setData(readData())
      }
      if (e.key === 'teamour.mode') changeMode(getMode(e.newValue))
    }
    let day = new Date().toDateString()
    const refresh = () => {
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
    if (remote && !route.startsWith('app/')) {
      navigate('app/dashboard', true)
    } else if (!user && !remote && route.startsWith('app/')) {
      destination.current = route
      remember('teamour.destination', route, true)
      navigate('login', true)
    } else if (!route) navigate(user ? 'app/dashboard' : 'login', true)
    else if (details.includes(page) && project && project.id !== selected) selectProject(project.id)
    window.scrollTo(0, 0)
    const main = document.querySelector<HTMLElement>('.app-main')
    main?.scrollTo(0, 0)
    if (main && !document.querySelector('dialog[open]')) main.focus({ preventScroll: true })
    if (route === 'beranda' || route.startsWith('panduan'))
      document.title = (route === 'beranda' ? 'Beranda' : 'Panduan demo') + ' | TeamOur'
  }, [route, userId, splash])
  useEffect(() => {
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
      if (message) toast(message)
      return true
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan perubahan.', true)
      return false
    }
  }
  const switchSpace = (id: string) => {
    remember('teamour.space', id, true)
    setSpace(id)
    selectProject('')
    go('workspace')
  }
  function addSpace(space: Space, account: string) {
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
    remember('teamour.user', account, true)
    setUser(account)
    switchSpace(space.id)
    toast('Ruang kerja siap digunakan.')
    return true
  }
  const events = db.events.filter((e) => !e.projectId || projects.some((p) => p.id === e.projectId))
  const session: Session = {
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
      changeMode(value)
      remember('teamour.mode', value)
    },
    spaces: data.spaces
      .filter((s) => s.users.some((u) => u.id === me.id))
      .map(({ id, name }) => ({ id, name })),
    switchSpace,
    restore: (space) => {
      if (me.role !== 'Owner') return false
      const owner = space.users.find((u) => u.role === 'Owner')
      if (!owner) return false
      return addSpace({ ...space, id: uid() }, owner.id)
    },
    startSpace: (name, owner, type) => {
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
              capacity: 40,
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
    createSpace: (name, description, type = 'Umum') => {
      if (me.role !== 'Owner' || !name.trim()) return false
      const space: Space = {
        id: uid(),
        name,
        description,
        type,
        users: [structuredClone(me)],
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
            if (/^teamour\.(draft|view|search)\.lab\./.test(key)) storage.removeItem(key)
        }
      } catch {}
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
          d.events.find((e) => e.id === event.id)?.readBy.push(me.id)
        })
      if (event.target) {
        if (event.projectId) selectProject(event.projectId)
        const [target, id] = event.target.split('/')
        go(target as Page, id)
        return
      }
      if (event.kind === 'Bukti' && db.tasks.some((t) => t.id === event.taskId)) {
        go('evidence', event.taskId)
        return
      }
      if (event.taskId && db.tasks.some((t) => t.id === event.taskId)) open('task', event.taskId)
      else if (event.kind === 'Tim') go('workspace')
      else if (event.projectId) go('project', event.projectId)
      else go('activity')
    },
  }
  if (data.recovery === 'invalid')
    return (
      <Recovery
        retry={() => setData(readData())}
        clean={() => {
          const next = initialData()
          if (remember(dataKey, JSON.stringify(next))) {
            for (const key of Object.keys(localStorage))
              if (key.startsWith('teamour.part.')) localStorage.removeItem(key)
            setData(next)
            logout()
          } else window.alert('Penyimpanan penuh. Unduh data lama sebelum mencoba lagi.')
        }}
      />
    )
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
          <Shell signIn={signIn} allSpaces={data.spaces} />
        ) : (
          <button className="btn primary" onClick={logout}>
            Sesi berakhir. Masuk kembali
          </button>
        )
      ) : route === 'beranda' ? (
        <Landing navigate={navigate} />
      ) : route.startsWith('panduan') ? (
        <Onboarding navigate={navigate} />
      ) : !user || route === 'login' ? (
        <Login {...auth} />
      ) : (
        <Shell signIn={signIn} allSpaces={data.spaces} />
      )}
      {sheet?.type === 'theme' && (
        <Sheet title="Tampilan" onClose={close}>
          <ModePicker />
          <p className="muted small">
            Pilih Ikuti perangkat agar tampilan berubah otomatis sesuai tema sistem.
          </p>
          <button className="btn primary" onClick={close}>
            Selesai
          </button>
        </Sheet>
      )}
      {notice && (
        <div
          className={'toast' + (notice.error ? ' is-error' : '')}
          role={notice.error ? 'alert' : 'status'}
        >
          {notice.error ? <CircleAlert /> : <CircleCheck />}
          {notice.text}
          <button className="icon-btn" aria-label="Tutup pemberitahuan" onClick={dismiss}>
            <X size={18} />
          </button>
        </div>
      )}
    </AppContext.Provider>
  )
}
