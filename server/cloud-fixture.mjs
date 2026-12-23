import { PGlite } from '@electric-sql/pglite'
import { createCloudStore } from './cloud-store.mjs'

// PGlite has one PostgreSQL connection. Lease it for the whole transaction,
// just as pg.Pool would when configured with max: 1.
export async function testStore() {
  const db = new PGlite()
  let available = Promise.resolve()
  async function connect() {
    const ready = available
    let release
    available = new Promise((resolve) => (release = resolve))
    await ready
    return {
      query: (sql, params) =>
        sql.includes('CREATE TABLE') || sql.startsWith('BEGIN;') ? db.exec(sql) : db.query(sql, params),
      release,
    }
  }
  const pool = {
    connect,
    async query(sql, params) {
      const client = await connect()
      try {
        return await client.query(sql, params)
      } finally {
        client.release()
      }
    },
  }
  const store = createCloudStore(pool)
  await store.init()
  return { store, pool, close: () => db.close() }
}
