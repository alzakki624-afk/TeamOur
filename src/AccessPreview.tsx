import { useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, FolderKanban } from 'lucide-react'
import { useApp } from './app'
import { useSwipe } from './ui'

const views = [
  {
    image: 'demo',
    label: 'Beranda',
    title: 'Lihat progres tim sekilas.',
    alt: 'Beranda aktivitas dan tugas Project Aurora',
  },
  {
    image: 'tour-0',
    label: 'Papan proyek',
    title: 'Bagi tugas dengan jelas.',
    alt: 'Papan tugas berdasarkan tahap pekerjaan',
  },
  {
    image: 'tour-2',
    label: 'Risiko',
    title: 'Temukan titik hambatan.',
    alt: 'Analisis ketergantungan dan risiko proyek',
  },
]

export function AccessPreview({
  register,
  onTour,
  disabled,
}: {
  register: boolean
  onTour: () => void
  disabled?: boolean
}) {
  const { theme } = useApp()
  const [index, select] = useState(register ? 1 : 0)
  const next = () => select((i) => (i + 1) % views.length)
  const prev = () => select((i) => (i + views.length - 1) % views.length)
  const gestures = useSwipe(next, prev)
  const view = views[index]
  const image = './' + view.image + '-' + theme

  return (
    <section
      className="access-preview"
      aria-roledescription="karusel"
      aria-label="Contoh penggunaan TeamOur"
      {...gestures}
    >
      <div className="preview-meta">
        <span>
          <FolderKanban size={18} /> Project Aurora
        </span>
        <button type="button" disabled={disabled} onClick={onTour}>
          Lihat panduan <ArrowUpRight size={15} />
        </button>
      </div>
      <div className="preview-stage">
        <div className="preview-devices" key={image}>
          <div className="preview-screen">
            <img src={image + '.webp'} width={1440} height={910} draggable={false} alt={view.alt} />
          </div>
          <div className="preview-phone">
            <img src={image + '-phone.webp'} width={390} height={844} draggable={false} alt="" />
          </div>
        </div>
        <button className="preview-next" aria-label="Contoh berikutnya" onClick={next} />
      </div>
      <div className="preview-footer">
        <div aria-live="polite" aria-atomic="true">
          <span>
            0{index + 1} / 03 &nbsp; · &nbsp; {view.label}
          </span>
          <p>{view.title}</p>
        </div>
        <div className="preview-controls">
          <button onClick={prev} aria-label="Contoh sebelumnya">
            <ArrowLeft size={18} />
          </button>
          <button onClick={next} aria-label="Contoh berikutnya">
            <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </section>
  )
}
