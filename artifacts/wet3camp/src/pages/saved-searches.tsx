import { useCallback, useEffect, useState } from 'react'
import { Bell, BellOff, Loader2, MapPin, Pencil, Save, Search, Trash2, X } from 'lucide-react'
import { Link } from 'wouter'
import Header from '@/components/Header'
import Sidebar from '@/components/Sidebar'
import { api, type SavedSearch } from '@/lib/api'
import { useSEO } from '@/lib/useSEO'

function searchSummary(search: SavedSearch) {
  const parts = [
    search.search_term,
    search.city && search.city !== 'All Cities' ? search.city : null,
    search.area,
    search.tier && search.tier !== 'all' ? search.tier : null,
    search.service,
    Boolean(Number(search.available_only)) ? 'Available now' : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'All public profiles'
}

export default function SavedSearchesPage() {
  useSEO({ title: 'Saved Searches — Wet3Camp', noIndex: true })
  const [searches, setSearches] = useState<SavedSearch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setSearches(await api.savedSearches.list())
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load saved searches.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const toggleAlerts = async (item: SavedSearch) => {
    const id = String(item.id)
    setBusyId(id)
    setError('')
    try {
      const updated = await api.savedSearches.update(item.id, { is_active: !Boolean(Number(item.is_active)) })
      setSearches(current => current.map(entry => String(entry.id) === id ? updated : entry))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this alert.')
    } finally {
      setBusyId(null)
    }
  }

  const startRename = (item: SavedSearch) => {
    setEditingId(String(item.id))
    setEditName(item.name)
  }

  const saveRename = async (item: SavedSearch) => {
    const id = String(item.id)
    setBusyId(id)
    setError('')
    try {
      const updated = await api.savedSearches.update(item.id, { name: editName })
      setSearches(current => current.map(entry => String(entry.id) === id ? updated : entry))
      setEditingId(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not rename this search.')
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (item: SavedSearch) => {
    const id = String(item.id)
    setBusyId(id)
    setError('')
    try {
      await api.savedSearches.remove(item.id)
      setSearches(current => current.filter(entry => String(entry.id) !== id))
      setDeleteId(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete this saved search.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="min-h-screen bg-dark-bg text-text-light">
      <Header />
      <div className="mx-auto flex w-full max-w-7xl gap-4 px-3 pb-20 pt-4 sm:px-5 lg:pb-10">
        <Sidebar />
        <main className="min-w-0 flex-1">
          <div className="mx-auto max-w-4xl">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#FFD700]">Your account</p>
                <h1 className="mt-1 text-2xl font-black">Saved searches</h1>
                <p className="mt-1 max-w-xl text-sm text-text-muted">Turn alerts on or off, rename a search, or remove it. New matching public profiles appear in your Wet3Camp notifications.</p>
              </div>
              <Link href="/search" className="inline-flex items-center gap-2 rounded-xl border border-[#FFD700]/25 px-3 py-2.5 text-xs font-bold text-[#FFD700] hover:bg-[#FFD700]/10">
                <Search size={14} /> Find profiles
              </Link>
            </div>

            {error && <p role="alert" className="mb-4 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-xs text-red-300">{error}</p>}

            {loading ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-color bg-card-bg py-16 text-sm text-text-muted"><Loader2 size={17} className="animate-spin" /> Loading saved searches…</div>
            ) : searches.length === 0 ? (
              <div className="rounded-2xl border border-color bg-card-bg px-5 py-14 text-center">
                <Bell size={28} className="mx-auto mb-3 text-[#FFD700]" />
                <h2 className="text-base font-bold">No saved searches yet</h2>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-text-muted">Choose filters on the search page and save them to receive alerts when a newly listed profile matches.</p>
                <Link href="/search" className="mt-5 inline-flex rounded-xl bg-[#8B0000] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#a00000]">Browse profiles</Link>
              </div>
            ) : (
              <div className="space-y-3">
                {searches.map(item => {
                  const id = String(item.id)
                  const active = Boolean(Number(item.is_active))
                  const busy = busyId === id
                  return (
                    <article key={id} className="rounded-2xl border border-color bg-card-bg p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          {editingId === id ? (
                            <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void saveRename(item) }}>
                              <input autoFocus value={editName} onChange={event => setEditName(event.target.value)} maxLength={100} className="min-w-[180px] flex-1 rounded-lg border border-color bg-dark-bg px-3 py-2 text-sm text-text-light outline-none focus:border-[#FFD700]/60" aria-label="Saved search name" />
                              <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B0000] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><Save size={13} /> Save</button>
                              <button type="button" onClick={() => setEditingId(null)} className="rounded-lg border border-color px-3 py-2 text-xs text-text-muted hover:text-text-light"><X size={13} /></button>
                            </form>
                          ) : (
                            <h2 className="truncate text-base font-bold text-text-light">{item.name}</h2>
                          )}
                          <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-text-muted">
                            <MapPin size={12} className="mt-0.5 shrink-0" /> {searchSummary(item)}
                          </p>
                          <p className="mt-2 text-[10px] text-text-muted">Alerts {active ? 'on' : 'paused'}</p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button type="button" disabled={busy} onClick={() => void toggleAlerts(item)} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50 ${active ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300' : 'border-color text-text-muted hover:text-text-light'}`}>
                            {busy ? <Loader2 size={13} className="animate-spin" /> : active ? <Bell size={13} /> : <BellOff size={13} />}
                            {active ? 'On' : 'Paused'}
                          </button>
                          {editingId !== id && <button type="button" onClick={() => startRename(item)} aria-label={`Rename ${item.name}`} className="rounded-lg border border-color p-2 text-text-muted hover:text-[#FFD700]"><Pencil size={14} /></button>}
                          <button type="button" onClick={() => setDeleteId(deleteId === id ? null : id)} aria-label={`Delete ${item.name}`} className="rounded-lg border border-color p-2 text-text-muted hover:border-red-400/30 hover:text-red-300"><Trash2 size={14} /></button>
                        </div>
                      </div>
                      {deleteId === id && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-400/15 bg-red-400/[.06] px-3 py-2.5">
                          <p className="text-xs text-red-200">Delete this search and its alert history?</p>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => setDeleteId(null)} className="rounded-lg border border-color px-3 py-1.5 text-xs font-semibold text-text-muted">Keep</button>
                            <button type="button" disabled={busy} onClick={() => void remove(item)} className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">Delete</button>
                          </div>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
