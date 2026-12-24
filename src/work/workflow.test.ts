import { describe, expect, it, vi } from 'vitest'
import { canCreateProject, canManageProject, type Session, type Space } from '../model'
import { seed } from '../testSupport/fixture'
import { updateSpace, visibleProjects } from '../store'
import { reconcile } from './Draft'
import { prepareTasks } from './templates'
import { stats } from '../insights/engine'
import {
  move,
  review,
  setProgress,
  submitEvidence,
  transitionError,
  validateLink,
  validateProject,
  validateTask,
  waitingOn,
} from './workflow'

function session(db: Space, name: string) {
  const me = db.users.find((u) => u.id === name)!
  const save: Session['save'] = (mutate, change) => {
    Object.assign(db, updateSpace(db, me, mutate, change))
    return true
  }
  return {
    db,
    me,
    canManage: me.role !== 'Member',
    projects: visibleProjects(db, me),
    save,
    toast: vi.fn(),
  } as unknown as Session
}

describe('Project and dependency checks', () => {
  it('lets an active member lead a new project without gaining rights elsewhere', () => {
    const db = seed()
    const [manager, me, peer] = db.users
    const own = {
      ...db.projects[0],
      id: 'mine',
      name: 'Pameran',
      manager: me.id,
      createdBy: me.id,
      members: [me.id, peer.id],
    }
    expect(canCreateProject(me, db)).toBe(true)
    expect(canCreateProject(me, { ...db, archived: true })).toBe(false)
    expect(canCreateProject({ ...me, pending: true }, db)).toBe(false)
    expect(canManageProject(me)).toBe(false)
    expect(canManageProject(me, db.projects[0])).toBe(false)
    expect(canManageProject(me, own)).toBe(true)
    expect(canManageProject(peer, own)).toBe(false)
    expect(canManageProject(manager, own)).toBe(false)
    expect(canManageProject(me, { ...own, memberOnly: [me.id] })).toBe(false)
    expect(validateProject(own, db.users, db.tasks)).toBeUndefined()
    const created = updateSpace(db, me, (draft) => draft.projects.unshift(own))
    expect(visibleProjects(created, peer)).toContainEqual(own)
    const updated = updateSpace(created, me, (draft) => {
      draft.projects[0].name = 'Pameran seni'
    })
    expect(updated.projects[0].name).toBe('Pameran seni')
    expect(() =>
      updateSpace(created, me, (draft) => {
        draft.projects[1].name = 'Bukan proyek pribadi'
      }),
    ).toThrow()
    expect(() =>
      updateSpace(created, me, (draft) => {
        draft.users[1].role = 'Project Manager'
      }),
    ).toThrow()
    expect(() =>
      updateSpace(created, peer, (draft) => {
        draft.projects[0].manager = peer.id
      }),
    ).toThrow()
  })
  it('rejects reversed dates and removal of an active assignee', () => {
    const {
      projects: [project],
      tasks,
      users,
    } = seed()
    expect(validateProject(project, users, tasks)).toBeUndefined()
    expect(validateProject({ ...project, due: '2000-01-01' }, users, tasks)?.message).toMatch(/Tenggat/)
    expect(validateProject({ ...project, members: ['andi', 'eka'] }, users, tasks)?.message).toMatch(
      /tanggung jawab/,
    )
  })

  it('allows a valid predecessor but rejects invalid assignments, cycles and cross-project links', () => {
    const {
      projects: [project],
      tasks,
      users,
    } = seed()
    const api = tasks.find((t) => t.id === 'api')!
    const validate = (patch: Partial<typeof api>) =>
      validateTask({ ...api, ...patch }, project, users, tasks)?.message
    expect(validate({ deps: ['db', 'req'] })).toBeUndefined()
    expect(validate({ hours: 0 })).toMatch(/estimasi/)
    expect(validate({ assignee: 'nonmember' })).toMatch(/penanggung jawab/)
    expect(validate({ reviewer: 'citra' })).toMatch(/peninjau/)
    expect(validate({ deps: [api.id] })).toMatch(/dirinya/)
    expect(validate({ deps: ['db', 'db'] })).toMatch(/berbeda/)
    expect(validate({ deps: ['deploy'] })).toMatch(/lingkaran/)
    tasks.push({ ...api, id: 'other', projectId: 'other-project' })
    expect(validate({ deps: ['other'] })).toMatch(/proyek ini/)
  })
})

