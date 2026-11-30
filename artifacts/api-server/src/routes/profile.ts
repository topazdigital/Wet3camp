import { Router } from 'express'
import { createHash } from 'crypto'
import { getPool } from '../lib/db.js'
import { getEscortGalleryRows } from '../lib/escort-gallery.js'
import { getMergedEscortIds } from '../lib/escort-merge.js'
import { requireAuth, type AuthRequest } from '../middlewares/requireAuth.js'
import { notifySavedSearchMatchesForEscort } from '../lib/saved-search-alerts.js'
import { setEscortOnline } from '../lib/online-store.js'
import { isDefaultEscortImage, normalizeEscortImage } from '../lib/escort-image.js'
import { publishApprovedEscortToTelegram } from '../lib/telegram-channel.js'

function hashPassword(p: string) { return createHash('sha256').update(p).digest('hex') }

const router = Router()
const analyticsEventTypes = new Set([
  'profile_view',
  'whatsapp_click',
  'telegram_click',
  'call_click',
  'sms_click',
  'share_click',
  'platform_message_click',
])
const analyticsSources = new Set(['site', 'search', 'google', 'social', 'direct', 'other'])
const analyticsCities = new Set([
  'Nairobi',
  'Mombasa',
  'Kisumu',
  'Nakuru',
  'Eldoret',
  'Thika',
  'Malindi',
  'Nyeri',
  'Machakos',
  'Kitale',
])
const analyticsMetrics = [
  'views',
  'whatsappClicks',
  'telegramClicks',
  'callClicks',
  'smsClicks',
  'shareClicks',
  'platformMessageClicks',
  'bookingRequests',
] as const

function analyticsDateKey(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value ?? '').slice(0, 10)
}

function analyticsDayStart(days: number): { dateKey: string; sqlValue: string } {
  const start = new Date()
  start.setUTCHours(0, 0, 0, 0)
  start.setUTCDate(start.getUTCDate() - (days - 1))
  const dateKey = start.toISOString().slice(0, 10)
  return { dateKey, sqlValue: `${dateKey} 00:00:00` }
}

router.get('/profile/escort', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
    const [[escort]] = await pool.query<any[]>(
      'SELECT e.*, GROUP_CONCAT(DISTINCT el.language ORDER BY el.language) AS languages_csv, GROUP_CONCAT(DISTINCT es.name ORDER BY es.name) AS services_csv FROM escorts e LEFT JOIN escort_languages el ON el.escort_id = e.id LEFT JOIN escort_services es ON es.escort_id = e.id WHERE e.user_id = ? GROUP BY e.id',
      [req.userId]
    )
    if (!escort) { res.status(404).json({ message: 'Escort profile not found' }); return }
    const galleryRows = await getEscortGalleryRows(pool, escort.id)
    const gallery = galleryRows
      .map((g: any) => g.image_url)
      .filter((image: unknown) => !isDefaultEscortImage(image))
    res.json({
      ...escort,
      id: String(escort.id),
      image: normalizeEscortImage(escort.image, gallery[0]),
      available: !!escort.available,
      verified: !!escort.verified,
      is_active: !!escort.is_active,
      map_visible: escort.map_visible === undefined || escort.map_visible === null
        ? true
        : Number(escort.map_visible) === 1,
      languages: escort.languages_csv ? escort.languages_csv.split(',') : [],
      services: escort.services_csv ? escort.services_csv.split(',').map((n: string) => ({ name: n, available: true })) : [],
      gallery,
    })
  } catch {
    res.status(500).json({ message: 'Failed to fetch escort profile' })
  }
})

router.get('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
    const [[user]] = await pool.query<any[]>(
      'SELECT id, username, email, role, display_name, avatar, phone FROM users WHERE id = ?',
      [req.userId]
    )
    if (!user) { res.status(404).json({ message: 'User not found' }); return }
    res.json({ id: String(user.id), name: user.display_name ?? user.username, email: user.email, role: user.role, avatar: user.avatar, phone: user.phone })
  } catch {
    res.status(500).json({ message: 'Failed to fetch profile' })
  }
})

router.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }

    const { name, phone, avatar } = req.body as Record<string, any>
    const updates: string[] = []
    const params: unknown[] = []

    if (name)   { updates.push('display_name = ?'); params.push(name) }
    if (phone)  { updates.push('phone = ?');        params.push(phone) }
    if (avatar) { updates.push('avatar = ?');       params.push(avatar) }

    if (updates.length) {
      params.push(req.userId)
      await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params)
    }

    const [[user]] = await pool.query<any[]>(
      'SELECT id, username, email, role, display_name, avatar, phone FROM users WHERE id = ?',
      [req.userId]
    )

    res.json({ id: String(user.id), name: user.display_name ?? user.username, email: user.email, role: user.role, avatar: user.avatar, phone: user.phone })
  } catch {
    res.status(500).json({ message: 'Failed to update profile' })
  }
})

