import { useId, useRef, useState, type FormEvent } from 'react'
import { Camera, Pencil, Trash2 } from 'lucide-react'
import { thumbnail } from './photo'
import { useApp } from '../app'
import { roleLabel } from '../labels'
import { afterSave } from '../shared'
import { useSaving } from '../SharedAccess'
import { Avatar, Sheet } from '../ui'
import { accountLabel } from './members'
import { profileIssue } from './profileFields'
import './profile.css'

const skillList = (text: string) => [
  ...new Set(
    text
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  ),
]
const skillsText = (items?: string[]) => items?.join(', ') ?? ''

function EditProfile({ close }: { close: () => void }) {
  const { db, me, save } = useApp()
  const saving = useSaving()
  const formId = useId()
  const [base, setBase] = useState(me)
  const [name, setName] = useState(me.name)
  const [skills, setSkills] = useState(skillsText(me.skills))
  const [photo, setPhoto] = useState(me.photo)
  const [processing, setProcessing] = useState(false)
  const [photoError, warn] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const [checked, check] = useState(false)
  const display = name.trim()
  const items = skillList(skills)
  const nameEdited = display !== base.name
  const photoEdited = photo !== base.photo
  const skillsEdited = skillsText(items) !== skillsText(base.skills)
  const draft = {
    name: nameEdited ? display : me.name,
    photo: photoEdited ? photo : me.photo,
    skills: skillsEdited ? items : me.skills,
  }
  const issue = profileIssue(me, draft)
  const dirty =
    me.name !== draft.name ||
    me.photo !== draft.photo ||
    skillsText(me.skills) !== skillsText(draft.skills)
  const conflict =
    (photoEdited && base.photo !== me.photo && photo !== me.photo) ||
    (nameEdited && base.name !== me.name && display !== me.name) ||
    (skillsEdited &&
      skillsText(base.skills) !== skillsText(me.skills) &&
      skillsText(items) !== skillsText(me.skills))
  async function choosePhoto(input: HTMLInputElement) {
    const selection = input.files?.[0]
    if (!selection) return
    input.value = ''
    setProcessing(true)
    warn('')
    try {
      setPhoto(await thumbnail(selection))
    } catch (error) {
      warn(error instanceof Error ? error.message : 'Foto tidak dapat digunakan.')
    } finally {
      setProcessing(false)
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || processing || conflict || !dirty) return
    if (issue) {
      check(true)
      event.currentTarget.querySelector<HTMLInputElement>('[name="' + issue.field + '"]')?.focus()
      return
    }
    const saved = save(
      (space) => {
        const user = space.users.find((u) => u.id === me.id)
        if (!user) throw Error('Akun sudah tidak tersedia di ruang ini.')
        if (nameEdited) user.name = display
        if (photoEdited) {
          if (photo) user.photo = photo
          else delete user.photo
        }
        if (skillsEdited) user.skills = items.length ? items : undefined
      },
      undefined,
      'Profil disimpan.',
    )
    if (saved) afterSave(close)
  }
  return (
    <Sheet
      title="Edit profil"
      onClose={close}
      footer={
        <>
          <button type="button" className="btn" onClick={close}>
            Batal
          </button>
          <button
            type="submit"
            className="btn primary"
            form={formId}
            disabled={saving || processing || conflict || !dirty}
          >
            Simpan profil
          </button>
        </>
      }
    >
      <form className="stack" id={formId} onSubmit={submit} noValidate>
        <div className="row cm-identity">
          <Avatar user={{ ...me, name: display || me.name, photo: draft.photo }} size={56} />
          <div>
            <strong>{display || me.name}</strong>
            <p className="small muted">Terlihat oleh anggota {db.name}.</p>
          </div>
        </div>
        <div className="cm-photo" aria-busy={processing}>
          <input
            hidden
            type="file"
            aria-label="Foto profil"
            accept="image/jpeg,image/png,image/webp"
            ref={file}
            onChange={(e) => choosePhoto(e.currentTarget)}
          />
          <button
            type="button"
            className="btn"
            aria-describedby={formId + '-photo'}
            onClick={() => file.current?.click()}
            disabled={processing || saving}
          >
            <Camera size={17} />
            {processing ? 'Menyiapkan foto...' : draft.photo ? 'Ganti foto' : 'Pilih foto'}
          </button>
          {draft.photo && (
            <button
              type="button"
              className="btn ghost"
              disabled={processing || saving}
              onClick={() => {
                setPhoto(undefined)
                warn('')
              }}
            >
              <Trash2 size={17} /> Hapus foto
            </button>
          )}
          <p id={formId + '-photo'} className="small muted">
            JPG, PNG, atau WebP hingga 5 MB.
          </p>
          {photoError && (
            <p className="error" role="alert">
              {photoError}
            </p>
          )}
        </div>
        <label className="field">
          Nama tampilan
          <input
            name="name"
            required
            autoComplete="name"
            placeholder="Contoh, Sari Putri"
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={checked && issue?.field === 'name'}
            aria-describedby={checked && issue?.field === 'name' ? formId + '-error' : undefined}
          />
        </label>
        <label className="field">
          Keterampilan (opsional)
          <input
            name="skills"
            placeholder="Desain, koordinasi, keuangan"
            maxLength={504}
            value={skills}
            onChange={(event) => setSkills(event.target.value)}
            aria-invalid={checked && issue?.field === 'skills'}
            aria-describedby={
              checked && issue?.field === 'skills' ? formId + '-error' : formId + '-help'
            }
          />
        </label>
        <p id={formId + '-help'} className="small muted">
          Pisahkan dengan koma. Maksimal 12 keterampilan.
        </p>
        {checked && issue && (
          <p id={formId + '-error'} role="alert" className="error">
            {issue.message}
          </p>
        )}
        {conflict && (
          <div className="stack cm-inset" role="alert">
            <p>Profil ini telah diubah di tempat lain.</p>
            <p className="small">
              {me.name} · {skillsText(me.skills) || 'Belum ada keterampilan'}
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setBase(me)
                setName(me.name)
                setPhoto(me.photo)
                warn('')
                setSkills(skillsText(me.skills))
              }}
            >
              Muat profil terbaru
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (!nameEdited) setName(me.name)
                if (!photoEdited) setPhoto(me.photo)
                if (!skillsEdited) setSkills(skillsText(me.skills))
                setBase(me)
              }}
            >
              Pertahankan edit saya
            </button>
          </div>
        )}
      </form>
    </Sheet>
  )
}

export function Profile() {
  const { db, me } = useApp()
  const [editing, setEditing] = useState(false)
  return (
    <>
      <div className="row cm-profile-heading">
        <h2>Profil</h2>
        <button className="btn" onClick={() => setEditing(true)} aria-haspopup="dialog">
          <Pencil size={17} /> Edit profil
        </button>
      </div>
      <div className="row cm-identity">
        <Avatar user={me} size={48} />
        <div>
          <h3>{me.name}</h3>
          <p className="small muted">{accountLabel(me)}</p>
        </div>
      </div>
      <p className="muted">
        {roleLabel(me.role)} di {db.name}
        {me.division ? ' · ' + me.division : ''}
      </p>
      {!!me.skills?.length && <p className="small">{skillsText(me.skills)}</p>}
      {editing && <EditProfile close={() => setEditing(false)} />}
    </>
  )
}
