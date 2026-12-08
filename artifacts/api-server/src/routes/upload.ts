import { Router } from 'express'
import { requireAuth, type AuthRequest } from '../middlewares/requireAuth.js'
import { writeFile, mkdir, unlink, readdir, readFile, rm, rename, stat } from 'fs/promises'
import { existsSync } from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { getPool } from '../lib/db.js'
import { getEscortGalleryRows, isMissingGallerySortOrderColumn } from '../lib/escort-gallery.js'

const router = Router()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads')

// Claim verification videos are private: they live beside the public uploads
// directory, never inside it, and are only ever served to admins.
export const CLAIM_VIDEO_DIR = process.env.CLAIM_VIDEO_DIR || path.join(UPLOADS_DIR, '..', 'claim-verification-videos')
export const CLAIM_VIDEO_PENDING_DIR = path.join(CLAIM_VIDEO_DIR, 'pending')

// Slices land in a per-user scratch directory until the last one arrives.
const CHUNK_ROOT = path.join(os.tmpdir(), 'wet3camp-upload-chunks')
const MAX_CHUNK_CHARS = 96_000
const CHUNK_STALE_MS = 12 * 60 * 60 * 1000

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/mov': 'mov',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'application/pdf': 'pdf',
}

function uploadExtension(mime: string, filename?: string): string | null {
  if (EXT_BY_MIME[mime]) return EXT_BY_MIME[mime]
  const fromName = (filename ?? '').split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? ''
  return fromName && fromName.length <= 5 ? fromName : null
}

function uploadMaxBytes(mime: string, type: string): number {
  if (mime.startsWith('video/')) return (type === 'feed' ? 30 : 80) * 1024 * 1024
  if (mime.startsWith('audio/')) return 20 * 1024 * 1024
  if (mime === 'application/pdf') return 20 * 1024 * 1024
  return 12 * 1024 * 1024
}

async function cleanupStaleChunks() {
  try {
    const entries = await readdir(CHUNK_ROOT, { withFileTypes: true })
    const now = Date.now()
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const full = path.join(CHUNK_ROOT, entry.name)
      const info = await stat(full).catch(() => null)
      if (info && now - info.mtimeMs > CHUNK_STALE_MS) {
        await rm(full, { recursive: true, force: true }).catch(() => {})
      }
    }
  } catch {
    // A missing scratch directory simply means nothing to clean up.
  }
}

async function uploadTypeAllowed(type: string, req: AuthRequest, res: any): Promise<boolean> {
  if ((type === 'blog' || type === 'banner') && req.userRole !== 'admin') {
    res.status(403).json({ message: 'Admin access required' }); return false
  }
  if (type === 'feed') {
    if (req.userRole !== 'escort' || req.userId == null) {
      res.status(403).json({ message: 'An active escort account is required to upload feed media' }); return false
    }
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return false }
    const [[escort]] = await pool.query<any[]>(
      'SELECT id FROM escorts WHERE user_id = ? AND is_active = 1 ORDER BY id DESC LIMIT 1',
      [req.userId],
    )
    if (!escort) { res.status(403).json({ message: 'An active, claimed escort profile is required to upload feed media' }); return false }
  }
  return true
}

async function ensureUploadsDir() {
  if (!existsSync(UPLOADS_DIR)) {
    await mkdir(UPLOADS_DIR, { recursive: true })
  }
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').toLowerCase().slice(0, 80)
}

