import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Camera, Pencil, Trash2 } from 'lucide-react'
import { thumbnail } from './photo'
import { useApp } from '../app'
import { roleLabel } from '../labels'
import { afterSave } from '../shared'
import { useSaving } from '../access/SharedAccess'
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
  const [bio, setBio] = useState(me.bio ?? '')
  const [skills, setSkills] = useState(skillsText(me.skills))
  const [photo, setPhoto] = useState(me.photo)
  const [processing, setProcessing] = useState(false)
  const [photoError, warn] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const [checked, check] = useState(false)
  const [discard, confirmDiscard] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const lastField = useRef<HTMLElement | null>(null)
  const panel = useRef<{ url: string; localSheet: string } | null>(null)
  const display = name.trim()
  const about = bio.trim() || undefined
  const items = skillList(skills)
  const nameEdited = display !== base.name
  const bioEdited = about !== base.bio
  const photoEdited = photo !== base.photo
  const skillsEdited = skillsText(items) !== skillsText(base.skills)
  const draft = {
    name: nameEdited ? display : me.name,
    bio: bioEdited ? about : me.bio,
    photo: photoEdited ? photo : me.photo,
    skills: skillsEdited ? items : me.skills,
  }
  const issue = profileIssue(me, draft)
  const dirty =
    me.name !== draft.name ||
    me.bio !== draft.bio ||
    me.photo !== draft.photo ||
    skillsText(me.skills) !== skillsText(draft.skills)
  const conflict =
    (photoEdited && base.photo !== me.photo && photo !== me.photo) ||
    (bioEdited && base.bio !== me.bio && about !== me.bio) ||
    (nameEdited && base.name !== me.name && display !== me.name) ||
    (skillsEdited &&
      skillsText(base.skills) !== skillsText(me.skills) &&
      skillsText(items) !== skillsText(me.skills))
  useEffect(() => {
    if (history.state?.localSheet)
      panel.current = { url: location.href, localSheet: history.state.localSheet }
  }, [])
  function resume() {
    confirmDiscard(false)
    requestAnimationFrame(() => {
      const field = lastField.current
      if (field?.isConnected) field.focus()
      else form.current?.querySelector<HTMLInputElement>('[name=name]')?.focus()
    })
  }
  function requestClose() {
    if (!dirty && !processing && !saving) return close()
    // Restore the sheet after a Back gesture while the user decides what to keep.
    const state = panel.current
    if (state?.url === location.href && !history.state?.localSheet)
      history.pushState({ localSheet: state.localSheet }, '', state.url)
    const dialog = form.current?.closest('dialog')
    dialog?.style.removeProperty('transform')
    dialog?.removeAttribute('data-dragging')
    if (saving) return
    if (discard) resume()
    else confirmDiscard(true)
  }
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
    if (discard || saving || processing || conflict || !dirty) return
    if (issue) {
      check(true)
      event.currentTarget.querySelector<HTMLElement>('[name="' + issue.field + '"]')?.focus()
      return
    }
    const saved = save(
      (space) => {
        const user = space.users.find((u) => u.id === me.id)
        if (!user) throw Error('Akun sudah tidak tersedia di ruang ini.')
        if (nameEdited) user.name = display
        if (bioEdited) {
          if (about) user.bio = about
          else delete user.bio
        }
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
      title={discard ? 'Buang perubahan?' : 'Edit profil'}
      onClose={requestClose}
      footer={
        discard ? (
          <>
            <button key="continue" type="button" className="btn primary" autoFocus onClick={resume}>
              Lanjut mengedit
            </button>
            <button type="button" className="btn" onClick={close}>
              Buang perubahan
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn" disabled={saving} onClick={requestClose}>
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
        )
      }
    >
      {discard && (
        <p role="alert">
          Perubahan profil belum disimpan. Jika dibuang, isi sebelumnya tetap digunakan.
        </p>
      )}
      <form
        className="stack cm-edit-profile"
        ref={form}
        hidden={discard}
        id={formId}
        onSubmit={submit}
        onFocus={(e) => {
          if (e.target.matches('input:not([type=file]), textarea')) lastField.current = e.target
        }}
        noValidate
      >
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
            readOnly={saving}
            autoComplete="name"
            placeholder="Contoh, Sari Putri"
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={checked && issue?.field === 'name'}
            aria-describedby={checked && issue?.field === 'name' ? formId + '-error' : undefined}
          />
        </label>
        <div className="cm-profile-field">
          <label className="field">
            Tentang saya (opsional)
            <textarea
              name="bio"
              placeholder="Saya membantu tim menyusun jadwal dan anggaran acara."
              rows={3}
              value={bio}
              maxLength={160}
              readOnly={saving}
              onChange={(event) => setBio(event.target.value)}
              aria-invalid={checked && issue?.field === 'bio'}
              aria-describedby={checked && issue?.field === 'bio' ? formId + '-error' : formId + '-bio'}
            />
          </label>
          <p className="small muted" id={formId + '-bio'}>
            {bio.length} dari 160 karakter
          </p>
        </div>
        <div className="cm-profile-field">
          <label className="field">
            Keterampilan (opsional)
            <input
              name="skills"
              placeholder="Desain, koordinasi, keuangan"
              maxLength={504}
              readOnly={saving}
              value={skills}
              onChange={(event) => setSkills(event.target.value)}
              aria-invalid={checked && issue?.field === 'skills'}
              aria-describedby={
                checked && issue?.field === 'skills' ? formId + '-error' : formId + '-help'
              }
            />
          </label>
          <p id={formId + '-help'} className="small muted">
            {items.length} dari 12 keterampilan. Pisahkan dengan koma, maksimal 40 karakter per
            keterampilan.
          </p>
        </div>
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
            {bioEdited && base.bio !== me.bio && (
              <p className="small cm-bio">{me.bio || 'Keterangan diri telah dihapus.'}</p>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => {
                setBase(me)
                setName(me.name)
                setBio(me.bio ?? '')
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
                if (!bioEdited) setBio(me.bio ?? '')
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
      {me.bio && <p className="cm-bio">{me.bio}</p>}
      {!!me.skills?.length && <p className="small">{skillsText(me.skills)}</p>}
      {editing && <EditProfile close={() => setEditing(false)} />}
    </>
  )
}
