import { Router } from 'express'
import { getPool } from '../lib/db.js'
import { notifySavedSearchMatchesForEscort } from '../lib/saved-search-alerts.js'
import {
  ADMIN_ACCOUNT_CLEANUP_TABLES,
  deleteEscortProfileData,
  permanentlyDeleteUser,
} from '../lib/admin-account-cleanup.js'
import { requireAuth, type AuthRequest } from '../middlewares/requireAuth.js'
import { setEscortOnline } from '../lib/online-store.js'
import { sendEscortApprovedEmail, sendEscortRejectedEmail, sendTelegramNotification } from '../lib/mailer.js'
import { publishApprovedEscortToTelegram } from '../lib/telegram-channel.js'
import { signToken } from '../lib/jwt.js'
import { mergeEscortProfiles } from '../lib/escort-merge.js'
import { downloadAndStoreImage } from '../lib/image-download.js'
import {
  isValidPlatformPricing,
  platformPricingSettings,
  readPlatformPricing,
} from '../lib/platform-pricing.js'
import {
  DEFAULT_ESCORT_IMAGE,
  defaultEscortImageSql,
  escortImageSql,
  escortPhotoPrioritySql,
  isDefaultEscortImage,
  normalizeEscortImage,
} from '../lib/escort-image.js'

const router = Router()

function requireAdmin(req: AuthRequest, res: any, next: any) {
  if (req.userRole !== 'admin') {
    res.status(403).json({ message: 'Admin access required' }); return
  }
  next()
}

function parsePositiveId(value: string | undefined): number | null {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

async function getAdminGallery(pool: NonNullable<ReturnType<typeof getPool>>, escortId: string | number) {
  const [rows] = await pool.query<any[]>(
    'SELECT id, image_url, sort_order FROM escort_gallery WHERE escort_id = ? ORDER BY sort_order ASC, id ASC',
    [escortId],
  )
  return Array.isArray(rows) ? rows : []
}

function isSmtpPlaceholder(v: string | undefined) {
  return !v || v === 'CHANGE_ME' || v.startsWith('CHANGE_') || v === 'your_smtp_password'
}

async function getSmtpConfig(pool: ReturnType<typeof getPool>): Promise<{ host?: string; port: number; user?: string; pass?: string }> {
  // DB (admin panel) always wins — env vars are only used as a last-resort fallback.
  const cfg: { host?: string; port: number; user?: string; pass?: string } = {
    port: parseInt(process.env.SMTP_PORT ?? '587'),
  }
  if (pool) {
    const [rows] = await pool.query<any[]>(
      "SELECT `key`, value FROM platform_settings WHERE `key` IN ('smtp_host','smtp_port','smtp_user','smtp_pass')"
    ).catch(() => [[]] as any)
    for (const r of rows as any[]) {
      if (r.key === 'smtp_host' && !isSmtpPlaceholder(r.value)) cfg.host = r.value
      if (r.key === 'smtp_port' && r.value) cfg.port = parseInt(r.value)
      if (r.key === 'smtp_user' && !isSmtpPlaceholder(r.value)) cfg.user = r.value
      if (r.key === 'smtp_pass' && !isSmtpPlaceholder(r.value)) cfg.pass = r.value
    }
  }
  // Fall back to env vars only when DB has no value
  if (!cfg.host && !isSmtpPlaceholder(process.env.SMTP_HOST)) cfg.host = process.env.SMTP_HOST
  if (!cfg.user && !isSmtpPlaceholder(process.env.SMTP_USER)) cfg.user = process.env.SMTP_USER
  if (!cfg.pass && !isSmtpPlaceholder(process.env.SMTP_PASS)) cfg.pass = process.env.SMTP_PASS
  return cfg
}

router.get('/admin/stats', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [[{ users }]] = await pool.query<any[]>('SELECT COUNT(*) as users FROM users')
    const [[{ escorts }]] = await pool.query<any[]>('SELECT COUNT(*) as escorts FROM escorts')
    const [[{ pending }]] = await pool.query<any[]>(
      "SELECT COUNT(*) as pending FROM escorts WHERE is_active = 0 AND verified = 0 AND COALESCE(approval_status, 'pending') = 'pending'"
    ).catch(() => [[{ pending: 0 }]])
    const [[{ bookings }]] = await pool.query<any[]>('SELECT COUNT(*) as bookings FROM bookings').catch(() => [[{ bookings: 0 }]])
    const [[{ reviews }]] = await pool.query<any[]>('SELECT COUNT(*) as reviews FROM reviews').catch(() => [[{ reviews: 0 }]])
    const [[{ room_bookings }]] = await pool.query<any[]>('SELECT COUNT(*) as room_bookings FROM room_bookings').catch(() => [[{ room_bookings: 0 }]])
    res.json({ users, escorts, pending, bookings, reviews, room_bookings })
  } catch {
    res.status(500).json({ message: 'Failed to fetch stats' })
  }
})

router.get('/admin/users', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const limit = Math.min(parseInt((req.query as any).limit ?? '200', 10), 500)
    const [rows] = await pool.query<any[]>(
      `SELECT u.id, u.username, u.email, u.role, u.display_name, u.avatar, u.phone, u.is_active, u.created_at,
        e.escort_profile_id, e.escort_profile_active, e.escort_profile_verified
       FROM users u
       LEFT JOIN (
         SELECT profile.user_id, profile.id AS escort_profile_id,
           profile.is_active AS escort_profile_active,
           profile.verified AS escort_profile_verified
         FROM escorts profile
         INNER JOIN (
           SELECT user_id, MAX(id) AS id
           FROM escorts
           WHERE user_id IS NOT NULL
           GROUP BY user_id
         ) latest ON latest.user_id = profile.user_id AND latest.id = profile.id
       ) e ON e.user_id = u.id
       ORDER BY u.id DESC LIMIT ?`,
      [limit]
    )
    res.json(rows.map(u => ({
      ...u,
      id: String(u.id),
      escort_profile_id: u.escort_profile_id == null ? null : String(u.escort_profile_id),
    })))
  } catch {
    res.status(500).json({ message: 'Failed to fetch users' })
  }
})

router.get('/admin/escorts', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const requestedLimit = parseInt((req.query as any).limit ?? '200', 10)
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, 500)
      : 200
    const offset = Math.max(0, parseInt((req.query as any).offset ?? '0', 10) || 0)
    const status = (req.query as any).status
    let sql = `SELECT e.*,
      ${escortImageSql()} AS effective_image,
      u.email AS user_email,
      COALESCE(u.display_name, u.username) AS user_display_name,
      u.role AS user_role
      FROM escorts e
      LEFT JOIN users u ON u.id = e.user_id`
    if (status === 'pending') sql += " WHERE e.is_active = 0 AND e.verified = 0 AND COALESCE(e.approval_status, 'pending') = 'pending'"
    else if (status === 'active') sql += ' WHERE e.is_active = 1'
    sql += ` ORDER BY ${escortPhotoPrioritySql()}, e.id DESC LIMIT ? OFFSET ?`
    const [rows] = await pool.query<any[]>(sql, [limit, offset])
    res.json(rows.map((e: any) => ({
      ...e,
      id: String(e.id),
      image: normalizeEscortImage(e.effective_image, e.image),
    })))
  } catch (err: any) {
    console.error('[admin/escorts]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to fetch escorts' })
  }
})

// GET /api/admin/photo-gallery — all gallery photos plus profile-only photos.
// Profiles without a gallery record are included regardless of whether they
// have a linked user account, so imported listings are visible too.
router.get('/admin/photo-gallery', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    const requestedLimit = parseInt(String(req.query.limit ?? '60'), 10)
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 200) : 60
    const offset = Math.max(0, parseInt(String(req.query.offset ?? '0'), 10) || 0)
    const search = String(req.query.q ?? '').trim().slice(0, 120)
    const searchWhere = search
      ? " WHERE (LOWER(photo.escort_name) LIKE LOWER(?) OR LOWER(COALESCE(photo.city, '')) LIKE LOWER(?) OR LOWER(COALESCE(photo.source_site, '')) LIKE LOWER(?))"
      : ''
    const searchParams = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : []

    const photoRowsSql = `
      SELECT 'gallery' AS photo_type, eg.id AS photo_id, e.id AS escort_id,
        e.name AS escort_name, e.city, e.source_site, eg.image_url,
        CASE WHEN e.image = eg.image_url THEN 1 ELSE 0 END AS is_profile
      FROM escort_gallery eg
      INNER JOIN escorts e ON e.id = eg.escort_id
      WHERE eg.image_url IS NOT NULL AND TRIM(eg.image_url) <> ''
        AND NOT ${defaultEscortImageSql('eg.image_url')}
      UNION ALL
      SELECT 'profile' AS photo_type, NULL AS photo_id, e.id AS escort_id,
        e.name AS escort_name, e.city, e.source_site, e.image AS image_url,
        1 AS is_profile
      FROM escorts e
      WHERE e.image IS NOT NULL AND TRIM(e.image) <> ''
        AND NOT ${defaultEscortImageSql('e.image')}
        AND NOT EXISTS (
          SELECT 1 FROM escort_gallery eg
          WHERE eg.escort_id = e.id AND eg.image_url = e.image
        )
    `
    const [[countRow]] = await pool.query<any[]>(
      `SELECT COUNT(*) AS total FROM (${photoRowsSql}) photo${searchWhere}`,
      searchParams,
    )
    const [rows] = await pool.query<any[]>(
      `SELECT * FROM (${photoRowsSql}) photo${searchWhere}
       ORDER BY photo.escort_id DESC, photo.is_profile DESC, photo.photo_id DESC
       LIMIT ? OFFSET ?`,
      [...searchParams, limit, offset],
    )

    res.json({
      data: rows.map((photo: any) => ({
        ...photo,
        photo_id: photo.photo_id == null ? null : String(photo.photo_id),
        escort_id: String(photo.escort_id),
        is_profile: Boolean(Number(photo.is_profile)),
      })),
      total: Number(countRow?.total ?? 0),
      limit,
      offset,
    })
  } catch (err: any) {
    console.error('[admin/photo-gallery]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to fetch escort photos' })
  }
})

