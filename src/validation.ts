import type { Space } from './model'

const key = (id: string) =>
  typeof id === 'string' &&
  /^[\w-]{1,140}$/.test(id) &&
  !['__proto__', 'constructor', 'prototype'].includes(id)
const text = (s: string) => typeof s === 'string' && s.trim().length > 0
const date = (d: string) =>
  typeof d === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d
const unique = (items: { id: string }[]) =>
  Array.isArray(items) &&
  items.every((i) => key(i.id)) &&
  new Set(items.map((i) => i.id)).size === items.length

export function validateSpace(s: Space) {
  if (
    !key(s.id) ||
    typeof s.description !== 'string' ||
    (s.type !== undefined && !['Usaha', 'Organisasi', 'Pendidikan', 'Umum'].includes(s.type)) ||
    !text(s.name) ||
    !unique(s.users) ||
    !s.users.some((u) => u.role === 'Owner') ||
    !unique(s.tasks) ||
    !unique(s.projects) ||
    !unique(s.evidence) ||
    !unique(s.events) ||
    !s.risks ||
    typeof s.risks !== 'object' ||
    Array.isArray(s.risks)
  )
    throw Error('Struktur ruang kerja tidak lengkap.')
  for (const u of [...s.users, ...(s.formerUsers ?? [])]) {
    if (
      !text(u.name) ||
      !text(u.email) ||
      !Number.isFinite(u.capacity) ||
      !['Owner', 'Project Manager', 'Member'].includes(u.role) ||
      (u.unavailable && !u.unavailable.every(date))
    )
      throw Error('Periksa data anggota.')
  }
  const projects = new Set(s.projects.map((p) => p.id))
  for (const p of s.projects) {
    if (
      !text(p.name) ||
      typeof p.description !== 'string' ||
      !['Rendah', 'Sedang', 'Tinggi', 'Kritis'].includes(p.priority) ||
      !date(p.start) ||
      !date(p.due) ||
      !Array.isArray(p.members) ||
      !Array.isArray(p.milestones) ||
      !p.milestones.every((m) => typeof m === 'string') ||
      !p.members.every(key) ||
      !['Perencanaan', 'Aktif', 'Ditunda', 'Selesai', 'Diarsipkan'].includes(p.status)
    )
      throw Error('Periksa data proyek.')
  }
  const tasks = new Map(s.tasks.map((t) => [t.id, t]))
  const seen = new Set<string>(),
    visiting = new Set<string>()
  function visit(id: string) {
    if (seen.has(id)) return
    if (visiting.has(id)) throw Error('Tugas memiliki ketergantungan melingkar.')
    const t = tasks.get(id)
    if (
      !t ||
      !text(t.title) ||
      typeof t.description !== 'string' ||
      !Number.isFinite(t.updated) ||
      !['Rendah', 'Sedang', 'Tinggi', 'Kritis'].includes(t.priority) ||
      !projects.has(t.projectId) ||
      !date(t.start) ||
      !date(t.due) ||
      !Number.isFinite(t.hours) ||
      !Number.isFinite(t.progress) ||
      t.progress < 0 ||
      t.progress > 100 ||
      !Array.isArray(t.comments) ||
      t.comments.some((c) => !key(c.userId) || !text(c.text) || !Number.isFinite(c.at)) ||
      !Array.isArray(t.deps) ||
      !['Belum mulai', 'Dikerjakan', 'Terhambat', 'Ditinjau', 'Perlu revisi', 'Terverifikasi'].includes(
        t.status,
      )
    )
      throw Error('Periksa data tugas.')
    visiting.add(id)
    for (const dep of t.deps) {
      if (tasks.get(dep)?.projectId !== t.projectId)
        throw Error('Prasyarat tidak ditemukan dalam proyek.')
      visit(dep)
    }
    visiting.delete(id)
    seen.add(id)
  }
  for (const t of s.tasks) visit(t.id)
  for (const e of s.evidence) {
    const localDoc = /^ev-(req|ui|db|copy|plan)$/.test(e.id) && e.id === 'ev-' + e.taskId
    if (localDoc && typeof document !== 'undefined')
      e.url = new URL('bukti/' + e.taskId + '.html', document.baseURI).href
    if (e.attachment) {
      if (
        !text(e.attachment.name) ||
        !Number.isFinite(e.attachment.size) ||
        e.attachment.size > 250 * 1024 ||
        typeof e.attachment.data !== 'string' ||
        e.attachment.data.length > 341380 ||
        !/^data:(image\/(png|jpeg|webp)|application\/pdf);base64,[\w+/=]+$/.test(e.attachment.data)
      )
        throw Error('Jenis lampiran tidak didukung.')
    } else if (!localDoc && !/^https:\/\//i.test(e.url)) throw Error('Alamat bukti tidak valid.')
    if (
      !['Menunggu', 'Diterima', 'Perlu revisi'].includes(e.status) ||
      typeof e.description !== 'string'
    )
      throw Error('Data bukti tidak valid.')
  }
  if (
    s.events.some(
      (e) =>
        !Array.isArray(e.readBy) ||
        !text(e.text) ||
        !Number.isFinite(e.at) ||
        (e.target && !/^[a-z-]+(?:\/[\w-]+)?$/i.test(e.target)),
    )
  )
    throw Error('Data aktivitas tidak sesuai.')
  for (const r of Object.values(s.risks))
    if (
      !r ||
      !text(r.title) ||
      !projects.has(r.projectId) ||
      (r.related && !Array.isArray(r.related)) ||
      (r.history && !Array.isArray(r.history))
    )
      throw Error('Riwayat risiko tidak lengkap.')
}

export function parseBackup(input: string) {
  const file = JSON.parse(input)
  if (file.format !== 'TeamOur/1' || !file.space) throw Error('Gunakan file JSON cadangan TeamOur.')
  validateSpace(file.space)
  return file.space as Space
}

export function copyWorkspace(s: Space, name: string, projectId: string) {
  const copy = structuredClone(s)
  copy.name = name.trim()
  copy.archived = false
  if (projectId) {
    const p = copy.projects.find((p) => p.id === projectId)
    if (!p) throw Error('Proyek tidak ditemukan.')
    copy.projects = [p]
    copy.cancelled = copy.cancelled?.filter((c) => c.task.projectId === projectId)
    copy.tasks = copy.tasks.filter((t) => t.projectId === projectId)
    const ids = new Set(copy.tasks.map((t) => t.id))
    copy.evidence = copy.evidence.filter((e) => ids.has(e.taskId))
    copy.events = copy.events.filter((e) => e.projectId === projectId)
    copy.users = copy.users.filter(
      (u) => u.role === 'Owner' || p.members.includes(u.id) || p.manager === u.id,
    )
    copy.risks = Object.fromEntries(
      Object.entries(copy.risks).filter(([, r]) => r.projectId === projectId),
    )
  }
  validateSpace(copy)
  return copy
}
