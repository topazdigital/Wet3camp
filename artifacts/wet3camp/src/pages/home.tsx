import React, { useState, useEffect, useRef } from 'react'
import Header from '@/components/Header'
import Sidebar from '@/components/Sidebar'
import FeaturedCarousel from '@/components/FeaturedCarousel'
import InfiniteEscortGrid from '@/components/InfiniteEscortGrid'
import { Users, MapPin, ShieldCheck, Flame, Video, Hotel, Plane, ShoppingBag, Calendar, Newspaper, Navigation, Radio, Sparkles, Crown, Gem, Star, CheckCircle2 } from 'lucide-react'
import { Link } from 'wouter'
import { CITIES } from '@/data/escorts'
import { useSEO } from '@/lib/useSEO'
import { api } from '@/lib/api'
import SeoFooter from '@/components/SeoFooter'
import { PreviewStories } from '@/components/LivePreviews'
import { readNavigationPageState, writeNavigationPageState } from '@/lib/navigation-state'

const TIER_CATEGORIES = [
  { label: 'All',       value: 'all',       icon: Sparkles },
  { label: 'Elite',     value: 'Elite',     icon: Crown },
  { label: 'VIP',       value: 'VIP',       icon: Gem },
  { label: 'Premium',   value: 'Premium',   icon: Star },
  { label: 'Available', value: 'available', icon: CheckCircle2 },
]

const QUICK_LINKS = [
  { icon: Video,       label: 'Live',   href: '/live',   color: '#FFD700' },
  { icon: Newspaper,   label: 'Feeds',  href: '/feeds',  color: '#FFD700' },
  { icon: Hotel,       label: 'Rooms',  href: '/rooms',  color: '#FFD700' },
  { icon: Plane,       label: 'Tours',  href: '/tours',  color: '#FFD700' },
  { icon: ShoppingBag, label: 'Shop',   href: '/shop',   color: '#FFD700' },
  { icon: Calendar,    label: 'Events', href: '/events', color: '#FFD700' },
]

type HomeNavigationState = {
  activeCategory?: string
  activeService?: string
  detectedCity?: string | null
}

// ─── Trending Live Strip ──────────────────────────────────────────────────────

interface LiveSession {
  id: string
  escortId: number
  name: string
  avatar?: string
  image?: string
  title?: string
  city?: string
  tier?: string
  viewerCount: number
}

