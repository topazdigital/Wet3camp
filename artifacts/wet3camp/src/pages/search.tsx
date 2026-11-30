import React, { useState, useEffect, useCallback, useRef } from 'react'
import Header from '@/components/Header'
import Sidebar from '@/components/Sidebar'
import ProfilePhoto from '@/components/ProfilePhoto'
import { useSEO } from '@/lib/useSEO'
import { Search, SlidersHorizontal, MapPin, Star, Check, X, Heart, MessageCircle, Crown, ChevronDown, BellPlus, Loader2 } from 'lucide-react'
import { Link, useLocation } from 'wouter'
import { api } from '@/lib/api'
import { readNavigationPageState, writeNavigationPageState } from '@/lib/navigation-state'
import { useNavigationEntryKey } from '@/hooks/useNavigationEntryKey'
import type { ApiEscort } from '@/lib/api'
import { useFavorites } from '@/lib/favorites-context'
import { useAuth } from '@/lib/auth-context'
import { getSlug } from '@/data/escorts'
import { rememberProfileSearchContext } from '@/lib/profile-analytics'
import CompareControl from '@/components/CompareControl'

// ─── Constants ─────────────────────────────────────────────────────────────────

const KENYA_CITIES = ['All Cities', 'Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret', 'Thika', 'Malindi', 'Nyeri', 'Machakos', 'Kitale']
const GENDERS = ['All', 'Female', 'Male', 'Transgender']
const SERVICES_LIST = ['GFE', 'BDSM', 'Massage', 'Outcall', 'Incall', 'Overnight', 'Video Call', 'Tour Guide', 'Roleplay', 'Duo']

const TIER_META: Record<string, { label: string; color: string; bg: string; order: number; badge?: string }> = {
  elite:    { label: 'Elite',    color: '#FFD700', bg: '#FFD700',   order: 0, badge: '👑 Elite'   },
  vip:      { label: 'VIP',      color: '#B8860B', bg: '#B8860B',   order: 1, badge: '⭐ VIP'     },
  premium:  { label: 'Premium',  color: '#FFD700', bg: '#FFD700',   order: 2, badge: '💎 Premium' },
  standard: { label: 'Standard', color: '#888',    bg: '#888',      order: 3 },
  free:     { label: 'Free',     color: '#555',    bg: '#555',      order: 4 },
}

// ─── Card components ────────────────────────────────────────────────────────────

function EliteCard({ escort, isFav, onFav }: { escort: ApiEscort; isFav: boolean; onFav: () => void }) {
  return (
    <Link
      href={`/@${getSlug(escort.name)}`}
      className="relative col-span-1 rounded-2xl overflow-hidden border-2 border-[#FFD700]/40 shadow-xl shadow-[#FFD700]/10 group hover:border-[#FFD700]/70 transition-all block cursor-pointer"
    >
      <div className="aspect-[4/5] relative">
        <ProfilePhoto
          src={escort.image}
          alt={`${escort.name} profile`}
          name={escort.name}
          width={480}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="px-2.5 py-1 rounded-full text-[11px] font-black text-black" style={{ background: '#FFD700' }}>
            👑 ELITE
          </span>
          {escort.online && (
            <span className="w-2.5 h-2.5 rounded-full bg-[#28a745] ring-2 ring-black/40" />
          )}
        </div>

        <button onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); onFav() }} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 flex items-center justify-center backdrop-blur-sm hover:bg-black/70 transition-colors z-10">
          <Heart size={15} className={isFav ? 'fill-[#FFD700] text-[#FFD700]' : 'text-white'} />
        </button>
        <CompareControl escort={escort} className="absolute right-3 top-12 z-10 h-8 w-8" />

        <div className="absolute bottom-0 left-0 right-0 p-4">
          <div className="flex items-end justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-black text-white">{escort.name}</h3>
                {escort.verified && <span className="w-5 h-5 rounded-full bg-[#FFD700] flex items-center justify-center"><Check size={10} className="text-black" /></span>}
              </div>
              <p className="text-xs text-white/70 flex items-center gap-1 mt-0.5"><MapPin size={10} />{escort.area ? `${escort.area}, ` : ''}{escort.city}</p>
              <div className="flex items-center gap-1.5 mt-1.5">
                <div className="flex">
                  {[1,2,3,4,5].map(i => <Star key={i} size={11} className={i <= Math.round(escort.rating || 0) ? 'fill-[#FFD700] text-[#FFD700]' : 'text-white/30'} />)}
                </div>
                <span className="text-[10px] text-white/60">({escort.reviews_count || 0})</span>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-[#FFD700]/70">From</p>
              <p className="text-lg font-black text-[#FFD700]">KES {(escort.price_incall || escort.price_hourly || 0).toLocaleString()}</p>
              <p className="text-[9px] text-white/50">/ hr</p>
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <span className="flex-1 py-2 bg-[#FFD700] text-black text-xs font-black rounded-xl text-center">
              View Profile
            </span>
            <Link href="/messages" onClick={(ev) => ev.stopPropagation()} className="w-9 h-9 bg-white/10 rounded-xl flex items-center justify-center hover:bg-white/20 transition-colors z-10">
              <MessageCircle size={15} className="text-white" />
            </Link>
          </div>
        </div>
      </div>
    </Link>
  )
}