// POST /api/admin/photo-gallery/delete — remove selected photo references.
// A profile left without another photo receives the official site logo.
router.post('/admin/photo-gallery/delete', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const rawItems = (req.body as { items?: unknown } | undefined)?.items
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 500) {
    res.status(400).json({ message: 'Choose between 1 and 500 photos to delete' }); return
  }

  const items = rawItems.map((item: any) => ({
    escortId: parsePositiveId(String(item?.escort_id ?? '')),
    photoType: item?.photo_type,
    photoId: item?.photo_id == null ? null : parsePositiveId(String(item.photo_id)),
    imageUrl: typeof item?.image_url === 'string' ? item.image_url.trim() : '',
  }))
  if (items.some(item =>
    !item.escortId ||
    !['gallery', 'profile'].includes(item.photoType) ||
    !item.imageUrl ||
    item.imageUrl.length > 2048 ||
    (item.photoType === 'gallery' && !item.photoId) ||
    (item.photoType === 'profile' && item.photoId !== null)
  )) {
    res.status(400).json({ message: 'One or more selected photos are invalid' }); return
  }

  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    const result = await pool.transaction(async query => {
      let deleted = 0
      let skipped = 0
      const affected = new Map<string, { removedUrls: Set<string>; profileWasSelected: boolean }>()

      for (const item of items) {
        const escortId = item.escortId!
        const [escortRows] = await query(
          'SELECT id, image FROM escorts WHERE id = ? FOR UPDATE',
          [escortId],
        )
        const escort = (escortRows as any[])[0]
        if (!escort) { skipped++; continue }

        let imageUrl = ''
        if (item.photoType === 'gallery') {
          const [photoRows] = await query(
            'SELECT image_url FROM escort_gallery WHERE id = ? AND escort_id = ? LIMIT 1 FOR UPDATE',
            [item.photoId, escortId],
          )
          const photo = (photoRows as any[])[0]
          if (!photo || String(photo.image_url) !== item.imageUrl) { skipped++; continue }
          imageUrl = String(photo.image_url)
          await query('DELETE FROM escort_gallery WHERE id = ? AND escort_id = ?', [item.photoId, escortId])
        } else {
          if (!escort.image || String(escort.image) !== item.imageUrl) { skipped++; continue }
          const [galleryRefs] = await query(
            'SELECT id FROM escort_gallery WHERE escort_id = ? AND image_url = ? LIMIT 1 FOR UPDATE',
            [escortId, item.imageUrl],
          )
          if ((galleryRefs as any[]).length > 0) { skipped++; continue }
          imageUrl = String(escort.image)
        }

        const current = affected.get(String(escortId)) ?? {
          removedUrls: new Set<string>(),
          profileWasSelected: false,
        }
        current.removedUrls.add(imageUrl)
        if (item.photoType === 'profile') current.profileWasSelected = true
        affected.set(String(escortId), current)
        deleted++
      }

      for (const [escortId, change] of affected) {
        const [escortRows] = await query(
          'SELECT image, user_id FROM escorts WHERE id = ? FOR UPDATE',
          [escortId],
        )
        const escort = (escortRows as any[])[0]
        const currentImage = escort?.image == null ? '' : String(escort.image)
        if (!escort || (!change.profileWasSelected && !change.removedUrls.has(currentImage))) continue

        const [samePhotoRows] = await query(
          'SELECT id FROM escort_gallery WHERE escort_id = ? AND image_url = ? LIMIT 1',
          [escortId, currentImage],
        )
        if (currentImage && (samePhotoRows as any[]).length > 0) continue

        const [nextPhotoRows] = await query(
          `SELECT image_url FROM escort_gallery
           WHERE escort_id = ? AND image_url IS NOT NULL AND TRIM(image_url) <> ''
             AND NOT ${defaultEscortImageSql('image_url')}
           ORDER BY id ASC LIMIT 1`,
          [escortId],
        )
        const nextImage = (nextPhotoRows as any[])[0]?.image_url || DEFAULT_ESCORT_IMAGE
        await query('UPDATE escorts SET image = ? WHERE id = ?', [nextImage, escortId])
        if (escort.user_id != null && currentImage) {
          await query(
            'UPDATE users SET avatar = ? WHERE id = ? AND avatar = ?',
            [nextImage, escort.user_id, currentImage],
          )
        }
      }

      return { deleted, skipped }
    })

    res.json({ success: true, ...result })
  } catch (err: any) {
    console.error('[admin/photo-gallery/delete]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to delete selected photos' })
  }
})

router.post('/admin/escorts/merge', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

  const { keepProfileId, mergeProfileId, confirmation, identityVerified } = req.body as {
    keepProfileId?: string | number
    mergeProfileId?: string | number
    confirmation?: string
    identityVerified?: boolean
  }
  const keepId = parsePositiveId(String(keepProfileId ?? ''))
  const mergeId = parsePositiveId(String(mergeProfileId ?? ''))
  if (!keepId || !mergeId) {
    res.status(400).json({ message: 'Choose two valid profiles to merge' }); return
  }
  if (keepId === mergeId) {
    res.status(400).json({ message: 'Choose two different profiles' }); return
  }
  if (confirmation !== 'MERGE') {
    res.status(400).json({ message: 'Type MERGE to confirm this profile merge' }); return
  }
  if (identityVerified !== true) {
    res.status(400).json({ message: 'Confirm that both listings belong to the same person before merging' }); return
  }

  try {
    const columns = await pool.getExistingColumns([
      'escorts',
      'profile_claims',
      'escort_gallery',
      'escort_services',
      'escort_languages',
      'bookings',
      'messages',
      'reviews',
      'favorites',
      'followers',
      'user_follows',
      'subscriptions',
      'escort_profile_events',
      'feed_likes',
      'feed_comments',
      'escort_videos',
      'adverts',
    ])
    if (!columns.has('escorts.merged_into_id')) {
      res.status(503).json({ message: 'Profile merge schema is not ready. Please try again later.' }); return
    }

    const result = await pool.transaction(async query => {
      // Lock both rows in stable order before checking state or moving data.
      const [profileRows] = await query(
        'SELECT id FROM escorts WHERE id IN (?, ?) ORDER BY id FOR UPDATE',
        [keepId, mergeId],
      )
      if (!Array.isArray(profileRows) || profileRows.length !== 2) {
        const error: any = new Error('One or both profiles could not be found')
        error.statusCode = 404
        throw error
      }

      if (columns.has('profile_claims.escort_id') && columns.has('profile_claims.status')) {
        const [pendingClaims] = await query(
          "SELECT id FROM profile_claims WHERE escort_id = ? AND status = 'pending' LIMIT 1 FOR UPDATE",
          [mergeId],
        )
        if (Array.isArray(pendingClaims) && pendingClaims.length > 0) {
          const error: any = new Error('Resolve the pending claim for the profile being merged before continuing')
          error.statusCode = 409
          throw error
        }
      }

      const merged = await mergeEscortProfiles(query, columns, {
        primaryId: keepId,
        candidateId: mergeId,
        admin: true,
      })
      if (merged.ownerUserId) {
        await query("UPDATE users SET role = 'escort' WHERE id = ? AND role = 'user'", [merged.ownerUserId])
      }
      return merged
    })

    console.info(`[admin profile merge] admin=${req.userId} kept=${result.primaryId} archived=${result.candidateId}`)
    res.json({
      success: true,
      primaryProfile: { id: result.primaryId, name: result.primaryName },
      archivedProfile: { id: result.candidateId },
      message: `${result.primaryName} was kept; the duplicate profile is now archived and redirects here.`,
    })
  } catch (err: any) {
    const statusCode = Number(err?.statusCode) || 500
    if (statusCode === 500) console.error('[admin profile merge]', err?.message ?? err)
    res.status(statusCode).json({
      message: statusCode === 500 ? 'Could not merge these profiles' : err.message,
    })
  }
})

router.post('/admin/escorts', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const {
      name, city, area, age, tier, bio, whatsapp, telegram, gender, image,
      price_incall, price_outcall,
      price_incall_overnight, price_outcall_overnight,
      price_video,
    } = req.body as Record<string, any>
    if (!name?.trim() || !city) { res.status(400).json({ message: 'Name and city are required' }); return }

    // Auto-download external images so we never depend on third-party CDNs
    let finalImage = image ?? null
    if (finalImage && finalImage.startsWith('http')) {
      const safeName = `escort_${name.trim().replace(/\s+/g, '_').toLowerCase().slice(0, 30)}`
      const local = await downloadAndStoreImage(finalImage, safeName)
      if (local) finalImage = local
    }

    const [result] = await pool.query<any>(
      `INSERT INTO escorts
        (name, city, area, age, tier, bio, whatsapp, telegram, gender, image,
         price_incall, price_outcall,
         price_incall_overnight, price_outcall_overnight,
         price_video,
         is_active, verified, available, online, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,1,0,0,NOW())`,
      [
        name.trim(), city, area ?? '', age ? parseInt(age) : 0, tier ?? 'standard',
        bio ?? null, whatsapp ?? null, telegram ?? null, gender ?? 'Female', finalImage,
        price_incall ? parseInt(price_incall) : 0,
        price_outcall ? parseInt(price_outcall) : 0,
        price_incall_overnight ? parseInt(price_incall_overnight) : 0,
        price_outcall_overnight ? parseInt(price_outcall_overnight) : 0,
        price_video ? parseInt(price_video) : 0,
      ]
    )
    const insertId = (result as any).insertId
    if (!insertId) { res.status(500).json({ message: 'Insert succeeded but no ID returned' }); return }
    const [[escort]] = await pool.query<any[]>('SELECT * FROM escorts WHERE id = ?', [insertId])
    if (!escort) { res.status(500).json({ message: 'Escort created but could not be fetched', insertId }); return }
    res.status(201).json({ ...escort, id: String(escort.id) })
  } catch (err: any) {
    console.error('[POST /admin/escorts]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to create escort', detail: err?.message ?? '' })
  }
})

/**
 * POST /api/admin/escorts/bulk-redownload-images
 *
 * For all escorts whose image is still an external HTTP URL (not yet
 * stored locally), download and permanently store it. Safe to call
 * multiple times — skips escorts that already have a local path.
 *
 * Returns counts: { total, downloaded, skipped, failed }
 */
router.post('/admin/escorts/bulk-redownload-images', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    const limit = Math.min(parseInt((req.body as any)?.limit ?? '500', 10), 2000)
    const [rows] = await pool.query<any[]>(
      `SELECT id, name, image FROM escorts WHERE image IS NOT NULL AND image LIKE 'http%' LIMIT ?`,
      [limit]
    )

    let downloaded = 0, skipped = 0, failed = 0

    for (const escort of rows) {
      const safeName = `escort_${escort.id}_${(escort.name ?? 'img').replace(/\s+/g, '_').toLowerCase().slice(0, 20)}`
      const local = await downloadAndStoreImage(escort.image, safeName)
      if (local) {
        await pool.query('UPDATE escorts SET image = ? WHERE id = ?', [local, escort.id])
        downloaded++
      } else {
        failed++
      }
    }

    // Also re-download gallery images that are still external
    const [galleryRows] = await pool.query<any[]>(
      `SELECT id, escort_id, image_url FROM escort_gallery WHERE image_url LIKE 'http%' LIMIT ?`,
      [limit]
    )
    for (const row of galleryRows) {
      const safeName = `gallery_${row.escort_id}_${row.id}`
      const local = await downloadAndStoreImage(row.image_url, safeName)
      if (local) {
        await pool.query('UPDATE escort_gallery SET image_url = ? WHERE id = ?', [local, row.id])
        downloaded++
      } else {
        failed++
      }
    }

    res.json({
      total: rows.length + galleryRows.length,
      downloaded,
      skipped,
      failed,
      message: `Downloaded ${downloaded} images, ${failed} failed.`,
    })
  } catch (err: any) {
    console.error('[bulk-redownload-images]', err?.message ?? err)
    res.status(500).json({ message: 'Bulk re-download failed', detail: err?.message ?? '' })
  }
})