async function persistUpload(
  buffer: Buffer,
  filename: string | undefined,
  type: string,
  userId: string | number,
  ext: string,
) {
  await ensureUploadsDir()

  const safeName = filename ? sanitizeFilename(filename.replace(/\.[^.]+$/, '')) : 'photo'
  const uniqueName = `${Date.now()}_${userId}_${safeName}.${ext}`
  const filePath = path.join(UPLOADS_DIR, uniqueName)

  await writeFile(filePath, buffer)

  const url = `/api/uploads/${uniqueName}`

  if (type === 'avatar') {
    const pool = getPool()
    if (pool) {
      await pool.query('UPDATE users SET avatar = ? WHERE id = ?', [url, userId]).catch(() => {})
      await pool.query('UPDATE escorts SET image = ? WHERE user_id = ?', [url, userId]).catch(() => {})
    }
  }

  if (type === 'gallery') {
    try {
      const pool = getPool()
      if (!pool) throw new Error('Database not configured')

      const [[escort]] = await pool.query<any[]>('SELECT id FROM escorts WHERE user_id = ? LIMIT 1', [userId])
      if (!escort) throw new Error('Escort profile not found')

      try {
        const [[sortRow]] = await pool.query<any[]>(
          'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_sort_order FROM escort_gallery WHERE escort_id = ?',
          [escort.id],
        )
        await pool.query(
          'INSERT INTO escort_gallery (escort_id, image_url, sort_order) VALUES (?, ?, ?)',
          [escort.id, url, Number(sortRow?.next_sort_order ?? 1)],
        )
      } catch (error) {
        if (!isMissingGallerySortOrderColumn(error)) throw error
        await pool.query(
          'INSERT INTO escort_gallery (escort_id, image_url) VALUES (?, ?)',
          [escort.id, url],
        )
      }
    } catch (error) {
      await unlink(filePath).catch(() => {})
      throw error
    }
  }

  return url
}

async function getEscortGallery(pool: ReturnType<typeof getPool>, escortId: string | number) {
  if (!pool) return []
  return getEscortGalleryRows(pool, escortId)
}

// POST /api/upload
// Body: { data: "data:image/jpeg;base64,...", filename?: "photo.jpg", type?: "avatar"|"gallery"|"blog" }
// type "blog" additionally accepts video (mp4/webm/mov/quicktime) and is admin-only.
router.post('/upload', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : null
    const body = rawBody ? {} : req.body as { data?: string; filename?: string; type?: string }
    const type = rawBody
      ? (typeof req.query.type === 'string' ? req.query.type : 'avatar')
      : (body.type || 'avatar')
    const filename = rawBody
      ? (typeof req.query.filename === 'string' ? req.query.filename : undefined)
      : body.filename

    if (!rawBody && !body.data) {
      res.status(400).json({ message: 'No image data provided' }); return
    }

    if (!(await uploadTypeAllowed(type, req, res))) return

    let ext: string
    let buffer: Buffer
    let isVideo = false

    if (rawBody) {
      const mime = String(req.headers['content-type'] ?? '').split(';', 1)[0].toLowerCase()
      const extByMime: Record<string, string> = {
        'image/jpeg': 'jpeg',
        'image/jpg': 'jpeg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
      }
      ext = extByMime[mime] ?? ''
      if (!ext) {
        res.status(400).json({ message: 'Invalid image format.' }); return
      }
      buffer = rawBody
    } else {
      const data = body.data!
      const imgMatches = data.match(/^data:image\/(jpeg|jpg|png|webp|gif);base64,(.+)$/)
      const vidMatches = type === 'blog' || type === 'feed'
        ? data.match(/^data:video\/(mp4|webm|quicktime|mov);base64,(.+)$/)
        : null

      if (!imgMatches && !vidMatches) {
        res.status(400).json({ message: 'Invalid file format. Send a base64 data URL (image, or video for blog uploads).' }); return
      }

      isVideo = !!vidMatches
      const matches = (imgMatches ?? vidMatches)!
      const rawExt = matches[1]
      ext = rawExt === 'jpg' ? 'jpeg' : rawExt === 'quicktime' ? 'mov' : rawExt
      buffer = Buffer.from(matches[2], 'base64')
    }

    const maxSize = isVideo
      ? (type === 'feed' ? 30 : 80) * 1024 * 1024
      : 8 * 1024 * 1024
    if (buffer.length > maxSize) {
      res.status(413).json({ message: `File too large. Maximum size is ${isVideo ? '80MB' : '8MB'}.` }); return
    }

    if (req.userId == null) {
      res.status(401).json({ message: 'Authentication required' }); return
    }

    const uploadFilename = type === 'feed' ? `feed_${filename || 'media'}` : filename
    const url = await persistUpload(buffer, uploadFilename, type, req.userId, ext)

    res.json({ success: true, url })
  } catch (err: any) {
    console.error('[upload]', err)
    res.status(500).json({ message: 'Upload failed', detail: err?.message ?? '' })
  }
})