router.patch('/profile/escort', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }

    const {
      bio, city, area, whatsapp, telegram,
      height, bodyType, ethnicity, hairColor,
      rateIncall, rateOutcall,
      rateIncallOvernight, rateOutcallOvernight,
      rateVideo,
      available, languages, services,
      mapVisible,
      telegramPromoOptIn,
    } = req.body as Record<string, any>

    const [[escort]] = await pool.query<any[]>('SELECT id, approval_status FROM escorts WHERE user_id = ?', [req.userId])
    if (!escort) { res.status(404).json({ message: 'Escort profile not found' }); return }

    const escortId = escort.id
    const updates: string[] = []
    const params: unknown[] = []

    if (bio !== undefined)          { updates.push('bio = ?');            params.push(bio) }
    if (city)                        { updates.push('city = ?');           params.push(city) }
    if (area)                        { updates.push('area = ?');           params.push(area) }
    if (whatsapp)                    { updates.push('whatsapp = ?');       params.push(whatsapp) }
    if (telegram)                    { updates.push('telegram = ?');       params.push(telegram) }
    if (height)                      { updates.push('height = ?');         params.push(height) }
    if (bodyType)                    { updates.push('body_type = ?');      params.push(bodyType) }
    if (ethnicity)                   { updates.push('ethnicity = ?');      params.push(ethnicity) }
    if (hairColor)                   { updates.push('hair_color = ?');     params.push(hairColor) }
    if (rateIncall !== undefined)          { updates.push('price_incall = ?');          params.push(parseInt(rateIncall)) }
    if (rateOutcall !== undefined)         { updates.push('price_outcall = ?');         params.push(parseInt(rateOutcall)) }
    if (rateIncallOvernight !== undefined) { updates.push('price_incall_overnight = ?'); params.push(parseInt(rateIncallOvernight)) }
    if (rateOutcallOvernight !== undefined){ updates.push('price_outcall_overnight = ?');params.push(parseInt(rateOutcallOvernight)) }
    if (rateVideo !== undefined)           { updates.push('price_video = ?');           params.push(parseInt(rateVideo)) }
    if (available !== undefined)     { updates.push('available = ?');       params.push(available ? 1 : 0) }
    if (typeof mapVisible === 'boolean') {
      updates.push('map_visible = ?')
      params.push(mapVisible ? 1 : 0)
    }
    if (typeof telegramPromoOptIn === 'boolean') {
      updates.push('telegram_promo_opt_in = ?')
      params.push(telegramPromoOptIn ? 1 : 0)
    }
    if (escort.approval_status === 'rejected' && updates.length > 0) {
      updates.push("approval_status = 'pending'")
    }

    if (updates.length) {
      updates.push('updated_at = NOW()')
      params.push(escortId)
      await pool.query(`UPDATE escorts SET ${updates.join(', ')} WHERE id = ?`, params)
    }

    if (Array.isArray(languages)) {
      await pool.query('DELETE FROM escort_languages WHERE escort_id = ?', [escortId])
      for (const lang of languages) {
        await pool.query('INSERT IGNORE INTO escort_languages (escort_id, language) VALUES (?,?)', [escortId, lang])
      }
    }

    if (Array.isArray(services)) {
      await pool.query('DELETE FROM escort_services WHERE escort_id = ?', [escortId])
      for (const svc of services) {
        await pool.query('INSERT INTO escort_services (escort_id, name, available) VALUES (?,?,1)', [escortId, svc])
      }
    }

    if (available !== undefined) setEscortOnline(escortId, !!available)

    if (updates.length || Array.isArray(languages) || Array.isArray(services)) {
      await pool.query('UPDATE escorts SET updated_at = NOW() WHERE id = ?', [escortId]).catch(() => {})
      void notifySavedSearchMatchesForEscort(escortId).catch(() => {})
    }

    const [[row]] = await pool.query<any[]>('SELECT * FROM escorts WHERE id = ?', [escortId])
    const telegramPromotion = telegramPromoOptIn === true
      ? await publishApprovedEscortToTelegram(pool, escortId)
          .catch((error: any) => ({ status: 'failed' as const, message: error?.message || 'Telegram posting failed.' }))
      : undefined
    res.json({
      ...row,
      id: String(row.id),
      available: !!row.available,
      map_visible: Number(row.map_visible) === 1,
      telegramPromotion,
    })
  } catch {
    res.status(500).json({ message: 'Failed to update escort profile' })
  }
})