router.get('/admin/bookings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const limit = Math.min(parseInt((req.query as any).limit ?? '200', 10), 500)
    const [rows] = await pool.query<any[]>(
      `SELECT b.*, e.name AS escort_name,
        COALESCE(u.display_name, u.username) AS client_name,
        u.email AS client_email
       FROM bookings b
       LEFT JOIN escorts e ON e.id = b.escort_id
       LEFT JOIN users u ON u.id = b.user_id
       ORDER BY b.id DESC LIMIT ?`,
      [limit]
    )
    res.json(rows.map(b => ({
      id: b.id,
      escortId: String(b.escort_id),
      escortName: b.escort_name ?? 'Unknown',
      clientName: b.client_name ?? 'Guest',
      clientEmail: b.client_email ?? '',
      date: b.booking_date,
      time: b.start_time,
      duration: b.duration_hrs,
      type: b.type,
      amount: b.amount,
      location: b.location,
      status: b.status,
      createdAt: b.created_at,
    })))
  } catch {
    res.status(500).json({ message: 'Failed to fetch bookings' })
  }
})

router.get('/admin/room-bookings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [rows] = await pool.query<any[]>(
      `SELECT rb.*, r.name AS room_name, r.hotel
       FROM room_bookings rb
       LEFT JOIN rooms r ON r.id = rb.room_id
       ORDER BY rb.id DESC LIMIT 200`
    )
    res.json(rows.map(b => ({ ...b, id: b.id })))
  } catch {
    res.status(500).json({ message: 'Failed to fetch room bookings' })
  }
})

// ─── Toggle featured status ───────────────────────────────────────────────────
async function updateAdminEscortFeatured(
  req: AuthRequest,
  res: any,
  requestedFeatured?: boolean,
) {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const escortId = String(req.params!.id)
    const [[escort]] = await pool.query<any[]>('SELECT id, featured FROM escorts WHERE id = ?', [escortId])
    if (!escort) { res.status(404).json({ message: 'Escort not found' }); return }
    const newFeatured = requestedFeatured ?? !Boolean(escort.featured)
    await pool.query('UPDATE escorts SET featured = ? WHERE id = ?', [newFeatured ? 1 : 0, escortId])
    res.json({ success: true, featured: newFeatured })
  } catch {
    res.status(500).json({ message: 'Failed to update featured status' })
  }
}

router.patch('/admin/escorts/:id/featured', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  await updateAdminEscortFeatured(req, res)
})

// Apache rejects PATCH on the production host. POST accepts the desired state,
// so retries are safe and the admin can explicitly choose which profiles to feature.
router.post('/admin/escorts/:id/featured', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const requestedFeatured = (req.body as Record<string, unknown> | undefined)?.featured
  if (typeof requestedFeatured !== 'boolean') {
    res.status(400).json({ message: 'A featured boolean is required' })
    return
  }
  await updateAdminEscortFeatured(req, res, requestedFeatured)
})

async function approveAdminEscort(req: AuthRequest, res: any) {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [[escort]] = await pool.query<any[]>(
      'SELECT e.name, u.email FROM escorts e LEFT JOIN users u ON u.id = e.user_id WHERE e.id = ? LIMIT 1',
      [req.params!.id]
    ).catch(() => [[null]])
    await pool.query("UPDATE escorts SET verified = 1, is_active = 1, approval_status = 'approved', updated_at = NOW() WHERE id = ?", [req.params!.id])
    void notifySavedSearchMatchesForEscort(String(req.params!.id)).catch(() => {})
    if (escort?.email) sendEscortApprovedEmail(escort.name, escort.email).catch(() => {})

    // Telegram notification
    const [tRows] = await pool.query<any[]>(
      "SELECT `key`, `value` FROM platform_settings WHERE `key` IN ('telegram_token','telegram_chat_id')"
    ).catch(() => [[]] as any)
    const tCfg: Record<string, string> = {}
    for (const r of (tRows as any[])) tCfg[r.key] = r.value
    if (tCfg.telegram_token && tCfg.telegram_chat_id) {
      sendTelegramNotification(
        `✅ <b>Escort Approved</b>\n👤 ${escort?.name ?? 'Unknown'}\n📧 ${escort?.email ?? '-'}\n🕐 ${new Date().toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}`,
        { token: tCfg.telegram_token, chatId: tCfg.telegram_chat_id }
      ).catch(() => {})
    }

    const telegramPromotion = await publishApprovedEscortToTelegram(pool, String(req.params!.id))
      .catch((error: any) => ({ status: 'failed' as const, message: error?.message || 'Telegram posting failed.' }))
    res.json({ success: true, telegramPromotion })
  } catch {
    res.status(500).json({ message: 'Failed to verify escort' })
  }
}

router.patch('/admin/escorts/:id/verify', requireAuth, requireAdmin, approveAdminEscort)
// The production Apache proxy rejects PATCH; keep an authenticated POST alias
// so administrators can approve a profile from the live site.
router.post('/admin/escorts/:id/verify', requireAuth, requireAdmin, approveAdminEscort)

router.post('/admin/escorts/bulk-approve', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [eligibleRows] = await pool.query<any[]>(
      `SELECT id FROM escorts
       WHERE is_active = 0 AND verified = 0
         AND COALESCE(approval_status, 'pending') = 'pending'
         AND telegram_promo_opt_in = 1`,
    )
    const [result] = await pool.query<any>(
      "UPDATE escorts SET verified = 1, is_active = 1, approval_status = 'approved', updated_at = NOW() WHERE is_active = 0 AND verified = 0 AND COALESCE(approval_status, 'pending') = 'pending'"
    )
    const affected = (result as any).affectedRows ?? 0
    const promotions = []
    for (const row of eligibleRows as any[]) {
      const promotion = await publishApprovedEscortToTelegram(pool, row.id)
        .catch((error: any) => ({ status: 'failed' as const, message: error?.message || 'Telegram posting failed.' }))
      promotions.push(promotion)
    }
    const posted = promotions.filter(item => item.status === 'sent').length
    const failed = promotions.filter(item => item.status === 'failed').length
    res.json({
      success: true,
      approved: affected,
      telegramPosted: posted,
      telegramFailed: failed,
      message: `${affected} escort${affected !== 1 ? 's' : ''} approved`,
    })
  } catch (err: any) {
    res.status(500).json({ message: 'Failed to bulk approve escorts' })
  }
})

router.patch('/admin/escorts/:id/toggle-verified', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [[row]] = await pool.query<any[]>('SELECT verified, name FROM escorts WHERE id = ? LIMIT 1', [req.params!.id])
    if (!row) { res.status(404).json({ message: 'Escort not found' }); return }
    const newVerified = row.verified ? 0 : 1
    await pool.query('UPDATE escorts SET verified = ? WHERE id = ?', [newVerified, req.params!.id])
    res.json({ success: true, verified: !!newVerified })
  } catch {
    res.status(500).json({ message: 'Failed to toggle verified' })
  }
})

router.patch('/admin/escorts/bulk-online', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const online = req.body.online === true || req.body.online === 1
    const city: string | undefined = req.body.city
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    let affectedIds: number[] = []
    if (city) {
      const [rows] = await pool.query<any[]>('SELECT id FROM escorts WHERE city = ?', [city])
      affectedIds = rows.map((r: any) => Number(r.id))
      if (affectedIds.length > 0) {
        await pool.query('UPDATE escorts SET online = ? WHERE city = ?', [online ? 1 : 0, city])
      }
    } else {
      const [rows] = await pool.query<any[]>('SELECT id FROM escorts')
      affectedIds = rows.map((r: any) => Number(r.id))
      await pool.query('UPDATE escorts SET online = ?', [online ? 1 : 0])
    }

    for (const id of affectedIds) {
      setEscortOnline(id, online)
    }
    res.json({ success: true, affected: affectedIds.length, city: city ?? 'all', online })
  } catch {
    res.status(500).json({ message: 'Failed to bulk update online status' })
  }
})

router.patch('/admin/escorts/:id/online', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const online = req.body.online === true || req.body.online === 1
    const id = Number(req.params!.id)
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    await pool.query('UPDATE escorts SET online = ? WHERE id = ?', [online ? 1 : 0, id])
    setEscortOnline(id, online)
    res.json({ success: true, id, online })
  } catch {
    res.status(500).json({ message: 'Failed to update online status' })
  }
})

async function rejectAdminEscort(req: AuthRequest, res: any) {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [[escort]] = await pool.query<any[]>(
      'SELECT e.name, u.email FROM escorts e LEFT JOIN users u ON u.id = e.user_id WHERE e.id = ? LIMIT 1',
      [req.params!.id]
    ).catch(() => [[null]])
    await pool.query("UPDATE escorts SET is_active = 0, verified = 0, approval_status = 'rejected' WHERE id = ?", [req.params!.id])
    if (escort?.email) sendEscortRejectedEmail(escort.name, escort.email).catch(() => {})
    res.json({ success: true })
  } catch {
    res.status(500).json({ message: 'Failed to reject escort' })
  }
}

router.patch('/admin/escorts/:id/reject', requireAuth, requireAdmin, rejectAdminEscort)
router.post('/admin/escorts/:id/reject', requireAuth, requireAdmin, rejectAdminEscort)

router.get('/admin/escorts/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [[escort]] = await pool.query<any[]>('SELECT * FROM escorts WHERE id = ?', [req.params!.id])
    if (!escort) { res.status(404).json({ message: 'Escort not found' }); return }
    const [galleryRows] = await pool.query<any[]>(
      'SELECT id, image_url, sort_order FROM escort_gallery WHERE escort_id = ? ORDER BY sort_order ASC, id ASC',
      [req.params!.id]
    ).catch(() => [[]])
    const gallery = Array.isArray(galleryRows)
      ? galleryRows.filter((photo: any) => !isDefaultEscortImage(photo.image_url))
      : []
    res.json({
      ...escort,
      id: String(escort.id),
      image: normalizeEscortImage(escort.image, gallery[0]?.image_url),
      gallery,
    })
  } catch (err: any) {
    res.status(500).json({ message: 'Failed to fetch escort', detail: err?.message ?? '' })
  }
})

// GET /api/admin/escorts/:id/gallery
router.get('/admin/escorts/:id/gallery', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [rows] = await pool.query<any[]>(
      'SELECT id, image_url, sort_order FROM escort_gallery WHERE escort_id = ? ORDER BY sort_order ASC, id ASC',
      [req.params!.id]
    )
    res.json(Array.isArray(rows) ? rows : [])
  } catch (err: any) {
    res.status(500).json({ message: 'Failed to fetch gallery', detail: err?.message ?? '' })
  }
})

// POST /api/admin/escorts/:id/gallery — add a photo
router.post('/admin/escorts/:id/gallery', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const { image_url } = req.body as { image_url?: string }
    if (!image_url) { res.status(400).json({ message: 'image_url required' }); return }
    const [[escort]] = await pool.query<any[]>('SELECT id FROM escorts WHERE id = ? LIMIT 1', [req.params!.id])
    if (!escort) { res.status(404).json({ message: 'Escort not found' }); return }
    await pool.query(
      'INSERT INTO escort_gallery (escort_id, image_url, sort_order) VALUES (?, ?, 0)',
      [req.params!.id, image_url]
    )
    res.json(await getAdminGallery(pool, String(req.params!.id)))
  } catch (err: any) {
    res.status(500).json({ message: 'Failed to add gallery photo', detail: err?.message ?? '' })
  }
})

