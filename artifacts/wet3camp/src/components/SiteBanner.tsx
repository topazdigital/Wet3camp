import { useEffect, useState } from 'react'

interface SiteBannerData {
  id: string
  title: string
  description: string
  image: string
  link: string
}

/**
 * Admin-managed advert shown directly below the site header's logo row on every
 * page (above the stats bar and the Live / Feeds quick-link menus).
 * It is a contained, centred ad slot rather than a full-bleed strip, so it stays
 * balanced from small phones up to wide desktop screens.
 * Renders nothing when no banner is active, so the layout stays unchanged.
 */
export default function SiteBanner() {
  const [banner, setBanner] = useState<SiteBannerData | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/site-banner')
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (!cancelled) setBanner(data?.banner ?? null) })
      .catch(() => { if (!cancelled) setBanner(null) })
    return () => { cancelled = true }
  }, [])

  if (!banner) return null

  const isExternal = /^https?:\/\//i.test(banner.link)

  const content = banner.image ? (
    <img
      src={banner.image}
      alt={banner.title || 'Sponsored'}
      className="block h-auto w-auto max-h-[72px] max-w-full object-contain sm:max-h-[100px] lg:max-h-[120px]"
      loading="lazy"
      decoding="async"
    />
  ) : (
    <div className="flex flex-col items-center justify-center gap-1 px-4 py-2.5 text-center sm:flex-row sm:gap-3 sm:py-3">
      <span className="text-xs font-bold leading-tight text-text-light sm:text-sm">{banner.title}</span>
      {banner.description && (
        <span className="text-[11px] leading-snug text-text-muted sm:text-xs">{banner.description}</span>
      )}
      {banner.link && (
        <span className="mt-0.5 inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-[#8B0000]/60 bg-[#8B0000]/15 px-2.5 py-1 text-[10px] font-bold text-[#FFD700] sm:mt-0 sm:text-[11px]">
          Visit site →
        </span>
      )}
    </div>
  )

  // The frame shrinks to the artwork's own width so no card background shows
  // beside a banner that is narrower or wider than the slot; the max-height caps
  // keep the strip compact on every screen size.
  const slot = (
    <div
      className={`mx-auto overflow-hidden rounded-xl border border-color bg-card-bg shadow-sm ${
        banner.image ? 'w-fit max-w-full' : 'w-full max-w-4xl'
      }`}
    >
      {content}
    </div>
  )

  const shellClass = 'block w-full border-b border-color bg-dark-bg px-3 py-2.5 sm:px-5 sm:py-3'

  if (!banner.link) {
    return (
      <section className={shellClass} data-testid="site-banner" aria-label="Sponsored">
        {slot}
      </section>
    )
  }

  return (
    <section className={`${shellClass} transition-opacity hover:opacity-95`} data-testid="site-banner" aria-label="Sponsored">
      <a
        href={banner.link}
        className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]/70"
        aria-label={banner.title || 'Sponsored link'}
        title={banner.title || undefined}
        {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer sponsored' } : {})}
      >
        {slot}
      </a>
    </section>
  )
}
