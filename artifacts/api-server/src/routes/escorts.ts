import { Router } from 'express'
import { getPool } from '../lib/db.js'
import { getEscortGalleryRows } from '../lib/escort-gallery.js'
import { getMergedEscortIds, resolveCanonicalEscortId } from '../lib/escort-merge.js'
import { CITY_AREA_VALUES } from '../lib/location-data.js'
import { getPublicLocationDirectory, MIN_INDEXABLE_LOCATION_PROFILES } from '../lib/public-locations.js'
import { buildProfileSeo } from '../lib/profile-seo.js'
import {
  escortImageSql,
  escortPhotoPrioritySql,
  isDefaultEscortImage,
  normalizeEscortImage,
} from '../lib/escort-image.js'

const router = Router()

// ── Helper ────────────────────────────────────────────────────────────────────
const slugOf = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function mapEscort(row: any) {
  const publicRow = { ...row }
  delete publicRow.telegram_promo_opt_in
  delete publicRow.telegram_promo_status
  delete publicRow.telegram_promo_message_id
  delete publicRow.telegram_promo_sent_at
  delete publicRow.telegram_promo_error
  return {
    ...publicRow,
    id:        String(row.id),
    // Fall back to first gallery image when the main `image` column is NULL
    image:     normalizeEscortImage(row.effective_image, row.image),
    available: !!row.available,
    verified:  !!row.verified,
    online:    !!row.online,
    featured:  !!row.featured,
    map_visible: row.map_visible === undefined || row.map_visible === null
      ? true
      : Number(row.map_visible) === 1,
    gender:    row.gender ?? 'Female',
    instagram: row.instagram ?? null,
    facebook:  row.facebook ?? null,
    // Pricing object for the frontend
    pricing: {
      incall:          Number(row.price_incall  || row.price_hourly    || 0),
      outcall:         Number(row.price_outcall || Math.round((row.price_hourly || 0) * 1.2) || 0),
      incallOvernight: Number(row.price_incall_overnight || row.price_overnight || 0),
      outcallOvernight:Number(row.price_outcall_overnight || Math.round((row.price_overnight || 0) * 1.2) || 0),
      video:           Number(row.price_video   || 0),
      hourly:          Number(row.price_hourly  || 0),
      overnight:       Number(row.price_overnight || 0),
    },
    languages: Array.isArray(row.languages) ? row.languages
               : row.languages_csv ? row.languages_csv.split(',').filter(Boolean)
               : [],
  }
}

// ── GET /services/popular ─────────────────────────────────────────────────────
router.get('/services/popular', async (_req, res) => {
  const pool = getPool()
  if (!pool) { res.json([]); return }
  try {
    const [rows] = await pool.query<any[]>(
      `SELECT es.name, COUNT(*) AS cnt
       FROM escort_services es
       JOIN escorts e ON e.id = es.escort_id AND e.is_active = 1
       GROUP BY es.name
       ORDER BY cnt DESC
       LIMIT 20`
    )
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.json((rows as any[]).map((r: any) => ({ name: r.name, count: Number(r.cnt) })))
  } catch {
    res.json([])
  }
})

// ── GET /escorts/locations ────────────────────────────────────────────────────
router.get('/escorts/locations', async (_req, res) => {
  try {
    const locations = await getPublicLocationDirectory()
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
    res.json(locations.map(({ sourcePairs: _citySources, ...city }) => ({
      ...city,
      areas: city.areas.map(({ sourcePairs: _areaSources, ...area }) => area),
      indexable: city.profileCount >= MIN_INDEXABLE_LOCATION_PROFILES,
    })))
  } catch (err) {
    console.error('[escorts] locations error:', err)
    res.status(503).json({ message: 'Location directory is temporarily unavailable' })
  }
})

