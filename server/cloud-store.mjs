import {
  membershipSchema,
  directory,
  moveBetweenSpaces,
  synchronizeIdentity,
  updateMemberships,
} from './memberships.mjs'
import { createHash } from 'node:crypto'
import { supportMetrics, supportSchema, siteSupport } from './site-support.mjs'
import { accountAudit, changeAccount, listAccounts } from './site-accounts.mjs'

const ready = `
  SELECT 1 FROM pg_catalog.pg_attribute
  WHERE attrelid = to_regclass('teamour_private.workspaces')
    AND attname = 'poll_xid' AND NOT attisdropped
    AND to_regclass('teamour_private.memberships') IS NOT NULL
    AND to_regclass('teamour_private.registration') IS NOT NULL
    AND to_regclass('teamour_private.site_account_audit') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute
      WHERE attrelid = to_regclass('teamour_private.site_support')
        AND attname = 'rated_at' AND NOT attisdropped
    )
`

// Serialize DDL across simultaneous cold starts. The lock ends with the
// transaction, so pooled connections do not retain any session-level locks.
const schema = () => `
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
  ${membershipSchema}
  ${supportSchema};
  CREATE TABLE IF NOT EXISTS teamour_private.site_account_audit (
    actor text NOT NULL,
    target text NOT NULL,
    action text NOT NULL,
    reason text NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT statement_timestamp()
  );
  CREATE TABLE IF NOT EXISTS teamour_private.registration (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    paused boolean NOT NULL DEFAULT false,
    revision bigint NOT NULL DEFAULT 0,
    changed_at timestamptz,
    actor text
  );
  INSERT INTO teamour_private.registration DEFAULT VALUES ON CONFLICT DO NOTHING;
  ALTER TABLE teamour_private.lookup
    ADD COLUMN IF NOT EXISTS session_user_id text,
    ADD COLUMN IF NOT EXISTS personal_revision text;
  ALTER TABLE teamour_private.workspaces
    ADD COLUMN IF NOT EXISTS revision text,
    ADD COLUMN IF NOT EXISTS poll_xid xid;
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
  const personal = new Map(runtime.personalRevision)
  const active = new Set()
  const members = new Set((state.space?.users ?? state.accounts).map((u) => u.id))
  for (const { email, id, suspendedAt, linked } of state.accounts) {
    if (!linked) rows.push({ kind: 'email', lookup_key: normalizeEmail(email) })
    if (!suspendedAt && members.has(id)) active.add(id)
  }
  for (const [hash, session] of runtime.sessions ?? []) {
    if (!active.has(session.id)) continue
    rows.push({
      kind: 'session',
      lookup_key: hash,
      expires_at: session.until,
      session_user_id: session.id,
      personal_revision: personal.get(session.id) ?? '',
    })
  }
  for (const [, item] of runtime.links ?? [])
    rows.push({ kind: 'link', lookup_key: item.hash, expires_at: item.expiresAt })
  for (const invite of state.invites ?? [])
    rows.push({
      kind: 'link',
      lookup_key: invite.token,
      expires_at: invite.until,
      invite_email: invite.reference ? invite.email : undefined,
    })
  return rows
}

// Change only affected index entries. Never upsert another workspace's keys.
async function updateLookup(client, id, before, after) {
  let add = after
  if (before) {
    const key = (r) => r.kind + '/' + r.lookup_key
    const removed = new Map(before.map((r) => [key(r), r]))
    add = after.filter((r) => {
      const previous = removed.get(key(r))
      if (
        !previous ||
        previous.expires_at !== r.expires_at ||
        previous.session_user_id !== r.session_user_id ||
        previous.personal_revision !== r.personal_revision ||
        previous.invite_email !== r.invite_email
      )
        return true
      removed.delete(key(r))
      return false
    })
    if (removed.size)
      await client.query(
        `DELETE FROM teamour_private.lookup l
       USING json_to_recordset($2::json) AS old(kind text, lookup_key text)
       WHERE l.workspace_id = $1 AND l.kind = old.kind AND l.lookup_key = old.lookup_key`,
        [id, JSON.stringify([...removed.values()])],
      )
  }
  if (add.length)
    await client.query(
      `INSERT INTO teamour_private.lookup
       (workspace_id, kind, lookup_key, expires_at, session_user_id, personal_revision, invite_email)
     SELECT $1, kind, lookup_key, expires_at, session_user_id, personal_revision, invite_email
       FROM json_to_recordset($2::json) AS items(
         kind text, lookup_key text, expires_at bigint, session_user_id text, personal_revision text, invite_email text)
       ORDER BY kind, lookup_key`,
      [id, JSON.stringify(add)],
    )
}

export async function load(client, id, lock = false) {
  const { rows } = await client.query(
    `SELECT state::text, runtime::text, saved_at AS saved, w.poll_xid = w.xmin AS indexed,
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

