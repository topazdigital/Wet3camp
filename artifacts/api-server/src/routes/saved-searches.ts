import { Router } from 'express'
import { getPool } from '../lib/db.js'
import { requireAuth, type AuthRequest } from '../middlewares/requireAuth.js'

const router = Router()
const MAX_SAVED_SEARCHES = 20

function normalizeSearchField(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().slice(0, maxLength)
  return normalized || null
}

function mapSavedSearch(row: any) {
  return {
    ...row,
    id: String(row.id),
    available_only: Boolean(Number(row.available_only)),
    is_active: Boolean(Number(row.is_active)),
  }
}

router.get('/saved-searches', requireAuth, async (req: AuthRequest, res) => {
  if (req.userRole !== 'user') { res.status(403).json({ message: 'Saved searches are available to client accounts.' }); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    const [rows] = await pool.query<any[]>(
      'SELECT id, name, search_term, city, area, tier, service, available_only, is_active, created_at, updated_at FROM saved_searches WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
      [req.userId, MAX_SAVED_SEARCHES],
    )
    res.json((rows as any[]).map(mapSavedSearch))
  } catch {
    res.status(500).json({ message: 'Could not load saved searches.' })
  }
})

router.post('/saved-searches', requireAuth, async (req: AuthRequest, res) => {
  if (req.userRole !== 'user') { res.status(403).json({ message: 'Saved searches are available to client accounts.' }); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }

  const body = (req.body ?? {}) as Record<string, unknown>
  const name = normalizeSearchField(body.name, 100)
  if (!name) { res.status(400).json({ message: 'Give this saved search a name.' }); return }
  const tier = normalizeSearchField(body.tier, 30)
  const allowedTiers = new Set(['elite', 'vip', 'premium', 'standard', 'free'])
  if (tier && !allowedTiers.has(tier.toLowerCase())) { res.status(400).json({ message: 'Choose a valid profile tier.' }); return }

  try {
    const created = await pool.transaction(async query => {
      // Serialize saves per account so the limit and the follow-up read are reliable
      // on both MySQL (production) and the PostgreSQL development fallback.
      await query('SELECT id FROM users WHERE id = ? FOR UPDATE', [req.userId])
      const [[countRow]] = await query('SELECT COUNT(*) AS count FROM saved_searches WHERE user_id = ?', [req.userId])
      if (Number(countRow?.count ?? 0) >= MAX_SAVED_SEARCHES) return { limitReached: true, row: null }

      await query(
        `INSERT INTO saved_searches (user_id, name, search_term, city, area, tier, service, available_only, is_active)
         VALUES (?,?,?,?,?,?,?,?,1)`,
        [
          req.userId,
          name,
          normalizeSearchField(body.search_term, 160),
          normalizeSearchField(body.city, 100),
          normalizeSearchField(body.area, 100),
          tier?.toLowerCase() ?? null,
          normalizeSearchField(body.service, 100),
          body.available_only === true || body.available_only === 1 ? 1 : 0,
        ],
      )
      const [[row]] = await query(
        'SELECT id, name, search_term, city, area, tier, service, available_only, is_active, created_at, updated_at FROM saved_searches WHERE user_id = ? ORDER BY id DESC LIMIT 1',
        [req.userId],
      )
      return { limitReached: false, row }
    })
    if (created.limitReached) {
      res.status(409).json({ message: `You can save up to ${MAX_SAVED_SEARCHES} searches.` })
      return
    }
    if (!created.row) { res.status(500).json({ message: 'Could not confirm the saved search.' }); return }
    res.status(201).json(mapSavedSearch(created.row))
  } catch {
    res.status(500).json({ message: 'Could not save this search.' })
  }
})

router.patch('/saved-searches/:id', requireAuth, async (req: AuthRequest, res) => {
  if (req.userRole !== 'user') { res.status(403).json({ message: 'Saved searches are available to client accounts.' }); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  const body = (req.body ?? {}) as Record<string, unknown>
  const updates: string[] = []
  const params: unknown[] = []

  if (body.name !== undefined) {
    const name = normalizeSearchField(body.name, 100)
    if (!name) { res.status(400).json({ message: 'A saved search name cannot be empty.' }); return }
    updates.push('name = ?')
    params.push(name)
  }
  if (body.is_active !== undefined) {
    if (typeof body.is_active !== 'boolean') { res.status(400).json({ message: 'is_active must be true or false.' }); return }
    updates.push('is_active = ?')
    params.push(body.is_active ? 1 : 0)
  }
  if (!updates.length) { res.status(400).json({ message: 'Provide a name or alert status to update.' }); return }

  try {
    updates.push('updated_at = NOW()')
    params.push(req.params.id, req.userId)
    await pool.query(`UPDATE saved_searches SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`, params)
    const [[row]] = await pool.query<any[]>(
      'SELECT id, name, search_term, city, area, tier, service, available_only, is_active, created_at, updated_at FROM saved_searches WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId],
    )
    if (!row) { res.status(404).json({ message: 'Saved search not found.' }); return }
    res.json(mapSavedSearch(row))
  } catch {
    res.status(500).json({ message: 'Could not update this saved search.' })
  }
})

router.delete('/saved-searches/:id', requireAuth, async (req: AuthRequest, res) => {
  if (req.userRole !== 'user') { res.status(403).json({ message: 'Saved searches are available to client accounts.' }); return }
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    await pool.transaction(async query => {
      await query(
        'DELETE FROM saved_search_matches WHERE saved_search_id IN (SELECT id FROM saved_searches WHERE id = ? AND user_id = ?)',
        [req.params.id, req.userId],
      )
      await query('DELETE FROM saved_searches WHERE id = ? AND user_id = ?', [req.params.id, req.userId])
    })
    res.json({ success: true })
  } catch {
    res.status(500).json({ message: 'Could not delete this saved search.' })
  }
})

export default router