// DELETE /api/admin/escorts/:id/gallery/:photoId
// The POST alias below is used by the admin UI because the production Apache
// proxy rejects DELETE requests before they reach Express.
async function deleteAdminGalleryPhoto(req: AuthRequest, res: any) {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [[photo]] = await pool.query<any[]>(
      'SELECT image_url FROM escort_gallery WHERE id = ? AND escort_id = ? LIMIT 1',
      [req.params!.photoId, req.params!.id],
    )
    if (!photo) { res.status(404).json({ message: 'Gallery photo not found' }); return }
    await pool.query(
      'DELETE FROM escort_gallery WHERE id = ? AND escort_id = ?',
      [req.params!.photoId, req.params!.id]
    )
    const [[escort]] = await pool.query<any[]>('SELECT image, user_id FROM escorts WHERE id = ? LIMIT 1', [req.params!.id])
    const gallery = await getAdminGallery(pool, String(req.params!.id))
    let image = escort?.image ?? null
    if (image === photo.image_url) {
      image = gallery[0]?.image_url ?? null
      await pool.query('UPDATE escorts SET image = ? WHERE id = ?', [image, req.params!.id])
      if (escort?.user_id) {
        await pool.query('UPDATE users SET avatar = ? WHERE id = ? AND avatar = ?', [image, escort.user_id, photo.image_url]).catch(() => {})
      }
    }
    res.json({ success: true, image, gallery })
  } catch (err: any) {
    res.status(500).json({ message: 'Failed to delete gallery photo', detail: err?.message ?? '' })
  }
}
router.delete('/admin/escorts/:id/gallery/:photoId', requireAuth, requireAdmin, deleteAdminGalleryPhoto)
router.post('/admin/escorts/:id/gallery/:photoId/delete', requireAuth, requireAdmin, deleteAdminGalleryPhoto)

// PATCH /api/admin/escorts/:id/gallery/:photoId/set-profile — set as main profile picture
// The POST alias below is used by the admin UI because the production Apache
// proxy rejects PATCH requests before they reach Express.
async function setAdminGalleryProfilePhoto(req: AuthRequest, res: any) {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [[photo]] = await pool.query<any[]>(
      'SELECT id, image_url FROM escort_gallery WHERE id = ? AND escort_id = ?',
      [req.params!.photoId, req.params!.id]
    )
    if (!photo) { res.status(404).json({ message: 'Photo not found' }); return }
    const gallery = await getAdminGallery(pool, String(req.params!.id))
    if (gallery.length > 0) {
      for (const [sortOrder, galleryPhoto] of gallery.entries()) {
        await pool.query(
          'UPDATE escort_gallery SET sort_order = ? WHERE id = ? AND escort_id = ?',
          [String(galleryPhoto.id) === String(photo.id) ? 0 : sortOrder + 1, galleryPhoto.id, req.params!.id]
        )
      }
    }
    await pool.query('UPDATE escorts SET image = ? WHERE id = ?', [photo.image_url, req.params!.id])
    const [[escort]] = await pool.query<any[]>('SELECT user_id FROM escorts WHERE id = ? LIMIT 1', [req.params!.id])
    if (escort?.user_id) {
      await pool.query('UPDATE users SET avatar = ? WHERE id = ?', [photo.image_url, escort.user_id]).catch(() => {})
    }
    res.json({ success: true, image: photo.image_url, gallery: await getAdminGallery(pool, String(req.params!.id)) })
  } catch (err: any) {
    res.status(500).json({ message: 'Failed to set profile photo', detail: err?.message ?? '' })
  }
}
router.patch('/admin/escorts/:id/gallery/:photoId/set-profile', requireAuth, requireAdmin, setAdminGalleryProfilePhoto)
router.post('/admin/escorts/:id/gallery/:photoId/set-profile', requireAuth, requireAdmin, setAdminGalleryProfilePhoto)

async function updateAdminEscort(req: AuthRequest, res: any) {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const {
      name, city, area, age, tier, bio, whatsapp, telegram, gender, image,
      price_incall, price_outcall, price_incall_overnight, price_outcall_overnight, price_video
    } = req.body as Record<string, any>
    const fields: string[] = []
    const vals: any[] = []
    if (name     !== undefined) { fields.push('name = ?');                    vals.push(String(name).trim() || null) }
    if (city     !== undefined) { fields.push('city = ?');                    vals.push(city || null) }
    if (area     !== undefined) { fields.push('area = ?');                    vals.push(area || null) }
    if (age      !== undefined) { fields.push('age = ?');                     vals.push(age ? parseInt(age) : null) }
    if (tier     !== undefined) {
      fields.push('tier = ?'); vals.push(tier || null)
      fields.push('tier_expires_at = NULL')
    }
    if (bio      !== undefined) { fields.push('bio = ?');                     vals.push(bio || null) }
    if (whatsapp !== undefined) { fields.push('whatsapp = ?');                vals.push(whatsapp || null) }
    if (telegram !== undefined) { fields.push('telegram = ?');                vals.push(telegram || null) }
    if (gender   !== undefined) { fields.push('gender = ?');                  vals.push(gender || null) }
    if (image    !== undefined) { fields.push('image = ?');                   vals.push(image || null) }
    if (price_incall            !== undefined) { fields.push('price_incall = ?');            vals.push(parseInt(price_incall) || 0) }
    if (price_outcall           !== undefined) { fields.push('price_outcall = ?');           vals.push(parseInt(price_outcall) || 0) }
    if (price_incall_overnight  !== undefined) { fields.push('price_incall_overnight = ?');  vals.push(parseInt(price_incall_overnight) || 0) }
    if (price_outcall_overnight !== undefined) { fields.push('price_outcall_overnight = ?'); vals.push(parseInt(price_outcall_overnight) || 0) }
    if (price_video             !== undefined) { fields.push('price_video = ?');             vals.push(parseInt(price_video) || 0) }
    if (fields.length === 0) { res.status(400).json({ message: 'No fields to update' }); return }
    fields.push('updated_at = NOW()')
    vals.push(req.params!.id)
    await pool.query(`UPDATE escorts SET ${fields.join(', ')} WHERE id = ?`, vals)
    void notifySavedSearchMatchesForEscort(String(req.params!.id)).catch(() => {})
    const [[escort]] = await pool.query<any[]>('SELECT * FROM escorts WHERE id = ?', [req.params!.id])
    res.json({ ...escort, id: String(escort.id) })
  } catch (err: any) {
    console.error('[admin escort update]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to update escort', detail: err?.message ?? '' })
  }
}

router.patch('/admin/escorts/:id', requireAuth, requireAdmin, updateAdminEscort)
// Apache rejects PATCH requests on the production host, so the admin form uses
// this authenticated POST alias while PATCH remains available to API clients.
router.post('/admin/escorts/:id/update', requireAuth, requireAdmin, updateAdminEscort)

const handleAdminEscortDelete = async (req: AuthRequest, res: any) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const escortId = parsePositiveId(req.params!.id)
    if (!escortId) { res.status(400).json({ message: 'Invalid escort ID' }); return }
    const columns = await pool.getExistingColumns([...ADMIN_ACCOUNT_CLEANUP_TABLES])
    const result = await pool.transaction(async query => {
      const [escortRows] = await query(
        'SELECT id, user_id FROM escorts WHERE id = ? LIMIT 1',
        [escortId],
      )
      const escort = (escortRows as any[])[0]
      if (!escort) return { status: 'not_found' as const }

      if (escort.user_id != null) {
        const [userRows] = await query(
          'SELECT id, role FROM users WHERE id = ? LIMIT 1',
          [escort.user_id],
        )
        const user = (userRows as any[])[0]
        if (user?.role === 'admin') return { status: 'protected' as const }
        if (user) {
          const deleted = await permanentlyDeleteUser(query, user.id, columns)
          return { status: 'deleted' as const, deleted }
        }
      }

      await deleteEscortProfileData(query, escortId, columns)
      return { status: 'deleted' as const, deleted: { userId: null, escortIds: [String(escortId)] } }
    })
    if (result.status === 'not_found') { res.status(404).json({ message: 'Escort not found' }); return }
    if (result.status === 'protected') {
      res.status(409).json({ message: 'An admin account cannot be removed through the escort list' }); return
    }
    res.json({ success: true, deletedUserId: result.deleted?.userId ?? null, deletedEscortIds: result.deleted?.escortIds ?? [] })
  } catch (err: any) {
    console.error('[admin escort delete]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to delete escort' })
  }
}

router.delete('/admin/escorts/:id', requireAuth, requireAdmin, handleAdminEscortDelete)
// Shared hosting Apache blocks DELETE methods with a 406 before they reach Express.
router.post('/admin/escorts/:id/delete', requireAuth, requireAdmin, handleAdminEscortDelete)

router.post('/admin/impersonate/:userId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const userId = parsePositiveId(req.params!.userId)
    if (!userId) { res.status(400).json({ message: 'Invalid user ID' }); return }
    if (userId === Number(req.userId)) {
      res.status(400).json({ message: 'You cannot impersonate your own admin account' }); return
    }
    const [[user]] = await pool.query<any[]>(
      `SELECT u.id, u.email, u.role, u.is_active,
        COALESCE(u.display_name, u.username, u.email) AS name,
        e.id AS escort_id, e.is_active AS escort_is_active
       FROM users u
       LEFT JOIN (
         SELECT profile.user_id, profile.id, profile.is_active
         FROM escorts profile
         INNER JOIN (
           SELECT user_id, MAX(id) AS id
           FROM escorts
           WHERE user_id IS NOT NULL
           GROUP BY user_id
         ) latest ON latest.user_id = profile.user_id AND latest.id = profile.id
       ) e ON e.user_id = u.id
       WHERE u.id = ? LIMIT 1`,
      [userId]
    )
    if (!user) { res.status(404).json({ message: 'User not found' }); return }
    if (user.role === 'admin') { res.status(403).json({ message: 'Admin accounts cannot be impersonated' }); return }
    if (!Number(user.is_active)) { res.status(403).json({ message: 'This account is inactive. Reactivate it before viewing as the user.' }); return }
    const token = await signToken(
      { id: user.id, role: user.role, email: user.email, impersonating: true, impersonatedBy: req.userId ?? 'admin' },
      '15m'
    )
    res.json({
      token,
      user: {
        id: String(user.id),
        name: user.name || user.email,
        email: user.email,
        role: user.role,
        approved: user.role === 'escort' ? !!Number(user.escort_is_active) : true,
        hasEscortProfile: user.role === 'escort' ? !!user.escort_id : undefined,
      },
    })
  } catch (err: any) {
    console.error('[POST /admin/impersonate]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to create impersonation token' })
  }
})

