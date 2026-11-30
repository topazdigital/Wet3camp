import { getPool, type CompatPool } from './db.js'

type EscortForAlert = {
  id: number | string
  name: string
  city: string
  area: string
  tier: string
  available: number | boolean
  image: string | null
  bio: string | null
  created_at: string | Date
  updated_at: string | Date
}

type SavedSearchRow = {
  id: number | string
  user_id: number | string
  name: string
  search_term: string | null
  city: string | null
  area: string | null
  tier: string | null
  service: string | null
  available_only: number | boolean
  created_at: string | Date
}

function norm(value: unknown): string {
  return String(value ?? '').trim().toLocaleLowerCase()
}

function matches(search: SavedSearchRow, escort: EscortForAlert, serviceNames: string[]) {
  const profileCity = norm(escort.city)
  const profileArea = norm(escort.area)
  const profileTier = norm(escort.tier)
  const term = norm(search.search_term)
  const city = norm(search.city)
  const area = norm(search.area)
  const service = norm(search.service)
  const services = serviceNames.map(norm)

  if (term && ![escort.name, escort.city, escort.area, escort.bio, ...serviceNames].some(value => norm(value).includes(term))) return false
  if (city && city !== 'all cities' && !(profileCity && (profileCity.includes(city) || city.includes(profileCity)))) return false
  if (area && !profileArea.includes(area) && !profileCity.includes(area)) return false
  if (search.tier && norm(search.tier) !== 'all' && profileTier !== norm(search.tier)) return false
  if (service && !services.some(value => value.includes(service))) return false
  if (Boolean(Number(search.available_only)) && !Boolean(Number(escort.available))) return false
  return true
}

function timeValue(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? 0 : date.getTime()
}

async function notifyForEscort(pool: CompatPool, escortId: string | number): Promise<number> {
  const [[escort]] = await pool.query<EscortForAlert[]>(
    `SELECT id, name, city, area, tier, available, image, bio, created_at, updated_at
     FROM escorts WHERE id = ? AND is_active = 1 LIMIT 1`,
    [escortId],
  )
  if (!escort) return 0

  const [searchRows] = await pool.query<SavedSearchRow[]>(
    'SELECT id, user_id, name, search_term, city, area, tier, service, available_only, created_at FROM saved_searches WHERE is_active = 1',
  )
  if (!(searchRows as any[]).length) return 0

  const [serviceRows] = await pool.query<any[]>(
    'SELECT name FROM escort_services WHERE escort_id = ? AND available = 1',
    [escort.id],
  ).catch(() => [[] as any[]])
  const serviceNames = (serviceRows as any[]).map(row => String(row.name ?? ''))
  const profileUpdatedAt = Math.max(timeValue(escort.created_at), timeValue(escort.updated_at))
  let notified = 0

  for (const search of searchRows as any[] as SavedSearchRow[]) {
    if (profileUpdatedAt < timeValue(search.created_at) || !matches(search, escort, serviceNames)) continue
    try {
      const inserted = await pool.transaction(async query => {
        const [[existing]] = await query(
          'SELECT id FROM saved_search_matches WHERE saved_search_id = ? AND escort_id = ?',
          [search.id, escort.id],
        )
        if (existing) return false

        await query('INSERT INTO saved_search_matches (saved_search_id, escort_id) VALUES (?,?)', [search.id, escort.id])
        const name = String(escort.name ?? 'A profile').slice(0, 100)
        const searchName = String(search.name ?? 'saved search').slice(0, 100)
        await query(
          'INSERT INTO notifications (user_id, type, text, link, dot, avatar) VALUES (?,?,?,?,?,?)',
          [
            search.user_id,
            'saved_search',
            `${name} matches your saved search “${searchName}”.`,
            `/search?q=${encodeURIComponent(name)}`,
            '#FFD700',
            escort.image ?? null,
          ],
        )
        return true
      })
      if (inserted) notified++
    } catch (error: any) {
      const code = String(error?.code ?? '')
      if (!['ER_DUP_ENTRY', '23505'].includes(code)) throw error
    }
  }
  return notified
}

export async function notifySavedSearchMatchesForEscort(escortId: string | number): Promise<number> {
  const pool = getPool()
  if (!pool) return 0
  return notifyForEscort(pool, escortId)
}

export async function scanRecentSavedSearchMatches(): Promise<number> {
  const pool = getPool()
  if (!pool) return 0
  const cutoff = new Date(Date.now() - 10 * 60 * 1000)
  const [rows] = await pool.query<any[]>(
    'SELECT id FROM escorts WHERE is_active = 1 AND (created_at >= ? OR updated_at >= ?) ORDER BY updated_at ASC, id ASC',
    [cutoff, cutoff],
  )
  let notified = 0
  for (const row of rows as any[]) {
    notified += await notifyForEscort(pool, row.id)
  }
  return notified
}
