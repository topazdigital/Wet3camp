import React, { useState, useEffect } from 'react'
import { Heart, Share2, MessageCircle, MessageSquare, MapPin, Star, Check, X, CheckCircle2, ChevronLeft, Flame, Shield, Eye, Ruler, UserPlus, UserCheck, Users, Phone, Flag, CalendarDays } from 'lucide-react'
import Sidebar from '@/components/Sidebar'
import Header from '@/components/Header'
import { proxyImg } from '@/lib/proxyImg'
import { Link, useRoute, useLocation } from 'wouter'
import { useEscort } from '@/hooks/useEscorts'
import { useAuth } from '@/lib/auth-context'
import { useFollow } from '@/lib/follow-context'
import { useSEO } from '@/lib/useSEO'
import { api } from '@/lib/api'
import type { ApiEscort } from '@/lib/api'
import { getSlug } from '@/data/escorts'
import { trackProfileEvent } from '@/lib/profile-analytics'
import ProfileAreaMap from '@/components/ProfileAreaMap'
import AvailabilityBookingModal from '@/components/AvailabilityBookingModal'

const TIER_STYLE: Record<string, { bg: string; text: string; label: string }> = {
  Elite:    { bg: '#8B0000',  text: '#fff', label: '★ ELITE'   },
  VIP:      { bg: '#B8860B',  text: '#fff', label: '◆ VIP'     },
  Premium:  { bg: '#FFD700',  text: '#111', label: '◈ PREMIUM' },
  Standard: { bg: '#3a6da8',  text: '#fff', label: 'STANDARD'  },
}

function normalizePhoneNumber(value: unknown): string | null {
  const original = String(value ?? '').trim()
  let digits = original.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.length === 10 && digits.startsWith('0')) digits = `254${digits.slice(1)}`
  else if (digits.length === 9 && /^[17]/.test(digits)) digits = `254${digits}`
  if (digits.length < 7 || digits.length > 15) return null
  return `+${digits}`
}

function waLink(phone: unknown, name: string, hourlyRate?: number, profileUrl?: string): string | null {
  const normalizedPhone = normalizePhoneNumber(phone)
  if (!normalizedPhone) return null
  const num = normalizedPhone.replace(/\D/g, '')
  const firstName = name.split(' ')[0]
  const rateText = hourlyRate ? ` at KES ${hourlyRate.toLocaleString()}/hr` : ''
  const urlLine = profileUrl ? `\n\nView profile: ${profileUrl}` : ''
  const msg = encodeURIComponent(
    `Hi ${firstName}! I found your profile on Wet3Camp and I'd like to book you${rateText}. Are you available? Please let me know your schedule.${urlLine}`
  )
  return `https://wa.me/${num}?text=${msg}`
}

function tgLink(value: unknown): string | null {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  const urlMatch = raw.match(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\/([A-Za-z][A-Za-z0-9_]{4,31})\/?$/i)
  const username = (urlMatch?.[1] ?? raw.replace(/^@+/, '')).trim()
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(username)) return null
  return `https://t.me/${username}`
}

