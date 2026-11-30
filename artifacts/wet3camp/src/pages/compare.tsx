import { Link } from 'wouter'
import { Check, CheckCircle2, Columns2, MapPin, Star, Trash2 } from 'lucide-react'
import Header from '@/components/Header'
import Sidebar from '@/components/Sidebar'
import ProfilePhoto from '@/components/ProfilePhoto'
import { useProfileComparison } from '@/lib/profile-comparison-context'
import { useSEO } from '@/lib/useSEO'
import { getSlug } from '@/data/escorts'

const money = (amount: number) => amount > 0 ? `KES ${amount.toLocaleString()}` : 'Not listed'

export default function CompareProfilesPage() {
  useSEO({ title: 'Compare Profiles — Wet3Camp', noIndex: true })
  const { profiles, remove, clear } = useProfileComparison()

  return (
    <main className="min-h-screen bg-dark-bg text-text-light">
      <Header />
      <div className="mx-auto flex w-full max-w-7xl gap-4 px-3 pb-32 pt-4 sm:px-5 lg:pb-10">
        <Sidebar />
        <section className="min-w-0 flex-1">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#FFD700]">Private comparison</p>
              <h1 className="mt-1 text-2xl font-black">Compare profiles</h1>
              <p className="mt-1 text-xs text-text-muted">Selected profiles stay in this browser tab session. Compare up to three public profiles.</p>
            </div>
            <div className="flex gap-2">
              <Link href="/search" className="rounded-xl border border-color px-3 py-2 text-xs font-semibold text-text-muted hover:text-text-light">Find profiles</Link>
              {profiles.length > 0 && <button type="button" onClick={clear} className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/20 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-400/10"><Trash2 size={13} /> Clear</button>}
            </div>
          </div>

          {profiles.length === 0 ? (
            <div className="rounded-2xl border border-color bg-card-bg px-5 py-14 text-center">
              <Columns2 size={28} className="mx-auto mb-3 text-[#FFD700]" />
              <h2 className="text-base font-bold">Choose profiles to compare</h2>
              <p className="mx-auto mt-1 max-w-sm text-xs text-text-muted">Use the compare icon on profile cards in Search or Saved Profiles. Your selection is private to this tab session.</p>
              <Link href="/search" className="mt-5 inline-flex rounded-xl bg-[#8B0000] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#a00000]">Browse profiles</Link>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-color bg-card-bg">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-color">
                    <th className="sticky left-0 z-10 w-36 bg-card-bg p-3 text-[10px] font-bold uppercase tracking-wider text-text-muted">Profile details</th>
                    {profiles.map(profile => (
                      <th key={profile.id} className="min-w-[190px] p-3 align-top">
                        <div className="relative">
                          <Link href={`/@${getSlug(profile.name)}`} className="block overflow-hidden rounded-xl">
                            <ProfilePhoto src={profile.image} alt={profile.name} name={profile.name} width={320} className="h-40 w-full object-cover" />
                          </Link>
                          <button type="button" onClick={() => remove(profile.id)} aria-label={`Remove ${profile.name}`} className="absolute right-2 top-2 rounded-lg bg-black/70 p-2 text-white hover:text-red-300"><Trash2 size={13} /></button>
                        </div>
                        <Link href={`/@${getSlug(profile.name)}`} className="mt-2 block text-sm font-bold text-text-light hover:text-[#FFD700]">{profile.name}{profile.age ? `, ${profile.age}` : ''}</Link>
                        <p className="mt-1 flex items-center gap-1 text-[10px] text-text-muted"><MapPin size={10} />{profile.area ? `${profile.area}, ` : ''}{profile.city}</p>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-color">
                    <th className="sticky left-0 bg-card-bg p-3 font-semibold text-text-muted">Tier</th>
                    {profiles.map(profile => <td key={profile.id} className="p-3 capitalize text-text-light">{profile.tier}</td>)}
                  </tr>
                  <tr className="border-b border-color">
                    <th className="sticky left-0 bg-card-bg p-3 font-semibold text-text-muted">Verification</th>
                    {profiles.map(profile => <td key={profile.id} className="p-3">{profile.verified ? <span className="inline-flex items-center gap-1 text-emerald-300"><CheckCircle2 size={13} /> Verified</span> : <span className="text-text-muted">Not verified</span>}</td>)}
                  </tr>
                  <tr className="border-b border-color">
                    <th className="sticky left-0 bg-card-bg p-3 font-semibold text-text-muted">Rating</th>
                    {profiles.map(profile => <td key={profile.id} className="p-3"><span className="inline-flex items-center gap-1"><Star size={12} className="fill-[#FFD700] text-[#FFD700]" />{profile.rating.toFixed(1)} <span className="text-text-muted">({profile.reviews})</span></span></td>)}
                  </tr>
                  <tr className="border-b border-color">
                    <th className="sticky left-0 bg-card-bg p-3 font-semibold text-text-muted">Availability</th>
                    {profiles.map(profile => <td key={profile.id} className={profile.available ? 'p-3 text-emerald-300' : 'p-3 text-text-muted'}>{profile.available ? 'Available now' : 'Schedule varies'}</td>)}
                  </tr>
                  <tr className="border-b border-color">
                    <th className="sticky left-0 bg-card-bg p-3 font-semibold text-text-muted">Hourly</th>
                    {profiles.map(profile => <td key={profile.id} className="p-3 font-semibold text-[#FFD700]">{money(profile.incall || profile.hourly)}</td>)}
                  </tr>
                  <tr className="border-b border-color">
                    <th className="sticky left-0 bg-card-bg p-3 font-semibold text-text-muted">Outcall</th>
                    {profiles.map(profile => <td key={profile.id} className="p-3 text-text-light">{money(profile.outcall)}</td>)}
                  </tr>
                  <tr className="border-b border-color">
                    <th className="sticky left-0 bg-card-bg p-3 font-semibold text-text-muted">Overnight</th>
                    {profiles.map(profile => <td key={profile.id} className="p-3 text-text-light">{money(profile.overnight)}</td>)}
                  </tr>
                  <tr className="border-b border-color">
                    <th className="sticky left-0 bg-card-bg p-3 font-semibold text-text-muted">Video</th>
                    {profiles.map(profile => <td key={profile.id} className="p-3 text-text-light">{money(profile.video)}</td>)}
                  </tr>
                  <tr>
                    <th className="sticky left-0 bg-card-bg p-3 align-top font-semibold text-text-muted">Services</th>
                    {profiles.map(profile => <td key={profile.id} className="p-3 align-top">
                      {profile.services.length ? <ul className="space-y-1">{profile.services.map(service => <li key={service} className="flex items-start gap-1.5 text-text-light"><Check size={11} className="mt-0.5 shrink-0 text-emerald-300" />{service}</li>)}</ul> : <span className="text-text-muted">Not listed</span>}
                    </td>)}
                  </tr>
                </tbody>
              </table>
              <p className="border-t border-color px-3 py-2 text-[10px] text-text-muted">Prices and profile details are public listing information. Confirm availability and any arrangements directly with the profile owner.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