router.patch('/profile/password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }

    const { currentPassword, newPassword } = req.body as Record<string, string>
    if (!newPassword || newPassword.length < 8) {
      res.status(400).json({ message: 'New password must be at least 8 characters.' }); return
    }

    const [[user]] = await pool.query<any[]>('SELECT id, password FROM users WHERE id = ?', [req.userId])
    if (!user) { res.status(404).json({ message: 'User not found' }); return }

    // If the user has an existing password, verify it first
    if (user.password) {
      if (!currentPassword) {
        res.status(400).json({ message: 'Current password is required.' }); return
      }
      const hashed = hashPassword(currentPassword)
      if (hashed !== user.password) {
        res.status(400).json({ message: 'Current password is incorrect.' }); return
      }
    }

    await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashPassword(newPassword), req.userId])
    res.json({ message: 'Password updated successfully.' })
  } catch {
    res.status(500).json({ message: 'Failed to update password' })
  }
})

// ─── Earnings: real data from bookings ────────────────────────────────────────
router.get('/profile/escort/earnings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
    const [[escort]] = await pool.query<any[]>('SELECT id FROM escorts WHERE user_id = ?', [req.userId])
    if (!escort) { res.status(404).json({ message: 'Escort profile not found' }); return }
    const escortId = escort.id

    const now = new Date()
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
    const firstOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0)

    const [allRows] = await pool.query<any[]>(
      `SELECT amount, booking_date, status FROM bookings WHERE escort_id = ? AND status IN ('confirmed','completed')`,
      [escortId]
    )

    const thisMonth = allRows.filter((r: any) => new Date(r.booking_date) >= firstOfMonth)
    const lastMonth = allRows.filter((r: any) => {
      const d = new Date(r.booking_date)
      return d >= firstOfLastMonth && d <= endOfLastMonth
    })

    // weekly breakdown (last 7 days by day-of-week)
    const weekly: number[] = [0, 0, 0, 0, 0, 0, 0]
    const sevenDaysAgo = new Date(now); sevenDaysAgo.setDate(now.getDate() - 6)
    allRows.forEach((r: any) => {
      const d = new Date(r.booking_date)
      if (d >= sevenDaysAgo) {
        const dow = d.getDay() // 0=Sun
        weekly[dow] = (weekly[dow] || 0) + Number(r.amount)
      }
    })
    // reorder to Mon-Sun
    const weeklyMon = [weekly[1], weekly[2], weekly[3], weekly[4], weekly[5], weekly[6], weekly[0]]

    res.json({
      thisMonth:    { amount: thisMonth.reduce((s: number, r: any) => s + Number(r.amount), 0), contacts: thisMonth.length },
      lastMonth:    { amount: lastMonth.reduce((s: number, r: any) => s + Number(r.amount), 0), contacts: lastMonth.length },
      total:        { amount: allRows.reduce((s: number, r: any) => s + Number(r.amount), 0), contacts: allRows.length },
      weeklyChart:  weeklyMon,
      weeklyTotal:  weeklyMon.reduce((s, v) => s + v, 0),
    })
  } catch {
    res.status(500).json({ message: 'Failed to fetch earnings' })
  }
})