function VIPCard({ escort, isFav, onFav }: { escort: ApiEscort; isFav: boolean; onFav: () => void }) {
  const tier = TIER_META[escort.tier] ?? TIER_META.standard
  return (
    <Link
      href={`/@${getSlug(escort.name)}`}
      className="relative rounded-xl overflow-hidden border border-[#B8860B]/30 shadow-lg group hover:border-[#B8860B]/60 transition-all block cursor-pointer"
    >
      <div className="aspect-[3/4] relative">
        <ProfilePhoto
          src={escort.image}
          alt={`${escort.name} profile`}
          name={escort.name}
          width={480}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />

        <div className="absolute top-2 left-2">
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black" style={{ background: tier.color + '30', color: tier.color, border: `1px solid ${tier.color}50` }}>
            {tier.badge ?? tier.label}
          </span>
        </div>

        {escort.online && (
          <div className="absolute top-2 right-8 w-2 h-2 rounded-full bg-[#28a745] ring-2 ring-black/40" />
        )}
        <button onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); onFav() }} className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/50 flex items-center justify-center hover:bg-black/70 transition-colors z-10">
          <Heart size={13} className={isFav ? 'fill-[#FFD700] text-[#FFD700]' : 'text-white'} />
        </button>
        <CompareControl escort={escort} className="absolute right-2 top-11 z-10 h-7 w-7" />

        <div className="absolute bottom-0 left-0 right-0 p-3">
          <div className="flex items-center gap-1.5 mb-0.5">
            <h3 className="text-sm font-black text-white">{escort.name}</h3>
            {escort.verified && <Check size={9} className="text-[#FFD700]" />}
          </div>
          <p className="text-[10px] text-white/60 flex items-center gap-1"><MapPin size={9} />{escort.city}</p>
          <div className="flex items-center justify-between mt-2">
            <p className="text-sm font-black" style={{ color: tier.color }}>KES {(escort.price_incall || escort.price_hourly || 0).toLocaleString()}<span className="text-[9px] text-white/40">/hr</span></p>
            <span className="px-2.5 py-1 text-[10px] font-bold rounded-lg text-black" style={{ background: tier.color }}>
              View
            </span>
          </div>
        </div>
      </div>
    </Link>
  )
}

function StandardCard({ escort, isFav, onFav }: { escort: ApiEscort; isFav: boolean; onFav: () => void }) {
  return (
    <Link
      href={`/@${getSlug(escort.name)}`}
      className="flex min-w-0 gap-3 p-2.5 bg-card-bg border border-color rounded-xl hover:border-[#8B0000]/50 transition-all group cursor-pointer"
    >
      <div className="relative flex-shrink-0 w-[4.25rem] h-[4.75rem] rounded-xl overflow-hidden">
        <ProfilePhoto
          src={escort.image}
          alt={`${escort.name} profile`}
          name={escort.name}
          width={320}
          className="w-full h-full object-cover"
        />
        {escort.online && <div className="absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-[#28a745] ring-2 ring-card-bg" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <h3 className="text-sm font-bold text-text-light truncate">{escort.name}</h3>
          {escort.verified && <Check size={10} className="text-[#FFD700] flex-shrink-0" />}
        </div>
        <p className="text-[11px] text-text-muted flex items-center gap-1 mt-0.5"><MapPin size={9} />{escort.city}</p>
        <div className="flex items-center gap-2 mt-1">
          <div className="flex">
            {[1,2,3,4,5].map(i => <Star key={i} size={9} className={i <= Math.round(escort.rating || 0) ? 'fill-[#FFD700] text-[#FFD700]' : 'text-text-muted'} />)}
          </div>
          <span className="text-[9px] text-text-muted">({escort.reviews_count || 0})</span>
        </div>
      </div>
      <div className="flex flex-col items-end gap-2">
        <CompareControl escort={escort} className="h-7 w-7" />
        <button onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); onFav() }} className="z-10">
          <Heart size={14} className={isFav ? 'fill-[#FFD700] text-[#FFD700]' : 'text-text-muted hover:text-[#FFD700] transition-colors'} />
        </button>
        <p className="text-xs font-bold text-[#FFD700]">KES {(escort.price_incall || escort.price_hourly || 0).toLocaleString()}</p>
        <span className="text-[10px] px-2 py-1 bg-[#8B0000]/25 text-[#f0b6b6] rounded-lg font-semibold">
          View
        </span>
      </div>
    </Link>
  )
}