async function sendTestEmailTo(to: string, cfg: { host?: string; port: number; user?: string; pass?: string }) {
  const nodemailer = await import('nodemailer')
  const transporter = nodemailer.default.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: { user: cfg.user, pass: cfg.pass },
    tls: { rejectUnauthorized: false },
    connectionTimeout: 10000,
    socketTimeout: 10000,
  })

  // Verify SMTP connection first — throws if host unreachable or auth fails
  await transporter.verify()

  const info = await transporter.sendMail({
    from: `"Wet3.camp" <${cfg.user}>`,
    to,
    subject: '✓ Wet3.camp Email Delivery Test',
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;background:#0d0000;border:1px solid #2a0000;border-radius:12px;overflow:hidden;">
<div style="background:linear-gradient(135deg,#1a0000,#0d0000);padding:20px 28px;border-bottom:2px solid #8B0000;">
  <span style="font-size:18px;font-weight:900;color:#fff;">Wet3<span style="color:#FFD700;">Camp</span></span>
  <div style="font-size:9px;color:#666;letter-spacing:2px;margin-top:2px;">EMAIL DELIVERY TEST</div>
</div>
<div style="padding:28px;">
  <h2 style="margin:0 0 8px;font-size:18px;color:#fff;">✓ Email Delivery Working</h2>
  <p style="margin:0 0 16px;font-size:13px;color:#aaa;">If you received this, email delivery to <strong style="color:#fff;">${to}</strong> is working correctly.</p>
  <div style="background:#1a0000;border:1px solid #2a0000;border-radius:8px;padding:14px;font-size:11px;color:#666;">
    <div>Sent: ${new Date().toISOString()}</div>
    <div>SMTP Host: ${cfg.host}:${cfg.port}</div>
    <div>From: ${cfg.user}</div>
  </div>
</div></div>`,
  })

  console.log('[test-email] SMTP response:', info.response)
  console.log('[test-email] Accepted:', info.accepted)
  console.log('[test-email] Rejected:', info.rejected)

  // If the SMTP server explicitly rejected the recipient, treat as failure
  if (info.rejected && info.rejected.length > 0) {
    throw new Error(`SMTP server rejected recipient: ${info.rejected.join(', ')}. Server response: ${info.response}`)
  }

  return {
    response: info.response,
    accepted: info.accepted,
    rejected: info.rejected,
    messageId: info.messageId,
  }
}

router.post('/admin/test-email', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  res.setHeader('Content-Type', 'application/json')
  const pool = getPool()
  const cfg = await getSmtpConfig(pool)
  if (!cfg.host || !cfg.user || !cfg.pass) {
    res.status(400).json({ success: false, message: 'SMTP not configured. Save SMTP Host, Username and Password in the API Keys tab first.' })
    return
  }
  try {
    const info = await sendTestEmailTo(cfg.user!, cfg)
    res.json({ success: true, message: `Test email accepted by ${cfg.host} for ${cfg.user}. Server: ${info.response}` })
  } catch (err: any) {
    res.status(500).json({ success: false, message: `SMTP error: ${err.message ?? err}` })
  }
})

router.post('/admin/test-email-to', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  res.setHeader('Content-Type', 'application/json')
  const { to } = req.body as { to?: string }
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    res.status(400).json({ success: false, message: 'Valid recipient email address required.' })
    return
  }
  const pool = getPool()
  const cfg = await getSmtpConfig(pool)
  if (!cfg.host || !cfg.user || !cfg.pass) {
    res.status(400).json({ success: false, message: 'SMTP not configured. Save SMTP credentials in the API Keys tab first.' })
    return
  }
  try {
    const info = await sendTestEmailTo(to, cfg)
    res.json({
      success: true,
      message: `SMTP accepted the email for ${to}. Server response: ${info.response}. If it doesn't arrive, check spam or the mail server's outbound relay.`,
    })
  } catch (err: any) {
    res.status(500).json({ success: false, message: `SMTP error: ${err.message ?? err}` })
  }
})

router.get('/admin/check-email-dns', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const { promises: dns } = await import('dns')
    const pool = getPool()
    const cfg = await getSmtpConfig(pool)
    const user = cfg.user ?? ''
    const domain = user.includes('@') ? user.split('@')[1] : 'wet3.camp'

    // Get server's outbound IP
    let serverIp = ''
    try {
      const ipRes = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(4000) })
      const ipData = await ipRes.json() as any
      serverIp = ipData.ip ?? ''
    } catch {}

    // Use Node.js native dns module with Google's public resolver — no external HTTP needed
    const dnsResolver = new dns.Resolver()
    dnsResolver.setServers(['8.8.8.8', '8.8.4.4'])

    const resolveTxt = (name: string): Promise<string[]> =>
      dnsResolver.resolveTxt(name).then(recs => recs.flat()).catch(() => [])
    const resolveMx = (name: string): Promise<string> =>
      dnsResolver.resolveMx(name).then(recs => recs.sort((a,b) => a.priority - b.priority)[0]?.exchange ?? '').catch(() => '')
    const resolvePtr = (ip: string): Promise<string> =>
      dnsResolver.reverse(ip).then(recs => recs[0] ?? '').catch(() => '')

    // SPF
    const allTxt = await resolveTxt(domain)
    const spfRecords = allTxt.filter(t => t.startsWith('v=spf1'))
    let spfRecord = ''
    if (spfRecords.length > 1) spfRecord = `MULTIPLE_SPF:${spfRecords.join(' | ')}`
    else if (spfRecords.length === 1) spfRecord = spfRecords[0]

    const hasMultipleSPF = spfRecord.startsWith('MULTIPLE_SPF:')
    const spfHasIp = !hasMultipleSPF && serverIp ? spfRecord.includes(serverIp) : false
    const spfHasAll = !hasMultipleSPF && (spfRecord.includes('~all') || spfRecord.includes('+all') || spfRecord.includes('-all'))

    // DKIM
    let dkimFound = false
    let dkimSelector = ''
    for (const sel of ['x', 'mail', 'default', 'dkim', 'smtp', 'email', 'selector1', 'selector2']) {
      const recs = await resolveTxt(`${sel}._domainkey.${domain}`)
      if (recs.some(r => r.includes('v=DKIM1') || r.includes('p='))) { dkimFound = true; dkimSelector = sel; break }
    }

    // DMARC
    const dmarcTxt = await resolveTxt(`_dmarc.${domain}`)
    const dmarcRecord = dmarcTxt.find(t => t.startsWith('v=DMARC1')) ?? ''
    const dmarcFound = !!dmarcRecord

    // MX
    const mxHost = await resolveMx(domain)

    // PTR (reverse DNS)
    const ptrRecord = serverIp ? await resolvePtr(serverIp) : ''
    const ptrMatchesDomain = ptrRecord.includes(domain) || (ptrRecord !== '' && ptrRecord !== 'N/A')

    const ok = !hasMultipleSPF && !!spfRecord && (spfHasIp || spfHasAll) && dkimFound && dmarcFound
    let fix = ''
    if (hasMultipleSPF) {
      fix = `⚠️ MULTIPLE SPF records — delete all "v=spf1" TXT records and keep just ONE:\nv=spf1 ip4:${serverIp} a mx ~all`
    } else if (!spfRecord) {
      fix = `⚠️ No SPF record found. Add TXT record at root (@):\nv=spf1 ip4:${serverIp} a mx ~all`
    } else if (!spfHasIp && !spfHasAll && serverIp) {
      fix = `⚠️ SPF record doesn't include your server IP (${serverIp}). Update to:\nv=spf1 ip4:${serverIp} a mx ~all`
    } else if (!dkimFound) {
      fix = `⚠️ SPF ✓ but DKIM missing. In DirectAdmin → Email Manager → Enable DKIM for ${domain}, then add the generated TXT record (x._domainkey) to your DNS at my.interserver.net.`
    } else if (!dmarcFound) {
      fix = `⚠️ SPF ✓  DKIM ✓  but DMARC missing — this causes Gmail to mark emails as spam!\n\nAdd this TXT record in your DNS (my.interserver.net):\n  Name: _dmarc\n  Value: v=DMARC1; p=quarantine; rua=mailto:support@${domain}\n\nThis tells Gmail your domain is protected and helps inbox delivery.`
    } else if (!ptrRecord || !ptrRecord.includes(domain)) {
      fix = `⚠️ SPF ✓  DKIM ✓  DMARC ✓  but PTR (reverse DNS) for ${serverIp} points to "${ptrRecord || 'nothing'}" instead of mail.${domain}.\n\nContact InterServer support and ask them to update the PTR record for ${serverIp} to mail.${domain}. This is required for inbox delivery.`
    } else {
      fix = `✅ SPF, DKIM, DMARC and PTR are all correctly configured. Your emails should reach the inbox.`
    }

    res.json({ domain, serverIp, spf: { found: !hasMultipleSPF && !!spfRecord, record: spfRecord, serverIncluded: spfHasIp }, dkim: { found: dkimFound, selector: dkimSelector }, dmarc: { found: dmarcFound, record: dmarcRecord }, mx: mxHost, ptr: { record: ptrRecord, matchesDomain: ptrMatchesDomain }, ok, fix })
  } catch (err: any) {
    res.status(500).json({ error: err.message ?? String(err) })
  }
})

router.post('/admin/test-connections', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  res.setHeader('Content-Type', 'application/json')
  const results: Record<string, { ok: boolean; message: string }> = {}
  const pool = getPool()

  if (pool) {
    try {
      await pool.query('SELECT 1')
      results.database = { ok: true, message: 'Database connected ✓' }
    } catch (e: any) {
      results.database = { ok: false, message: `DB error: ${e?.message ?? e}` }
    }
  } else {
    results.database = { ok: false, message: 'DATABASE_URL not set' }
  }

  const cfg = await getSmtpConfig(pool)
  if (!cfg.host || !cfg.user || !cfg.pass) {
    results.smtp = { ok: false, message: 'SMTP not configured — save credentials first' }
  } else {
    try {
      const nodemailer = await import('nodemailer')
      const transporter = nodemailer.default.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.port === 465,
        auth: { user: cfg.user, pass: cfg.pass },
        tls: { rejectUnauthorized: false },
        connectionTimeout: 8000,
      })
      await transporter.verify()
      results.smtp = { ok: true, message: `SMTP connected to ${cfg.host}:${cfg.port} ✓` }
    } catch (e: any) {
      results.smtp = { ok: false, message: `SMTP error: ${e?.message ?? e}` }
    }
  }

  if (pool) {
    const [rows] = await pool.query<any[]>(
      "SELECT `key`, value FROM platform_settings WHERE `key` IN ('telegram_token', 'telegram_channel_id')"
    ).catch(() => [[]] as any)
    const telegramSettings = Object.fromEntries((rows as any[]).map(row => [row.key, String(row.value ?? '')]))
    const token = telegramSettings.telegram_token
    const channelId = telegramSettings.telegram_channel_id
    let botId: number | undefined
    if (token) {
      try {
        const r = await fetch(`https://api.telegram.org/bot${token}/getMe`)
        const d = await r.json() as any
        botId = d.ok ? Number(d.result?.id) : undefined
        results.telegram = d.ok
          ? { ok: true, message: `Bot @${d.result.username} connected ✓` }
          : { ok: false, message: `Telegram: ${d.description}` }
      } catch (e: any) {
        results.telegram = { ok: false, message: `Telegram error: ${e?.message ?? e}` }
      }
    } else {
      results.telegram = { ok: false, message: 'Telegram token not configured' }
    }

    if (!channelId) {
      results.telegramChannel = { ok: false, message: 'Public channel destination not configured' }
    } else if (!token || !botId) {
      results.telegramChannel = { ok: false, message: 'Connect the Telegram bot before testing the channel' }
    } else {
      try {
        const response = await fetch(`https://api.telegram.org/bot${token}/getChatMember`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: channelId, user_id: botId }),
          signal: AbortSignal.timeout(8000),
        })
        const member = await response.json() as any
        const canPost = member.ok &&
          ['administrator', 'creator'].includes(member.result?.status) &&
          member.result?.can_post_messages !== false
        results.telegramChannel = canPost
          ? { ok: true, message: 'Bot can post to the configured channel ✓' }
          : { ok: false, message: member.description || 'Make the bot a channel administrator with posting permission' }
      } catch (e: any) {
        results.telegramChannel = { ok: false, message: `Telegram channel test failed: ${e?.message ?? e}` }
      }
    }
  }

  res.json({ results })
})