function TrendingLive() {
  const [sessions, setSessions] = useState<LiveSession[]>([])
  const [loading, setLoading] = useState(true)
  const [rotation, setRotation] = useState(0)
  const choseInitialRotation = useRef(false)

  useEffect(() => {
    const fetchLive = () => {
      fetch('/api/live', { cache: 'no-store' })
        .then(r => { if (!r.ok) throw new Error('Failed'); return r.json() })
        .then(data => {
          const nextSessions: LiveSession[] = Array.isArray(data) ? data : []
          setSessions(nextSessions)
          if (!choseInitialRotation.current && nextSessions.length > 1) {
            setRotation(Math.floor(Math.random() * nextSessions.length))
            choseInitialRotation.current = true
          }
          setLoading(false)
        })
        .catch(() => setLoading(false))
    }
    fetchLive()
    const refreshId = setInterval(fetchLive, 30000)
    const rotateId = setInterval(() => setRotation(value => value + 1), 15000)
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') fetchLive()
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      clearInterval(refreshId)
      clearInterval(rotateId)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [])

  if (loading) return null
  if (sessions.length === 0) return <PreviewStories />
  const startAt = rotation % sessions.length
  const visibleSessions = Array.from(
    { length: Math.min(8, sessions.length) },
    (_, index) => sessions[(startAt + index) % sessions.length],
  )

  return (
    <div className="w-full px-3 sm:px-5 py-4 border-b border-color bg-dark-bg">
      {/* Header */}
      <div className="flex items-center gap-2 mb-3">
        <div className="flex items-center gap-1.5">
          <div className="w-2 h-2 bg-[#8B0000] rounded-full animate-pulse" />
          <Radio size={13} className="text-[#FFD700]" />
          <span className="text-xs font-bold text-text-light">Live Now</span>
        </div>
        <span className="text-[10px] text-text-muted">{sessions.length} streaming</span>
        <Link href="/live" className="ml-auto text-[10px] text-[#8B0000] hover:text-[#FFD700] font-semibold transition-colors">
          See all →
        </Link>
      </div>

      {/* Story-style circles */}
      <div className="flex gap-4 overflow-x-auto scrollbar-hide pb-1">
        {visibleSessions.map(s => {
          const photo = s.avatar || s.image
          return (
          <Link
            key={s.id}
            href={`/live/${s.escortId}`}
            className="flex-shrink-0 flex flex-col items-center gap-1.5 group"
          >
            {/* Story ring — gradient border + gap ring, no spin so photo stays upright */}
            <div className="relative">
              {/* Gradient ring */}
              <div className="w-[76px] h-[76px] sm:w-[84px] sm:h-[84px] rounded-full p-[3px] bg-gradient-to-br from-[#FFD700] via-[#B8860B] to-[#8B0000] shadow-[0_0_14px_#FFD70060] group-hover:shadow-[0_0_20px_#FFD70080] transition-shadow">
                {/* Gap ring */}
                <div className="w-full h-full rounded-full p-[2px] bg-dark-bg">
                  {/* Avatar */}
                  <div className="relative w-full h-full rounded-full overflow-hidden">
                    {photo
                      ? <img
                          src={photo}
                          alt={s.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      : <div className="w-full h-full bg-card-bg flex items-center justify-center text-2xl font-black text-[#8B0000]/40">
                          {(s.name || '?')[0]}
                        </div>
                    }
                  </div>
                </div>
              </div>
              {/* LIVE badge pinned at bottom of circle */}
              <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 flex items-center gap-0.5 bg-[#8B0000] px-2 py-0.5 rounded-full border border-dark-bg">
                <span className="w-1 h-1 rounded-full bg-white animate-pulse" />
                <span className="text-[8px] font-black text-white leading-none tracking-wide">LIVE</span>
              </div>
            </div>
            {/* Name */}
            <p className="text-[11px] text-text-light text-center max-w-[80px] truncate font-semibold group-hover:text-[#FFD700] transition-colors leading-tight mt-1">
              {s.name.split(' ')[0]}
            </p>
            {/* Viewer count */}
            <p className="text-[9px] text-text-muted text-center leading-none -mt-0.5">
              👁 {s.viewerCount}
            </p>
          </Link>
          )
        })}

        {/* See all bubble */}
        <Link href="/live" className="flex-shrink-0 flex flex-col items-center gap-1.5 group">
          <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full border-2 border-dashed border-[#8B0000]/40 flex items-center justify-center hover:border-[#FFD700]/60 transition-colors bg-card-bg">
            <span className="text-2xl group-hover:scale-110 transition-transform">🎬</span>
          </div>
          <p className="text-[11px] text-text-muted font-semibold">See all</p>
        </Link>
      </div>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function Home() {
  useSEO({
    title: 'Verified Escorts in Kenya',
    description: 'Browse verified escort profiles in Nairobi, Mombasa, Kisumu and cities across Kenya. Compare profiles, services and availability, then contact directly on Wet3 Camp.',
    keywords: 'Nairobi escorts, Mombasa escorts, Kisumu escorts, verified escorts Kenya, escort directory Kenya, escort booking Kenya, escort profiles Nairobi, escort profiles Mombasa',
    canonicalPath: '/',
  })
  const [activeCategory, setActiveCategory] = useState(
    () => readNavigationPageState<HomeNavigationState>('home')?.activeCategory ?? 'all',
  )
  const [activeService, setActiveService] = useState(
    () => readNavigationPageState<HomeNavigationState>('home')?.activeService ?? '',
  )
  const [detectedCity, setDetectedCity] = useState<string | null>(
    () => readNavigationPageState<HomeNavigationState>('home')?.detectedCity ?? null,
  )
  const [geoState, setGeoState] = useState<'idle' | 'loading' | 'done' | 'denied'>('idle')
  const [stats, setStats] = useState<{ total: number; verified: number; online: number; cities: number } | null>(null)
  const [popularCities, setPopularCities] = useState<string[]>([])
  const [popularServices, setPopularServices] = useState<string[]>([])

  useEffect(() => {
    writeNavigationPageState('home', { activeCategory, activeService, detectedCity })
  }, [activeCategory, activeService, detectedCity])

  useEffect(() => {
    api.escorts.meta()
      .then(res => {
        setStats({
          total: res.total ?? 0,
          verified: res.verified ?? 0,
          online: res.online ?? 0,
          cities: res.cities ?? 12,
        })
        if (Array.isArray(res.byCity)) {
          const cities = res.byCity
            .slice(0, 6)
            .map(c => c.city)
            .filter(Boolean)
          setPopularCities(cities)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetch('/api/services/popular')
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setPopularServices(data.slice(0, 14).map((s: any) => s.name ?? s)) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!navigator.geolocation) return
    setGeoState('loading')
    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude: lat, longitude: lng } = pos.coords
        let nearest = CITIES[0], minD = Infinity
        CITIES.forEach(c => {
          const d = Math.hypot(c.lat - lat, c.lng - lng)
          if (d < minD) { minD = d; nearest = c }
        })
        setDetectedCity(nearest.name)
        setGeoState('done')
      },
      () => { setGeoState('denied') },
      { timeout: 5000, maximumAge: 60000 }
    )
  }, [])

  const locationLabel = geoState === 'done' && detectedCity
    ? `Near you · ${detectedCity}`
    : geoState === 'denied'
    ? 'All cities worldwide'
    : 'All cities · Nairobi shown first'

  const statItems = [
    { icon: Users,       value: stats ? `${stats.total}+` : '…',        label: 'Active Escorts' },
    { icon: MapPin,      value: stats ? String(stats.cities) : '…',     label: 'Cities'         },
    { icon: ShieldCheck, value: stats ? `${stats.verified}+` : '…',     label: 'Verified'       },
    { icon: Flame,       value: stats ? String(stats.online) : '…',     label: 'Online Now', pulse: true },
  ]

  // Build category chips: tier chips + top cities from DB (worldwide)
  const cityChips = popularCities.map(city => ({
    label: city,
    value: city,
    icon: MapPin,
  }))
  const allCategories = [...TIER_CATEGORIES, ...cityChips]

  return (
    <main className="min-h-screen bg-dark-bg flex flex-col lg:flex-row">
      <Sidebar />

      <div className="flex-1 w-full overflow-x-hidden transition-all duration-300 lg:pb-0 pb-24 min-w-0">
        <Header />

        {/* Stats Bar */}
        <div className="w-full px-3 sm:px-5 py-3 border-b border-color bg-card-bg">
          <div className="flex items-center gap-4 sm:gap-8 overflow-x-auto scrollbar-hide">
            {statItems.map(s => {
              const Icon = s.icon
              return (
                <div key={s.label} className="flex items-center gap-2 flex-shrink-0">
                  <div className="relative">
                    <Icon size={13} className="text-text-muted" />
                    {s.pulse && <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-[#28a745] rounded-full animate-pulse" />}
                  </div>
                  <span className="text-xs font-bold text-text-light">{s.value}</span>
                  <span className="text-xs text-text-muted">{s.label}</span>
                </div>
              )
            })}

            {/* Location indicator */}
            <div className="ml-auto flex items-center gap-1.5 flex-shrink-0">
              {geoState === 'loading' && <div className="w-3 h-3 border border-[#FFD700]/40 border-t-[#FFD700] rounded-full animate-spin" />}
              {geoState === 'done' && <div className="w-2 h-2 bg-[#28a745] rounded-full" />}
              {geoState === 'idle' && (
                <button onClick={() => setGeoState('loading')} className="flex items-center gap-1 text-[10px] text-[#FFD700] hover:underline">
                  <Navigation size={10} /> Detect location
                </button>
              )}
              {(geoState === 'done' || geoState === 'denied') && (
                <span className="text-[10px] text-text-muted flex items-center gap-1">
                  <MapPin size={9} />{detectedCity || 'Location unavailable'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Quick Links */}
        <div className="px-3 sm:px-5 py-4 border-b border-color bg-dark-bg">
          <div className="grid grid-cols-6 gap-2 sm:gap-4 max-w-lg">
            {QUICK_LINKS.map(ql => {
              const Icon = ql.icon
              return (
                <Link key={ql.href} href={ql.href} className="flex flex-col items-center gap-1.5 group">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center transition-all group-hover:scale-105 group-hover:shadow-lg"
                    style={{ backgroundColor: ql.color + '20', border: `1px solid ${ql.color}30` }}>
                    <Icon size={17} style={{ color: ql.color }} />
                  </div>
                  <span className="text-[9px] sm:text-[10px] text-text-muted group-hover:text-text-light transition-colors font-medium">{ql.label}</span>
                </Link>
              )
            })}
          </div>
        </div>

        {/* Featured Carousel */}
        <FeaturedCarousel />

        {/* Live broadcasts or clearly marked prerecorded profile previews */}
        <TrendingLive />

        {/* Browse Section */}
        <div className="w-full">
          <div className="px-3 sm:px-5 py-3 border-b border-color flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-text-light">Browse Escorts</h2>
              <p className="text-xs text-text-muted flex items-center gap-1">
                {geoState === 'done'
                  ? <><div className="w-1.5 h-1.5 bg-[#28a745] rounded-full animate-pulse inline-block" />{locationLabel}</>
                  : locationLabel}
                {stats ? ` · ${stats.total}+ profiles` : ''}
              </p>
            </div>
          </div>

          {/* Category Chips — tier filters + real cities from DB */}
          <div className="px-3 sm:px-5 py-2.5 border-b border-color">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-0.5">
              {allCategories.map(cat => {
                const CategoryIcon = cat.icon
                return (
                  <button
                    key={cat.value}
                    onClick={() => { setActiveCategory(cat.value); setActiveService('') }}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold flex-shrink-0 transition-all ${
                      activeCategory === cat.value && !activeService
                        ? 'bg-[#8B0000] text-white shadow-md shadow-[#8B0000]/30'
                        : 'bg-card-bg border border-color text-text-muted hover:border-text-muted hover:text-text-light'
                    }`}
                  >
                    <CategoryIcon size={13} className="text-[#FFD700]" />
                    {cat.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Service Chips */}
          {popularServices.length > 0 && (
            <div className="px-3 sm:px-5 py-2 border-b border-color bg-dark-bg/40">
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
                <span className="text-[9px] text-text-muted uppercase tracking-widest flex-shrink-0 mr-1">Services:</span>
                {activeService && (
                  <button
                    onClick={() => setActiveService('')}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold flex-shrink-0 bg-[#8B0000] text-white"
                  >
                    ✕ Clear
                  </button>
                )}
                {popularServices.map(svc => (
                  <button
                    key={svc}
                    onClick={() => { setActiveService(activeService === svc ? '' : svc); setActiveCategory('all') }}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-semibold flex-shrink-0 transition-all border ${
                      activeService === svc
                        ? 'bg-[#FFD700]/20 border-[#FFD700]/60 text-[#FFD700]'
                        : 'bg-card-bg border-color text-text-muted hover:border-[#FFD700]/40 hover:text-text-light'
                    }`}
                  >
                    {svc}
                  </button>
                ))}
              </div>
            </div>
          )}

          <InfiniteEscortGrid
            activeCategory={activeCategory}
            priorityCity={detectedCity || 'Nairobi'}
            activeService={activeService}
            sort="newest"
          />
        </div>

        <SeoFooter />
      </div>
    </main>
  )
}
