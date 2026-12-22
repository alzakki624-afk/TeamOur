import {
  Archive,
  Ban,
  CheckCheck,
  Circle,
  CircleAlert,
  CircleCheckBig,
  CircleDashed,
  CirclePause,
  Clock3,
  FilePenLine,
  Flag,
  ListChecks,
  LoaderCircle,
  PlayCircle,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Evidence, Priority, Project, Status } from '../model'
import { Badge } from '../ui'
import type { Issue } from './workflow'

type Label = Status | Project['status'] | Evidence['status'] | Priority
const labels: Record<Label, [LucideIcon, 'neutral' | 'green' | 'red' | 'blue' | 'amber']> = {
  'Belum mulai': [Circle, 'neutral'],
  Dikerjakan: [LoaderCircle, 'blue'],
  Terhambat: [Ban, 'red'],
  Ditinjau: [ListChecks, 'blue'],
  'Perlu revisi': [RotateCcw, 'amber'],
  Terverifikasi: [CircleCheckBig, 'green'],
  Perencanaan: [FilePenLine, 'blue'],
  Aktif: [PlayCircle, 'green'],
  Ditunda: [CirclePause, 'amber'],
  Selesai: [CheckCheck, 'green'],
  Diarsipkan: [Archive, 'neutral'],
  Menunggu: [Clock3, 'blue'],
  Diterima: [CircleCheckBig, 'green'],
  Rendah: [CircleDashed, 'neutral'],
  Sedang: [Flag, 'blue'],
  Tinggi: [Flag, 'amber'],
  Kritis: [Flag, 'red'],
}
export function StatusBadge({ status }: { status: Label }) {
  const [Icon, tone] = labels[status]
  return (
    <Badge tone={tone}>
      <Icon size={15} aria-hidden />
      {status}
    </Badge>
  )
}

export function Meter({ value, label }: { value: number; label: string }) {
  return (
    <span
      className="wk-meter"
      role="meter"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: value + '%' }} />
    </span>
  )
}

export function FormActions({
  form,
  label,
  onCancel,
  dirty,
}: {
  form: string
  label: string
  dirty?: boolean
  onCancel: () => void
}) {
  return (
    <>
      <button className="btn" type="button" onClick={onCancel}>
        {dirty ? 'Simpan draf' : 'Batal'}
      </button>
      <button className="btn primary" type="submit" form={form}>
        {label}
      </button>
    </>
  )
}

export function useFormErrors() {
  const [issue, report] = useState<Issue>()
  const id = useId()
  useEffect(() => {
    if (!issue) return
    const error = document.getElementById(id)
    const field = document.querySelector<HTMLElement>('[aria-describedby="' + id + '"]')
    let disclosure = (field ?? error)?.closest('details')
    while (disclosure) {
      disclosure.open = true
      disclosure = disclosure.parentElement?.closest('details') ?? null
    }
    const target = field?.matches('input,textarea,select') ? field : error
    target?.focus({ preventScroll: true })
    error?.scrollIntoView({ block: 'nearest' })
  }, [issue, id])
  return {
    issue,
    report,
    clear: () => report(undefined),
    field: (name: Issue['field']) =>
      name === issue?.field ? ({ 'aria-invalid': true, 'aria-describedby': id } as const) : {},
    message: (name: Issue['field']) =>
      name === issue?.field && (
        <p className="wk-error" role="alert" id={id} tabIndex={-1}>
          <CircleAlert size={18} aria-hidden />
          {issue.message}
        </p>
      ),
  }
}

export function Dates({
  value,
  change,
  errors,
}: {
  value: { start: string; due: string }
  change: (patch: { start?: string; due?: string }) => void
  errors: ReturnType<typeof useFormErrors>
}) {
  return (
    <>
      <label className="field">
        Tanggal mulai
        <input
          {...errors.field('start')}
          type="date"
          required
          value={value.start}
          onChange={(e) => change({ start: e.target.value })}
        />
      </label>
      {errors.message('start')}
      <label className="field">
        Tenggat
        <input
          {...errors.field('due')}
          type="date"
          required
          value={value.due}
          onChange={(e) => change({ due: e.target.value })}
        />
      </label>
      {errors.message('due')}
    </>
  )
}

type Option<T extends string> = { value: T; label?: string; count?: number; icon?: LucideIcon }
export function Tabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly (Option<T> | T)[]
  value: T
  onChange: (value: T) => void
}) {
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const group = active.current?.parentElement
    if (group && active.current && group.scrollWidth > group.clientWidth) {
      group.scrollLeft = active.current.offsetLeft - (group.clientWidth - active.current.offsetWidth) / 2
    }
  }, [value])
  return (
    <div className={'wk-tabs wk-tabs-' + options.length} role="group" aria-label={label}>
      {options.map((item) => {
        const option: Option<T> = typeof item === 'string' ? { value: item } : item
        const Icon = option.icon
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            ref={selected ? active : null}
            onClick={() => onChange(option.value)}
            aria-pressed={selected}
          >
            {Icon && <Icon size={18} aria-hidden />}
            {option.label ?? option.value}
            {option.count !== undefined && <span>{option.count}</span>}
          </button>
        )
      })}
    </div>
  )
}

export function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly (Option<T> | T)[]
  value: T
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="wk-fieldset">
      <legend>{label}</legend>
      <div className={'wk-choices wk-choices-' + options.length}>
        {options.map((item) => {
          const option: Option<T> = typeof item === 'string' ? { value: item } : item
          const Icon = option.icon
          return (
            <label key={option.value}>
              <input
                type="radio"
                name={name}
                checked={value === option.value}
                value={option.value}
                onChange={() => onChange(option.value)}
              />
              {Icon && <Icon size={22} aria-hidden />}
              {option.label ?? option.value}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

export function ErrorMessage({ children }: { children?: ReactNode }) {
  const target = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (children) target.current?.focus()
  }, [children])
  if (!children) return null
  return (
    <p className="wk-error" tabIndex={-1} ref={target} role="alert">
      <CircleAlert size={18} aria-hidden />
      {children}
    </p>
  )
}

export function PlanCheck({
  warnings,
  overview = [],
  onAccept,
  accepted = false,
}: {
  warnings: string[]
  overview?: string[]
  onAccept?: (yes: boolean) => void
  accepted?: boolean
}) {
  if (!warnings.length && !overview.length) return null
  return (
    <div className="wk-group wk-check-plan">
      {overview.map((text) => (
        <p className="small muted" key={text}>
          {text}
        </p>
      ))}
      {!!warnings.length && (
        <div className="wk-note">
          <strong>Periksa sebelum dibagikan ({warnings.length})</strong>
          <ul>
            {warnings.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
          {onAccept && (
            <label className="row">
              <input type="checkbox" checked={accepted} onChange={(e) => onAccept(e.target.checked)} />
              Saya sudah memeriksa benturan jadwal dan beban
            </label>
          )}
        </div>
      )}
    </div>
  )
}
