import { modelNames, counts, requestAdvice as request, requestChat as chat } from '../src/dattio.mjs'
export { catalog, modelNames, counts, validChatMessages, validChatAttachments } from '../src/dattio.mjs'

export function dattioConfig(env = process.env) {
  return { token: env.DATTIO_API_KEY?.trim(), legacy: env.DATTIO_LEGACY?.trim() === '1' }
}

export function requestAdvice(input, options = {}) {
  return request(input, { ...dattioConfig(), ...options })
}

export function requestChat(messages, options = {}) {
  return chat(messages, { ...dattioConfig(), ...options })
}

export function summaryService(options = {}) {
  const times = options.times ?? new Map()
  return async (space, user, projectId, name, beforeSend) => {
    const project = space.projects.find((p) => p.id === projectId)
    if (
      !project ||
      space.archived ||
      (user.role !== 'Owner' &&
        (user.role !== 'Project Manager' ||
          project.memberOnly?.includes(user.id) ||
          !project.members.includes(user.id)))
    )
      throw Error('Akses tidak tersedia.')
    const stats = counts(space.tasks.filter((t) => t.projectId === project.id))
    if (!stats.total) throw Error('Belum ada tugas.')
    if (!modelNames.includes(name)) throw Error('Pilih model yang diizinkan.')
    const now = (options.clock ?? Date.now)()
    for (const [id, until] of times) if (until <= now) times.delete(id)
    if (times.has(user.id)) throw Error('Tunggu satu menit sebelum meminta saran lagi.')
    times.set(user.id, now + 60000)
    return requestAdvice('Jumlah tugas proyek saat ini per status ' + JSON.stringify(stats), {
      ...options,
      name,
      beforeSend,
    })
  }
}
