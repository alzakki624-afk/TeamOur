import { useState } from 'react'
import { ArrowLeft, ArrowRight, ChartNoAxesCombined, Columns3, ShieldAlert } from 'lucide-react'
import { useDisplay } from '../app'
import { useSwipe } from '../ui'
import '../styles/access.css'

const views = [
  {
    image: 'preview',
    icon: ChartNoAxesCombined,
    label: 'Beranda',
    title: 'Lihat progres tim sekilas.',
    alt: 'Beranda aktivitas dan tugas tim',
  },
  {
    image: 'board',
    icon: Columns3,
    label: 'Papan proyek',
    title: 'Bagi tugas dengan jelas.',
    alt: 'Papan tugas berdasarkan tahap pekerjaan',
  },
  {
    image: 'risks',
    icon: ShieldAlert,
    label: 'Risiko',
    title: 'Temukan titik hambatan.',
    alt: 'Analisis ketergantungan dan risiko proyek',
  },
]

export function AccessPreview({ register }: { register: boolean }) {
  const { theme } = useDisplay()
  const [index, select] = useState(register ? 1 : 0)
  const next = () => select((i) => (i + 1) % views.length)
  const prev = () => select((i) => (i + views.length - 1) % views.length)
  const gestures = useSwipe(next, prev)
  const view = views[index]
  const Icon = view.icon
  const image = './' + view.image + '-' + theme

  return (
    <section
      className="access-preview"
      aria-roledescription="karusel"
      aria-label="Contoh penggunaan TeamOur"
      {...gestures}
    >
      <div className="preview-meta" aria-hidden="true">
        <Icon size={18} />
        {view.label}
        <span>0{index + 1} / 03</span>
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
        <button className="preview-next" aria-label="Contoh berikutnya" onClick={next}>
          <ArrowRight size={16} />
        </button>
      </div>
      <div className="preview-footer">
        <div aria-live="polite" aria-atomic="true">
          <span>
            <span className="sr-only">0{index + 1} / 03</span> {view.label}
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