router.get('/admin/settings', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.json({}); return }
    const [rows] = await pool.query<any[]>('SELECT `key`, `value` FROM platform_settings').catch(() => [[] as any[]])
    const settings: Record<string, string> = {}
    for (const row of rows) settings[row.key] = row.value
    res.json(settings)
  } catch {
    res.json({})
  }
})

async function upsertSetting(pool: any, key: string, value: string) {
  try {
    await pool.query('INSERT INTO platform_settings (`key`, `value`) VALUES (?,?)', [key, value])
  } catch {
    await pool.query('UPDATE platform_settings SET `value` = ?, updated_at = NOW() WHERE `key` = ?', [value, key])
  }
}

router.get('/public/pricing', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Pricing is temporarily unavailable' }); return }
    res.json({ pricing: await readPlatformPricing(pool) })
  } catch (err: any) {
    console.error('[public/pricing GET]', err?.message ?? err)
    res.status(503).json({ message: 'Pricing is temporarily unavailable' })
  }
})

// ── Site banner (header advert) ─────────────────────────────────────────────
// The public header shows one "banner" row from the existing adverts table.
// Admins upload and switch it from Admin → Banner; nothing is hard-coded.

const BANNER_POSITION = 'banner'
const BANNER_COLUMNS = 'id, title, description, image, link, is_active'

interface BannerInput {
  title: string
  description: string | null
  image: string | null
  link: string | null
  active: boolean
}

function sanitizeBannerTarget(raw: unknown, kind: 'link' | 'image'): { value: string | null; error?: string } {
  if (typeof raw !== 'string' || !raw.trim()) return { value: null }
  const value = raw.trim()
  if (value.startsWith('/')) return { value: value.slice(0, 500) }
  try {
    const parsed = new URL(value)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return { value: parsed.href.slice(0, 500) }
  } catch {
    // Not an absolute URL — rejected below.
  }
  return {
    value: null,
    error: kind === 'link'
      ? 'The banner link must start with http://, https:// or /'
      : 'The banner image must be an uploaded file or start with http:// or https://',
  }
}

function readBannerInput(body: any): { input?: BannerInput; error?: string } {
  const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 200) : ''
  const description = typeof body?.description === 'string' ? body.description.trim().slice(0, 500) : ''
  const image = sanitizeBannerTarget(body?.image, 'image')
  if (image.error) return { error: image.error }
  const link = sanitizeBannerTarget(body?.link, 'link')
  if (link.error) return { error: link.error }
  if (!title && !image.value) return { error: 'Add a headline, an uploaded image, or both' }
  return {
    input: {
      title,
      description: description || null,
      image: image.value,
      link: link.value,
      active: body?.active !== false,
    },
  }
}

function mapBannerRow(row: any) {
  return {
    id: String(row.id),
    title: row.title ?? '',
    description: row.description ?? '',
    image: row.image ?? '',
    link: row.link ?? '',
    active: Number(row.is_active) === 1,
  }
}

function bannerIdParam(req: AuthRequest): number | null {
  const raw = (req as { params?: { id?: unknown } }).params?.id
  return typeof raw === 'string' ? parsePositiveId(raw) : null
}

async function readBannerRow(pool: NonNullable<ReturnType<typeof getPool>>, id: string | number) {
  const [[row]] = await pool.query<any[]>(
    `SELECT ${BANNER_COLUMNS} FROM adverts WHERE id = ? AND position = ?`,
    [id, BANNER_POSITION],
  )
  return row ?? null
}

router.get('/public/site-banner', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  try {
    const pool = getPool()
    if (!pool) { res.json({ banner: null }); return }
    const [rows] = await pool.query<any[]>(
      `SELECT ${BANNER_COLUMNS} FROM adverts
        WHERE position = ? AND is_active = 1
        ORDER BY id DESC
        LIMIT 1`,
      [BANNER_POSITION],
    )
    const row = (rows as any[])[0]
    res.json({ banner: row ? mapBannerRow(row) : null })
  } catch (err: any) {
    console.error('[public/site-banner GET]', err?.message ?? err)
    res.json({ banner: null })
  }
})

router.get('/admin/banners', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    const [rows] = await pool.query<any[]>(
      `SELECT ${BANNER_COLUMNS} FROM adverts WHERE position = ? ORDER BY id DESC`,
      [BANNER_POSITION],
    )
    res.json({ banners: (rows as any[]).map(mapBannerRow) })
  } catch (err: any) {
    console.error('[admin/banners GET]', err?.message ?? err)
    res.status(500).json({ message: 'Could not load banners' })
  }
})

router.post('/admin/banners', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const { input, error } = readBannerInput(req.body)
  if (!input) { res.status(400).json({ message: error }); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    const [result] = await pool.query<any>(
      'INSERT INTO adverts (title, description, image, link, position, is_active) VALUES (?,?,?,?,?,?)',
      [input.title, input.description, input.image, input.link, BANNER_POSITION, input.active ? 1 : 0],
    )
    const insertId = Number((result as any)?.insertId ?? 0)
    if (input.active && insertId) {
      await pool.query('UPDATE adverts SET is_active = 0 WHERE position = ? AND id <> ?', [BANNER_POSITION, insertId])
    }
    const row = await readBannerRow(pool, insertId)
    res.json({ banner: row ? mapBannerRow(row) : null })
  } catch (err: any) {
    console.error('[admin/banners POST]', err?.message ?? err)
    res.status(500).json({ message: 'Could not save the banner' })
  }
})

router.post('/admin/banners/:id/update', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const id = bannerIdParam(req)
  if (!id) { res.status(400).json({ message: 'Invalid banner id' }); return }
  const { input, error } = readBannerInput(req.body)
  if (!input) { res.status(400).json({ message: error }); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    await pool.query(
      'UPDATE adverts SET title = ?, description = ?, image = ?, link = ?, is_active = ? WHERE id = ? AND position = ?',
      [input.title, input.description, input.image, input.link, input.active ? 1 : 0, id, BANNER_POSITION],
    )
    if (input.active) {
      await pool.query('UPDATE adverts SET is_active = 0 WHERE position = ? AND id <> ?', [BANNER_POSITION, id])
    }
    const row = await readBannerRow(pool, id)
    if (!row) { res.status(404).json({ message: 'Banner not found' }); return }
    res.json({ banner: mapBannerRow(row) })
  } catch (err: any) {
    console.error('[admin/banners/:id/update POST]', err?.message ?? err)
    res.status(500).json({ message: 'Could not save the banner' })
  }
})

router.post('/admin/banners/:id/activate', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const id = bannerIdParam(req)
  if (!id) { res.status(400).json({ message: 'Invalid banner id' }); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    const row = await readBannerRow(pool, id)
    if (!row) { res.status(404).json({ message: 'Banner not found' }); return }
    await pool.query('UPDATE adverts SET is_active = 0 WHERE position = ?', [BANNER_POSITION])
    await pool.query('UPDATE adverts SET is_active = 1 WHERE id = ? AND position = ?', [id, BANNER_POSITION])
    res.json({ success: true, banner: mapBannerRow({ ...row, is_active: 1 }) })
  } catch (err: any) {
    console.error('[admin/banners/:id/activate POST]', err?.message ?? err)
    res.status(500).json({ message: 'Could not activate the banner' })
  }
})

router.post('/admin/banners/:id/deactivate', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const id = bannerIdParam(req)
  if (!id) { res.status(400).json({ message: 'Invalid banner id' }); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    await pool.query('UPDATE adverts SET is_active = 0 WHERE id = ? AND position = ?', [id, BANNER_POSITION])
    res.json({ success: true })
  } catch (err: any) {
    console.error('[admin/banners/:id/deactivate POST]', err?.message ?? err)
    res.status(500).json({ message: 'Could not hide the banner' })
  }
})

router.post('/admin/banners/:id/delete', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const id = bannerIdParam(req)
  if (!id) { res.status(400).json({ message: 'Invalid banner id' }); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    await pool.query('DELETE FROM adverts WHERE id = ? AND position = ?', [id, BANNER_POSITION])
    res.json({ success: true })
  } catch (err: any) {
    console.error('[admin/banners/:id/delete POST]', err?.message ?? err)
    res.status(500).json({ message: 'Could not delete the banner' })
  }
})

router.get('/admin/pricing', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
    res.json({ pricing: await readPlatformPricing(pool) })
  } catch (err: any) {
    console.error('[admin/pricing GET]', err?.message ?? err)
    res.status(500).json({ message: 'Could not load pricing settings' })
  }
})

router.put('/admin/pricing', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  if (!isValidPlatformPricing(req.body)) {
    res.status(400).json({ message: 'Enter a whole-number price greater than zero for every item' })
    return
  }

  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }

  try {
    for (const [key, value] of platformPricingSettings(req.body)) {
      await upsertSetting(pool, key, value)
    }
    res.json({ success: true, pricing: await readPlatformPricing(pool) })
  } catch (err: any) {
    console.error('[admin/pricing PUT]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to save pricing settings' })
  }
})

router.post('/admin/settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { key, value } = req.body as { key?: string; value?: string }
    if (!key) { res.status(400).json({ message: 'key is required' }); return }
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    await upsertSetting(pool, key, value ?? '')
    res.json({ success: true, key, value })
  } catch (err: any) {
    console.error('[admin/settings POST]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to save setting — run the migration SQL to create platform_settings table.' })
  }
})

router.post('/admin/settings/bulk', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const settings = req.body as Record<string, string>
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    for (const [key, value] of Object.entries(settings)) {
      if (key) await upsertSetting(pool, key, value ?? '')
    }
    res.json({ success: true, count: Object.keys(settings).length })
  } catch (err: any) {
    console.error('[admin/settings/bulk]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to save settings — run the migration SQL to create platform_settings table.' })
  }
})

