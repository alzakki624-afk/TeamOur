import { RequestError, requireThat } from './access.mjs'

const categories = ['Akun', 'Sinkronisasi', 'Notifikasi', 'Asisten', 'Lainnya']
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const privateText = [
  /\bsk-[\w-]{18,}|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|\bpostgres(?:ql)?:\/\//i,
  /\bBearer\s+\S+|(?:password|kata sandi|token|api[_ -]?key|teamour_session)\s*[:=]\s*\S+/i,
  /(?:^|[^\w-])[\w-]{43}(?![\w-])|\b[a-f0-9]{64}\b/i,
]
export const containsPrivateText = (value) => privateText.some((rule) => rule.test(value))

export const supportSchema = `
  CREATE TABLE IF NOT EXISTS teamour_private.site_support (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id uuid NOT NULL,
    category text NOT NULL CHECK (category IN ('Akun', 'Sinkronisasi', 'Notifikasi', 'Asisten', 'Lainnya')),
    message text NOT NULL CHECK (char_length(message) BETWEEN 5 AND 500),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    reply text CHECK (char_length(reply) BETWEEN 5 AND 500),
    closed_at timestamptz,
    CHECK ((reply IS NULL) = (closed_at IS NULL))
  );
  REVOKE ALL ON teamour_private.site_support FROM PUBLIC;
  CREATE INDEX IF NOT EXISTS site_support_account
    ON teamour_private.site_support (account_id, created_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS site_support_status
    ON teamour_private.site_support ((closed_at IS NOT NULL), created_at DESC, id DESC);
`

function note(value) {
  requireThat(
    typeof value === 'string' &&
      value.length <= 500 &&
      [...value.trim()].length >= 5 &&
      !/[\p{Cc}\p{Bidi_Control}]/u.test(value.replace(/\r?\n/g, '')),
    'Tulis 5 sampai 500 karakter tanpa simbol kontrol.',
    400,
  )
  requireThat(
    !containsPrivateText(value),
    'Hapus kata sandi, kunci akses, dan tautan pribadi dari pesan.',
    400,
  )
  requireThat(!/[^\s@]+@[^\s@]+\.[^\s@]+/.test(value), 'Hapus alamat email dari pesan.', 400)
  return value.trim()
}

async function list(client, accountId, admin, { offset = 0, closed = false }) {
  requireThat(
    Number.isSafeInteger(offset) && offset >= 0 && offset <= 2147483647,
    'Nomor halaman tidak valid.',
    400,
  )
  requireThat(typeof closed === 'boolean', 'Status laporan tidak valid.', 400)
  // Count and page must use the same snapshot, including when the requested page is empty.
  const filter = admin ? '(closed_at IS NOT NULL) = $1' : 'account_id = $1'
  const { rows } = await client.query(
    `WITH tickets AS NOT MATERIALIZED (
       SELECT * FROM teamour_private.site_support WHERE ${filter}
     )
     SELECT (SELECT count(*)::int FROM tickets) AS total,
            coalesce(json_agg(json_strip_nulls(row_to_json(page))), '[]'::json) AS rows
     FROM (
       SELECT id, category, message, account_id AS reference,
              floor(extract(epoch FROM created_at) * 1000)::bigint AS at, reply,
              floor(extract(epoch FROM closed_at) * 1000)::bigint AS "closedAt"
       FROM tickets ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET $2
     ) page`,
    [admin ? closed : accountId, offset],
  )
  return rows[0]
}

async function submit(client, accountId, { category, message }) {
  requireThat(categories.includes(category), 'Pilih kategori bantuan situs.', 400)
  // The sender's workspace lock serializes simultaneous submissions by the same account.
  const result = await client.query(
    `INSERT INTO teamour_private.site_support (account_id, category, message)
     SELECT $1, $2, $3 WHERE (
       SELECT count(*) FROM teamour_private.site_support WHERE account_id = $1 AND closed_at IS NULL
     ) < 3`,
    [accountId, category, note(message)],
  )
  requireThat(result.rowCount, 'Tunggu jawaban untuk salah satu laporan sebelumnya.', 429)
  return { ok: true }
}

async function respond(client, { id, reply }) {
  requireThat(typeof id === 'string' && uuid.test(id), 'Pilih laporan situs.', 400)
  const result = await client.query(
    `UPDATE teamour_private.site_support SET reply = $2, closed_at = statement_timestamp()
     WHERE id = $1 AND closed_at IS NULL`,
    [id, note(reply)],
  )
  if (!result.rowCount) {
    const ticket = await client.query('SELECT 1 FROM teamour_private.site_support WHERE id = $1', [id])
    requireThat(ticket.rowCount, 'Laporan situs tidak ditemukan.', 404)
    throw new RequestError(409, 'Laporan situs sudah dijawab.')
  }
  return { ok: true }
}

export async function siteSupport(
  pool,
  { accountId, admin, method, payload = {}, workspaceId, authorize },
) {
  requireThat(typeof accountId === 'string' && uuid.test(accountId) && typeof admin === 'boolean')
  requireThat(typeof workspaceId === 'string' && typeof authorize === 'function')
  requireThat(method === 'GET' || method === 'POST', 'Metode tidak tersedia.', 405)
  requireThat(payload && typeof payload === 'object' && !Array.isArray(payload), 'Periksa isian.', 400)
  const client = await pool.connect()
  let discard = false
  try {
    await client.query("BEGIN; SET LOCAL lock_timeout = '4s'; SET LOCAL statement_timeout = '15s'")
    // Only read the caller's authorization data. Room tickets and project data stay in the workspace.
    const { rows } = await client.query(
      `SELECT state->'accounts' AS accounts, state->'space'->'users' AS users,
              runtime->'sessions' AS sessions
       FROM teamour_private.workspaces WHERE id = $1 FOR ${method === 'GET' ? 'SHARE' : 'UPDATE'}`,
      [workspaceId],
    )
    const row = rows[0]
    requireThat(row, 'Silakan masuk kembali.', 401)
    const account = row.accounts.find((a) => a.serviceId === accountId)
    const user = row.users.find((u) => u.id === account?.id)
    requireThat(account?.verifiedAt && !account.suspendedAt && user)
    const allowed = await authorize({
      state: { accounts: [account], space: { users: [user] } },
      runtime: { sessions: row.sessions.filter(([, session]) => session.id === user.id) },
    })
    requireThat(allowed !== false)
    const result =
      method === 'GET'
        ? await list(client, accountId, admin, payload)
        : admin
          ? await respond(client, payload)
          : await submit(client, accountId, payload)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      discard = true
    }
    throw error
  } finally {
    client.release(discard)
  }
}
