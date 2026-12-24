import { randomUUID, timingSafeEqual } from 'node:crypto'
import { requireThat } from './access.mjs'
import { decode, load, saveRecord, transaction } from './cloud-store.mjs'

// Only an account's first space stores the password. Additional memberships
// have local user IDs and roles, bound to the same immutable service identity.
export const membershipSchema = `
  CREATE TABLE IF NOT EXISTS teamour_private.memberships (
    principal text NOT NULL,
    workspace_id text NOT NULL REFERENCES teamour_private.workspaces ON DELETE CASCADE,
    local_id text NOT NULL,
    PRIMARY KEY (principal, workspace_id),
    UNIQUE (workspace_id, local_id)
  );
  ALTER TABLE teamour_private.lookup ADD COLUMN IF NOT EXISTS invite_email text;
  CREATE INDEX IF NOT EXISTS lookup_invites ON teamour_private.lookup (invite_email)
    WHERE invite_email IS NOT NULL;
`

function active(record, key) {
  const session = record?.runtime.sessions.find(([hash]) => hash === key)?.[1]
  const account = record?.state.accounts.find((a) => a.id === session?.id)
  requireThat(
    session?.until > Date.now() &&
      account?.serviceId &&
      !account.suspendedAt &&
      record.state.space.users.some((u) => u.id === account.id),
    'Sesi berakhir. Masuk kembali.',
    401,
  )
  return account
}

async function otherSpaces(client, principal) {
  const { rows } = await client.query(
    'SELECT workspace_id FROM teamour_private.memberships WHERE principal = $1 ORDER BY workspace_id',
    [principal],
  )
  return rows.map((r) => r.workspace_id)
}

export async function directory(pool, id, key) {
  const current = active(decode(await load(pool, id)), key)
  const { rows: spaces } = await pool.query(
    `WITH owned AS (
       SELECT workspace_id FROM teamour_private.lookup WHERE kind = 'email' AND lookup_key = $1
       UNION SELECT workspace_id FROM teamour_private.memberships WHERE principal = $2
     )
     SELECT w.id, w.id = $3 AS current, w.state->'space'->>'name' AS name,
            w.state->'space'->>'type' AS type, u.role, (a.linked IS NOT TRUE) AS primary
     FROM owned JOIN teamour_private.workspaces w ON w.id = owned.workspace_id
     CROSS JOIN LATERAL json_to_recordset(w.state->'accounts') a(id text, "serviceId" text, linked boolean, "suspendedAt" bigint)
     JOIN LATERAL json_to_recordset(w.state->'space'->'users') u(id text, role text) ON u.id=a.id
     WHERE a."serviceId" = $2 AND a."suspendedAt" IS NULL
     ORDER BY (w.id = $3) DESC, name, w.id`,
    [current.email, current.serviceId, id],
  )
  const invitations = current.verifiedAt
    ? (
        await pool.query(
          `SELECT w.id, w.state->'space'->>'name' AS name, w.state->'space'->>'type' AS type,
       i.reference, i.until::float8 AS until, u.role, owner.name AS owner
     FROM teamour_private.lookup l JOIN teamour_private.workspaces w ON w.id = l.workspace_id
     CROSS JOIN LATERAL json_to_recordset(w.state->'invites') i(id text, token text, email text, reference text, until bigint)
     JOIN LATERAL json_to_recordset(w.state->'space'->'users') u(id text, role text, email text) ON u.id=i.id
     JOIN LATERAL json_to_recordset(w.state->'space'->'users') owner(name text, role text) ON owner.role='Owner'
     WHERE l.invite_email=$1 AND l.kind='link' AND l.lookup_key=i.token AND i.email=$1 AND u.email=$1
       AND i.reference IS NOT NULL AND i.until > $2 AND (w.state->'space'->>'archived') IS DISTINCT FROM 'true'
     ORDER BY i.until LIMIT 100`,
          [current.email, Date.now()],
        )
      ).rows
    : []
  return { spaces, invitations, verified: !!current.verifiedAt }
}

// Lock both records in a stable order, validate again and rotate the session
// only after the destination has accepted the request.
export function moveBetweenSpaces(pool, { source, target, create, key, proof, email, userId }, enter) {
  requireThat(source && target && source !== target, 'Anda sudah berada di ruang ini.', 409)
  return transaction(pool, async (client) => {
    const rows = new Map()
    for (const id of [source, target].sort()) rows.set(id, await load(client, id, true))
    const from = decode(rows.get(source))
    const destination = decode(rows.get(target))
    const account = proof
      ? from?.state.accounts.find((a) => !a.linked && a.email === email)
      : active(from, key)
    if (proof) {
      requireThat(
        account?.salt === proof.salt &&
          !!account.hash &&
          timingSafeEqual(proof.hash, Buffer.from(account.hash, 'hex')),
        'Email atau kata sandi tidak cocok.',
        401,
      )
    } else requireThat(account.id === userId, 'Akun berubah. Muat ulang halaman.', 409)
    requireThat(account.serviceId && !account.suspendedAt, 'Akses akun ditangguhkan.', 403)
    requireThat(
      account.verifiedAt,
      'Verifikasi email di Profil saya sebelum bergabung ke ruang lain.',
      403,
    )
    const member = from.state.space.users.find((u) => u.id === account.id)
    requireThat(member, 'Akun tidak tersedia.', 403)
    if (create) {
      const { rows } = await client.query('SELECT paused FROM teamour_private.registration FOR SHARE')
      requireThat(!destination && rows[0]?.paused === false, 'Pendaftaran ruang baru dijeda.', 403)
    } else requireThat(destination, 'Ruang tidak tersedia.', 404)
    const { record, result } = await enter(destination, account, member)
    if (!record || !result.ok) return result
    if (
      !proof ||
      from.runtime.sessions.some(([hash, session]) => hash === key && session.id === account.id)
    ) {
      from.runtime.sessions = from.runtime.sessions.filter(([hash]) => hash !== key)
      await saveRecord(client, source, rows.get(source), from)
    }
    await saveRecord(client, target, rows.get(target), record)
    return result
  })
}