router.delete('/admin/cleanup-seed-escorts', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const [[{ cnt }]] = await pool.query<any[]>('SELECT COUNT(*) as cnt FROM escorts WHERE user_id IS NULL')
    if (Number(cnt) === 0) { res.json({ success: true, deleted: 0, message: 'No fake escorts found.' }); return }
    const [fakeRows] = await pool.query<any[]>('SELECT id FROM escorts WHERE user_id IS NULL')
    const fakeIds = fakeRows.map((r: any) => r.id)
    if (fakeIds.length > 0) {
      const ids = fakeIds.join(',')
      await pool.query(`DELETE FROM escort_gallery   WHERE escort_id IN (${ids})`).catch(() => {})
      await pool.query(`DELETE FROM escort_languages WHERE escort_id IN (${ids})`).catch(() => {})
      await pool.query(`DELETE FROM escort_services  WHERE escort_id IN (${ids})`).catch(() => {})
      await pool.query(`DELETE FROM favorites  WHERE escort_id IN (${ids})`).catch(() => {})
      await pool.query(`DELETE FROM followers  WHERE escort_id IN (${ids})`).catch(() => {})
      await pool.query(`DELETE FROM reviews    WHERE escort_id IN (${ids})`).catch(() => {})
      await pool.query(`DELETE FROM bookings   WHERE escort_id IN (${ids})`).catch(() => {})
      await pool.query('SET FOREIGN_KEY_CHECKS=0').catch(() => {})
      await pool.query('DELETE FROM escorts WHERE user_id IS NULL')
      await pool.query('SET FOREIGN_KEY_CHECKS=1').catch(() => {})
    }
    res.json({ success: true, deleted: Number(cnt) })
  } catch (err: any) {
    console.error('[cleanup-seed-escorts]', err)
    res.status(500).json({ message: 'Failed to delete seed escorts', detail: err?.message ?? '' })
  }
})

const handlePermanentAdminUserDelete = async (req: AuthRequest, res: any) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    const userId = parsePositiveId(req.params!.id)
    if (!userId) { res.status(400).json({ message: 'Invalid user ID' }); return }
    if (userId === Number(req.userId)) {
      res.status(400).json({ message: 'You cannot delete your own admin account' }); return
    }

    const columns = await pool.getExistingColumns([...ADMIN_ACCOUNT_CLEANUP_TABLES])
    const result = await pool.transaction(async query => {
      const [userRows] = await query(
        'SELECT id, email, role FROM users WHERE id = ? LIMIT 1',
        [userId],
      )
      const user = (userRows as any[])[0]
      if (!user) return { status: 'not_found' as const }
      if (user.role === 'admin') return { status: 'protected' as const }
      const deleted = await permanentlyDeleteUser(query, user.id, columns)
      return { status: 'deleted' as const, deleted }
    })

    if (result.status === 'not_found') { res.status(404).json({ message: 'User not found' }); return }
    if (result.status === 'protected') {
      res.status(403).json({ message: 'Admin accounts cannot be permanently deleted here' }); return
    }
    res.json({
      success: true,
      deletedUserId: result.deleted?.userId ?? String(userId),
      deletedEscortIds: result.deleted?.escortIds ?? [],
    })
  } catch (err: any) {
    console.error('[admin user permanent delete]', err?.message ?? err)
    res.status(500).json({ message: 'Account deletion failed; no changes were committed' })
  }
}

router.delete('/admin/users/:id/permanent', requireAuth, requireAdmin, handlePermanentAdminUserDelete)
// Use POST for production hosting that rejects DELETE requests at Apache.
router.post('/admin/users/:id/permanent/delete', requireAuth, requireAdmin, handlePermanentAdminUserDelete)

const handleAdminUserDeactivate = async (req: AuthRequest, res: any) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    await pool.query('UPDATE users SET is_active = 0 WHERE id = ?', [req.params!.id])
    res.json({ success: true })
  } catch {
    res.status(500).json({ message: 'Failed to deactivate user' })
  }
}

router.delete('/admin/users/:id', requireAuth, requireAdmin, handleAdminUserDeactivate)
router.post('/admin/users/:id/deactivate', requireAuth, requireAdmin, handleAdminUserDeactivate)

router.post('/admin/users/:id/activate', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }
    await pool.query('UPDATE users SET is_active = 1 WHERE id = ?', [req.params!.id])
    res.json({ success: true })
  } catch {
    res.status(500).json({ message: 'Failed to activate user' })
  }
})

router.post('/admin/seed-escorts', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    const [[{ cnt }]] = await pool.query<any[]>('SELECT COUNT(*) as cnt FROM escorts WHERE user_id IS NULL')
    if (Number(cnt) >= 5) {
      res.json({ success: true, seeded: 0, message: `Already have ${cnt} seed escorts — skipping.` })
      return
    }
    const escorts = [
      [1,'Amara K.',24,'Nairobi','Nairobi CBD',-1.2921,36.8219,'elite',4.9,156,'Elite escort based in Nairobi CBD. Sophisticated, discreet, and well-travelled.','5\'6"','Slim/Athletic','Kenyan','Black',8000,50000,3000,'254712345001','amarak_wet3camp',1,1,1],
      [2,'Zara M.',26,'Nairobi','Westlands',-1.2679,36.8082,'vip',4.8,142,'VIP escort in Westlands. Fluent in 3 languages, world-traveller.','5\'7"','Athletic','Kenyan','Natural',6500,40000,2500,'254712345002','zaram_wet3camp',1,1,1],
      [3,'Luna K.',23,'Nairobi','Karen',-1.3176,36.7063,'vip',4.7,128,'Karen-based VIP escort. Known for my intelligence, elegance and impeccable style.','5\'5"','Slim','Kenyan','Dark Brown',5000,35000,2000,'254712345003','lunak_wet3camp',0,1,1],
      [4,'Sophia N.',27,'Nairobi','Kilimani',-1.2903,36.7855,'premium',4.6,115,'Premium Kilimani escort with a warm personality and stunning looks.','5\'4"','Curvy','Kenyan','Black',4000,25000,1500,'254712345004','sophian_wet3camp',1,1,1],
      [5,'Priya S.',25,'Nairobi','Lavington',-1.282,36.7726,'premium',4.8,189,'Half-Kenyan, half-Indian beauty residing in Lavington. Exotic, educated.','5\'5"','Slim/Toned','Mixed','Black',5500,38000,2200,'254712345005','priyas_wet3camp',1,1,1],
      [6,'Fatuma H.',22,'Nairobi','Parklands',-1.2575,36.8205,'elite',4.9,203,'Top-rated elite escort in Parklands. Coastal beauty.','5\'6"','Slim','Swahili','Black',9000,55000,3500,'254712345006','fatumah_wet3camp',1,1,1],
      [7,'Grace W.',28,'Nairobi','Upperhill',-1.3,36.8192,'premium',4.5,97,'Professional escort based in Upperhill, Nairobi\'s business district.','5\'7"','Athletic','Kenyan','Black',4500,28000,1800,'254712345007','gracew_wet3camp',1,1,1],
      [8,'Naomi J.',24,'Nairobi','Gigiri',-1.228,36.8032,'vip',4.7,134,'Upscale escort in Gigiri. Multilingual, sophisticated.','5\'8"','Slim/Tall','Kenyan','Natural',7000,45000,3000,'254712345008','naomij_wet3camp',0,1,1],
      [9,'Aisha O.',21,'Nairobi','South B',-1.3171,36.8396,'standard',4.4,62,'Young, vibrant and fun-loving escort in South B.','5\'4"','Petite/Curvy','Kenyan','Black',2500,15000,1000,'254712345009','aishao_wet3camp',1,1,1],
      [10,'Cynthia M.',29,'Nairobi','Runda',-1.2102,36.8104,'elite',4.9,178,'Nairobi\'s finest escort — Runda based, world-class service.','5\'9"','Slim/Tall','Kenyan','Relaxed/Dark',12000,75000,4500,'254712345010','cyntham_wet3camp',1,1,1],
      [11,'Brenda A.',23,'Nairobi','Langata',-1.338,36.7518,'premium',4.6,88,'Langata beauty with a playful spirit. Always punctual and perfectly presented.','5\'5"','Curvy','Kenyan','Black',3500,22000,1500,'254712345011','brendaa_wet3camp',1,0,1],
      [12,'Diana V.',26,'Nairobi','Eastleigh',-1.2726,36.8478,'standard',4.3,54,'Vibrant Eastleigh escort. Somali heritage with a warm personality.','5\'6"','Slim','Somali-Kenyan','Black',2000,12000,800,'254712345012','dianav_wet3camp',1,1,1],
      [13,'Sharon K.',25,'Nairobi','Embakasi',-1.3211,36.9009,'standard',4.2,47,'Embakasi based escort offering great value and genuine connections.','5\'3"','Average','Kenyan','Black',1800,10000,700,'254712345013','sharonk_wet3camp',0,0,1],
      [14,'Kezia N.',22,'Nairobi','Ngong Road',-1.3028,36.7677,'premium',4.7,103,'Slim and elegant escort along Ngong Road. University-educated.','5\'6"','Slim/Toned','Kenyan','Black',3800,24000,1600,'254712345014','kezian_wet3camp',1,1,1],
      [15,'Mercy T.',27,'Nairobi','Thika Road',-1.2253,36.8944,'vip',4.6,121,'Thika Road VIP escort with a bubbly personality and killer looks.','5\'5"','Curvy','Kenyan','Black',5000,30000,2000,'254712345015','mercyt_wet3camp',1,1,1],
      [16,'Wanjiku G.',30,'Mombasa','Nyali',-4.0165,39.7057,'elite',4.9,231,'The queen of the Kenyan coast — Nyali\'s finest. Bilingual, stunning.','5\'8"','Slim/Curvy','Kenyan','Black',10000,60000,4000,'254712345016','wanjikug_wet3camp',1,1,1],
      [17,'Akinyi B.',23,'Mombasa','Bamburi',-3.9835,39.7287,'premium',4.5,76,'Beach babe from Bamburi, Mombasa. Sun-kissed, carefree.','5\'5"','Athletic','Luo-Kenyan','Natural',4000,25000,1500,'254712345017','akinyib_wet3camp',1,1,1],
      [18,'Amina S.',25,'Mombasa','Mombasa CBD',-4.0435,39.6682,'vip',4.7,145,'Mombasa CBD beauty with coastal charm.','5\'6"','Slim','Swahili','Black',5500,35000,2200,'254712345018','aminas_wet3camp',0,1,1],
      [19,'Stella R.',24,'Mombasa','Diani',-4.2792,39.5915,'vip',4.8,163,'Diani beach escort — your ultimate coastal fantasy.','5\'7"','Toned','Kenyan','Dark Brown',6000,40000,2500,'254712345019','stellar_wet3camp',1,1,1],
      [20,'Janet L.',29,'Mombasa','Mtwapa',-3.9405,39.7345,'premium',4.4,83,'Mtwapa escort offering premium coastal experiences.','5\'4"','Curvy','Kenyan','Black',3500,22000,1400,'254712345020','janetl_wet3camp',1,0,1],
    ]

    let inserted = 0
    for (const e of escorts) {
      await pool.query(
        `INSERT INTO escorts (id,name,age,city,area,lat,lng,tier,rating,reviews_count,bio,height,body_type,ethnicity,hair_color,price_hourly,price_overnight,price_video,whatsapp,telegram,available,verified,is_active,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'2026-05-25 14:14:35','2026-05-25 14:14:35')`,
        e
      ).catch(() => {})
      inserted++
    }
    res.json({ success: true, seeded: inserted })
  } catch (err: any) {
    res.status(500).json({ message: 'Failed to seed escorts', detail: err?.message ?? '' })
  }
})