// POST /api/upload/chunk
// Body: { uploadId, index, total, data, filename?, mimeType, type }
// Small JSON slices that are assembled into one file. The browser sends them in
// order; the last one returns the finished upload. Images are normally sent in a
// single request — this path exists for anything the host's 128 KB ceiling would
// reject, such as photos at full size, feed videos, voice notes and documents.
router.post('/upload/chunk', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>
    const uploadId = typeof body.uploadId === 'string' ? body.uploadId : ''
    const index = Number(body.index)
    const total = Number(body.total)
    const data = typeof body.data === 'string' ? body.data : ''
    const type = typeof body.type === 'string' && body.type ? body.type : 'avatar'
    const mime = String(body.mimeType ?? '').toLowerCase().split(';')[0]
    const filename = typeof body.filename === 'string' ? body.filename : undefined

    if (!/^[A-Za-z0-9_-]{8,64}$/.test(uploadId)) {
      res.status(400).json({ message: 'Invalid upload reference.' }); return
    }
    if (!Number.isInteger(index) || !Number.isInteger(total) || index < 0 || index >= total || total < 1 || total > 4000) {
      res.status(400).json({ message: 'Invalid upload slice.' }); return
    }
    if (!data) { res.status(400).json({ message: 'Empty upload slice.' }); return }
    if (data.length > MAX_CHUNK_CHARS) { res.status(413).json({ message: 'Upload slice too large.' }); return }
    if (req.userId == null) { res.status(401).json({ message: 'Authentication required' }); return }
    if (!(await uploadTypeAllowed(type, req, res))) return

    const ext = uploadExtension(mime, filename)
    if (!ext) { res.status(400).json({ message: 'Unsupported file type.' }); return }
    if (type === 'claim-video' && !mime.startsWith('video/')) {
      res.status(400).json({ message: 'Upload a WebM, MP4, or QuickTime video.' }); return
    }

    if (index === 0) void cleanupStaleChunks()

    const dir = path.join(CHUNK_ROOT, String(req.userId), uploadId)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, `${index}.part`), Buffer.from(data, 'base64'))

    const received = (await readdir(dir)).filter(name => name.endsWith('.part')).length
    if (received < total) { res.json({ success: true, received, total }); return }

    const parts: Buffer[] = []
    for (let i = 0; i < total; i += 1) {
      parts.push(await readFile(path.join(dir, `${i}.part`)))
    }
    const assembled = Buffer.concat(parts)
    await rm(dir, { recursive: true, force: true })

    const maxBytes = uploadMaxBytes(mime, type)
    if (!assembled.length || assembled.length > maxBytes) {
      res.status(413).json({
        message: `File too large. Maximum size is ${Math.round(maxBytes / (1024 * 1024))}MB.`,
      }); return
    }

    if (type === 'claim-video') {
      const destination = path.join(CLAIM_VIDEO_PENDING_DIR, `${uploadId}.${ext}`)
      await mkdir(CLAIM_VIDEO_PENDING_DIR, { recursive: true })
      await writeFile(destination, assembled)
      res.json({ success: true, token: uploadId, ext }); return
    }

    const url = await persistUpload(assembled, filename, type, req.userId, ext)
    res.json({ success: true, url })
  } catch (err: any) {
    console.error('[upload/chunk]', err)
    res.status(500).json({ message: 'Upload failed', detail: err?.message ?? '' })
  }
})

