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
  ALTER TABLE teamour_private.site_support
    ADD COLUMN IF NOT EXISTS blocked boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS blocked_sender text CHECK (
      blocked_sender IS NULL OR (blocked AND char_length(blocked_sender) BETWEEN 1 AND 60
        AND strpos(blocked_sender, '@') = 0)
    ),
    ADD COLUMN IF NOT EXISTS rating smallint CHECK (
      rating IS NULL OR (rating BETWEEN 1 AND 5 AND closed_at IS NOT NULL)
    ),
    ADD COLUMN IF NOT EXISTS rated_at timestamptz CHECK ((rating IS NULL) = (rated_at IS NULL));
  REVOKE ALL ON teamour_private.site_support FROM PUBLIC;
  CREATE INDEX IF NOT EXISTS site_support_account
    ON teamour_private.site_support (account_id, created_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS site_support_status
    ON teamour_private.site_support ((closed_at IS NOT NULL), created_at DESC, id DESC);
`

export async function supportMetrics(pool) {
  // Bucket each event independently. A ticket opened months ago can receive a rating today.
  const { rows } = await pool.query(
    `WITH calendar AS (
       SELECT (statement_timestamp() AT TIME ZONE 'UTC')::date - days_ago AS day, days_ago
       FROM generate_series(0, 29) AS days_ago
     ), daily AS (
       SELECT (event_time AT TIME ZONE 'UTC')::date AS day,
              count(*) FILTER (WHERE kind = 'opened')::int AS opened,
              count(*) FILTER (WHERE kind = 'answered')::int AS answered,
              count(*) FILTER (WHERE kind = 'rated')::int AS rated
       FROM teamour_private.site_support
       CROSS JOIN LATERAL (VALUES ('opened', created_at), ('answered', closed_at), ('rated', rated_at))
         AS events(kind, event_time)
       WHERE event_time >= ((SELECT min(day) FROM calendar)::timestamp AT TIME ZONE 'UTC')
       GROUP BY 1
     ), retained AS (
       SELECT day, count(*)::int AS backups
       FROM teamour_private.backups
       WHERE day >= (statement_timestamp() AT TIME ZONE 'UTC')::date - 6
       GROUP BY day
     ), trend AS (
       SELECT to_char(calendar.day, 'YYYY-MM-DD') AS day, coalesce(opened, 0) AS opened,
              coalesce(answered, 0) AS answered, coalesce(rated, 0) AS rated,
              -- Only seven snapshots per workspace are retained. Older counts are incomplete.
              CASE WHEN days_ago < 7 THEN coalesce(backups, 0) END AS backups
       FROM calendar LEFT JOIN daily USING (day) LEFT JOIN retained USING (day)
     )
     SELECT (SELECT json_agg(trend ORDER BY day) FROM trend) AS trend,
            count(*) FILTER (WHERE closed_at IS NULL)::int AS pending,
            count(*) FILTER (WHERE closed_at IS NULL AND blocked)::int AS blocked,
            count(closed_at)::int AS closed,
            count(rating)::int AS rated,
            avg(rating)::float8 AS average,
            ARRAY[
              count(*) FILTER (WHERE rating = 1)::int,
              count(*) FILTER (WHERE rating = 2)::int,
              count(*) FILTER (WHERE rating = 3)::int,
              count(*) FILTER (WHERE rating = 4)::int,
              count(*) FILTER (WHERE rating = 5)::int
            ] AS distribution,
            floor(extract(epoch FROM max(created_at) FILTER (WHERE closed_at IS NULL)) * 1000)::float8 AS "newestAt",
            floor(extract(epoch FROM min(created_at) FILTER (WHERE closed_at IS NULL)) * 1000)::float8 AS "oldestAt",
            percentile_cont(0.5) WITHIN GROUP (
              ORDER BY extract(epoch FROM closed_at - created_at)::float8 / 60
            ) FILTER (WHERE closed_at IS NOT NULL) AS "medianMinutes",
            (SELECT json_agg(summary) FROM (
               SELECT category, count(*)::int AS total, count(*) FILTER (WHERE blocked)::int AS blocked
               FROM teamour_private.site_support WHERE closed_at IS NULL GROUP BY category
             ) summary) AS "byCategory"
     FROM teamour_private.site_support`,
  )
  const metrics = rows[0]
  metrics.byCategory = categories.map(
    (category) =>
      metrics.byCategory?.find((row) => row.category === category) ?? { category, total: 0, blocked: 0 },
  )
  return metrics
}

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

async function list(client, accountId, admin, { offset = 0, closed = false, blockedOnly = false }) {
  requireThat(
    Number.isSafeInteger(offset) && offset >= 0 && offset <= 2147483647,
    'Nomor halaman tidak valid.',
    400,
  )
  requireThat(typeof closed === 'boolean', 'Status laporan tidak valid.', 400)
  requireThat(typeof blockedOnly === 'boolean', 'Filter kendala tidak valid.', 400)
  // Count and page must use the same snapshot, including when the requested page is empty.
  const filter = admin ? '(closed_at IS NOT NULL) = $1' : 'account_id = $1'
  const { rows } = await client.query(
    `WITH tickets AS NOT MATERIALIZED (
       SELECT * FROM teamour_private.site_support WHERE ${filter} AND (NOT $3::boolean OR blocked)
     )
     SELECT (SELECT count(*)::int FROM tickets) AS total,
            coalesce(json_agg(json_strip_nulls(row_to_json(page))), '[]'::json) AS rows
     FROM (
       SELECT id, category, message, account_id AS reference, blocked, rating,
              CASE WHEN blocked AND $4::boolean THEN blocked_sender END AS sender,
              floor(extract(epoch FROM rated_at) * 1000)::bigint AS "ratedAt",
              floor(extract(epoch FROM created_at) * 1000)::bigint AS at, reply,
              floor(extract(epoch FROM closed_at) * 1000)::bigint AS "closedAt"
       FROM tickets ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET $2
     ) page`,
    [admin ? closed : accountId, offset, blockedOnly, admin],
  )
  const page = rows[0]
  page.rows = page.rows.map((ticket) => ({ rating: null, ratedAt: null, ...ticket }))
  return page
}

async function submit(client, accountId, name, { category, message, blocked = false }) {
  requireThat(categories.includes(category), 'Pilih kategori bantuan situs.', 400)
  requireThat(typeof blocked === 'boolean', 'Periksa status kendala.', 400)
  // Capture only the name the user agreed to share, never a later profile or an email fallback.
  const sender = blocked && typeof name === 'string' ? name.trim() : ''
  const shareName =
    sender &&
    sender.length <= 60 &&
    !/[@\p{Cc}\p{Bidi_Control}]/u.test(sender) &&
    !containsPrivateText(sender)
  // The sender's workspace lock serializes simultaneous submissions by the same account.
  const result = await client.query(
    `INSERT INTO teamour_private.site_support (account_id, category, message, blocked, blocked_sender)
     SELECT $1, $2, $3, $4, $5 WHERE (
       SELECT count(*) FROM teamour_private.site_support WHERE account_id = $1 AND closed_at IS NULL
     ) < 3`,
    [accountId, category, note(message), blocked, shareName ? sender : null],
  )
  requireThat(result.rowCount, 'Tunggu jawaban untuk salah satu laporan sebelumnya.', 429)
  return { ok: true }
}

async function rate(client, accountId, { id, rating }) {
  requireThat(typeof id === 'string' && uuid.test(id), 'Pilih laporan situs.', 400)
  requireThat(Number.isInteger(rating) && rating >= 1 && rating <= 5, 'Pilih nilai 1 sampai 5.', 400)
  const result = await client.query(
    `UPDATE teamour_private.site_support SET rating = $3, rated_at = statement_timestamp()
     WHERE id = $1 AND account_id = $2 AND closed_at IS NOT NULL AND rating IS NULL`,
    [id, accountId, rating],
  )
  if (!result.rowCount) {
    const { rows } = await client.query(
      'SELECT closed_at IS NOT NULL AS closed FROM teamour_private.site_support WHERE id = $1 AND account_id = $2',
      [id, accountId],
    )
    requireThat(rows.length, 'Laporan situs tidak ditemukan.', 404)
    requireThat(rows[0].closed, 'Tunggu jawaban sebelum memberi nilai.', 409)
    throw new RequestError(409, 'Jawaban ini sudah dinilai.')
  }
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
    let result
    if (method === 'GET') result = await list(client, accountId, admin, payload)
    else if (Object.hasOwn(payload, 'rating')) {
      requireThat(!admin, 'Penilaian hanya tersedia untuk pelapor.', 403)
      result = await rate(client, accountId, payload)
    } else if (admin) result = await respond(client, payload)
    else result = await submit(client, accountId, user.name, payload)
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
