import { Columns2, X } from 'lucide-react'
import { Link } from 'wouter'
import { useProfileComparison } from '@/lib/profile-comparison-context'

export default function ComparisonTray() {
  const { profiles, remove, clear } = useProfileComparison()
  if (!profiles.length) return null

  return (
    <aside aria-label="Profile comparison selection" className="fixed bottom-[calc(74px+env(safe-area-inset-bottom))] left-1/2 z-40 w-[calc(100%-1.25rem)] max-w-2xl -translate-x-1/2 rounded-2xl border border-[#FFD700]/25 bg-[#171717]/95 p-3 shadow-2xl shadow-black/50 backdrop-blur-lg lg:bottom-5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-bold text-white"><Columns2 size={14} className="text-[#FFD700]" /> Compare profiles <span className="text-[#FFD700]">{profiles.length}/3</span></p>
          <div className="mt-1.5 flex min-w-0 gap-1.5 overflow-hidden">
            {profiles.map(profile => (
              <span key={profile.id} className="inline-flex min-w-0 items-center gap-1 rounded-md bg-white/[.07] px-2 py-1 text-[10px] text-white/75">
                <span className="max-w-24 truncate">{profile.name}</span>
                <button type="button" onClick={() => remove(profile.id)} aria-label={`Remove ${profile.name}`} className="text-white/50 hover:text-white"><X size={11} /></button>
              </span>
            ))}
          </div>
        </div>
        <Link href="/compare" className="shrink-0 rounded-xl bg-[#FFD700] px-3 py-2 text-xs font-black text-black hover:bg-[#ffe04a]">Compare</Link>
        <button type="button" onClick={clear} aria-label="Clear all profiles from comparison" className="shrink-0 rounded-lg px-1.5 py-2 text-[10px] font-semibold text-white/45 hover:text-white">Clear</button>
      </div>
    </aside>
  )
}
