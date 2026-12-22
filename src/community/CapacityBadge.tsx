import { CheckCircle2, CircleDashed, Gauge, Hourglass, TriangleAlert } from 'lucide-react'
import { Badge } from '../ui'
import type { Allocation } from './balance'
export const capacityStatus = {
  Seimbang: { icon: CheckCircle2, tone: 'green' },
  Longgar: { icon: Hourglass, tone: 'blue' },
  'Hampir penuh': { icon: Gauge, tone: 'amber' },
  Berlebih: { icon: TriangleAlert, tone: 'red' },
  'Belum diatur': { icon: CircleDashed, tone: 'neutral' },
  'Tidak tersedia': { icon: CircleDashed, tone: 'amber' },
} as const
export function CapacityBadge({ usage }: { usage: Allocation['usage'] }) {
  const { icon: Icon, tone } = capacityStatus[usage.label]
  return (
    <Badge tone={usage.overload ? 'red' : tone}>
      <Icon size={16} />
      {usage.label}
    </Badge>
  )
}
