import { useId, useState } from 'react'
import {
  ArrowRight,
  Building2,
  Check,
  ChevronRight,
  Clock3,
  DatabaseBackup,
  Headphones,
  Mail,
  MessageCircle,
  ShieldAlert,
  Star,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { type Daily, type Jump, type Report, type Support, duration } from './siteReport'
import { siteTime } from './SiteHelp'
import { useGlassSelection } from '../display/useGlassSelection'

const series = {
  opened: 'Laporan masuk',
  answered: 'Laporan dijawab',
  rated: 'Penilaian masuk',
  backups: 'Cadangan ruang',
} as const
type Metric = keyof typeof series
const dates = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const fmt = (day: string) => dates.format(new Date(day + 'T00:00:00Z'))
const score = (n: number | null) =>
  n == null ? 'Belum dinilai' : n.toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' / 5'

function Chart({ trend }: { trend: Daily[] }) {
  const fill = useId()
  const [selected, select] = useState<Metric>()
  const metric =
    selected ??
    (trend.slice(-7).some((d) => d.opened)
      ? 'opened'
      : trend.slice(-7).some((d) => d.answered)
        ? 'answered'
        : 'backups')
  const [period, setPeriod] = useState(7)
  const [hover, preview] = useState<string>()
  const days = metric === 'backups' ? 7 : period
  const data = trend.slice(-days).filter((d) => d[metric] != null)
  const peak = Math.max(1, ...data.map((d) => d[metric] ?? 0))
  const step = Math.ceil(peak / 3)
  const points = data.map((row, i) => ({
    x: (100 * i) / Math.max(data.length - 1, 1),
    y: 100 - ((row[metric] ?? 0) * 100) / (3 * step),
    day: row.day,
    value: row[metric] ?? 0,
  }))
  const line = points
    .map(({ x, y }, i) => {
      if (!i) return 'M0 ' + y
      const last = points[i - 1],
        mid = (last.x + x) / 2
      return 'C' + mid + ' ' + last.y + ' ' + mid + ' ' + y + ' ' + x + ' ' + y
    })
    .join(' ')
  const active = points.find((p) => p.day === hover) ?? points.at(-1)
  return (
    <section className="card ops-chart">
      <div className="ops-between">
        <div className="ops-summary-label">
          <h2>Aktivitas situs</h2>
          <small>UTC</small>
        </div>
        <div className="ops-selects">
          <select
            aria-label="Jenis aktivitas"
            value={metric}
            onChange={(e) => {
              select(e.target.value as Metric)
              preview(undefined)
            }}
          >
            {Object.entries(series).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          {metric === 'backups' ? (
            <span className="small muted">7 hari</span>
          ) : (
            <select
              aria-label="Periode aktivitas situs"
              value={days}
              onChange={(e) => {
                setPeriod(Number(e.target.value))
                preview(undefined)
              }}
            >
              {[7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  {n} hari
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      {active ? (
        <div
          role="group"
          aria-label={series[metric] + ' per hari, UTC'}
          className="ops-plot"
          style={{ marginLeft: String(step * 3).length + 1.3 + 'ch' }}
          onPointerLeave={() => preview(undefined)}
        >
          {[0, 1, 2, 3].map((i) => (
            <span className="ops-guide" key={i} style={{ bottom: (i * 100) / 3 + '%' }}>
              <small>{step * i}</small>
            </span>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity=".2" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
              </linearGradient>
            </defs>
            <path d={line + ' L100 100 L0 100Z'} fill={'url(#' + fill + ')'} />
            <path
              d={line}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
            />
          </svg>
          {points.map(({ x, day, value }, i) => {
            const tick =
              i === points.length - 1 ||
              (i % Math.ceil((points.length - 1 || 1) / 6) === 0 &&
                (points.length < 9 || i < points.length - 3))
            return (
              <span
                key={day}
                className="ops-tick"
                data-label={tick || undefined}
                data-sparse={
                  i === 0 || i === points.length - 1 || i === Math.floor(points.length / 2) || undefined
                }
                style={{ left: x + '%' }}
              >
                {fmt(day)} <span className="sr-only">{value}</span>
              </span>
            )
          })}
          <div
            aria-hidden="true"
            className="ops-pin"
            style={{ left: active.x + '%', top: active.y + '%' }}
            data-edge={active.x > 70 ? 'end' : active.x < 30 ? 'start' : undefined}
            data-below={active.y < 20}
          >
            <span>
              {fmt(active.day)} · {active.value}
            </span>
          </div>
          <input
            className="ops-slider"
            aria-label="Lihat data harian"
            aria-valuetext={fmt(active.day) + ', ' + active.value + ' ' + series[metric]}
            type="range"
            min="0"
            max={points.length - 1}
            value={points.indexOf(active)}
            onChange={(e) => preview(points[e.target.valueAsNumber].day)}
            onPointerMove={(e) => {
              if (e.pointerType !== 'mouse') return
              const r = e.currentTarget.getBoundingClientRect()
              preview(
                points[
                  Math.round(Math.max(0, Math.min(1, (e.clientX - r.x) / r.width)) * (points.length - 1))
                ]?.day,
              )
            }}
          />
        </div>
      ) : (
        <p className="muted" role="status">
          Data harian belum tersedia.
        </p>
      )}
    </section>
  )
}

function QueuePanel({ support, jump }: { support: Support; jump: Jump }) {
  const total = support.pending + support.closed
  const ratio = total ? support.closed / total : 0
  return (
    <section className="card ops-queue">
      <div className="ops-between">
        <h2>Bantuan pengguna</h2>
        <Headphones size={20} />
      </div>
      <div className="ops-balance">
        <div className="ops-donut">
          <svg aria-hidden="true" viewBox="0 0 104 104">
            <circle cx="52" cy="52" r="45" fill="none" stroke="var(--line)" strokeWidth="10" />
            {ratio > 0 && (
              <circle
                cx="52"
                cy="52"
                r="45"
                fill="none"
                stroke="currentColor"
                strokeWidth="10"
                pathLength="100"
                strokeDasharray={ratio * 100 + ' 100'}
                strokeLinecap="round"
                transform="rotate(-90 52 52)"
              />
            )}
          </svg>
          <div>
            {total ? (
              <>
                {Math.round(ratio * 100)}%<small>dijawab</small>
              </>
            ) : (
              <Check size={30} />
            )}
          </div>
        </div>
        <div>
          <strong>{support.pending}</strong>
          <span>Perlu jawaban</span>
        </div>
      </div>
      <div className="ops-lines">
        <button onClick={() => jump('help', 'closed')}>
          <span>Sudah dijawab</span>
          <b>
            {support.closed} dari {total}
          </b>
          <ChevronRight />
        </button>
        <button onClick={() => jump('ratings')}>
          <span>Waktu respons</span>
          <b>{support.medianMinutes === null ? 'Belum tersedia' : duration(support.medianMinutes)}</b>
          <ChevronRight />
        </button>
        <button onClick={() => jump('ratings')}>
          <span>Nilai bantuan</span>
          <b>{score(support.average)}</b>
          <ChevronRight />
        </button>
      </div>
      <p className="muted small">
        {support.oldestAt
          ? 'Menunggu sejak ' + siteTime(support.oldestAt)
          : 'Tidak ada laporan yang menunggu jawaban.'}
      </p>
      <button className="btn primary" onClick={() => jump('help', support.blocked ? 'blocked' : '')}>
        {support.blocked ? 'Tangani prioritas' : 'Buka kotak masuk'}
        <ArrowRight />
      </button>
    </section>
  )
}

function ServiceIndicators({ report, jump }: { report: Report; jump: Jump }) {
  const [tab, choose] = useState(0)
  const { stats, services, registration } = report
  const selection = useGlassSelection(tab)
  const good = (enabled: boolean) => (enabled ? 'Diatur' : 'Periksa')
  const items: [string, string, LucideIcon, boolean][] = [
    ['Database Neon', 'Terhubung', DatabaseBackup, true],
    ['Email verifikasi', good(services.mail), Mail, services.mail],
    ['Asisten daring', good(services.ai), MessageCircle, services.ai],
    ['Cadangan otomatis', good(services.scheduledBackup), Clock3, services.scheduledBackup],
  ]
  return (
    <section className="card ops-overview-bottom">
      <div className="ops-between">
        <div className="brief-nav" role="group" aria-label="Informasi situs">
          {['Konfigurasi', 'Pemakaian', 'Akun'].map((name, i) => (
            <button key={name} aria-pressed={tab === i} onClick={() => choose(i)}>
              {tab === i && <span ref={selection} className="glass-lens" aria-hidden="true" />}
              {name}
            </button>
          ))}
        </div>
        <button
          className="text-link ops-detail"
          onClick={() => jump(tab === 2 ? 'accounts' : 'services')}
          aria-label={tab === 2 ? 'Kelola pengguna' : 'Periksa layanan'}
        >
          <span>{tab === 2 ? 'Kelola pengguna' : 'Periksa layanan'}</span>
          <ChevronRight size={17} />
        </button>
      </div>
      {tab === 0 ? (
        <div className="ops-signals">
          {items.map(([name, status, Icon, ok]) => (
            <div key={name}>
              <Icon />
              <div>
                <b>{name}</b>
                <span className={ok ? 'ops-ok' : 'ops-warn'}>{status}</span>
              </div>
            </div>
          ))}
        </div>
      ) : tab === 1 ? (
        <Usage report={report} />
      ) : (
        <div className="ops-signals">
          {[
            ['Terverifikasi', stats.verified + ' dari ' + stats.accounts],
            ['Sesi aktif', stats.sessions],
            ['Akun ditangguhkan', stats.suspended],
            [
              'Pendaftaran',
              !registration.canChange ? 'Dibatasi' : registration.paused ? 'Dijeda' : 'Terbuka',
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <div>
                <b>{label}</b>
                <span>{value}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function Usage({ report }: { report: Report }) {
  const { stats, services } = report
  return (
    <div className="ops-meters">
      {(
        [
          ['Ruang dicadangkan', stats.backedUpToday, stats.workspaces],
          ['Permintaan asisten', stats.aiUsed, services.serverLimit],
        ] as const
      ).map(([name, value, total]) => (
        <div key={name} className="ops-meter">
          <div className="ops-between">
            {name}
            <b>
              {value} / {total}
            </b>
          </div>
          <progress max={Math.max(1, total)} value={value} aria-label={name} />
        </div>
      ))}
    </div>
  )
}

export function Overview({ report, jump }: { report: Report; jump: Jump }) {
  const { stats, support, trend } = report
  return (
    <div className="ops-home">
      <div className="brief-lead glass">
        {(
          [
            ['Pengguna', stats.accounts, UsersRound, 'accounts'],
            ['Ruang kerja', stats.workspaces, Building2, 'services'],
            ['Terhambat', support.blocked, ShieldAlert, 'help'],
          ] as const
        ).map(([label, n, Icon, key]) => (
          <button key={key} onClick={() => jump(key, key === 'help' ? 'blocked' : '')}>
            <span className="stat-icon">
              <Icon size={21} />
            </span>
            <span>
              <strong>{n.toLocaleString('id-ID')}</strong>
              {label}
            </span>
          </button>
        ))}
      </div>
      <QueuePanel support={support} jump={jump} />
      <Chart trend={trend ?? []} />
      <ServiceIndicators report={report} jump={jump} />
    </div>
  )
}

export function Ratings({ data, jump }: { data: Support; jump: Jump }) {
  return (
    <div className="ops-grid ops-ratings">
      <section className="card ops-card">
        <h2>Kepuasan atas bantuan</h2>
        <div className="ops-score">
          <Star size={22} />
          <strong>{score(data.average)}</strong>
          <small>
            {data.rated} dari {data.closed} jawaban dinilai
          </small>
        </div>
        <div className="ops-bars">
          {[5, 4, 3, 2, 1].map((n) => (
            <div key={n}>
              <span>{n} bintang</span>
              <progress
                aria-label={n + ' bintang'}
                max={Math.max(1, data.rated)}
                value={data.distribution[n - 1]}
              />
              <b>{data.distribution[n - 1]}</b>
            </div>
          ))}
        </div>
        <p>Setiap pelapor dapat memberi satu nilai per jawaban.</p>
      </section>
      <section className="card ops-card">
        <h2>Waktu respons</h2>
        <div className="ops-score">
          <Clock3 />
          <strong>{duration(data.medianMinutes)}</strong>
        </div>
        <p>Median waktu dari laporan masuk hingga dijawab, berdasarkan {data.closed} laporan.</p>
        <div className="ops-line">
          Jawaban belum dinilai <b>{data.closed - data.rated}</b>
        </div>
        <div className="ops-line">
          Nilai 1 atau 2 bintang <b>{data.distribution[0] + data.distribution[1]}</b>
        </div>
        <button className="btn" onClick={() => jump('help', 'closed')}>
          Lihat jawaban
          <ChevronRight />
        </button>
      </section>
      <section className="card ops-card ops-categories">
        <div className="ops-between">
          <h2>Laporan terbuka</h2>
          <button className="text-link" onClick={() => jump('help', 'blocked')}>
            Prioritas ({data.blocked})<ChevronRight size={16} />
          </button>
        </div>
        <div className="ops-line muted">
          <span>Kategori</span>
          <span>Terhambat</span>
          <span>Total</span>
        </div>
        {data.byCategory.map((row) => (
          <div key={row.category} className="ops-line">
            <b>{row.category}</b>
            <span>{row.blocked}</span>
            <span>{row.total}</span>
          </div>
        ))}
      </section>
    </div>
  )
}