export default function ProfilePage() {
  const [, params]    = useRoute('/profile/:slug')
  const [location]    = useLocation()
  const { isLoggedIn, user } = useAuth()
  const { isFollowing, toggleFollow } = useFollow()

  const atSlug = location.match(/^\/@([^/?#]+)/)?.[1]
  const slug = params?.slug ?? atSlug
  const { escort: apiEscort, isLoading } = useEscort(slug)
  const escort = (apiEscort as any) ?? null

  useEffect(() => {
    if (!escort?.mergedRedirect || !escort?.id) return
    window.location.replace(`/profile/${escort.id}`)
  }, [escort?.mergedRedirect, escort?.id])

  const [similar, setSimilar] = useState<ApiEscort[]>([])

  useEffect(() => {
    if (!escort?.city || !escort?.id) return
    api.escorts.list({ city: escort.city, limit: 6 })
      .then(res => {
        if (res.data) setSimilar(res.data.filter((e: ApiEscort) => String(e.id) !== String(escort.id)))
      })
      .catch(() => {})
  }, [escort?.city, escort?.id])

  const availableServices = escort?.services?.filter((s: any) => s.available).map((s: any) => s.name as string) ?? []

  const escortSeoSchema = escort ? [
    {
      "@context": "https://schema.org",
      "@type": "Person",
      "name": escort.name,
      "jobTitle": `Escort in ${escort.city}, Kenya`,
      "description": escort.seoDescription ?? escort.bio?.slice(0, 200),
      "image": escort.image,
      "url": `https://wet3.camp/@${getSlug(escort.name)}`,
      "address": {
        "@type": "PostalAddress",
        "addressLocality": escort.area ?? escort.city,
        "addressRegion": escort.city,
        "addressCountry": "KE"
      },
      "knowsAbout": availableServices,
      "hasOfferCatalog": availableServices.length > 0 ? {
        "@type": "OfferCatalog",
        "name": `${escort.name}'s Escort Services`,
        "itemListElement": availableServices.map((svc: string) => ({
          "@type": "Offer",
          "itemOffered": { "@type": "Service", "name": svc },
          "areaServed": { "@type": "City", "name": escort.city }
        }))
      } : undefined,
      "memberOf": {
        "@type": "Organization",
        "name": "Wet3 Camp",
        "url": "https://wet3.camp"
      }
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://wet3.camp/" },
        { "@type": "ListItem", "position": 2, "name": `${escort.city} Escorts`, "item": `https://wet3.camp/?city=${escort.city}` },
        { "@type": "ListItem", "position": 3, "name": `${escort.area ?? escort.city} Escorts`, "item": `https://wet3.camp/?city=${escort.city}&area=${escort.area ?? ''}` },
        { "@type": "ListItem", "position": 4, "name": escort.name, "item": `https://wet3.camp/profile/${escort.id}` }
      ]
    }
  ] : undefined

  useSEO({
    title: escort
      ? escort.seoTitle ?? `${escort.name} — Escort in ${escort.city}`
      : 'Verified Escort Profile Kenya',
    description: escort
      ? escort.seoDescription ?? `Escort profile for ${escort.name} in ${escort.city}, Kenya. Contact directly to confirm current availability.`
      : "Verified escort profiles on Wet3Camp — Kenya's #1 escort directory.",
    escort: escort ? {
      name: escort.name,
      city: escort.city,
      area: escort.area,
      tier: escort.tier,
      ethnicity: escort.ethnicity,
      gender: escort.gender,
      age: escort.age,
      services: availableServices,
    } : undefined,
    ogImage: escort?.image,
    canonicalPath: escort ? `/@${getSlug(escort.name)}` : `/profile/${slug}`,
    noIndex: !escort,
    type: 'profile',
    schema: escortSeoSchema,
    city: escort?.city,
  })

  const [liked, setLiked] = useState(false)
  const [activeTab, setActiveTab] = useState<'about' | 'services' | 'reviews'>('about')
  const [selectedImg, setSelectedImg] = useState<string | null>(null)
  const [mainImg, setMainImg] = useState<string | null>(escort?.image ?? null)
  const [showShare, setShowShare] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reportDetails, setReportDetails] = useState('')
  const [reportSending, setReportSending] = useState(false)
  const [reportDone, setReportDone] = useState(false)
  const [bookingOpen, setBookingOpen] = useState(false)
  const tier = TIER_STYLE[(escort?.tier as string)] ?? TIER_STYLE.Standard
  const following = isFollowing(escort?.id ?? '')
  const [claimSent] = useState(false)
  const [claimLoading] = useState(false)

  const REPORT_REASONS = ['Fake photos', 'Wrong contact info', 'Scammer / fraud', 'Harassment', 'Under 18 concern', 'Other']

  const submitReport = async () => {
    if (!reportReason) return
    setReportSending(true)
    try {
      await fetch(`/api/escorts/${escort.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reportReason, details: reportDetails || undefined }),
      })
      setReportDone(true)
    } catch {}
    setReportSending(false)
  }

  const profileUrl = escort ? `https://wet3.camp/@${getSlug(escort.name)}` : ''
  const contactPhone = normalizePhoneNumber(escort?.phone) ?? normalizePhoneNumber(escort?.whatsapp)
  const whatsappUrl = escort
    ? waLink(escort.whatsapp, escort.name, escort.pricing?.incall || escort.pricing?.hourly, profileUrl)
      ?? waLink(contactPhone, escort.name, escort.pricing?.incall || escort.pricing?.hourly, profileUrl)
    : null
  const telegramUrl = tgLink(escort?.telegram)

  const handleShare = async (method?: 'whatsapp' | 'telegram' | 'copy') => {
    if (escort?.id) trackProfileEvent(escort.id, 'share_click')
    const url = profileUrl
    const text = escort ? `Check out ${escort.name} on Wet3Camp — Kenya's #1 escort directory 🔥` : ''
    if (method === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank')
    } else if (method === 'telegram') {
      window.open(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`, '_blank')
    } else if (method === 'copy' || !method) {
      try {
        if (navigator.share && !method) {
          await navigator.share({ title: escort?.name, text, url })
        } else {
          await navigator.clipboard.writeText(url)
          setShareCopied(true)
          setTimeout(() => setShareCopied(false), 2000)
        }
      } catch {
        await navigator.clipboard.writeText(url).catch(() => {})
        setShareCopied(true)
        setTimeout(() => setShareCopied(false), 2000)
      }
    }
    setShowShare(false)
  }

  const handleClaim = () => {
    window.location.href = `/claim/${escort?.id}`
  }

  React.useEffect(() => {
    if (escort?.image) setMainImg(escort.image)
  }, [escort?.image])

  const isOwnProfile = !!(user?.id && (escort as any)?.user_id && String((escort as any).user_id) === user.id)

  useEffect(() => {
    if (!escort?.id || isOwnProfile) return
    trackProfileEvent(escort.id, 'profile_view')
  }, [escort?.id, isOwnProfile])

  return (
    <div className="flex min-h-screen bg-dark-bg flex-col lg:flex-row">
      <Sidebar />
      <div className="flex-1 w-full overflow-x-hidden lg:pb-0 pb-24 min-w-0">
        <Header />

        {isLoading && (
          <div className="flex items-center justify-center min-h-[60vh]">
            <div className="text-center">
              <div className="w-10 h-10 border-2 border-[#8B0000] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-sm text-text-muted">Loading profile…</p>
            </div>
          </div>
        )}

        {!isLoading && !escort && (
          <div className="flex items-center justify-center min-h-[60vh]">
            <div className="text-center max-w-sm">
              <div className="text-6xl mb-4">🔍</div>
              <h2 className="text-xl font-black text-text-light mb-2">Profile Not Found</h2>
              <p className="text-sm text-text-muted mb-6">This escort profile doesn't exist or may have been removed.</p>
              <Link href="/" className="px-6 py-2.5 bg-[#8B0000] text-white text-sm font-bold rounded-xl hover:bg-[#a00000] transition-colors inline-block">Browse Escorts</Link>
            </div>
          </div>
        )}

        {!isLoading && escort && <>

        {selectedImg && (
          <div className="fixed inset-0 bg-black/95 z-50 flex items-center justify-center" onClick={() => setSelectedImg(null)}>
            <img src={proxyImg(selectedImg, 1280)} alt="Gallery" className="max-h-[90vh] max-w-[95vw] rounded-2xl object-contain shadow-2xl" />
            <button className="absolute top-5 right-5 p-2.5 bg-white/10 rounded-full text-white hover:bg-white/20 transition-colors"><X size={20} /></button>
          </div>
        )}

        <div className="relative w-full overflow-hidden" style={{ minHeight: '420px', maxHeight: '600px', height: '65vw' }}>
          <img src={proxyImg(mainImg, 1280) ?? undefined} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover scale-110" style={{ filter: 'blur(28px) brightness(0.45) saturate(1.2)', transform: 'scale(1.15)' }} draggable={false} />
          <div className="absolute inset-0 bg-gradient-to-t from-dark-bg via-dark-bg/20 to-black/40" />
          <div className="absolute inset-0 bg-gradient-to-r from-dark-bg/60 via-transparent to-dark-bg/30" />

          <div className="absolute inset-0 flex items-center justify-center">
            {mainImg ? (
              <>
                <img
                  src={proxyImg(mainImg, 1280)}
                  alt={escort.name}
                  onClick={() => setSelectedImg(mainImg)}
                  className="h-full w-auto max-w-[65%] sm:max-w-[45%] lg:max-w-[35%] object-contain drop-shadow-2xl cursor-zoom-in"
                  style={{ filter: 'drop-shadow(0 8px 40px rgba(0,0,0,0.7))' }}
                  draggable={false}
                  onError={(ev) => {
                    ev.currentTarget.style.display = 'none'
                    const fb = ev.currentTarget.parentElement?.querySelector<HTMLElement>('.profile-img-fallback')
                    if (fb) fb.style.display = 'flex'
                  }}
                />
                <div className="profile-img-fallback w-48 h-64 bg-dark-bg/50 rounded-2xl items-center justify-center" style={{ display: 'none' }}>
                  <span className="text-6xl">👤</span>
                </div>
              </>
            ) : (
              <div className="w-48 h-64 bg-dark-bg/50 rounded-2xl flex items-center justify-center"><span className="text-6xl">👤</span></div>
            )}
          </div>

          {escort.gallery && escort.gallery.length > 0 && (
            <div className="absolute bottom-14 left-0 right-0 px-4 flex gap-2 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
              {escort.gallery.slice(0, 6).map((img: string, i: number) => (
                <button key={i} onClick={() => setMainImg(img)} className={`flex-shrink-0 w-14 h-20 sm:w-16 sm:h-24 rounded-xl overflow-hidden border-2 transition-all shadow-lg backdrop-blur-sm ${mainImg === img ? 'border-[#FFD700]/90 ring-1 ring-[#FFD700]/50' : 'border-white/20 hover:border-[#FFD700]/70'}`} style={{ boxShadow: '0 4px 16px rgba(0,0,0,0.5)' }}>
                  <img src={proxyImg(img, 320)} alt={`Gallery ${i + 1}`} className="w-full h-full object-cover" draggable={false} loading="lazy" decoding="async" />
                </button>
              ))}
              {escort.gallery.length > 6 && (
                <button onClick={() => setMainImg(escort.gallery[6])} className="flex-shrink-0 w-14 h-20 sm:w-16 sm:h-24 rounded-xl overflow-hidden border-2 border-white/20 hover:border-[#FFD700]/70 transition-all shadow-lg relative">
                  <img src={proxyImg(escort.gallery[6], 320)} alt="more" className="w-full h-full object-cover opacity-40" draggable={false} loading="lazy" decoding="async" />
                  <div className="absolute inset-0 flex items-center justify-center"><span className="text-white text-xs font-black">+{escort.gallery.length - 6}</span></div>
                </button>
              )}
            </div>
          )}

          <div className="absolute top-4 left-4">
            <Link href="/" className="flex items-center gap-1.5 px-3 py-2 bg-black/50 backdrop-blur-sm rounded-xl text-white text-xs font-medium hover:bg-black/70 transition-colors">
              <ChevronLeft size={14} /> Browse
            </Link>
          </div>

          <div className="absolute top-4 right-4 flex items-center gap-2">
            {isOwnProfile ? (
              <Link href="/my-profile" className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold backdrop-blur-sm transition-all border bg-black/50 border-white/20 text-white hover:bg-black/70">Edit My Profile</Link>
            ) : (
              <>
                <button onClick={() => { if (!isLoggedIn) { window.location.href = `/login?redirect=/profile/${escort.id}`; return }; toggleFollow(escort.id) }} className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold backdrop-blur-sm transition-all border ${following ? 'bg-[#8B0000]/40 border-[#8B0000]/60 text-white' : 'bg-black/50 border-white/20 text-white hover:bg-black/70'}`}>
                  {following ? <UserCheck size={13} /> : <UserPlus size={13} />}
                  {following ? 'Following' : 'Follow'}
                </button>
                <button onClick={() => setLiked(v => !v)} className={`p-2.5 rounded-full backdrop-blur-sm transition-all border ${liked ? 'bg-[#FFD700]/15 border-[#FFD700]/50' : 'bg-black/50 border-white/10'}`}>
                  <Heart size={18} className={liked ? 'fill-[#FFD700] text-[#FFD700]' : 'text-white'} />
                </button>
              </>
            )}
            <div className="relative">
              <button onClick={() => setShowShare(v => !v)} className={`p-2.5 rounded-full backdrop-blur-sm border transition-all ${showShare ? 'bg-white/20 border-white/40' : 'bg-black/50 border-white/10'} text-white hover:bg-black/70`}>
                <Share2 size={18} />
              </button>
              {showShare && (
                <div className="absolute top-full right-0 mt-2 w-52 bg-[#1a1a1a] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50">
                  <div className="p-3 border-b border-white/10">
                    <p className="text-[10px] text-white/50 uppercase tracking-widest font-semibold">Share Profile</p>
                  </div>
                  <button onClick={() => handleShare('whatsapp')} className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors text-left">
                    <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="#25D366"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                    Share via WhatsApp
                  </button>
                  <button onClick={() => handleShare('telegram')} className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors text-left">
                    <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="#229ED9"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.820 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                    Share via Telegram
                  </button>
                  <button onClick={() => handleShare('copy')} className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors text-left border-t border-white/10">
                    {shareCopied ? <Check size={16} className="text-[#28a745]" /> : <Share2 size={16} className="text-white/60" />}
                    {shareCopied ? 'Link Copied!' : 'Copy Link'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="absolute right-4 top-1/2 z-10 hidden -translate-y-1/2 md:block">
            {escort.map_visible !== false && (
              <ProfileAreaMap
                area={escort.area}
                city={escort.city}
                lat={escort.lat}
                lng={escort.lng}
                className="w-[min(250px,26vw)] min-w-[180px]"
              />
            )}
          </div>

          <div className="absolute bottom-4 left-4 flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-full text-[11px] font-black text-white shadow-lg" style={{ backgroundColor: tier.bg }}>{tier.label}</span>
            {escort.verified && <span className="flex items-center gap-1 px-2.5 py-1.5 bg-[#28a745]/80 backdrop-blur-sm rounded-full text-[10px] font-bold text-white"><Shield size={9} /> Verified</span>}
            <span className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] font-bold backdrop-blur-sm ${escort.available ? 'bg-[#28a745]/80 text-white' : 'bg-black/60 text-white/60'}`}>
              <div className={`w-1.5 h-1.5 rounded-full ${escort.available ? 'bg-white animate-pulse' : 'bg-gray-400'}`} />
              {escort.available ? 'Available Now' : 'Busy'}
            </span>
          </div>
        </div>

        <div className="w-full px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 -mt-6 relative z-10">

            <div className="lg:col-span-2 space-y-5">
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h1 className="text-2xl font-black text-text-light">{escort.name}<span className="text-text-muted font-light text-xl">, {escort.age}</span></h1>
                    <div className="flex items-center gap-1.5 mt-1"><MapPin size={13} className="text-text-muted" /><span className="text-sm text-text-muted">{escort.area}, {escort.city}</span></div>
                  </div>
                  <div className="text-right">
                    <div className="flex items-center justify-end gap-1 mb-0.5">
                      {[1,2,3,4,5].map(i => <Star key={i} size={13} className={i <= Math.round(escort.rating) ? 'fill-[#FFD700] text-[#FFD700]' : 'text-text-muted'} />)}
                      <span className="font-bold text-text-light text-sm ml-1">{escort.rating}</span>
                    </div>
                    <div className="flex items-center justify-end gap-1">
                      <Eye size={11} className="text-text-muted" />
                      <span className="text-[11px] text-text-muted">{escort.reviews} reviews</span>
                      {escort.verified && <CheckCircle2 size={12} className="text-[#28a745]" fill="#28a745" />}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3 py-3 border-t border-b border-color/50">
                  <div className="text-center"><p className="text-sm font-black text-text-light">{Number(escort.follower_count ?? 0).toLocaleString()}</p><p className="text-[9px] text-text-muted">Followers</p></div>
                  <div className="text-center"><p className="text-sm font-black text-text-light">{escort.reviews}</p><p className="text-[9px] text-text-muted">Reviews</p></div>
                  <div className="text-center"><p className="text-sm font-black text-text-light">{escort.rating}★</p><p className="text-[9px] text-text-muted">Rating</p></div>
                  <div className="text-center" data-testid="public-profile-views">
                    <p className="inline-flex items-center justify-center gap-1 text-sm font-black text-text-light">
                      <Eye size={12} className="text-text-muted" />
                      {Number(escort.views_count ?? 0).toLocaleString()}
                    </p>
                    <p className="text-[9px] text-text-muted">Profile Views</p>
                  </div>
                  {!isOwnProfile && (
                    <div className="ml-auto">
                      <button onClick={() => { if (!isLoggedIn) { window.location.href = `/login?redirect=/profile/${escort.id}`; return }; void toggleFollow(escort.id) }} className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all border ${following ? 'bg-card-bg border-color text-text-muted hover:border-[#EF4444] hover:text-[#EF4444]' : 'bg-[#8B0000] border-[#8B0000] text-white hover:bg-[#a00000]'}`}>
                        {following ? <><UserCheck size={12} /> Following</> : <><UserPlus size={12} /> Follow</>}
                      </button>
                    </div>
                  )}
                </div>

                {/* Claimed & managed by owner */}
                {!!(escort as any).user_id && !isOwnProfile && (
                  <div className="mt-1 mb-3 flex items-center gap-2 px-3 py-2.5 rounded-xl border bg-[#28a745]/5 border-[#28a745]/20">
                    <CheckCircle2 size={13} className="text-[#28a745] flex-shrink-0" />
                    <p className="text-xs text-[#28a745] font-semibold flex-1">Verified — this profile is managed by its owner</p>
                    <Link href={`/messages?to=${escort.id}`} onClick={() => trackProfileEvent(escort.id, 'platform_message_click')} className="px-3 py-1.5 bg-[#28a745] text-white text-[10px] font-black rounded-lg hover:bg-[#22913c] transition-all flex items-center gap-1.5 flex-shrink-0">
                      <MessageSquare size={10} /> Message
                    </Link>
                  </div>
                )}

                {/* Unclaimed profile — invite to claim */}
                {!(escort as any).user_id && !isOwnProfile && (
                  <div className="mt-1 mb-3 flex items-center gap-3 px-3 py-2.5 rounded-xl border bg-[#FFD700]/5 border-[#FFD700]/20">
                    <Shield size={13} className="text-[#FFD700] flex-shrink-0"/>
                    <p data-testid="status-unclaimed-profile" className="text-xs text-text-muted flex-1">
                      This profile was imported from another directory and hasn’t been verified on Wet3Camp, so no account here manages it yet. Is it yours?
                    </p>
                    <button onClick={handleClaim} className="px-3 py-1.5 bg-[#FFD700] text-black text-[10px] font-black rounded-lg hover:bg-[#e6c000] transition-all flex-shrink-0">
                      Claim Profile
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {[
                    [Ruler, escort.height],
                    [Shield, escort.bodyType],
                    [Flame, escort.ethnicity],
                    [Star, [...new Set(escort.languages ?? [])].join(' · ')],
                  ].map(([Icon, val], i) => (
                    <div key={i} className="flex items-center gap-1 px-2.5 py-1 bg-dark-bg border border-color rounded-lg text-[10px] text-text-muted">
                      {React.createElement(Icon as any, { size: 10, className: 'text-text-muted' })} {val}
                    </div>
                  ))}
                </div>
              </div>

              {escort.map_visible !== false && <div className="md:hidden">
                <ProfileAreaMap
                  area={escort.area}
                  city={escort.city}
                  lat={escort.lat}
                  lng={escort.lng}
                  className="w-full"
                />
              </div>}

              {/* Mobile-only contact buttons — ALL contacts in one block above rates */}
              <div className="lg:hidden bg-card-bg border border-[#8B0000]/30 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 mb-1">
                  <div className={`w-2 h-2 rounded-full ${escort.available ? 'bg-[#28a745] animate-pulse' : 'bg-gray-500'}`} />
                  <span className={`text-xs font-bold ${escort.available ? 'text-[#28a745]' : 'text-text-muted'}`}>{escort.available ? 'Available Now' : 'Currently Busy'}</span>
                </div>
                {whatsappUrl && <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackProfileEvent(escort.id, 'whatsapp_click')} data-testid="button-contact-whatsapp" className="w-full py-3 bg-[#25D366] hover:bg-[#20ba5a] text-white font-black rounded-xl transition-all flex items-center justify-center gap-2 text-sm">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                  WhatsApp {escort.name.split(' ')[0]}
                </a>}
                {telegramUrl && <a href={telegramUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackProfileEvent(escort.id, 'telegram_click')} data-testid="button-contact-telegram" className="w-full py-3 bg-[#229ED9] hover:bg-[#1a8fc2] text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-sm">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.820 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                  Telegram
                </a>}
                {contactPhone && (
                  <div className="flex gap-2">
                    <a href={`tel:${contactPhone}`} onClick={() => trackProfileEvent(escort.id, 'call_click')} data-testid="button-contact-call" className="flex-1 py-2.5 bg-dark-bg border border-color text-text-light font-bold rounded-xl transition-all hover:border-[#FFD700]/50 flex items-center justify-center gap-2 text-sm">
                      <Phone size={14} className="text-[#FFD700]" /> Call
                    </a>
                    <a href={`sms:${contactPhone}`} onClick={() => trackProfileEvent(escort.id, 'sms_click')} data-testid="button-contact-sms" className="flex-1 py-2.5 bg-dark-bg border border-color text-text-light font-bold rounded-xl transition-all hover:border-[#25D366]/50 flex items-center justify-center gap-2 text-sm">
                      <MessageCircle size={14} className="text-[#25D366]" /> SMS
                    </a>
                  </div>
                )}
                {contactPhone && (
                  <div className="text-center py-1">
                    <p className="text-[9px] text-text-muted">Phone / WhatsApp</p>
                  <a href={`tel:${contactPhone}`} onClick={() => trackProfileEvent(escort.id, 'call_click')} data-testid="link-contact-phone" className="text-sm font-black text-text-light hover:text-[#25D366] transition-colors">{contactPhone}</a>
                  </div>
                )}
                {!isOwnProfile && isLoggedIn && (
                  <Link href={`/messages?to=${escort.id}`} onClick={() => trackProfileEvent(escort.id, 'platform_message_click')} className="w-full py-2.5 bg-card-bg border border-color text-text-light font-semibold rounded-xl transition-all hover:border-[#FFD700]/50 flex items-center justify-center gap-2 text-sm">
                    <MessageCircle size={14} /> Message {escort.name.split(' ')[0]}
                  </Link>
                )}
                {!isOwnProfile && user?.role === 'client' && (
                  <button type="button" onClick={() => setBookingOpen(true)} className="w-full py-2.5 bg-[#8B0000] text-white font-bold rounded-xl transition-all hover:bg-[#a00000] flex items-center justify-center gap-2 text-sm">
                    <CalendarDays size={14} /> Request an appointment
                  </button>
                )}
                {!isOwnProfile && !isLoggedIn && (
                  <Link href={`/login?redirect=/@${getSlug(escort.name)}`} className="w-full py-2.5 bg-[#8B0000] text-white font-bold rounded-xl transition-all hover:bg-[#a00000] flex items-center justify-center gap-2 text-sm">
                    <CalendarDays size={14} /> Sign in to request a time
                  </Link>
                )}
                {!isOwnProfile && !isLoggedIn && (
                  <Link href={`/login?redirect=/@${getSlug(escort.name)}`} className="w-full py-3 bg-gradient-to-r from-[#8B0000] to-[#a00000] text-white font-black rounded-xl transition-all flex items-center justify-center gap-2 text-sm">
                    <MessageCircle size={14} /> Message {escort.name.split(' ')[0]}
                  </Link>
                )}
              </div>

              <div className="bg-card-bg border border-color rounded-2xl p-4">
                <p className="text-[10px] text-text-muted uppercase tracking-widest mb-3">Rates (KES)</p>
                <div className="grid grid-cols-3 gap-2 mb-2">
                  <div/>
                  <p className="text-[10px] font-bold text-[#8B0000] uppercase tracking-widest text-center">Incall</p>
                  <p className="text-[10px] font-bold text-[#FFD700] uppercase tracking-widest text-center">Outcall</p>
                </div>
                <div className="grid grid-cols-3 gap-2 py-2 border-t border-color/50 items-center">
                  <p className="text-[11px] text-text-muted">Short (1hr)</p>
                  <p className="text-center text-sm font-black text-text-light">{escort.pricing?.incall ? `KES ${escort.pricing.incall.toLocaleString()}` : '—'}</p>
                  <p className="text-center text-sm font-black text-text-light">{escort.pricing?.outcall ? `KES ${escort.pricing.outcall.toLocaleString()}` : '—'}</p>
                </div>
                <div className="grid grid-cols-3 gap-2 py-2 border-t border-color/50 items-center">
                  <p className="text-[11px] text-text-muted">Overnight</p>
                  <p className="text-center text-sm font-black text-text-light">{escort.pricing?.incallOvernight ? `KES ${escort.pricing.incallOvernight.toLocaleString()}` : '—'}</p>
                  <p className="text-center text-sm font-black text-text-light">{escort.pricing?.outcallOvernight ? `KES ${escort.pricing.outcallOvernight.toLocaleString()}` : '—'}</p>
                </div>
                {!!escort.pricing?.video && (
                  <div className="grid grid-cols-3 gap-2 py-2 border-t border-color/50 items-center">
                    <p className="text-[11px] text-text-muted">Video Call</p>
                    <p className="col-span-2 text-center text-sm font-black text-[#FFD700]">KES {escort.pricing.video.toLocaleString()}</p>
                  </div>
                )}
              </div>

              <div className="bg-card-bg border border-color rounded-2xl overflow-hidden">
                <div className="flex border-b border-color">
                  {(['about', 'services', 'reviews'] as const).map(tab => (
                    <button key={tab} onClick={() => setActiveTab(tab)} className={`flex-1 py-3 text-xs font-semibold transition-all capitalize border-b-2 ${activeTab === tab ? 'text-[#FFD700] border-[#FFD700]' : 'text-text-muted border-transparent hover:text-text-light'}`}>{tab}</button>
                  ))}
                </div>
                <div className="p-5">
                  {activeTab === 'about' && (
                    <div className="space-y-5">
                      <p className="text-sm text-text-light leading-relaxed">{escort.bio}</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                        {[
                          ['Languages', [...new Set(escort.languages ?? [])].join(', ')],
                          ['Height',    escort.height],
                          ['Body Type', escort.bodyType],
                          ['Ethnicity', escort.ethnicity],
                          ['Hair',      escort.hairColor],
                          ['City',      escort.city],
                        ].map(([l, v]) => (
                          <div key={l}><p className="text-[9px] text-text-muted uppercase tracking-widest mb-0.5">{l}</p><p className="text-sm font-semibold text-text-light">{v}</p></div>
                        ))}
                      </div>
                    </div>
                  )}
                  {activeTab === 'services' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {Array.from(
                        new Map((escort.services ?? []).map((s: any) => [s.name, s])).values()
                      ).map((s: any) => (
                        <div key={s.name} className={`flex items-center justify-between p-3 rounded-xl border text-xs ${s.available ? 'bg-dark-bg border-color' : 'bg-dark-bg/50 border-color/30 opacity-50'}`}>
                          <span className={`font-medium ${s.available ? 'text-text-light' : 'text-text-muted'}`}>{s.name}</span>
                          {s.available ? <span className="flex items-center gap-1 text-[#28a745] font-semibold"><Check size={11} /> Yes</span> : <span className="flex items-center gap-1 text-[#EF4444] font-semibold"><X size={11} /> No</span>}
                        </div>
                      ))}
                    </div>
                  )}
                  {activeTab === 'reviews' && (
                    <div className="space-y-3">
                      {(escort.reviews_data ?? []).map((r: any) => (
                        <div key={r.id} className="p-4 bg-dark-bg rounded-xl border border-color/50">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-[#8B0000]/20 flex items-center justify-center text-xs font-bold text-[#8B0000]">{r.client.charAt(0)}</div>
                              <p className="font-bold text-text-light text-sm">{r.client}</p>
                            </div>
                            <div className="flex flex-col items-end gap-0.5">
                              <div className="flex gap-0.5">{[1,2,3,4,5].map(i => <Star key={i} size={11} className={i <= r.rating ? 'fill-[#FFD700] text-[#FFD700]' : 'text-text-muted'} />)}</div>
                              <span className="text-[9px] text-text-muted">{r.date}</span>
                            </div>
                          </div>
                          <p className="text-sm text-text-muted leading-relaxed">{r.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <h3 className="text-sm font-bold text-text-light mb-3">Photo Gallery</h3>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {(escort.gallery ?? []).map((img: string, i: number) => (
                    <button key={i} onClick={() => setSelectedImg(img)} title="View larger" className="aspect-square rounded-xl overflow-hidden border border-color hover:border-[#8B0000]/60 transition-all group">
                      <img src={proxyImg(img, 480)} alt={`Gallery ${i + 1}`} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300" loading="lazy" decoding="async" />
                    </button>
                  ))}
                </div>
              </div>

              {similar.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-text-light mb-3">More in {escort.city}</h3>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {similar.slice(0, 6).map(s => (
                      <Link key={s.id} href={`/@${getSlug(s.name)}`} className="group">
                        <div className="bg-card-bg border border-color rounded-xl overflow-hidden hover:border-[#8B0000]/40 transition-all">
                          <div className="relative aspect-[3/4] overflow-hidden">
                            <img src={proxyImg(s.image, 480) || '/placeholder.jpg'} alt={s.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" loading="lazy" decoding="async" />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                            <div className="absolute bottom-1.5 left-1.5 right-1.5">
                              <p className="text-white text-[9px] font-bold truncate">{s.name}</p>
                              <div className="flex items-center gap-0.5"><Star size={8} className="fill-[#FFD700] text-[#FFD700]" /><span className="text-[8px] text-white/80">{s.rating}</span></div>
                            </div>
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-4">
              <div className="lg:sticky lg:top-20 space-y-4">
                <div className="hidden lg:block bg-card-bg border border-[#8B0000]/30 rounded-2xl p-5 shadow-xl shadow-black/20">
                  <div className="flex items-center gap-2 mb-4">
                    <div className={`w-2.5 h-2.5 rounded-full ${escort.available ? 'bg-[#28a745] animate-pulse' : 'bg-gray-500'}`} />
                    <span className={`text-xs font-bold ${escort.available ? 'text-[#28a745]' : 'text-text-muted'}`}>{escort.available ? 'Available Now' : 'Currently Busy'}</span>
                  </div>

                  <div className="mb-4 pb-4 border-b border-color">
                    <p className="text-[10px] text-text-muted uppercase tracking-widest mb-1">Starting Rate</p>
                    {(escort.pricing?.incall || escort.pricing?.hourly) ? (
                      <p className="text-2xl font-black text-[#FFD700]">KES {(escort.pricing.incall || escort.pricing.hourly).toLocaleString()}<span className="text-sm font-normal text-text-muted">/hr</span></p>
                    ) : (
                      <p className="text-lg font-black text-text-muted">Contact to arrange</p>
                    )}
                    <p className="text-[10px] text-text-muted mt-1">Contact directly to arrange</p>
                  </div>

                  <div className="space-y-2.5">
                {whatsappUrl && <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackProfileEvent(escort.id, 'whatsapp_click')} data-testid="button-contact-whatsapp" className="w-full py-3.5 bg-[#25D366] hover:bg-[#20ba5a] text-white font-black rounded-xl transition-all shadow-lg shadow-[#25D366]/20 flex items-center justify-center gap-2 text-sm">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                      WhatsApp {escort.name.split(' ')[0]}
                </a>}

                    {telegramUrl && <a href={telegramUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackProfileEvent(escort.id, 'telegram_click')} data-testid="button-contact-telegram" className="w-full py-3 bg-[#229ED9] hover:bg-[#1a8fc2] text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-sm">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.820 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                      Telegram
                    </a>}

                {contactPhone && (
                      <div className="flex gap-2 mb-1">
                        <a href={`tel:${contactPhone}`} onClick={() => trackProfileEvent(escort.id, 'call_click')} data-testid="button-contact-call" className="flex-1 py-3 bg-dark-bg border border-color text-text-light font-bold rounded-xl transition-all hover:border-[#FFD700]/50 flex items-center justify-center gap-2 text-sm">
                          <Phone size={14} className="text-[#FFD700]" /> Call
                        </a>
                        <a href={`sms:${contactPhone}`} onClick={() => trackProfileEvent(escort.id, 'sms_click')} data-testid="button-contact-sms" className="flex-1 py-3 bg-dark-bg border border-color text-text-light font-bold rounded-xl transition-all hover:border-[#25D366]/50 flex items-center justify-center gap-2 text-sm">
                          <MessageCircle size={14} className="text-[#25D366]" /> SMS
                        </a>
                      </div>
                    )}
                    {contactPhone && (
                      <div className="px-3 py-2 bg-dark-bg/60 rounded-xl border border-color/50 text-center mb-1">
                        <p className="text-[9px] text-text-muted mb-0.5">Phone / WhatsApp</p>
                        <a href={`tel:${contactPhone}`} onClick={() => trackProfileEvent(escort.id, 'call_click')} data-testid="link-contact-phone" className="text-sm font-black text-text-light hover:text-[#25D366] transition-colors">{contactPhone}</a>
                      </div>
                    )}
                    {isOwnProfile ? (
                      <Link href="/my-profile" className="w-full py-3 bg-gradient-to-r from-[#8B0000] to-[#a00000] text-white font-black rounded-xl transition-all shadow-lg shadow-[#8B0000]/30 flex items-center justify-center gap-2 text-sm hover:shadow-[#8B0000]/50 active:scale-[0.98]">Edit My Profile</Link>
                    ) : (
                      <>
                        {isLoggedIn && (
                          <>
                            <Link href={`/messages?to=${escort.id}`} onClick={() => trackProfileEvent(escort.id, 'platform_message_click')} className="w-full py-2.5 bg-card-bg border border-color text-text-light font-semibold rounded-xl transition-all hover:border-[#FFD700]/50 flex items-center justify-center gap-2 text-sm"><MessageCircle size={14} /> Send Platform Message</Link>
                            {user?.role === 'client' && (
                              <button type="button" onClick={() => setBookingOpen(true)} className="w-full py-2.5 bg-[#8B0000] text-white font-bold rounded-xl transition-all hover:bg-[#a00000] flex items-center justify-center gap-2 text-sm">
                                <CalendarDays size={14} /> Request an appointment
                              </button>
                            )}
                            <button onClick={() => toggleFollow(escort.id)} className={`w-full py-2.5 border rounded-xl font-medium text-sm transition-all flex items-center justify-center gap-2 ${following ? 'bg-[#8B0000]/10 border-[#8B0000]/40 text-[#8B0000]' : 'bg-dark-bg border-color text-text-muted hover:border-text-muted'}`}>
                              {following ? <><UserCheck size={13} /> Following</> : <><Users size={13} /> Follow {escort.name.split(' ')[0]}</>}
                            </button>
                            <button onClick={() => setLiked(v => !v)} className={`w-full py-2.5 border rounded-xl font-medium text-sm transition-all flex items-center justify-center gap-2 ${liked ? 'bg-[#FFD700]/10 border-[#FFD700]/40 text-[#FFD700]' : 'bg-dark-bg border-color text-text-muted hover:border-text-muted'}`}>
                              <Heart size={13} className={liked ? 'fill-[#FFD700]' : ''} /> {liked ? 'Saved' : 'Save to Favorites'}
                            </button>
                          </>
                        )}
                        {!isLoggedIn && (
                          <div className="pt-1 border-t border-color space-y-2">
                            <Link href={`/login?redirect=/profile/${escort.id}`} className="w-full py-3.5 bg-gradient-to-r from-[#8B0000] to-[#a00000] text-white font-black rounded-xl transition-all shadow-lg shadow-[#8B0000]/30 flex items-center justify-center gap-2 text-sm hover:shadow-[#8B0000]/50 active:scale-[0.98]">
                              <MessageCircle size={14} /> Message {escort.name.split(' ')[0]}
                            </Link>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="bg-dark-bg border border-color rounded-2xl p-4">
                  <div className="flex items-center gap-2 mb-2"><Shield size={13} className="text-[#28a745]" /><span className="text-xs font-bold text-text-light">Safety Tips</span></div>
                  <ul className="space-y-1.5">
                    {['Always verify identity before meeting', 'Never send money in advance', 'Meet in public places first', 'Trust your instincts — safety first'].map(tip => (
                      <li key={tip} className="flex items-start gap-1.5 text-[10px] text-text-muted"><Check size={9} className="text-[#28a745] mt-0.5 flex-shrink-0" />{tip}</li>
                    ))}
                  </ul>
                  {!isOwnProfile && (
                    <button onClick={() => { setShowReport(true); setReportDone(false); setReportReason(''); setReportDetails('') }} className="mt-3 flex items-center gap-1.5 text-[10px] text-text-muted hover:text-[#EF4444] transition-colors w-full justify-center border-t border-color pt-2.5">
                      <Flag size={9} /> Report this profile
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    [Number(escort.follower_count ?? 0).toLocaleString(), 'Followers'],
                    [escort.rating + '★', 'Rating'],
                    [escort.reviews, 'Reviews'],
                    [escort.available ? 'Now' : 'Later', 'Availability'],
                  ].map(([v, l]) => (
                    <div key={l as string} className="bg-card-bg border border-color rounded-xl p-3 text-center">
                      <p className="font-black text-text-light text-sm">{v}</p>
                      <p className="text-[9px] text-text-muted mt-0.5">{l}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="h-8" />
        </>}
      </div>

      {/* ── Report Profile Modal ── */}
      {showReport && escort && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.85)' }}>
          <div className="w-full max-w-sm bg-card-bg border border-color rounded-2xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-color">
              <div className="flex items-center gap-2"><Flag size={14} className="text-[#EF4444]" /><span className="text-sm font-bold text-text-light">Report Profile</span></div>
              <button onClick={() => setShowReport(false)} className="text-text-muted hover:text-text-light transition-colors"><X size={16} /></button>
            </div>
            <div className="p-5">
              {reportDone ? (
                <div className="text-center py-4">
                  <CheckCircle2 size={36} className="text-[#28a745] mx-auto mb-3" />
                  <p className="text-sm font-bold text-text-light mb-1">Report Submitted</p>
                  <p className="text-xs text-text-muted mb-4">Thank you. Our team will review this profile.</p>
                  <button onClick={() => setShowReport(false)} className="px-6 py-2 bg-[#8B0000] text-white text-xs font-bold rounded-xl">Close</button>
                </div>
              ) : (
                <>
                  <p className="text-xs text-text-muted mb-3">Select the reason for reporting <strong className="text-text-light">{escort.name}</strong>:</p>
                  <div className="space-y-2 mb-4">
                    {REPORT_REASONS.map(r => (
                      <button key={r} onClick={() => setReportReason(r)} className={`w-full text-left px-3 py-2 rounded-xl text-xs border transition-all ${reportReason === r ? 'bg-[#EF4444]/10 border-[#EF4444]/50 text-[#EF4444] font-semibold' : 'bg-dark-bg border-color text-text-muted hover:border-text-muted'}`}>
                        {reportReason === r ? '● ' : '○ '}{r}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={reportDetails}
                    onChange={e => setReportDetails(e.target.value)}
                    placeholder="Additional details (optional)…"
                    rows={3}
                    className="w-full bg-dark-bg border border-color rounded-xl px-3 py-2 text-xs text-text-light placeholder-text-muted resize-none focus:outline-none focus:border-[#EF4444]/40 mb-4"
                  />
                  <div className="flex gap-2">
                    <button onClick={() => setShowReport(false)} className="flex-1 py-2.5 border border-color text-text-muted text-xs rounded-xl hover:border-text-muted transition-all">Cancel</button>
                    <button onClick={submitReport} disabled={!reportReason || reportSending} className="flex-1 py-2.5 bg-[#EF4444] text-white text-xs font-bold rounded-xl disabled:opacity-50 transition-all hover:bg-[#dc2626]">
                      {reportSending ? 'Submitting…' : 'Submit Report'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {bookingOpen && escort && !isOwnProfile && user?.role === 'client' && (
        <AvailabilityBookingModal escortId={escort.id} escortName={escort.name} onClose={() => setBookingOpen(false)} />
      )}

    </div>
  )
}
