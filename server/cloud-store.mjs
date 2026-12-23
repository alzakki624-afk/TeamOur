import { createHash } from 'node:crypto'

// Serialize DDL across simultaneous cold starts. The lock ends with the
// transaction, so pooled connections do not retain any session-level locks.
const schema = `
  SELECT pg_advisory_xact_lock(19831120, 1);
  CREATE SCHEMA IF NOT EXISTS teamour_private;
  REVOKE ALL ON SCHEMA teamour_private FROM PUBLIC;
  CREATE TABLE IF NOT EXISTS teamour_private.workspaces (
    id text PRIMARY KEY,
    -- Preserve object key order for the app's revision checks. Reject text
    -- that could not later be converted to jsonb for a shared backup job.
    state json NOT NULL CHECK (jsonb_typeof(state::jsonb) = 'object'),
    runtime json NOT NULL
  );
  CREATE TABLE IF NOT EXISTS teamour_private.lookup (
    kind text NOT NULL,
    lookup_key text NOT NULL,
    workspace_id text NOT NULL REFERENCES teamour_private.workspaces ON DELETE CASCADE,
    expires_at bigint,
    PRIMARY KEY (kind, lookup_key),
    CHECK ((kind = 'email') = (expires_at IS NULL))
  );
  CREATE INDEX IF NOT EXISTS lookup_workspace ON teamour_private.lookup (workspace_id);
  CREATE TABLE IF NOT EXISTS teamour_private.throttle (
    digest text PRIMARY KEY,
    attempts integer NOT NULL,
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS throttle_expiry ON teamour_private.throttle (expires_at);
  CREATE TABLE IF NOT EXISTS teamour_private.backups (
    workspace_id text NOT NULL REFERENCES teamour_private.workspaces ON DELETE CASCADE,
    day date NOT NULL,
    saved_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    state jsonb NOT NULL,
    PRIMARY KEY (workspace_id, day)
  );
  CREATE TABLE IF NOT EXISTS teamour_private.push (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    public_key text NOT NULL,
    private_key text NOT NULL
  );
`

export class CloudStoreError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

const normalizeEmail = (email) => email.trim().toLowerCase()

// Tokens have already been hashed by the server. Pending invitations reserve
// no email address. Only activating an account acquires the unique email key.
function lookupRows({ state, runtime }) {
  const rows = []
  for (const { email } of state.accounts) rows.push({ kind: 'email', lookup_key: normalizeEmail(email) })
  for (const [hash, session] of runtime.sessions ?? [])
    rows.push({ kind: 'session', lookup_key: hash, expires_at: session.until })
  for (const [, item] of runtime.links ?? [])
    rows.push({ kind: 'link', lookup_key: item.hash, expires_at: item.expiresAt })
  for (const invite of state.invites ?? [])
    rows.push({ kind: 'link', lookup_key: invite.token, expires_at: invite.until })
  return JSON.stringify(rows)
}

async function load(client, id, lock = false) {
  const { rows } = await client.query(
    `SELECT state::text, runtime::text, saved_at AS saved,
            day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date AS backed_up
     FROM teamour_private.workspaces w
     LEFT JOIN (
       SELECT saved_at, day FROM teamour_private.backups
       WHERE workspace_id = $1 ORDER BY day DESC LIMIT 1
     ) latest ON true
     WHERE w.id = $1` + (lock ? ' FOR UPDATE OF w' : ''),
    [id],
  )
  return rows[0]
}

function decode(row) {
  if (!row) return null
  return {
    state: JSON.parse(row.state),
    runtime: JSON.parse(row.runtime),
    backupAt: row.saved ? new Date(row.saved).getTime() : null,
  }
}

async function empty(client) {
  const { rows } = await client.query('SELECT 1 FROM teamour_private.workspaces LIMIT 1')
  return !rows.length
}

// Save the first successful change of each UTC day inside its transaction.
// A scheduled run also covers inactive workspaces, without replacing that copy.
async function snapshot(client, id = null) {
  const { rowCount } = await client.query(
    `INSERT INTO teamour_private.backups (workspace_id, day, state)
     SELECT id, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date,
            state::jsonb || jsonb_build_object('invites', '[]'::jsonb,
                                              'savedAt', CURRENT_TIMESTAMP, 'snapshotVersion', 2)
     FROM teamour_private.workspaces w
     WHERE ($1::text IS NULL OR id = $1)
       AND NOT EXISTS (SELECT 1 FROM teamour_private.backups
                       WHERE workspace_id = w.id AND day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date)
     ORDER BY id ON CONFLICT (workspace_id, day) DO NOTHING`,
    [id],
  )
  await client.query(
    `DELETE FROM teamour_private.backups WHERE (workspace_id, day) IN (
       SELECT workspace_id, day FROM (
         SELECT workspace_id, day, row_number() OVER (PARTITION BY workspace_id ORDER BY day DESC) AS n
         FROM teamour_private.backups WHERE $1::text IS NULL OR workspace_id = $1
       ) ranked WHERE n > 7
     )`,
    [id],
  )
  return rowCount
}

const pruneThrottle = 'DELETE FROM teamour_private.throttle WHERE expires_at <= CURRENT_TIMESTAMP'