// ─── Moderators ───────────────────────────────────────────────────────────────

router.get('/admin/moderators', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    const [rows] = await pool.query<any[]>(
      `SELECT id, display_name AS name, email, role, is_active, created_at FROM users WHERE role IN ('admin','moderator') ORDER BY role DESC, created_at ASC`
    )
    res.json(rows)
  } catch (err: any) {
    res.status(500).json({ message: 'Failed to load moderators', detail: err?.message })
  }
})

router.post('/admin/moderators', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  const { name, email, role = 'moderator', password } = req.body ?? {}
  if (!name || !email || !password) { res.status(400).json({ message: 'name, email and password are required' }); return }
  try {
    const { hashPassword } = await import('../lib/crypto.js')
    const hash = await hashPassword(password)
    const id = require('crypto').randomUUID()
    await pool.query(
      `INSERT INTO users (id, display_name, username, email, password_hash, role, is_active, email_verified, created_at, updated_at) VALUES (?,?,?,?,?,?,1,1,NOW(),NOW())`,
      [id, name, email.split('@')[0], email, hash, role]
    )
    res.json({ success: true, id })
  } catch (err: any) {
    if (err?.message?.includes('Duplicate') || err?.code === '23505') {
      res.status(409).json({ message: 'A user with this email already exists' }); return
    }
    res.status(500).json({ message: 'Failed to create moderator', detail: err?.message })
  }
})

router.patch('/admin/users/:id/toggle-active', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    await pool.query('UPDATE users SET is_active = 1 - is_active WHERE id = ?', [req.params!.id])
    res.json({ success: true })
  } catch (err: any) {
    res.status(500).json({ message: 'Failed to toggle user', detail: err?.message })
  }
})

router.get('/admin/revenue', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }

    // Daily revenue last 30 days
    const [dailyRows] = await pool.query<any[]>(
      `SELECT DATE(created_at) AS day, SUM(amount) AS revenue, COUNT(*) AS txns
       FROM subscriptions
       WHERE status = 'paid' AND created_at >= NOW() - INTERVAL '30 days'
       GROUP BY DATE(created_at)
       ORDER BY day ASC`
    ).catch(() => [[]])

    // Top 8 escorts by payment revenue
    const [topEscortsRows] = await pool.query<any[]>(
      `SELECT e.id, e.name, e.city, e.tier, SUM(s.amount) AS total, COUNT(*) AS txns
       FROM subscriptions s
       JOIN escorts e ON e.id = s.escort_id
       WHERE s.status = 'paid'
       GROUP BY e.id, e.name, e.city, e.tier
       ORDER BY total DESC
       LIMIT 8`
    ).catch(() => [[]])

    // Revenue by city
    const [byCityRows] = await pool.query<any[]>(
      `SELECT e.city, SUM(s.amount) AS total, COUNT(*) AS txns
       FROM subscriptions s
       JOIN escorts e ON e.id = s.escort_id
       WHERE s.status = 'paid'
       GROUP BY e.city
       ORDER BY total DESC`
    ).catch(() => [[]])

    // Summary totals
    const [summaryRows] = await pool.query<any[]>(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'paid'    THEN amount ELSE 0 END), 0) AS total_revenue,
         COALESCE(COUNT(CASE WHEN status = 'paid'    THEN 1 END), 0)           AS paid_count,
         COALESCE(COUNT(CASE WHEN status = 'pending' THEN 1 END), 0)           AS pending_count,
         COALESCE(COUNT(*), 0)                                                  AS all_count
       FROM subscriptions`
    ).catch(() => [[{ total_revenue: 0, paid_count: 0, pending_count: 0, all_count: 0 }]])

    const summary = (summaryRows as any[])[0] ?? { total_revenue: 0, paid_count: 0, pending_count: 0, all_count: 0 }

    res.json({
      summary: {
        totalRevenue:    Number(summary.total_revenue ?? 0),
        paidCount:       Number(summary.paid_count    ?? 0),
        pendingCount:    Number(summary.pending_count ?? 0),
        allCount:        Number(summary.all_count     ?? 0),
      },
      daily:      (dailyRows as any[]).map(r => ({ day: r.day, revenue: Number(r.revenue), txns: Number(r.txns) })),
      topEscorts: (topEscortsRows as any[]).map(r => ({ id: String(r.id), name: r.name, city: r.city, tier: r.tier, total: Number(r.total), txns: Number(r.txns) })),
      byCity:     (byCityRows as any[]).map(r => ({ city: r.city, total: Number(r.total), txns: Number(r.txns) })),
    })
  } catch (err: any) {
    console.error('[admin/revenue]', err?.message ?? err)
    res.status(500).json({ message: 'Failed to fetch revenue data' })
  }
})

router.get('/admin/health', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  const pool = getPool()
  const status: Record<string, { ok: boolean; detail: string }> = {}

  // Database
  if (pool) {
    try {
      await pool.query('SELECT 1')
      status.database = { ok: true, detail: 'Connected ✓' }

      // Check key tables
      const tables = ['users', 'escorts', 'platform_settings', 'rooms', 'bookings']
      const missing: string[] = []
      for (const t of tables) {
        try {
          await pool.query(`SELECT 1 FROM ${t} LIMIT 1`)
        } catch {
          missing.push(t)
        }
      }
      if (missing.length > 0) {
        status.tables = { ok: false, detail: `Missing tables: ${missing.join(', ')}` }
      } else {
        status.tables = { ok: true, detail: 'All required tables exist ✓' }
      }

      // Row counts
      const [[{ users }]]    = await pool.query<any[]>('SELECT COUNT(*) as users FROM users').catch(() => [[{ users: '?' }]])
      const [[{ escorts }]]  = await pool.query<any[]>('SELECT COUNT(*) as escorts FROM escorts').catch(() => [[{ escorts: '?' }]])
      const [[{ settings }]] = await pool.query<any[]>('SELECT COUNT(*) as settings FROM platform_settings').catch(() => [[{ settings: '?' }]])
      status.counts = { ok: true, detail: `users=${users} escorts=${escorts} settings=${settings}` }
    } catch (e: any) {
      status.database = { ok: false, detail: e?.message ?? String(e) }
    }
  } else {
    status.database = { ok: false, detail: 'DATABASE_URL not set — no pool' }
  }

  // Env vars (safe keys only)
  const envKeys = ['DATABASE_URL', 'DB_HOST', 'DB_USER', 'DB_NAME', 'NODE_ENV', 'PORT', 'JWT_SECRET', 'SMTP_HOST']
  const envStatus: Record<string, string> = {}
  for (const k of envKeys) {
    const v = process.env[k]
    if (!v) { envStatus[k] = 'NOT SET' }
    else if (k === 'DATABASE_URL') { envStatus[k] = v.replace(/:([^@]+)@/, ':***@') }
    else if (k === 'JWT_SECRET') { envStatus[k] = v.slice(0, 6) + '...' }
    else { envStatus[k] = v }
  }
  status.env = { ok: !envStatus['DATABASE_URL']?.includes('NOT SET'), detail: JSON.stringify(envStatus) }

  const allOk = Object.values(status).every(s => s.ok)
  res.status(allOk ? 200 : 207).json({ ok: allOk, status, ts: new Date().toISOString() })
})

// ── GET /admin/reports ────────────────────────────────────────────────────────
router.get('/admin/reports', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'No DB' }); return }
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS profile_reports (
      id INT AUTO_INCREMENT PRIMARY KEY,
      escort_id INT NOT NULL,
      reporter_id INT NULL,
      reason VARCHAR(100) NOT NULL,
      details TEXT,
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_pr_escort (escort_id),
      INDEX idx_pr_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).catch(() => {})
    const [rows] = await pool.query<any[]>(`
      SELECT r.*, e.name AS escort_name, e.city AS escort_city,
             u.display_name AS reporter_name, u.email AS reporter_email
      FROM profile_reports r
      LEFT JOIN escorts e ON e.id = r.escort_id
      LEFT JOIN users u ON u.id = r.reporter_id
      ORDER BY r.created_at DESC
      LIMIT 200
    `)
    res.json(Array.isArray(rows) ? rows : [])
  } catch (err: any) {
    console.error('[admin/reports]', err?.message)
    res.json([])
  }
})

// ── PATCH /admin/reports/:id ──────────────────────────────────────────────────
router.patch('/admin/reports/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'No DB' }); return }
  const { status } = req.body as { status: string }
  if (!['reviewed', 'dismissed', 'actioned'].includes(status)) {
    res.status(400).json({ message: 'Invalid status' }); return
  }
  try {
    await pool.query('UPDATE profile_reports SET status = ? WHERE id = ?', [status, req.params.id])
    res.json({ ok: true })
  } catch (err: any) {
    res.status(500).json({ message: err?.message })
  }
})

router.get('/admin/feed-post-reports', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'No DB' }); return }
  try {
    const [rows] = await pool.query<any[]>(`
      SELECT r.id, r.post_id, r.reporter_id, r.reason, r.details, r.status, r.created_at,
             p.body AS post_body, p.media_json, p.is_active AS post_is_active,
             e.id AS escort_id, e.name AS escort_name, e.city AS escort_city,
             u.display_name AS reporter_name, u.email AS reporter_email
      FROM feed_post_reports r
      JOIN feed_posts p ON p.id = r.post_id
      LEFT JOIN escorts e ON e.id = p.escort_id
      LEFT JOIN users u ON u.id = r.reporter_id
      ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC
      LIMIT 200
    `)
    res.json(rows)
  } catch (err: any) {
    console.error('[admin/feed-post-reports]', err?.message)
    res.status(500).json({ message: 'Could not load feed post reports' })
  }
})

router.post('/admin/feed-post-reports/:id/action', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const reportId = parsePositiveId(req.params.id)
  const { status } = req.body as { status?: string }
  if (!reportId) { res.status(400).json({ message: 'Invalid report ID' }); return }
  if (!['pending', 'reviewed', 'dismissed', 'actioned'].includes(status ?? '')) {
    res.status(400).json({ message: 'Invalid report status' }); return
  }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'No DB' }); return }
  try {
    const [[report]] = await pool.query<any[]>('SELECT post_id FROM feed_post_reports WHERE id = ? LIMIT 1', [reportId])
    if (!report) { res.status(404).json({ message: 'Report not found' }); return }
    await pool.query('UPDATE feed_post_reports SET status = ? WHERE id = ?', [status, reportId])
    if (status === 'actioned') {
      await pool.query('UPDATE feed_posts SET is_active = 0 WHERE id = ?', [report.post_id])
    }
    res.json({ success: true })
  } catch (err: any) {
    console.error('[admin/feed-post-reports/action]', err?.message)
    res.status(500).json({ message: 'Could not update report' })
  }
})

export default router