export async function updateMemberships(client, id, old, current) {
  const links = (accounts) => accounts.filter((a) => a.linked).map((a) => [a.serviceId, a.id])
  const next = links(current)
  if (JSON.stringify(links(old)) === JSON.stringify(next)) return
  await client.query('DELETE FROM teamour_private.memberships WHERE workspace_id=$1', [id])
  if (next.length)
    await client.query(
      `INSERT INTO teamour_private.memberships(principal,workspace_id,local_id)
     SELECT m->>0, $1, m->>1 FROM json_array_elements($2::json) m`,
      [id, JSON.stringify(next)],
    )
}

function makeLinked(record, account) {
  account.linked = true
  delete account.salt
  delete account.hash
  record.runtime.links = record.runtime.links?.filter(([key]) => !key.startsWith(account.id + '/'))
}

// If every team had suspended this user, the last team kept their sign-in
// credentials. Restoring another team must make sign-in available there.
async function restoreLogin(client, account) {
  const { rows } = await client.query(
    "SELECT workspace_id FROM teamour_private.lookup WHERE kind='email' AND lookup_key=$1",
    [account.email],
  )
  const id = rows[0]?.workspace_id
  const row = id && (await load(client, id, true))
  const home = decode(row)
  const primary = home?.state.accounts.find((a) => !a.linked && a.serviceId === account.serviceId)
  requireThat(primary, 'Akun berubah. Muat ulang daftar anggota.', 409)
  if (!primary.suspendedAt) return
  requireThat(!primary.siteSuspendedAt, 'Penangguhan ini hanya dapat dipulihkan oleh admin situs.')
  delete account.linked
  Object.assign(account, { salt: primary.salt, hash: primary.hash })
  makeLinked(home, primary)
  home.state.revision = randomUUID()
  await saveRecord(client, id, row, home, undefined, { synchronized: true })
}

export async function synchronizeIdentity(client, id, before, record, revoke) {
  const byPrincipal = new Map(record.state.accounts.map((account) => [account.serviceId, account]))
  for (const old of before) {
    if (!old.serviceId) continue
    const now = byPrincipal.get(old.serviceId)
    if (old.linked) {
      if (old.suspendedAt && !old.siteSuspendedAt && now?.linked && !now.suspendedAt)
        await restoreLogin(client, now)
      continue
    }
    const changed =
      !now ||
      now.hash !== old.hash ||
      now.email !== old.email ||
      now.siteSuspendedAt !== old.siteSuspendedAt ||
      revoke === old.serviceId
    const localBlock = now?.suspendedAt && !now.siteSuspendedAt && !old.suspendedAt
    if (!changed && !localBlock) continue
    const peers = []
    for (const spaceId of await otherSpaces(client, old.serviceId)) {
      if (spaceId === id) continue
      const row = await load(client, spaceId, true)
      const peer = decode(row)
      const a = peer?.state.accounts.find((a) => a.linked && a.serviceId === old.serviceId)
      if (a) peers.push({ spaceId, row, peer, a })
    }
    if (!peers.length) continue
    // Removing a membership must not destroy the remaining user's credentials.
    const promote =
      !now || localBlock ? (peers.find((p) => !p.a.suspendedAt) ?? (!now ? peers[0] : null)) : null
    if (promote)
      await client.query(
        "DELETE FROM teamour_private.lookup WHERE workspace_id=$1 AND kind='email' AND lookup_key=$2",
        [id, old.email],
      )
    if (promote && now) makeLinked(record, now)
    for (const item of peers) {
      const { spaceId, row, peer, a } = item
      if (item === promote) {
        delete a.linked
        Object.assign(a, { salt: old.salt, hash: old.hash })
      }
      if (now && now.email !== old.email) {
        requireThat(
          !peer.state.space.users.some((u) => u.id !== a.id && u.email.toLowerCase() === now.email),
          'Email tersebut sudah dipakai di salah satu ruang Anda.',
          409,
        )
        a.email = now.email
        a.verifiedAt = now.verifiedAt
        peer.state.space.users.find((u) => u.id === a.id).email = now.email
      }
      if (now && now.siteSuspendedAt !== old.siteSuspendedAt) {
        if (now.siteSuspendedAt) {
          if (a.suspendedAt) a.localSuspendedAt = a.suspendedAt
          a.suspendedAt = a.siteSuspendedAt = now.siteSuspendedAt
        } else {
          a.suspendedAt = a.localSuspendedAt
          delete a.localSuspendedAt
          delete a.siteSuspendedAt
        }
      }
      if (changed && now) {
        peer.runtime.sessions = peer.runtime.sessions.filter(([, s]) => s.id !== a.id)
        peer.runtime.links = peer.runtime.links?.filter(([k]) => !k.startsWith(a.id + '/'))
      }
      if (item !== promote && (!changed || !now)) continue
      peer.state.revision = randomUUID()
      await saveRecord(client, spaceId, row, peer, undefined, { synchronized: true })
    }
  }
}
