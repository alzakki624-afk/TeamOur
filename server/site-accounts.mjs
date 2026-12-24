import { randomUUID } from 'node:crypto'
import { CloudStoreError, decode, load, saveRecord, transaction } from './cloud-store.mjs'
import { siteReference } from './site-admin.mjs'
import { containsPrivateText } from './site-support.mjs'

const serviceId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const controls = /[\p{Cc}\p{Bidi_Control}]/u
const stale = () => new CloudStoreError(409, 'Status akun berubah. Muat ulang daftar akun.')

export async function listAccounts(pool, { query = '', offset = 0 } = {}) {
  if (
    typeof query !== 'string' ||
    query.length > 254 ||
    controls.test(query) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 2147483647
  )
    throw new CloudStoreError(400, 'Periksa pencarian dan halaman akun.')
  // Keep internal user IDs local to each workspace. Mask email before returning any rows.
  const { rows } = await pool.query(
    `WITH matching AS (
       SELECT w.id AS workspace_id, a.id AS user_id, a."serviceId" AS id, u.name,
              CASE WHEN strpos(a.email, '@') > 2 THEN left(a.email, 1) ELSE '' END
                || '***@' || split_part(a.email, '@', 2) AS email,
              coalesce(a."verifiedAt", 0) > 0 AS verified,
              coalesce(a."suspendedAt", 0) > 0 AS suspended,
              (a."siteSuspendedAt" > 0 AND a."siteSuspendedAt" = a."suspendedAt") IS TRUE AS "siteSuspended",
              u.role = 'Owner' AS owner
       FROM teamour_private.workspaces w
       CROSS JOIN LATERAL json_to_record(w.state) AS data(accounts json, space json)
       CROSS JOIN LATERAL json_to_recordset(data.accounts)
         AS a(id text, "serviceId" text, linked boolean, email text, "verifiedAt" bigint, "suspendedAt" bigint, "siteSuspendedAt" bigint)
       JOIN LATERAL json_to_recordset(data.space->'users') AS u(id text, name text, role text)
         ON u.id = a.id
       WHERE a.linked IS NOT TRUE AND a."serviceId" IS NOT NULL AND
         ($1 = '' OR a."serviceId" = lower($1) OR lower(a.email) = lower($1)
          OR (strpos($1, '@') = 0 AND $1 !~* '^[a-f0-9-]{36}$' AND strpos(lower(u.name), lower($1)) > 0))
     ), page AS (
       SELECT * FROM matching ORDER BY lower(name), id LIMIT 20 OFFSET $2
     )
     SELECT (SELECT count(*)::int FROM matching) AS total,
            coalesce(json_agg(item ORDER BY lower(item.name), item.id), '[]'::json) AS rows
     FROM (
       SELECT p.id, p.name, p.email, p.verified, p.suspended, p."siteSuspended", p.owner,
              (SELECT count(*)::int FROM teamour_private.lookup l
               WHERE (l.workspace_id = p.workspace_id OR EXISTS (
                  SELECT 1 FROM teamour_private.memberships m WHERE m.principal=p.id AND
                  m.workspace_id=l.workspace_id AND m.local_id=l.session_user_id
               )) AND l.kind = 'session'
                 AND l.expires_at > extract(epoch FROM statement_timestamp()) * 1000
                 AND (l.workspace_id <> p.workspace_id OR coalesce(l.session_user_id, (
                   SELECT s->1->>'id' FROM teamour_private.workspaces w
                   CROSS JOIN LATERAL json_array_elements(w.runtime->'sessions') s
                   WHERE w.id = p.workspace_id AND s->>0 = l.lookup_key LIMIT 1
                 )) = p.user_id)) AS sessions
       FROM page p
     ) item`,
    [query.trim(), offset],
  )
  return rows[0]
}

export async function accountAudit(pool) {
  const { rows } = await pool.query(
    `SELECT target, action, reason, floor(extract(epoch FROM changed_at) * 1000)::float8 AS at
     FROM teamour_private.site_account_audit ORDER BY changed_at DESC LIMIT 20`,
  )
  return { rows }
}