describe('Task transitions', () => {
  it('prevents editing someone else’s assignment or skipping verification', () => {
    const db = seed()
    const member = session(db, 'citra')
    const api = db.tasks.find((t) => t.id === 'api')!
    const target = db.tasks.find((t) => t.id === 'integration')!
    expect(waitingOn(db.tasks, target)).toEqual([api])
    expect(transitionError(db.tasks, target, 'Dikerjakan')).toContain('Backend API')
    expect(move(member, api, 'Dikerjakan')).toBe(false)
    expect(move(member, target, 'Terverifikasi')).toBe(false)
    expect(setProgress(member, target, 20)).toBe(false)
    expect(db.tasks.find((t) => t.id === 'integration')?.progress).toBe(0)
  })

  it('records and resolves a blocker, then saves progress', () => {
    const db = seed()
    const member = session(db, 'citra')
    const task = () => db.tasks.find((t) => t.id === 'shell')!
    const original = db.events.length
    expect(move(member, task(), 'Terhambat', ' ')).toBe(false)
    expect(move(member, task(), 'Terhambat', 'Belum ada akses')).toBe(true)
    expect(task().blocker).toBe('Belum ada akses')
    expect(move(member, task(), 'Dikerjakan')).toBe(true)
    expect(task().blocker).toBeUndefined()
    expect(setProgress(member, task(), 110)).toBe(false)
    expect(setProgress(member, task(), 70)).toBe(true)
    expect(task().progress).toBe(70)
    expect(db.events.length).toBe(original + 3)
  })
})

describe('Evidence verification', () => {
  it.each([
    '',
    'http://team.test',
    'javascript:alert(1)',
    'https://',
    'https://user:pass@team.test',
    'https://broken url',
  ])('rejects an unsafe or malformed proof link %s', (url) => expect(validateLink(url)).toBeTruthy())

  it('supports a member submitting, receiving feedback, resubmitting and getting verified', () => {
    const db = seed()
    const member = session(db, 'citra')
    const manager = session(db, 'andi')
    const task = () => db.tasks.find((t) => t.id === 'shell')!
    const item = () => db.evidence.find((e) => e.taskId === task().id)!
    const evidence = {
      type: 'Desain',
      url: 'https://team.test/design',
      description: 'Navigasi desktop dan seluler.',
    }
    const priorProgress = task().progress
    expect(submitEvidence(member, task(), evidence)).toBe(true)
    expect(task().status).toBe('Ditinjau')
    expect(submitEvidence(member, task(), evidence)).toBe(false)
    expect(review(member, task(), item())).toBe(false)
    expect(review(manager, task(), item(), ' ')).toBe(false)
    expect(review(manager, task(), item(), 'Perbaiki kontras teks.')).toBe(true)
    expect(task().status).toBe('Perlu revisi')
    expect(task().progress).toBe(priorProgress)
    expect(item().note).toBe('Perbaiki kontras teks.')
    expect(submitEvidence(member, task(), evidence)).toBe(true)
    expect(review(manager, task(), item())).toBe(true)
    expect(task().status).toBe('Terverifikasi')
    expect(item().reviewer).toBe('andi')
    expect(db.evidence.filter((e) => e.taskId === 'shell')).toHaveLength(2)
    expect(stats(db, db.projects[0]).progress).toBe(33)
    expect(setProgress(member, task(), 80)).toBe(false)
    expect(db.events[0].kind).toBe('Bukti')
  })
})

