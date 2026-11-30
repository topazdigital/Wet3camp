import { Columns2 } from 'lucide-react'
import { useProfileComparison } from '@/lib/profile-comparison-context'

export default function CompareControl({ escort, className = '' }: { escort: any; className?: string }) {
  const { profiles, isSelected, toggle } = useProfileComparison()
  const selected = isSelected(escort.id)
  const disabled = !selected && profiles.length >= 3

  return (
    <button
      type="button"
      aria-label={selected ? `Remove ${escort.name} from comparison` : `Compare ${escort.name}`}
      aria-pressed={selected}
      title={disabled ? 'Comparison holds up to three profiles' : selected ? 'Remove from comparison' : 'Add to comparison'}
      disabled={disabled}
      onClick={event => { event.preventDefault(); event.stopPropagation(); toggle(escort) }}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-black/55 text-white backdrop-blur-sm transition-colors hover:border-[#FFD700]/70 hover:text-[#FFD700] disabled:cursor-not-allowed disabled:opacity-40 ${selected ? 'border-[#FFD700] text-[#FFD700]' : ''} ${className}`}
    >
      <Columns2 size={13} />
      <span className="sr-only">{selected ? 'Selected for comparison' : 'Add to comparison'}</span>
    </button>
  )
}