// PATCH /api/upload — set one of the escort's gallery images as the cover photo
router.patch('/upload', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { url } = req.body as { url?: string }
    if (!url) { res.status(400).json({ message: 'url is required' }); return }
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }

    const [[escort]] = await pool.query<any[]>(
      'SELECT id, image FROM escorts WHERE user_id = ? LIMIT 1',
      [req.userId]
    )
    if (!escort) { res.status(404).json({ message: 'Escort profile not found' }); return }

    const [[photo]] = await pool.query<any[]>(
      'SELECT id, image_url FROM escort_gallery WHERE escort_id = ? AND image_url = ? LIMIT 1',
      [escort.id, url]
    )
    if (!photo) { res.status(404).json({ message: 'Gallery photo not found' }); return }

    const gallery = await getEscortGallery(pool, escort.id)
    for (const [sortOrder, galleryPhoto] of gallery.entries()) {
      await pool.query(
        'UPDATE escort_gallery SET sort_order = ? WHERE id = ? AND escort_id = ?',
        [galleryPhoto.id === photo.id ? 0 : sortOrder + 1, galleryPhoto.id, escort.id]
      )
    }
    await pool.query('UPDATE escorts SET image = ? WHERE id = ?', [photo.image_url, escort.id])
    await pool.query(
      'UPDATE users SET avatar = ? WHERE id = ? AND avatar = ?',
      [photo.image_url, req.userId, escort.image]
    ).catch(() => {})

    const reorderedGallery = await getEscortGallery(pool, escort.id)
    res.json({
      success: true,
      image: photo.image_url,
      gallery: reorderedGallery.map((galleryPhoto: any) => galleryPhoto.image_url),
    })
  } catch (err: any) {
    console.error('[PATCH /upload]', err)
    res.status(500).json({ message: 'Failed to set profile photo', detail: err?.message ?? '' })
  }
})

// DELETE /api/upload — remove a gallery image
router.delete('/upload', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { url } = req.body as { url?: string }
    if (!url) { res.status(400).json({ message: 'url is required' }); return }
    const pool = getPool()
    if (pool) {
      const [[escort]] = await pool.query<any[]>(
        'SELECT id, image FROM escorts WHERE user_id = ? LIMIT 1',
        [req.userId]
      )
      if (escort) {
        await pool.query('DELETE FROM escort_gallery WHERE escort_id = ? AND image_url = ?', [escort.id, url])
        if (escort.image === url) {
          const gallery = await getEscortGallery(pool, escort.id)
          const nextImage = gallery[0]?.image_url ?? null
          await pool.query('UPDATE escorts SET image = ? WHERE id = ?', [nextImage, escort.id])
          await pool.query(
            'UPDATE users SET avatar = ? WHERE id = ? AND avatar = ?',
            [nextImage, req.userId, url]
          ).catch(() => {})
          res.json({
            success: true,
            image: nextImage,
            gallery: gallery.map((galleryPhoto: any) => galleryPhoto.image_url),
          })
        } else {
          const gallery = await getEscortGallery(pool, escort.id)
          res.json({
            success: true,
            image: escort.image,
            gallery: gallery.map((galleryPhoto: any) => galleryPhoto.image_url),
          })
        }
      } else {
        res.json({ success: true, image: null, gallery: [] })
      }
    } else {
      res.json({ success: true, image: null, gallery: [] })
    }
    const filename = url.split('/').pop() ?? ''
    const filePath = path.join(UPLOADS_DIR, filename)
    if (existsSync(filePath)) {
      const { unlink } = await import('fs/promises')
      await unlink(filePath).catch(() => {})
    }
    // The response is sent above once the gallery has been reconciled.
  } catch (err: any) {
    res.status(500).json({ message: 'Delete failed', detail: err?.message ?? '' })
  }
})

export default router