describe('Regression coverage for work and evidence', () => {
  it('keeps outstanding revision history visible across progress and blocker changes', () => {
    const db = seed(),
      app = session(db, 'eka')
    const task = () => db.tasks.find((t) => t.id === 'copy')!
    const a = stats(db, db.projects[0])
    expect(setProgress(app, task(), 60)).toBe(true)
    expect(task().status).toBe('Perlu revisi')
    expect(move(app, task(), 'Dikerjakan')).toBe(false)
    expect(stats(db, db.projects[0]).revision).toBe(a.revision)
    expect(validateTask({ ...task(), required: false }, db.projects[0], db.users, db.tasks)?.field).toBe(
      'required',
    )
    expect(move(app, task(), 'Terhambat', 'Menunggu umpan balik')).toBe(true)
    expect(task().revisionPending).toBe(true)
    expect(move(app, task(), 'Dikerjakan')).toBe(true)
    expect(task().status).toBe('Perlu revisi')
    expect(move(app, task(), 'Terverifikasi')).toBe(false)
  })
  it('rejects proof submitted on behalf of someone else and self approval', () => {
    const db = seed(),
      pm = session(db, 'andi')
    const task = db.tasks.find((t) => t.id === 'shell')!
    const proof = { type: 'Desain', url: 'https://example.org/bukti', description: 'Versi 1' }
    expect(submitEvidence(pm, task, proof)).toBe(false)
    expect(
      validateTask({ ...task, assignee: task.reviewer }, db.projects[0], db.users, db.tasks)?.field,
    ).toBe('reviewer')
    const waiting = db.tasks.find((t) => t.id === 'plan')!
    const entry = db.evidence.find((e) => e.taskId === waiting.id)!
    expect(review(session(db, 'eka'), waiting, entry)).toBe(false)
    entry.userId = pm.me.id
    expect(review(pm, waiting, entry)).toBe(false)
    expect(entry.status).toBe('Menunggu')
  })
  it('accepts local image evidence with no URL when sent by the assignee', () => {
    const db = seed(),
      member = session(db, 'citra')
    const task = db.tasks.find((t) => t.id === 'shell')!
    const proof = {
      type: 'Desain',
      url: '',
      description: 'Versi 1',
      attachment: {
        data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRuoAAAAASUVORK5CYII=',
        size: 68,
        name: 'hasil.png',
      },
    }
    expect(submitEvidence(member, task, proof)).toBe(true)
    expect(db.evidence[0].attachment).toEqual(proof.attachment)
  })
  it('blocks transitions and dependencies that trap a blocked in-progress task', () => {
    const db = seed(),
      api = db.tasks.find((t) => t.id === 'api')!
    expect(transitionError(db.tasks, api, 'Ditinjau')).toMatch(/hambatan/)
    expect(validateTask({ ...api, deps: ['shell'] }, db.projects[0], db.users, db.tasks)?.field).toBe(
      'deps',
    )
  })
  it('preserves completion timestamps when members leave and blocks empty completed projects', () => {
    const db = seed(),
      project = db.projects[0],
      task = db.tasks.find((t) => t.id === 'shell')!
    task.required = false
    expect(move(session(db, 'citra'), task, 'Terverifikasi')).toBe(true)
    const finished = db.tasks.find((t) => t.id === 'shell')!
    expect(finished.progress).toBe(100)
    expect(finished.verifiedAt).toBeGreaterThan(0)
    const without = { ...project, members: project.members.filter((id) => id !== 'citra') }
    expect(validateProject(without, db.users, [finished])).toBeUndefined()
    expect(validateProject({ ...without, status: 'Selesai' }, db.users, [])?.field).toBe('status')
  })
  it('keeps unrelated edits and flags same-field conflicts', () => {
    const base = { title: 'Riset', hours: 10 }
    const first = reconcile(base, { ...base, hours: 12 }, { ...base, title: 'Evaluasi' })
    expect(first.combined).toEqual({ title: 'Evaluasi', hours: 12 })
    expect(first.conflicts).toEqual([])
    expect(reconcile(base, { ...base, hours: 12 }, { ...base, hours: 14 }).conflicts).toEqual(['hours'])
  })
  it('duplicates schedule and relations without copying history or task ids', () => {
    const db = seed()
    const project = { ...db.projects[0], id: 'new', template: 'aurora' }
    const tasks = prepareTasks(project, 'andi', db.tasks)
    expect(tasks).toHaveLength(db.tasks.length)
    expect(
      tasks.every(
        (t) =>
          t.status === 'Belum mulai' &&
          t.progress === 0 &&
          !t.comments.length &&
          t.projectId === project.id &&
          t.start >= project.start &&
          t.due <= project.due,
      ),
    ).toBe(true)
    const ids = tasks.map((t) => t.id)
    expect(
      tasks.every(
        (t) => !db.tasks.some((old) => old.id === t.id) && t.deps.every((d) => ids.includes(d)),
      ),
    ).toBe(true)
  })
})
