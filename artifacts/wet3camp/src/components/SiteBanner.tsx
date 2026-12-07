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
      className="block h-auto max-h-[180px] w-full object-contain"
      loading="lazy"
      decoding="async"
    />
  ) : (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2.5 text-center">
      <span className="text-xs font-black text-text-light sm:text-sm">{banner.title}</span>
      {banner.description && (
        <span className="hidden text-[11px] text-text-muted sm:inline">{banner.description}</span>
      )}
      {banner.link && <span className="text-[11px] font-bold text-[#FFD700]">Visit →</span>}
    </div>
  )

  const className = `block w-full border-b border-color bg-card-bg${banner.link ? ' transition-opacity hover:opacity-95' : ''}`

  if (!banner.link) {
    return (
      <div className={className} data-testid="site-banner">
        {content}
      </div>
    )
  }

  return (
    <a
      href={banner.link}
      className={className}
      data-testid="site-banner"
      aria-label={banner.title || 'Sponsored link'}
      {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer sponsored' } : {})}
    >
      {content}
    </a>
  )
}