export async function changeAccount(pool, { target, action, reason, actor, authorize, workspaceId }) {
  if (
    typeof target !== 'string' ||
    !serviceId.test(target) ||
    !['suspend', 'restore', 'logout'].includes(action) ||
    typeof reason !== 'string' ||
    reason.length > 500 ||
    [...reason.trim()].length < 5 ||
    controls.test(reason) ||
    containsPrivateText(reason)
  )
    throw new CloudStoreError(400, 'Periksa akun, tindakan dan alasan sepanjang 5 sampai 500 karakter.')
  if (
    typeof actor !== 'string' ||
    !/^[a-f0-9]{64}$/.test(actor) ||
    typeof workspaceId !== 'string' ||
    !workspaceId ||
    typeof authorize !== 'function'
  )
    throw new CloudStoreError(403, 'Panel ini khusus admin situs.')
  return transaction(pool, async (client) => {
    const { rows } = await client.query(
      `SELECT w.id FROM teamour_private.workspaces w
       CROSS JOIN LATERAL json_to_recordset(w.state->'accounts') a("serviceId" text, linked boolean)
       WHERE a.linked IS NOT TRUE AND a."serviceId" = $1 LIMIT 2`,
      [target],
    )
    const id = rows.length === 1 ? rows[0].id : null
    // Acquire both locks in a stable order, including when the admin belongs to the target room.
    const locked = new Map()
    for (const key of [...new Set([workspaceId, id].filter(Boolean))].sort())
      locked.set(key, await load(client, key, true))
    const caller = decode(locked.get(workspaceId))
    const admin = await authorize(caller)
    if (siteReference(admin) !== actor) throw new CloudStoreError(403, 'Panel ini khusus admin situs.')
    if (admin.serviceId === target)
      throw new CloudStoreError(403, 'Admin situs tidak dapat mengubah aksesnya sendiri.')
    const row = locked.get(id)
    const record = decode(row)
    const targets = record?.state.accounts.filter((account) => account.serviceId === target)
    if (targets?.length !== 1) throw stale()
    const account = targets[0]
    if (!record.state.space.users.some((user) => user.id === account.id)) throw stale()
    const sessions = record.runtime.sessions ?? []
    if (action === 'logout') {
      if (!sessions.some(([, s]) => s.id === account.id && s.until > Date.now())) {
        const { rows } = await client.query(
          `SELECT 1 FROM teamour_private.lookup l JOIN teamour_private.memberships m
          ON m.workspace_id=l.workspace_id AND m.local_id=l.session_user_id WHERE m.principal=$1
          AND l.kind='session' AND l.expires_at > $2 LIMIT 1`,
          [target, Date.now()],
        )
        if (!rows.length) throw stale()
      }
    } else {
      if (action === 'suspend') {
        if (account.suspendedAt) throw stale()
        account.suspendedAt = account.siteSuspendedAt = Date.now()
      } else {
        if (!account.suspendedAt) throw stale()
        if (account.siteSuspendedAt !== account.suspendedAt)
          throw new CloudStoreError(409, 'Penangguhan ini hanya dapat dipulihkan oleh operator ruang.')
        delete account.suspendedAt
        delete account.siteSuspendedAt
      }
      record.state.revision = randomUUID()
      // A link issued before suspension must remain invalid after restoration.
      record.runtime.links = record.runtime.links?.filter(
        ([key, item]) => key !== account.id + '/' + item.purpose,
      )
    }
    record.runtime.sessions = sessions.filter(([, s]) => s.id !== account.id)
    await saveRecord(client, id, row, record, undefined, { revoke: target })
    await client.query(
      `INSERT INTO teamour_private.site_account_audit (actor, target, action, reason)
       VALUES ($1, $2, $3, $4)`,
      [actor, target, action, reason.trim()],
    )
    return { ok: true }
  })
}
