import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export type ComparisonProfile = {
  id: string
  name: string
  image: string | null
  age: number | null
  city: string
  area: string
  tier: string
  rating: number
  reviews: number
  verified: boolean
  available: boolean
  services: string[]
  hourly: number
  incall: number
  outcall: number
  overnight: number
  video: number
}

type ComparisonContextValue = {
  profiles: ComparisonProfile[]
  isSelected: (id: string | number) => boolean
  toggle: (escort: any) => void
  remove: (id: string | number) => void
  clear: () => void
}

const STORAGE_KEY = 'wet3camp:profile-comparison:v1'
const ComparisonContext = createContext<ComparisonContextValue>({
  profiles: [],
  isSelected: () => false,
  toggle: () => {},
  remove: () => {},
  clear: () => {},
})

function readInitialProfiles(): ComparisonProfile[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    const value = raw ? JSON.parse(raw) : []
    if (!Array.isArray(value)) return []
    return value.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string').slice(0, 3)
  } catch {
    return []
  }
}

function toComparisonProfile(escort: any): ComparisonProfile {
  const price = escort?.pricing ?? {}
  const serviceList = Array.isArray(escort?.services) ? escort.services : []
  return {
    id: String(escort.id),
    name: String(escort.name ?? 'Profile'),
    image: typeof escort.image === 'string' ? escort.image : null,
    age: Number.isFinite(Number(escort.age)) ? Number(escort.age) : null,
    city: String(escort.city ?? ''),
    area: String(escort.area ?? ''),
    tier: String(escort.tier ?? 'standard'),
    rating: Number(escort.rating ?? 0),
    reviews: Number(escort.reviews_count ?? escort.reviews ?? 0),
    verified: Boolean(escort.verified),
    available: Boolean(escort.available),
    services: serviceList
      .filter((item: any) => typeof item === 'string' || item?.available !== false)
      .map((item: any) => typeof item === 'string' ? item : String(item?.name ?? ''))
      .filter(Boolean)
      .slice(0, 20),
    hourly: Number(price.hourly ?? escort.price_hourly ?? 0),
    incall: Number(price.incall ?? escort.price_incall ?? 0),
    outcall: Number(price.outcall ?? escort.price_outcall ?? 0),
    overnight: Number(price.overnight ?? price.incallOvernight ?? escort.price_overnight ?? escort.price_incall_overnight ?? 0),
    video: Number(price.video ?? escort.price_video ?? 0),
  }
}

export function ProfileComparisonProvider({ children }: { children: ReactNode }) {
  const [profiles, setProfiles] = useState<ComparisonProfile[]>(readInitialProfiles)

  useEffect(() => {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(profiles)) } catch {}
  }, [profiles])

  const toggle = useCallback((escort: any) => {
    const profile = toComparisonProfile(escort)
    setProfiles(current => {
      if (current.some(item => item.id === profile.id)) return current.filter(item => item.id !== profile.id)
      if (current.length >= 3) return current
      return [...current, profile]
    })
  }, [])

  const remove = useCallback((id: string | number) => {
    const key = String(id)
    setProfiles(current => current.filter(profile => profile.id !== key))
  }, [])

  const clear = useCallback(() => setProfiles([]), [])
  const isSelected = useCallback((id: string | number) => profiles.some(profile => profile.id === String(id)), [profiles])

  return (
    <ComparisonContext.Provider value={{ profiles, isSelected, toggle, remove, clear }}>
      {children}
    </ComparisonContext.Provider>
  )
}

export const useProfileComparison = () => useContext(ComparisonContext)