// ─── Followers: real data ──────────────────────────────────────────────────────
router.get('/profile/escort/followers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
    const [[escort]] = await pool.query<any[]>(
      'SELECT id FROM escorts WHERE user_id = ? AND is_active = 1 AND merged_into_id IS NULL ORDER BY id LIMIT 1',
      [req.userId],
    )
    if (!escort) { res.status(404).json({ message: 'Escort profile not found' }); return }
    const escortId = escort.id
    const query = (sql: string, params: unknown[] = []) => pool.query(sql, params)
    const associatedIds = await getMergedEscortIds(query, escortId)
    const placeholders = associatedIds.map(() => '?').join(', ')

    const allFollowerRows = `SELECT user_id, created_at FROM user_follows WHERE escort_id IN (${placeholders})
       UNION ALL
       SELECT user_id, created_at FROM followers WHERE escort_id IN (${placeholders})`
    const allFollowerParams = [...associatedIds, ...associatedIds]

    const [[{ total }]] = await pool.query<any[]>(
      `SELECT COUNT(DISTINCT user_id) AS total FROM (${allFollowerRows}) all_follows`,
      allFollowerParams,
    )

    const sevenDaysAgo = new Date(); sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)
    const [[{ thisWeek }]] = await pool.query<any[]>(
      `SELECT COUNT(DISTINCT user_id) AS thisWeek FROM (
         SELECT user_id FROM user_follows WHERE escort_id IN (${placeholders}) AND created_at >= ?
         UNION
         SELECT user_id FROM followers WHERE escort_id IN (${placeholders}) AND created_at >= ?
       ) recent_follows`,
      [...associatedIds, sevenDaysAgo, ...associatedIds, sevenDaysAgo],
    )

    const [recent] = await pool.query<any[]>(
      `SELECT latest.user_id, u.display_name AS name, u.username, u.avatar, latest.created_at
       FROM (
         SELECT user_id, MAX(created_at) AS created_at
         FROM (${allFollowerRows}) all_follows
         GROUP BY user_id
       ) latest
       JOIN users u ON u.id = latest.user_id
       ORDER BY latest.created_at DESC LIMIT 100`,
      allFollowerParams,
    )

    const uniqueRecent = new Map<string, any>()
    for (const follower of recent as any[]) {
      if (!uniqueRecent.has(String(follower.user_id))) uniqueRecent.set(String(follower.user_id), follower)
    }
    res.setHeader('Cache-Control', 'private, no-store')
    res.json({
      total:    Number(total ?? 0),
      thisWeek: Number(thisWeek ?? 0),
      recent:   [...uniqueRecent.values()].slice(0, 10).map((r: any) => ({
        name:      r.name || r.username || 'User',
        avatar:    r.avatar || null,
        followedAt: r.created_at,
      })),
    })
  } catch {
    res.status(500).json({ message: 'Failed to fetch followers' })
  }
})