// ── GET /escorts ──────────────────────────────────────────────────────────────
router.get('/escorts', async (req, res) => {
  try {
    const {
      city, area, tier, available, featured, paidFeaturedOnly, online,
      limit = '100', offset = '0', sort = 'featured',
      q, service, gender, exactLocation, claimedOnly, unclaimedOnly,
    } = req.query as Record<string, string>

    const lim = Math.min(parseInt(limit, 10) || 100, 200)
    const off = parseInt(offset, 10) || 0

    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    const conditions: string[] = ['e.is_active = 1']
    const params: unknown[] = []

    if (city) {
      if (exactLocation === '1') {
        conditions.push('LOWER(TRIM(e.city)) = LOWER(TRIM(?))')
        params.push(city)
      } else {
        const key = city.toLowerCase()
        const areas = CITY_AREA_VALUES[key]
        if (areas && areas.length) {
          const placeholders = areas.map(() => '?').join(', ')
          conditions.push(`LOWER(e.city) IN (${placeholders})`)
          params.push(...areas)
        } else {
          // Worldwide fallback: match city OR area with LIKE so "London" matches "London West" etc.
          conditions.push('(LOWER(e.city) LIKE LOWER(?) OR LOWER(e.area) LIKE LOWER(?))')
          params.push(`%${city}%`, `%${city}%`)
        }
      }
    }
    if (area !== undefined && (area !== '' || exactLocation === '1')) {
      if (exactLocation === '1') {
        conditions.push("LOWER(TRIM(COALESCE(e.area, ''))) = LOWER(TRIM(?))")
        params.push(area)
      } else {
        const areaValues = area.toLowerCase().split(',').map(value => value.trim()).filter(Boolean)
        if (areaValues.length) {
          const placeholders = areaValues.map(() => '?').join(', ')
          conditions.push(`(LOWER(e.area) IN (${placeholders}) OR LOWER(e.city) IN (${placeholders}))`)
          params.push(...areaValues, ...areaValues)
        }
      }
    }
    if (claimedOnly === '1') conditions.push('e.user_id IS NOT NULL')
    if (unclaimedOnly === '1') conditions.push('e.user_id IS NULL')
    if (tier)      { conditions.push('LOWER(e.tier) = LOWER(?)'); params.push(tier) }
    if (available) { conditions.push('e.available = 1') }
    if (paidFeaturedOnly === '1') {
      const now = Date.now()
      const dayMs = 24 * 60 * 60 * 1000
      conditions.push(`e.featured = 1 AND EXISTS (
        SELECT 1
        FROM subscriptions s
        WHERE s.escort_id = e.id
          AND s.status = 'paid'
          AND (
            (LOWER(s.plan) = 'featured_weekly' AND s.updated_at > ?)
            OR (LOWER(s.plan) = 'featured_monthly' AND s.updated_at > ?)
          )
      )`)
      params.push(new Date(now - 7 * dayMs), new Date(now - 30 * dayMs))
    } else if (featured) {
      conditions.push('e.featured = 1')
    }
    if (online)    { conditions.push('e.online = 1') }
    if (gender)    { conditions.push('LOWER(e.gender) = LOWER(?)'); params.push(gender) }
    if (service)   {
      // Match escort_services table OR escort bio text (bio fallback for escorts without services populated)
      conditions.push('(EXISTS (SELECT 1 FROM escort_services es WHERE es.escort_id = e.id AND LOWER(es.name) LIKE LOWER(?) AND es.available = 1) OR LOWER(e.bio) LIKE LOWER(?))')
      params.push(`%${service}%`, `%${service}%`)
    }
    if (q)         { conditions.push('(e.name LIKE ? OR e.area LIKE ? OR e.bio LIKE ? OR EXISTS (SELECT 1 FROM escort_services es2 WHERE es2.escort_id = e.id AND LOWER(es2.name) LIKE LOWER(?)))'); params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`) }

    const where = conditions.join(' AND ')
    const orderBy = sort === 'featured'
      ? `e.featured DESC, FIELD(e.tier,'elite','vip','premium','standard','free'), e.rating DESC, e.id DESC`
      : sort === 'rating'   ? 'e.rating DESC, e.id DESC'
      : sort === 'price_asc'? 'e.price_incall ASC, e.id DESC'
      : sort === 'newest'   ? 'e.created_at DESC'
      : 'e.id DESC'

    const [rows] = await pool.query<any[]>(
      `SELECT e.*,
              ${escortImageSql()} AS effective_image,
              GROUP_CONCAT(DISTINCT el.language ORDER BY el.language SEPARATOR ',') AS languages_csv
       FROM escorts e
       LEFT JOIN escort_languages el ON el.escort_id = e.id
       WHERE ${where}
       GROUP BY e.id
        ORDER BY ${escortPhotoPrioritySql()}, ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, lim, off]
    )

    const escortIds = (rows as any[]).map(row => String(row.id))
    const followerCountByEscort = new Map<string, number>()
    if (escortIds.length > 0) {
      const placeholders = escortIds.map(() => '?').join(', ')
      const [followerRows] = await pool.query<any[]>(
        `SELECT escort_id, COUNT(DISTINCT user_id) AS total
         FROM (
           SELECT escort_id, user_id FROM user_follows WHERE escort_id IN (${placeholders})
           UNION
           SELECT escort_id, user_id FROM followers WHERE escort_id IN (${placeholders})
         ) all_follows
         GROUP BY escort_id`,
        [...escortIds, ...escortIds],
      )
      for (const follower of followerRows as any[]) {
        followerCountByEscort.set(String(follower.escort_id), Number(follower.total ?? 0))
      }
    }

    const [[{ total }]]       = await pool.query<any[]>(`SELECT COUNT(*) AS total FROM escorts e WHERE ${where}`, params)
    const [[{ verified }]]    = await pool.query<any[]>(`SELECT COUNT(*) AS verified FROM escorts e WHERE e.is_active=1 AND e.verified=1`)
    const [[{ online_count }]]= await pool.query<any[]>(`SELECT COUNT(*) AS online_count FROM escorts e WHERE e.is_active=1 AND e.online=1`)
    const [[{ cities }]]      = await pool.query<any[]>(`SELECT COUNT(DISTINCT city) AS cities FROM escorts WHERE is_active=1`)

    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60')
    res.json({
      data:  (rows as any[]).map(row => mapEscort({
        ...row,
        follower_count: followerCountByEscort.get(String(row.id)) ?? 0,
      })),
      total: Number(total ?? 0),
      meta: {
        total:    Number(total ?? 0),
        verified: Number(verified ?? 0),
        online:   Number(online_count ?? 0),
        cities:   Number(cities ?? 12),
      }
    })
  } catch (err) {
    console.error('[escorts] list error:', err)
    res.status(500).json({ message: 'Failed to fetch escorts' })
  }
})