export function createCloudStore(pool) {
  async function transaction(work) {
    const client = await pool.connect()
    let discard = false
    try {
      await client.query('BEGIN')
      const result = await work(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch {
        discard = true
      }
      if (error.code === '23505')
        throw new CloudStoreError(409, 'Ruang kerja, email, atau tautan sudah digunakan.')
      if (['22P05', '22P02', '22021'].includes(error.code))
        throw new CloudStoreError(400, 'Periksa teks yang berisi karakter tidak didukung.')
      throw error
    } finally {
      client.release(discard)
    }
  }

  let initializing
  function init() {
    return (initializing ??= transaction(async (client) => {
      await client.query(schema)
    }).catch((error) => {
      initializing = undefined
      throw error
    }))
  }

  async function find(kind, key) {
    await init()
    const { rows } = await pool.query(
      `SELECT workspace_id FROM teamour_private.lookup WHERE kind = $1 AND lookup_key = $2
       AND (expires_at IS NULL OR expires_at > extract(epoch FROM statement_timestamp()) * 1000)`,
      [kind, key],
    )
    return rows[0]?.workspace_id ?? null
  }

  async function mutate(id, change, { create = false, onlyIfEmpty = false } = {}) {
    await init()
    return transaction(async (client) => {
      if (onlyIfEmpty) {
        // The initial setup token is single-use even across parallel registrations.
        await client.query('LOCK TABLE teamour_private.workspaces IN SHARE ROW EXCLUSIVE MODE')
        if (!(await empty(client))) throw new CloudStoreError(409, 'Ruang kerja sudah dibuat.')
      }
      const row = await load(client, id, true)
      if (create && row) throw new CloudStoreError(409, 'Ruang kerja sudah dibuat.')
      if (!create && !row) throw new CloudStoreError(404, 'Ruang kerja tidak ditemukan.')
      const previous = decode(row)
      const oldIndex = previous && lookupRows(previous)
      const { record, result } = await change(previous)
      if (!record) return result

      const { sessions, links, personalRevision, attempts, adviceTimes } = record.runtime
      const state = JSON.stringify(record.state)
      const runtime = JSON.stringify({ sessions, links, personalRevision, attempts, adviceTimes })
      // Logging in or expiring a session should not rewrite megabytes of attachments.
      if (create || state !== row.state) {
        await client.query(
          create
            ? 'INSERT INTO teamour_private.workspaces (id, state, runtime) VALUES ($1, $2, $3)'
            : 'UPDATE teamour_private.workspaces SET state = $2, runtime = $3 WHERE id = $1',
          [id, state, runtime],
        )
      } else if (runtime !== row.runtime) {
        await client.query('UPDATE teamour_private.workspaces SET runtime = $2 WHERE id = $1', [
          id,
          runtime,
        ])
      } else return result
      const index = lookupRows(record)
      if (index !== oldIndex) {
        if (!create)
          await client.query('DELETE FROM teamour_private.lookup WHERE workspace_id = $1', [id])
        await client.query(
          `INSERT INTO teamour_private.lookup (workspace_id, kind, lookup_key, expires_at)
           SELECT $1, kind, lookup_key, expires_at
           FROM json_to_recordset($2::json) AS items(kind text, lookup_key text, expires_at bigint)
           ORDER BY kind, lookup_key`,
          [id, index],
        )
      }
      if (!row?.backed_up) await snapshot(client, id)
      return result
    })
  }

  let nextCleanup = 0
  async function throttle(key, max, seconds) {
    if (!Number.isInteger(max) || max < 1 || !Number.isFinite(seconds) || seconds <= 0) return false
    await init()
    if (Date.now() >= nextCleanup) {
      nextCleanup = Date.now() + 60000
      await pool.query(pruneThrottle)
    }
    const digest = createHash('sha256').update(key).digest('hex')
    const { rows } = await pool.query(
      `INSERT INTO teamour_private.throttle AS t (digest, attempts, expires_at)
       VALUES ($1, 1, statement_timestamp() + $3 * interval '1 second')
       ON CONFLICT (digest) DO UPDATE SET
         attempts = CASE WHEN t.expires_at <= statement_timestamp() THEN 1 ELSE t.attempts + 1 END,
         expires_at = CASE WHEN t.expires_at <= statement_timestamp()
           THEN excluded.expires_at ELSE t.expires_at END
       WHERE t.attempts < $2 OR t.expires_at <= statement_timestamp()
       RETURNING 1`,
      [digest, max, seconds],
    )
    return !!rows.length
  }

  async function backup() {
    await init()
    return transaction(async (client) => {
      const count = await snapshot(client)
      await client.query(pruneThrottle)
      return count
    })
  }

  async function getPushKeys(makeKeys) {
    await init()
    const select =
      'SELECT public_key AS "publicKey", private_key AS "privateKey" FROM teamour_private.push'
    const existing = await pool.query(select)
    if (existing.rows.length) return existing.rows[0]
    const { publicKey, privateKey } = makeKeys()
    await pool.query(
      'INSERT INTO teamour_private.push (public_key, private_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [publicKey, privateKey],
    )
    return (await pool.query(select)).rows[0]
  }

  return {
    init,
    findEmail: (email) => find('email', normalizeEmail(email)),
    findSession: (hash) => find('session', hash),
    findLink: (hash) => find('link', hash),
    async isEmpty() {
      await init()
      return empty(pool)
    },
    async read(id) {
      await init()
      return decode(await load(pool, id))
    },
    mutate,
    throttle,
    backup,
    getPushKeys,
  }
}