// Public profile views are counted for every active listing; owner analytics remain claim-scoped.
router.post('/profile/escort/analytics/events', async (req, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }

    const body = req.body as Record<string, unknown>
    const escortId = Number(body.escortId)
    const eventType = String(body.eventType ?? '')
    const sessionKey = String(body.sessionKey ?? '')
    if (!Number.isInteger(escortId) || escortId < 1
      || !analyticsEventTypes.has(eventType)
      || sessionKey.length < 16 || sessionKey.length > 128) {
      res.status(400).json({ message: 'Invalid analytics event' }); return
    }

    const userAgent = String(req.headers['user-agent'] ?? '')
    if (/\b(bot|crawler|spider|slurp|preview|headless)\b/i.test(userAgent)) {
      res.status(204).end(); return
    }

    const [[escort]] = await pool.query<any[]>(
      'SELECT id, user_id FROM escorts WHERE id = ? AND is_active = 1',
      [escortId]
    )
    if (!escort) { res.status(204).end(); return }

    if (eventType === 'profile_view') {
      await pool.query(
        'UPDATE escorts SET views_count = views_count + 1 WHERE id = ? AND is_active = 1',
        [escortId]
      )
    }
    if (escort.user_id == null) { res.status(204).end(); return }

    const visitorHash = createHash('sha256').update(sessionKey).digest('hex')
    const sourceCandidate = String(body.source ?? 'direct')
    const source = analyticsSources.has(sourceCandidate) ? sourceCandidate : 'other'
    const cityCandidate = String(body.cityContext ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim()
    const cityContext = analyticsCities.has(cityCandidate) ? cityCandidate : null

    // Preserve the owner-analytics sampling rule while the public total above
    // counts every open, including repeated opens in one visitor session.
    if (eventType === 'profile_view') {
      const dedupeSince = new Date(Date.now() - 30 * 60 * 1000)
      const [[priorView]] = await pool.query<any[]>(
        `SELECT id FROM escort_profile_events
         WHERE escort_id = ? AND event_type = ? AND visitor_hash = ? AND created_at >= ?
         LIMIT 1`,
        [escortId, eventType, visitorHash, dedupeSince]
      )
      if (priorView) { res.status(204).end(); return }
    }

    await pool.query(
      `INSERT INTO escort_profile_events
       (escort_id, event_type, visitor_hash, source, city_context, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [escortId, eventType, visitorHash, source, cityContext, new Date()]
    )
    res.status(204).end()
  } catch {
    res.status(500).json({ message: 'Failed to record profile analytics' })
  }
})

// Owner-only performance summary. The escort ID is always resolved from auth.
router.get('/profile/escort/analytics', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
    if (req.userRole !== 'escort') { res.status(403).json({ message: 'Escort account required' }); return }

    const rangeParam = String(req.query.range ?? '30d')
    const range = rangeParam === '7d' || rangeParam === '90d' ? rangeParam : '30d'
    const days = Number.parseInt(range, 10)
    const { dateKey: startDate, sqlValue: since } = analyticsDayStart(days)

    const [[escort]] = await pool.query<any[]>(
      'SELECT id FROM escorts WHERE user_id = ?',
      [req.userId]
    )
    if (!escort) { res.status(404).json({ message: 'Escort profile not found' }); return }
    const escortId = escort.id

    const [eventTotals] = await pool.query<any[]>(
      `SELECT event_type, COUNT(*) AS total
       FROM escort_profile_events
       WHERE escort_id = ? AND created_at >= ?
       GROUP BY event_type`,
      [escortId, since]
    )
    const [dailyEvents] = await pool.query<any[]>(
      `SELECT DATE(created_at) AS event_day, event_type, COUNT(*) AS total
       FROM escort_profile_events
       WHERE escort_id = ? AND created_at >= ?
       GROUP BY DATE(created_at), event_type
       ORDER BY event_day ASC`,
      [escortId, since]
    )
    const [bookingRows] = await pool.query<any[]>(
      `SELECT DATE(created_at) AS event_day, COUNT(*) AS total
       FROM bookings
       WHERE escort_id = ? AND created_at >= ?
       GROUP BY DATE(created_at)
       ORDER BY event_day ASC`,
      [escortId, since]
    )
    const [sourceRows] = await pool.query<any[]>(
      `SELECT source AS name, COUNT(*) AS views
       FROM escort_profile_events
       WHERE escort_id = ? AND event_type = 'profile_view' AND created_at >= ?
       GROUP BY source
       ORDER BY views DESC
       LIMIT 6`,
      [escortId, since]
    )
    const [cityRows] = await pool.query<any[]>(
      `SELECT city_context AS name, COUNT(*) AS views
       FROM escort_profile_events
       WHERE escort_id = ? AND event_type = 'profile_view'
         AND city_context IS NOT NULL AND created_at >= ?
       GROUP BY city_context
       ORDER BY views DESC
       LIMIT 6`,
      [escortId, since]
    )

    const eventToMetric: Record<string, typeof analyticsMetrics[number]> = {
      profile_view: 'views',
      whatsapp_click: 'whatsappClicks',
      telegram_click: 'telegramClicks',
      call_click: 'callClicks',
      sms_click: 'smsClicks',
      share_click: 'shareClicks',
      platform_message_click: 'platformMessageClicks',
    }
    const totals = Object.fromEntries(analyticsMetrics.map(metric => [metric, 0])) as Record<typeof analyticsMetrics[number], number>
    for (const row of eventTotals as any[]) {
      const metric = eventToMetric[String(row.event_type)]
      if (metric) totals[metric] = Number(row.total) || 0
    }

    const dailyByDate = new Map<string, Record<typeof analyticsMetrics[number], number>>()
    for (let offset = 0; offset < days; offset++) {
      const date = new Date(`${startDate}T00:00:00.000Z`)
      date.setUTCDate(date.getUTCDate() + offset)
      const key = date.toISOString().slice(0, 10)
      dailyByDate.set(key, Object.fromEntries(analyticsMetrics.map(metric => [metric, 0])) as Record<typeof analyticsMetrics[number], number>)
    }
    for (const row of dailyEvents as any[]) {
      const metric = eventToMetric[String(row.event_type)]
      const day = dailyByDate.get(analyticsDateKey(row.event_day))
      if (metric && day) day[metric] = Number(row.total) || 0
    }
    for (const row of bookingRows as any[]) {
      const day = dailyByDate.get(analyticsDateKey(row.event_day))
      if (day) day.bookingRequests = Number(row.total) || 0
      totals.bookingRequests += Number(row.total) || 0
    }

    res.json({
      range,
      totals,
      daily: [...dailyByDate.entries()].map(([date, metrics]) => ({ date, ...metrics })),
      sources: (sourceRows as any[]).map(row => ({ name: String(row.name || 'direct'), views: Number(row.views) || 0 })),
      cities: (cityRows as any[]).map(row => ({ name: String(row.name), views: Number(row.views) || 0 })),
    })
  } catch {
    res.status(500).json({ message: 'Failed to fetch profile analytics' })
  }
})

export default router
