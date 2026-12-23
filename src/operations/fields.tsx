import { Plus, Trash2 } from 'lucide-react'
import { defaults, rows, text, type Data, type Field, type Row } from './engine'

interface Props {
  fields: Field[]
  data: Data
  change: (data: Data) => void
}
export function Fields({ fields, data, change }: Props) {
  const set = (key: string, value: string | Row[]) => change({ ...data, [key]: value })
  return (
    <div className="op-grid">
      {fields.map((f) => {
        if (f.type === 'rows') {
          const list = rows(data, f.key)
          return (
            <fieldset className="op-repeat" key={f.key}>
              <legend>{f.label}</legend>
              {list.map((row, i) => (
                <fieldset key={i} className="op-row">
                  <legend>Baris {i + 1}</legend>
                  <Fields
                    fields={f.fields}
                    data={row}
                    change={(next) =>
                      set(
                        f.key,
                        list.map((old, index) => (index === i ? (next as Row) : old)),
                      )
                    }
                  />
                  {list.length > f.min && (
                    <button
                      type="button"
                      className="op-delete"
                      aria-label={'Hapus baris ' + (i + 1) + ' ' + f.label}
                      onClick={() =>
                        set(
                          f.key,
                          list.filter((_, index) => index !== i),
                        )
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </fieldset>
              ))}
              {list.length < f.max && (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => set(f.key, [...list, defaults(f.fields) as Row])}
                >
                  <Plus size={15} />
                  Tambah baris
                </button>
              )}
            </fieldset>
          )
        }
        return (
          <label className="op-field" key={f.key}>
            <span>{f.label}</span>
            {f.type === 'select' ? (
              <select value={text(data, f.key)} required onChange={(e) => set(f.key, e.target.value)}>
                <option disabled value="">
                  Pilih
                </option>
                {f.options!.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={f.type === 'amount' ? 'text' : f.type}
                value={typeof data[f.key] === 'string' ? (data[f.key] as string) : ''}
                required
                maxLength={180}
                min={f.min}
                max={f.max}
                inputMode={f.type === 'amount' ? 'decimal' : f.type === 'number' ? 'numeric' : undefined}
                placeholder={f.hint}
                onChange={(e) =>
                  set(f.key, f.type === 'amount' ? e.target.value.replace(',', '.') : e.target.value)
                }
              />
            )}
          </label>
        )
      })}
    </div>
  )
}

export function Facts({ data, fields }: { data: Data; fields: Field[] }) {
  return (
    <dl className="op-facts">
      {fields.map((f) => (
        <div key={f.key}>
          <dt>{f.label}</dt>
          <dd>
            {f.type === 'rows'
              ? rows(data, f.key).map((row, i) => (
                  <div key={i}>
                    {f.fields.map((field) => field.label + ' ' + row[field.key]).join(' · ')}
                  </div>
                ))
              : text(data, f.key)}
          </dd>
        </div>
      ))}
    </dl>
  )
}