// ── GET /escorts/search ───────────────────────────────────────────────────────
router.get('/escorts/search', async (req, res) => {
  const q = (req.query.q as string ?? '').trim()
  if (q.length < 2) { res.json([]); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
  try {
    const [rows] = await pool.query<any[]>(
      `SELECT e.id, e.name, e.city, e.area,
         ${escortImageSql()} AS image,
         tier, verified, featured
       FROM escorts e
       WHERE (e.name LIKE ? OR e.area LIKE ? OR e.city LIKE ?) AND e.is_active = 1
        ORDER BY ${escortPhotoPrioritySql()}, e.featured DESC, e.rating DESC
       LIMIT 10`,
      [`%${q}%`, `%${q}%`, `%${q}%`]
    )
    res.json(rows.map((e: any) => ({
      id: String(e.id), name: e.name, city: e.city, area: e.area,
       image: normalizeEscortImage(e.image), tier: e.tier, verified: !!e.verified, featured: !!e.featured,
    })))
  } catch {
    res.status(500).json({ message: 'Search failed' })
  }
})

// ── GET /escorts/stats ────────────────────────────────────────────────────────
router.get('/escorts/stats', async (_req, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'No DB', code: 'NO_DB' }); return }
  try {
    const [[{ total }]]        = await pool.query<any[]>(`SELECT COUNT(*) AS total FROM escorts WHERE is_active=1`)
    const [[{ verified }]]     = await pool.query<any[]>(`SELECT COUNT(*) AS verified FROM escorts WHERE is_active=1 AND verified=1`)
    const [[{ online_count }]] = await pool.query<any[]>(`SELECT COUNT(*) AS online_count FROM escorts WHERE is_active=1 AND online=1`)
    const [[{ cities }]]       = await pool.query<any[]>(`SELECT COUNT(DISTINCT city) AS cities FROM escorts WHERE is_active=1`)
    const [cityRows]           = await pool.query<any[]>(`SELECT city, COUNT(*) AS cnt FROM escorts WHERE is_active=1 GROUP BY city ORDER BY cnt DESC`)
    res.setHeader('Cache-Control', 'public, max-age=120')
    res.json({
      total: Number(total ?? 0),
      verified: Number(verified ?? 0),
      online: Number(online_count ?? 0),
      cities: Number(cities ?? 0),
      byCity: cityRows.map((r: any) => ({ city: r.city, count: Number(r.cnt) })),
    })
  } catch {
    res.status(500).json({ message: 'Stats error' })
  }
})