// ─── Main Page ──────────────────────────────────────────────────────────────────

type SearchNavigationState = {
  query?: string
  city?: string
  area?: string
  tier?: string
  service?: string
  availableOnly?: boolean
  sortBy?: 'featured' | 'rating' | 'newest'
  showFilters?: boolean
  page?: number
}

export default function SearchPage() {
  const [location] = useLocation()
  const entryKey = useNavigationEntryKey()
  const { isLoggedIn, user } = useAuth()

  // Parse URL params on every navigation so header search stays in sync
  const urlParams = new URLSearchParams(location.includes('?') ? location.split('?')[1] : '')
  const initialSnapshot = useRef(readNavigationPageState<SearchNavigationState>('search')).current

  const [query, setQuery] = useState(() => initialSnapshot?.query ?? urlParams.get('q') ?? '')
  const [city, setCity] = useState(() => initialSnapshot?.city ?? urlParams.get('city') ?? 'All Cities')
  const [area, setArea] = useState(() => initialSnapshot?.area ?? urlParams.get('area') ?? '')
  const [tier, setTier] = useState(() => initialSnapshot?.tier ?? urlParams.get('tier') ?? 'all')
  const [service, setService] = useState(() => initialSnapshot?.service ?? urlParams.get('service') ?? '')
  const [availableOnly, setAvailableOnly] = useState(() => initialSnapshot?.availableOnly ?? false)
  const [sortBy, setSortBy] = useState<'featured' | 'rating' | 'newest'>(
    () => initialSnapshot?.sortBy ?? 'featured',
  )
  const [showFilters, setShowFilters] = useState(() => initialSnapshot?.showFilters ?? false)
  const [saveSearchOpen, setSaveSearchOpen] = useState(false)
  const [saveSearchName, setSaveSearchName] = useState('')
  const [savingSearch, setSavingSearch] = useState(false)
  const [saveSearchError, setSaveSearchError] = useState('')
  const [saveSearchMessage, setSaveSearchMessage] = useState('')
  const [escorts, setEscorts] = useState<ApiEscort[]>([])
  const [loading, setLoading] = useState(false)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(() => initialSnapshot?.page ?? 0)
  const [hasMore, setHasMore] = useState(false)
  const pendingRestorePage = useRef(
    initialSnapshot && initialSnapshot.page && initialSnapshot.page > 0
      ? initialSnapshot.page
      : null,
  )
  const lastLocation = useRef(location)
  const lastEntryKey = useRef(entryKey)

  // Sync from URL when navigating from header search
  useEffect(() => {
    if (lastLocation.current === location && lastEntryKey.current === entryKey) return
    lastLocation.current = location
    lastEntryKey.current = entryKey

    const saved = readNavigationPageState<SearchNavigationState>('search')
    if (saved) {
      pendingRestorePage.current = saved.page && saved.page > 0 ? saved.page : null
      setQuery(saved.query ?? '')
      setCity(saved.city ?? 'All Cities')
      setArea(saved.area ?? '')
      setTier(saved.tier ?? 'all')
      setService(saved.service ?? '')
      setAvailableOnly(saved.availableOnly ?? false)
      setSortBy(saved.sortBy ?? 'featured')
      setShowFilters(saved.showFilters ?? false)
      setPage(saved.page ?? 0)
      return
    }

    pendingRestorePage.current = null
    const currentUrl = new URL(window.location.href)
    const params = currentUrl.searchParams
    setQuery(params.get('q') ?? '')
    if (params.get('city')) setCity(params.get('city') ?? 'All Cities')
    setArea(params.get('area') ?? '')
    if (params.get('tier')) setTier(params.get('tier') ?? 'all')
    if (params.get('service')) setService(params.get('service') ?? '')
    setPage(0)
  }, [entryKey, location])

  useEffect(() => {
    writeNavigationPageState('search', {
      query,
      city,
      area,
      tier,
      service,
      availableOnly,
      sortBy,
      showFilters,
      page,
    })
  }, [query, city, area, tier, service, availableOnly, sortBy, showFilters, page])

  useEffect(() => {
    rememberProfileSearchContext(city)
  }, [city])

  useSEO({
    title: service ? `${service.replace(/-/g,' ')} Escorts Kenya` : query ? `Search: ${query} — Kenya Escorts` : 'Search Escorts — Kenya',
    description: `Browse verified escorts in Nairobi, Mombasa and across Kenya. Filter by city, service, tier, and availability.`,
    keywords: service ? `${service} escort Kenya, ${service} escort Nairobi, ${service} escort Mombasa, ${service} services Kenya` : undefined,
    city: city !== 'All Cities' ? city : undefined,
    noIndex: Boolean(location.includes('?') || service || query || city !== 'All Cities' || tier !== 'all' || availableOnly),
    canonicalPath: '/search',
  })

  const { isFavorite, toggleFavorite } = useFavorites()
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const PER_PAGE = 24

  const fetchEscorts = useCallback(async (pg = 0, replace = true) => {
    setLoading(true)
    try {
      const params: any = { limit: PER_PAGE, offset: pg * PER_PAGE, sort: sortBy }
      if (city !== 'All Cities') params.city = city
      if (area) params.area = area
      if (tier !== 'all') params.tier = tier
      if (availableOnly) params.available = '1'
      if (service) params.service = service
      if (query.trim().length >= 2) params.q = query.trim()
      const res = await api.escorts.list(params)
      const data = res.data ?? []

      setEscorts(prev => replace ? data : [...prev, ...data])
      setTotal(res.total ?? data.length)
      setHasMore((pg + 1) * PER_PAGE < (res.total ?? 0))
      setPage(pg)
    } catch {
      if (replace) setEscorts([])
    } finally {
      setLoading(false)
    }
  }, [city, area, tier, availableOnly, sortBy, query, service])

  const hasSearchCriteria = Boolean(
    query.trim() || city !== 'All Cities' || area.trim() || tier !== 'all' || service || availableOnly,
  )
  const suggestedSearchName = [
    query.trim(),
    city !== 'All Cities' ? city : '',
    area.trim(),
    tier !== 'all' ? tier : '',
    service,
    availableOnly ? 'Available now' : '',
  ].filter(Boolean).join(' · ').slice(0, 100) || 'My escort search'

  const saveCurrentSearch = async () => {
    if (user?.role !== 'client' || !hasSearchCriteria) return
    setSavingSearch(true)
    setSaveSearchError('')
    setSaveSearchMessage('')
    try {
      await api.savedSearches.create({
        name: saveSearchName.trim() || suggestedSearchName,
        search_term: query.trim() || null,
        city: city === 'All Cities' ? null : city,
        area: area.trim() || null,
        tier: tier === 'all' ? null : tier.toLowerCase(),
        service: service || null,
        available_only: availableOnly,
      })
      setSaveSearchOpen(false)
      setSaveSearchName('')
      setSaveSearchMessage('Search saved. Matching new profiles will appear in your notifications.')
    } catch (reason) {
      setSaveSearchError(reason instanceof Error ? reason.message : 'Could not save this search.')
    } finally {
      setSavingSearch(false)
    }
  }

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    const restoreThroughPage = pendingRestorePage.current
    if (restoreThroughPage !== null) {
      pendingRestorePage.current = null
      let active = true
      const restoreLoadedPages = async () => {
        for (let pg = 0; pg <= restoreThroughPage; pg += 1) {
          if (!active) return
          await fetchEscorts(pg, pg === 0)
        }
      }
      void restoreLoadedPages()
      return () => { active = false }
    }
    debounceRef.current = setTimeout(() => fetchEscorts(0, true), query ? 400 : 0)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [entryKey, fetchEscorts])

  const elites   = escorts.filter(e => e.tier === 'elite')
  const vips     = escorts.filter(e => e.tier === 'vip')
  const premiums = escorts.filter(e => e.tier === 'premium')
  const others   = escorts.filter(e => !['elite', 'vip', 'premium'].includes(e.tier))

  return (
    <div className="flex min-h-screen bg-dark-bg flex-col lg:flex-row">
      <Sidebar />
      <div className="flex-1 w-full min-w-0 pb-16 lg:pb-0">
        <Header />

        {/* Hero Search Bar */}
        <div className="sticky top-14 z-30 border-b border-color bg-[#111111]/95 px-3 py-3 backdrop-blur-xl sm:px-4 lg:px-5">
          <div className="flex w-full items-center gap-2">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search by name, area or service…"
                className="w-full pl-9 pr-10 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted focus:outline-none focus:border-[#8B0000]/60 transition-all"
              />
              {query && (
                <button onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-light">
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              onClick={() => setShowFilters(v => !v)}
              aria-expanded={showFilters}
              aria-label={showFilters ? 'Hide filters' : 'Show filters'}
              className={`flex flex-shrink-0 items-center gap-2 px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition-all sm:px-4 ${showFilters ? 'bg-[#8B0000] border-[#8B0000] text-white' : 'bg-dark-bg border-color text-text-muted hover:border-[#8B0000]/50'}`}
            >
              <SlidersHorizontal size={15} />
              <span className="hidden sm:inline">Filters</span>
            </button>
          </div>

          {/* Filter Panel */}
          {showFilters && (
            <div className="mt-3 w-full rounded-xl border border-color bg-dark-bg p-3 sm:p-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {/* City */}
                <div>
                  <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1.5 block">City</label>
                  <div className="relative">
                    <select
                      value={city}
                      onChange={e => setCity(e.target.value)}
                      className="w-full appearance-none pl-3 pr-8 py-2 bg-card-bg border border-color rounded-lg text-xs text-text-light focus:outline-none focus:border-[#8B0000]/60"
                    >
                      {KENYA_CITIES.map(c => <option key={c}>{c}</option>)}
                    </select>
                    <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  </div>
                </div>

                {/* Tier */}
                <div>
                  <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1.5 block">Tier</label>
                  <div className="relative">
                    <select
                      value={tier}
                      onChange={e => setTier(e.target.value)}
                      className="w-full appearance-none pl-3 pr-8 py-2 bg-card-bg border border-color rounded-lg text-xs text-text-light focus:outline-none focus:border-[#8B0000]/60"
                    >
                      <option value="all">All Tiers</option>
                      <option value="elite">👑 Elite</option>
                      <option value="vip">⭐ VIP</option>
                      <option value="premium">💎 Premium</option>
                      <option value="standard">Standard</option>
                    </select>
                    <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  </div>
                </div>

                {/* Sort */}
                <div>
                  <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1.5 block">Sort By</label>
                  <div className="relative">
                    <select
                      value={sortBy}
                      onChange={e => setSortBy(e.target.value as any)}
                      className="w-full appearance-none pl-3 pr-8 py-2 bg-card-bg border border-color rounded-lg text-xs text-text-light focus:outline-none focus:border-[#8B0000]/60"
                    >
                      <option value="featured">🔥 Featured</option>
                      <option value="rating">⭐ Top Rated</option>
                      <option value="newest">🆕 Newest</option>
                    </select>
                    <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  </div>
                </div>

                {/* Available */}
                <div className="flex flex-col justify-end">
                  <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1.5 block">Available</label>
                  <button
                    onClick={() => setAvailableOnly(v => !v)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-all ${availableOnly ? 'bg-[#28a745]/20 border-[#28a745]/50 text-[#28a745]' : 'bg-card-bg border-color text-text-muted'}`}
                  >
                    <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${availableOnly ? 'border-[#28a745] bg-[#28a745]' : 'border-text-muted'}`}>
                      {availableOnly && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </div>
                    Available Now
                  </button>
                </div>
              </div>

              {/* Service filter pills */}
              <div className="mt-4 pt-3 border-t border-color">
                <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-2 block">Filter by Service</label>
                <div className="flex flex-wrap gap-1.5">
                  {SERVICES_LIST.map(svc => (
                    <button
                      key={svc}
                      onClick={() => setService(service === svc ? '' : svc)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all ${service === svc ? 'bg-[#8B0000] border-[#8B0000] text-white' : 'bg-card-bg border-color text-text-muted hover:border-[#8B0000]/50 hover:text-text-light'}`}
                    >
                      {svc}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between mt-3 pt-3 border-t border-color">
                <p className="text-xs text-text-muted">
                  {loading ? 'Searching…' : `${total.toLocaleString()} escorts found`}
                  {service && <span className="ml-2 px-2 py-0.5 bg-[#8B0000]/20 text-[#8B0000] rounded-full text-[10px] font-bold">{service}</span>}
                </p>
                <button
                   onClick={() => { setCity('All Cities'); setArea(''); setTier('all'); setAvailableOnly(false); setSortBy('featured'); setQuery(''); setService('') }}
                  className="text-xs text-[#EF4444] hover:underline"
                >
                  Clear all filters
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Results */}
        <div className="w-full px-3 py-4 sm:px-4 lg:px-5 lg:py-5 2xl:px-6">

          {/* Stats bar */}
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm text-text-muted">
              {loading ? <span className="animate-pulse">Searching…</span> : (
                <><span className="text-text-light font-bold">{escorts.length}</span>{total > escorts.length ? ` of ${total.toLocaleString()}` : ''} escorts {query ? `matching "${query}"` : city !== 'All Cities' ? `in ${city}` : 'available'}</>
              )}
            </p>
            <div className="flex items-center gap-2">
              {tier === 'all' && <div className="flex items-center gap-1.5 text-[10px] text-text-muted">
                <span className="w-2 h-2 rounded-full bg-[#FFD700]" />👑 Elite first
              </div>}
              {isLoggedIn && user?.role === 'client' && hasSearchCriteria && (
                <button type="button" onClick={() => { setSaveSearchName(suggestedSearchName); setSaveSearchError(''); setSaveSearchMessage(''); setSaveSearchOpen(value => !value) }} className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFD700]/25 px-2.5 py-2 text-[10px] font-bold text-[#FFD700] hover:bg-[#FFD700]/10 sm:px-3 sm:text-xs">
                  <BellPlus size={13} /> Save search
                </button>
              )}
            </div>
          </div>

          {saveSearchOpen && (
            <form onSubmit={event => { event.preventDefault(); void saveCurrentSearch() }} className="mb-4 flex flex-col gap-2 rounded-xl border border-[#FFD700]/20 bg-[#FFD700]/[.05] p-3 sm:flex-row sm:items-end">
              <label className="min-w-0 flex-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                Search name
                <input autoFocus value={saveSearchName} onChange={event => setSaveSearchName(event.target.value.slice(0, 100))} maxLength={100} className="mt-1.5 w-full rounded-lg border border-color bg-dark-bg px-3 py-2 text-sm font-medium normal-case tracking-normal text-text-light outline-none focus:border-[#FFD700]/60" placeholder={suggestedSearchName} />
              </label>
              <button type="submit" disabled={savingSearch || !saveSearchName.trim()} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#8B0000] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#a00000] disabled:opacity-50">
                {savingSearch ? <Loader2 size={13} className="animate-spin" /> : <BellPlus size={13} />} Turn on alerts
              </button>
              <button type="button" onClick={() => setSaveSearchOpen(false)} className="rounded-lg border border-color px-3 py-2.5 text-xs font-semibold text-text-muted hover:text-text-light">Cancel</button>
              {saveSearchError && <p role="alert" className="text-xs text-red-300 sm:basis-full">{saveSearchError}</p>}
            </form>
          )}
          {saveSearchMessage && <p role="status" className="mb-4 rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-300">{saveSearchMessage}</p>}

          {loading && escorts.length === 0 && (
            <div className="grid grid-cols-2 min-[520px]:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
              {[...Array(8)].map((_, i) => (
                <div key={i} className="aspect-[3/4] bg-card-bg rounded-xl animate-pulse" />
              ))}
            </div>
          )}

          {/* Active service banner */}
          {service && !loading && (
            <div className="flex items-center gap-2 mb-4 px-3 py-2 bg-[#8B0000]/10 border border-[#8B0000]/30 rounded-xl">
              <Check size={14} className="text-[#8B0000]" />
              <span className="text-xs text-text-light font-semibold flex-1">
                Showing escorts offering <span className="text-[#8B0000] font-black">{service}</span>
                {city !== 'All Cities' && <> in <span className="text-[#8B0000] font-black">{city}</span></>}
              </span>
              <button onClick={() => setService('')} className="text-text-muted hover:text-[#EF4444]"><X size={12} /></button>
            </div>
          )}

          {!loading && escorts.length === 0 && (
            <div className="text-center py-20">
              <div className="text-5xl mb-4">🔍</div>
              <h3 className="text-lg font-bold text-text-light mb-2">No escorts found</h3>
              <p className="text-text-muted text-sm mb-6">Try adjusting your filters or search in a different city.</p>
              <button onClick={() => { setCity('All Cities'); setArea(''); setTier('all'); setAvailableOnly(false); setQuery(''); setService('') }} className="px-6 py-2.5 bg-[#8B0000] text-white font-bold rounded-xl hover:bg-[#a00000] transition-colors">
                Clear Filters
              </button>
            </div>
          )}

          {/* Elite Section */}
          {elites.length > 0 && (
            <div className="mb-8">
              <div className="flex items-center gap-2 mb-4">
                <Crown size={16} className="text-[#FFD700]" />
                <h2 className="text-sm font-black text-[#FFD700] uppercase tracking-widest">Elite Escorts</h2>
                <div className="flex-1 h-px bg-[#FFD700]/20" />
                <span className="text-[10px] text-[#FFD700]/60">{elites.length} elite escorts</span>
              </div>
              <div className="grid grid-cols-2 min-[520px]:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
                {elites.map(e => (
                  <EliteCard key={e.id} escort={e} isFav={isFavorite(e.id)} onFav={() => toggleFavorite(e.id)} />
                ))}
              </div>
            </div>
          )}

          {/* VIP Section */}
          {vips.length > 0 && (
            <div className="mb-8">
              <div className="flex items-center gap-2 mb-4">
                <Star size={15} className="text-[#B8860B] fill-[#B8860B]" />
                <h2 className="text-sm font-black text-[#B8860B] uppercase tracking-widest">VIP Escorts</h2>
                <div className="flex-1 h-px bg-[#B8860B]/20" />
                <span className="text-[10px] text-[#B8860B]/60">{vips.length} VIP escorts</span>
              </div>
              <div className="grid grid-cols-2 min-[520px]:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
                {vips.map(e => (
                  <VIPCard key={e.id} escort={e} isFav={isFavorite(e.id)} onFav={() => toggleFavorite(e.id)} />
                ))}
              </div>
            </div>
          )}

          {/* Premium Section */}
          {premiums.length > 0 && (
            <div className="mb-8">
              <div className="flex items-center gap-2 mb-4">
                <span className="text-sm">💎</span>
                <h2 className="text-sm font-black text-[#B8860B] uppercase tracking-widest">Premium Escorts</h2>
                <div className="flex-1 h-px bg-[#B8860B]/20" />
              </div>
              <div className="grid grid-cols-2 min-[520px]:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
                {premiums.map(e => (
                  <VIPCard key={e.id} escort={e} isFav={isFavorite(e.id)} onFav={() => toggleFavorite(e.id)} />
                ))}
              </div>
            </div>
          )}

          {/* Standard / Others */}
          {others.length > 0 && (
            <div className="mb-8">
              {(elites.length + vips.length + premiums.length) > 0 && (
                <div className="flex items-center gap-2 mb-4">
                  <h2 className="text-sm font-black text-text-muted uppercase tracking-widest">More Escorts</h2>
                  <div className="flex-1 h-px bg-color" />
                </div>
              )}
              <div className="grid grid-cols-1 min-[560px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                {others.map(e => (
                  <StandardCard key={e.id} escort={e} isFav={isFavorite(e.id)} onFav={() => toggleFavorite(e.id)} />
                ))}
              </div>
            </div>
          )}

          {/* Load More */}
          {hasMore && !loading && (
            <div className="text-center mt-6">
              <button
                onClick={() => fetchEscorts(page + 1, false)}
                className="px-8 py-3 bg-card-bg border border-color text-text-light font-semibold rounded-xl hover:border-[#8B0000]/50 transition-all text-sm"
              >
                Load more escorts ({total - escorts.length} remaining)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