export function decode(row) {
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
const throttleDigest = (key) => createHash('sha256').update(key).digest('hex')
const registrationFields = `
  paused, revision::text, floor(extract(epoch FROM changed_at) * 1000)::float8 AS "changedAt"`

export async function transaction(pool, work) {
  const client = await pool.connect()
  let discard = false
  try {
    await client.query("BEGIN; SET LOCAL lock_timeout = '4s'; SET LOCAL statement_timeout = '15s'")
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
    if (['55P03', '57014', '40P01', '40001'].includes(error.code))
      throw new CloudStoreError(
        503,
        'Ruang kerja sedang sibuk. Tunggu sebentar dan periksa perubahan terbaru.',
      )
    throw error
  } finally {
    client.release(discard)
  }
}

export async function saveRecord(
  client,
  id,
  row,
  record,
  oldIndex = row?.indexed ? lookupRows(decode(row)) : null,
  { synchronized = false, revoke } = {},
) {
  const oldAccounts = row ? JSON.parse(row.state).accounts : []
  if (!synchronized && row) await synchronizeIdentity(client, id, oldAccounts, record, revoke)
  const create = !row
  const { sessions, links, personalRevision, attempts, adviceTimes } = record.runtime
  const state = JSON.stringify(record.state)
  const runtime = JSON.stringify({ sessions, links, personalRevision, attempts, adviceTimes })
  // Logging in or expiring a session should not rewrite megabytes of attachments.
  if (create || state !== row.state) {
    await client.query(
      create
        ? `INSERT INTO teamour_private.workspaces (id, state, runtime, revision, poll_xid)
               VALUES ($1, $2, $3, $4, pg_current_xact_id()::xid)`
        : `UPDATE teamour_private.workspaces
               SET state = $2, runtime = $3, revision = $4, poll_xid = pg_current_xact_id()::xid
               WHERE id = $1`,
      [id, state, runtime, record.state.revision],
    )
  } else if (runtime !== row.runtime || !row.indexed) {
    await client.query(
      `UPDATE teamour_private.workspaces
           SET runtime = $2, revision = $3, poll_xid = pg_current_xact_id()::xid WHERE id = $1`,
      [id, runtime, record.state.revision],
    )
  } else return
  if (!create && !oldIndex)
    await client.query('DELETE FROM teamour_private.lookup WHERE workspace_id = $1', [id])
  await updateLookup(client, id, oldIndex, lookupRows(record))
  await updateMemberships(client, id, oldAccounts, record.state.accounts)
  if (!row?.backed_up) await snapshot(client, id)
}

export function createCloudStore(pool) {
  const run = (work) => transaction(pool, work)
  let initializing
  function init() {
    return (initializing ??= (async () => {
      const client = await pool.connect()
      try {
        if ((await client.query(ready)).rows.length) return
      } finally {
        client.release()
      }
      await run((conn) => conn.query(schema()))
    })().catch((error) => {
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

  // Only share an in-flight read of the same database row version. Each session
  // still gets its own permission checks and filtered response in the handler.
  const pendingReads = new Map()
  function readVersion(id, version) {
    const key = id + '/' + version
    if (!pendingReads.has(key)) {
      const pending = load(pool, id)
        .then(decode)
        .finally(() => pendingReads.delete(key))
      pendingReads.set(key, pending)
    }
    return pendingReads.get(key)
  }

  // xmin changes on every row replacement. Legacy and restored rows safely
  // fall back to the full handler until this version has rebuilt their index.
  async function pollSession(hash, { user, revision, personal, loadChanges = false }) {
    await init()
    const { rows } = await pool.query(
      `SELECT w.id, w.xmin::text AS version, (w.poll_xid = w.xmin AND w.revision = $2
                AND l.session_user_id = $3 AND l.personal_revision = $4) IS TRUE AS unchanged
       FROM teamour_private.lookup l
       JOIN teamour_private.workspaces w ON w.id = l.workspace_id
       WHERE l.kind = 'session' AND l.lookup_key = $1
         AND l.expires_at > GREATEST(extract(epoch FROM statement_timestamp()) * 1000, $5::bigint)`,
      [hash, revision, user, personal ?? '', Date.now()],
    )
    if (!rows.length) return null
    const { id, version, unchanged } = rows[0]
    if (loadChanges && !unchanged) return { id, unchanged, record: await readVersion(id, version) }
    return { id, unchanged }
  }

  async function mutate(id, change, { create = false, onlyIfEmpty = false } = {}) {
    await init()
    return run(async (client) => {
      if (onlyIfEmpty) {
        // The initial setup token is single-use even across parallel registrations.
        await client.query('LOCK TABLE teamour_private.workspaces IN SHARE ROW EXCLUSIVE MODE')
      }
      const row = await load(client, id, true)
      if (create) {
        // New workspaces may proceed together, but a pause must wait for them to commit.
        const { rows } = await client.query('SELECT paused FROM teamour_private.registration FOR SHARE')
        if (rows[0]?.paused !== false)
          throw new CloudStoreError(
            403,
            'Pendaftaran ruang baru dijeda. Gunakan undangan atau masuk ke akun Anda.',
          )
      }
      if (onlyIfEmpty && !(await empty(client)))
        throw new CloudStoreError(409, 'Ruang kerja sudah dibuat.')
      if (create && row) throw new CloudStoreError(409, 'Ruang kerja sudah dibuat.')
      if (!create && !row) throw new CloudStoreError(404, 'Ruang kerja tidak ditemukan.')
      const previous = decode(row)
      const oldIndex = row?.indexed ? lookupRows(previous) : null
      const { record, result } = await change(previous)
      if (!record) return result

      await saveRecord(client, id, row, record, oldIndex)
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
    const digest = throttleDigest(key)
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

  async function siteStats() {
    await init()
    // Project only the two needed arrays and aggregate them separately to avoid multiplying counts.
    const { rows } = await pool.query(
      `SELECT count(*)::int AS workspaces,
              coalesce(sum(a.accounts), 0)::int AS accounts,
              coalesce(sum(a.verified), 0)::int AS verified,
              coalesce(sum(a.suspended), 0)::int AS suspended,
              (SELECT count(*)::int FROM teamour_private.lookup
               WHERE kind = 'session' AND expires_at > extract(epoch FROM statement_timestamp()) * 1000)
                AS sessions,
              (SELECT count(*)::int FROM teamour_private.backups
               WHERE day = (statement_timestamp() AT TIME ZONE 'UTC')::date) AS "backedUpToday",
              coalesce(sum(t.pending), 0)::int AS "openTickets",
              (SELECT count(*)::int FROM teamour_private.site_support WHERE closed_at IS NULL) AS "siteTickets",
              coalesce((SELECT attempts FROM teamour_private.throttle
                        WHERE digest = $1 AND expires_at > statement_timestamp()), 0) AS "aiUsed"
       FROM teamour_private.workspaces w
       CROSS JOIN LATERAL json_to_record(w.state) AS data(accounts json, support json)
       CROSS JOIN LATERAL (
         SELECT count(*) AS accounts, count(nullif("verifiedAt", 0)) AS verified,
                count(nullif("suspendedAt", 0)) AS suspended
         FROM json_to_recordset(data.accounts) AS member("verifiedAt" bigint, "suspendedAt" bigint, linked boolean) WHERE linked IS NOT TRUE
       ) a
       CROSS JOIN LATERAL (
         SELECT count(*) AS pending
         FROM json_to_recordset(data.support) AS ticket("closedAt" bigint)
         WHERE nullif("closedAt", 0) IS NULL
       ) t`,
      [throttleDigest('ai-total/' + Math.floor(Date.now() / 86400000))],
    )
    return rows[0]
  }

  async function registrationState() {
    await init()
    const { rows } = await pool.query(`SELECT ${registrationFields} FROM teamour_private.registration`)
    return rows[0]
  }

  async function setRegistration({ paused, revision, actor, workspaceId, authorize }) {
    await init()
    return run(async (client) => {
      if (authorize) await authorize(decode(await load(client, workspaceId, true)))
      if (
        typeof paused !== 'boolean' ||
        typeof revision !== 'string' ||
        typeof actor !== 'string' ||
        !actor.trim()
      )
        throw new CloudStoreError(400, 'Periksa pengaturan pendaftaran.')
      const { rows } = await client.query(
        `UPDATE teamour_private.registration
         SET paused = $1, revision = revision + 1, changed_at = statement_timestamp(), actor = $3
         WHERE revision::text = $2 RETURNING ${registrationFields}`,
        [paused, revision, actor],
      )
      if (!rows.length)
        throw new CloudStoreError(
          409,
          'Pengaturan pendaftaran berubah. Muat ulang sebelum mencoba lagi.',
        )
      return rows[0]
    })
  }

  async function backup() {
    await init()
    return run(async (client) => {
      const count = await snapshot(client)
      await client.query(pruneThrottle)
      return count
    })
  }

  async function siteBackup({ workspaceId, authorize }) {
    await init()
    return run(async (client) => {
      // Re-check the admin's current session under lock before filling today's missing copies.
      await authorize(decode(await load(client, workspaceId, true)))
      return snapshot(client)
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
    pollSession,
    directory: (id, key) => directory(pool, id, key),
    move: (params, change) => moveBetweenSpaces(pool, params, change),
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
    listAccounts: (options) => listAccounts(pool, options),
    changeAccount: (options) => changeAccount(pool, options),
    accountAudit: () => accountAudit(pool),
    siteSupport: (options) => siteSupport(pool, options),
    supportMetrics: () => supportMetrics(pool),
    siteBackup,
    siteStats,
    registrationState,
    setRegistration,
    backup,
    getPushKeys,
  }
}