// ── GET /escorts/:id ──────────────────────────────────────────────────────────
router.get('/escorts/:id', async (req, res) => {
  try {
    const { id } = req.params
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    let row: any = null
    let mergedRedirect = false
    const query = (sql: string, params: unknown[] = []) => pool.query(sql, params)

    if (/^\d+$/.test(id)) {
      const canonical = await resolveCanonicalEscortId(query, id)
      if (canonical) {
        const [[byId]] = await pool.query<any[]>('SELECT * FROM escorts WHERE id = ? AND is_active = 1', [canonical.id])
        row = byId ?? null
        mergedRedirect = canonical.redirected && !!row
      }
    }

    if (!row) {
      const [[byUsername]] = await pool.query<any[]>(
        'SELECT e.* FROM escorts e JOIN users u ON u.id = e.user_id WHERE u.username = ? AND e.is_active = 1 LIMIT 1',
        [id]
      ).catch(() => [[null]])
      row = byUsername ?? null
    }

    if (!row) {
      const [allEscorts] = await pool.query<any[]>(
        'SELECT id, name, is_active, merged_into_id FROM escorts WHERE is_active = 1 OR merged_into_id IS NOT NULL LIMIT 5000',
      )
      const matches = allEscorts as any[]
      const match = matches.find(r => Number(r.is_active) === 1 && slugOf(r.name) === id.toLowerCase())
        ?? matches.find(r => r.merged_into_id && slugOf(r.name) === id.toLowerCase())
      if (match) {
        const canonical = await resolveCanonicalEscortId(query, match.id)
        if (canonical) {
          const [[bySlug]] = await pool.query<any[]>('SELECT * FROM escorts WHERE id = ? AND is_active = 1', [canonical.id])
          row = bySlug ?? null
          mergedRedirect = canonical.redirected && !!row
        }
      }
    }

    if (!row) {
      res.status(404).json({ message: 'Escort not found' })
      return
    }

    const escortId = String(row.id)
    const associatedIds = await getMergedEscortIds(query, escortId)
    const associatedPlaceholders = associatedIds.map(() => '?').join(', ')
    const profileSeo = buildProfileSeo(row)
    const galleryRows = await getEscortGalleryRows(pool, escortId)
    const gallery     = galleryRows.filter((photo: any) => !isDefaultEscortImage(photo.image_url))
    const [services]  = await pool.query<any[]>('SELECT name, MAX(available) AS available FROM escort_services WHERE escort_id = ? GROUP BY name ORDER BY name', [escortId])
    const [languages] = await pool.query<any[]>('SELECT DISTINCT language FROM escort_languages WHERE escort_id = ?', [escortId])

    const [[followerRow]] = await pool.query<any[]>(
      `SELECT COUNT(DISTINCT user_id) AS cnt FROM (
         SELECT user_id, escort_id FROM user_follows WHERE escort_id IN (${associatedPlaceholders})
         UNION
         SELECT user_id, escort_id FROM followers WHERE escort_id IN (${associatedPlaceholders})
       ) all_follows`,
      [...associatedIds, ...associatedIds],
    )

    const [[reviewRow]] = await pool.query<any[]>(
      `SELECT COUNT(*) AS cnt, AVG(rating) AS avg FROM reviews WHERE escort_id IN (${associatedPlaceholders}) AND is_visible = 1`,
      associatedIds,
    ).catch(() => [[{ cnt: 0, avg: 0 }]])

    const [recentReviews] = await pool.query<any[]>(
      `SELECT r.*, u.display_name AS reviewer_name, u.username AS reviewer_username
       FROM reviews r LEFT JOIN users u ON u.id = r.user_id
       WHERE r.escort_id IN (${associatedPlaceholders}) AND r.is_visible = 1
       ORDER BY r.created_at DESC LIMIT 10`,
      associatedIds,
    ).catch(() => [[]])

    res.setHeader('Cache-Control', 'no-store')
    res.json({
      ...mapEscort({
        ...row,
        // Use first gallery image as fallback when image column is NULL
        effective_image: normalizeEscortImage(row.image, gallery[0]?.image_url),
        languages_csv: languages.map((l: any) => l.language).join(','),
      }),
      seoTitle: profileSeo.title,
      seoDescription: profileSeo.description,
      mergedRedirect,
      follower_count: Number((followerRow as any)?.cnt ?? 0),
      views_count:    Number(row.views_count ?? 0),
      reviews_count:  Number((reviewRow as any)?.cnt ?? row.reviews_count ?? 0),
      rating:         Number((reviewRow as any)?.avg ?? row.rating ?? 0) || Number(row.rating ?? 0),
      gallery:        gallery.map((g: any) => g.image_url),
      services:       (services as any[]).map((s: any) => ({ name: s.name, available: !!s.available })),
      reviews:        (recentReviews as any[]).map((r: any) => ({
        id: r.id, rating: r.rating, content: r.content,
        reviewer: r.reviewer_name || r.reviewer_username || 'Anonymous',
        created_at: r.created_at,
      })),
    })
  } catch (err) {
    console.error('[escorts] profile error:', err)
    res.status(500).json({ message: 'Failed to fetch escort' })
  }
})

// ── POST /escorts/:id/report ──────────────────────────────────────────────────
router.post('/escorts/:id/report', async (req, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'No DB' }); return }
  const { reason, details } = req.body as { reason?: string; details?: string }
  if (!reason) { res.status(400).json({ message: 'Reason is required' }); return }
  const reporterId = (req as any).user?.id ?? null
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS profile_reports (
      id INT AUTO_INCREMENT PRIMARY KEY,
      escort_id INT NOT NULL,
      reporter_id INT NULL,
      reason VARCHAR(100) NOT NULL,
      details TEXT,
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).catch(() => {})
    await pool.query(
      'INSERT INTO profile_reports (escort_id, reporter_id, reason, details, status, created_at) VALUES (?, ?, ?, ?, \'pending\', NOW())',
      [req.params.id, reporterId, reason, details ?? null]
    )
    res.json({ ok: true, message: 'Report submitted. Our team will review it shortly.' })
  } catch (err: any) {
    console.error('[report]', err?.message)
    res.status(500).json({ message: 'Failed to submit report' })
  }
})

export default router
