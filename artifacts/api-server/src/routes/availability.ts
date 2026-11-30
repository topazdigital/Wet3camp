import { Router } from 'express'
import { getPool } from '../lib/db.js'
import { isCalendarDate, loadAvailability, nairobiToday, timeToMinutes } from '../lib/availability.js'
import { requireAuth, type AuthRequest } from '../middlewares/requireAuth.js'

const router = Router()
const MAX_DAYS = 31
const TIME_PATTERN = /^\d{2}:\d{2}$/

async function ownEscortId(userId: string | number) {
  const pool = getPool()
  if (!pool) return null
  const [[escort]] = await pool.query<any[]>('SELECT id FROM escorts WHERE user_id = ? LIMIT 1', [userId])
  return escort?.id ?? null
}

function validateWindow(startTime: unknown, endTime: unknown) {
  if (typeof startTime !== 'string' || typeof endTime !== 'string' || !TIME_PATTERN.test(startTime) || !TIME_PATTERN.test(endTime)) return false
  const start = timeToMinutes(startTime)
  const end = timeToMinutes(endTime)
  return start !== null && end !== null && start < end
}

router.get('/escorts/:id/availability', async (req, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }

  const from = typeof req.query.from === 'string' ? req.query.from : nairobiToday()
  const requestedDays = Number(req.query.days ?? 14)
  const days = Math.max(1, Math.min(MAX_DAYS, Number.isFinite(requestedDays) ? Math.floor(requestedDays) : 14))
  if (!isCalendarDate(from) || from < nairobiToday()) {
    res.status(400).json({ message: 'Choose a valid date today or later.' })
    return
  }

  try {
    const [[escort]] = await pool.query<any[]>('SELECT id FROM escorts WHERE id = ? AND is_active = 1', [req.params.id])
    if (!escort) { res.status(404).json({ message: 'Profile not found.' }); return }
    res.setHeader('Cache-Control', 'no-store')
    res.json(await loadAvailability((sql, params) => pool.query(sql, params), escort.id, from, days))
  } catch {
    res.status(500).json({ message: 'Could not load appointment availability.' })
  }
})

router.get('/profile/escort/availability', requireAuth, async (req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  try {
    const escortId = await ownEscortId(req.userId!)
    if (!escortId) { res.status(404).json({ message: 'Escort profile not found.' }); return }
    const [weeklyRows] = await pool.query<any[]>(
      'SELECT weekday, start_time, end_time FROM escort_weekly_availability WHERE escort_id = ? ORDER BY weekday',
      [escortId],
    )
    const [exceptionRows] = await pool.query<any[]>(
      'SELECT exception_date, is_available, start_time, end_time FROM escort_availability_exceptions WHERE escort_id = ? AND exception_date >= ? ORDER BY exception_date LIMIT 90',
      [escortId, nairobiToday()],
    )
    res.json({ timezone: 'Africa/Nairobi', weekly: weeklyRows, exceptions: exceptionRows })
  } catch {
    res.status(500).json({ message: 'Could not load your availability.' })
  }
})

router.put('/profile/escort/availability', requireAuth, async (req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  const weekly = (req.body as any)?.weekly
  if (!Array.isArray(weekly) || weekly.length > 7) {
    res.status(400).json({ message: 'Provide up to seven weekly schedule entries.' })
    return
  }

  const seenDays = new Set<number>()
  const normalized: Array<{ weekday: number; startTime: string; endTime: string }> = []
  for (const entry of weekly) {
    const weekday = Number(entry?.weekday)
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6 || seenDays.has(weekday)) {
      res.status(400).json({ message: 'Each weekday can appear only once.' })
      return
    }
    seenDays.add(weekday)
    if (!entry.enabled) continue
    if (!validateWindow(entry.startTime, entry.endTime)) {
      res.status(400).json({ message: 'Each enabled day needs a valid start and end time.' })
      return
    }
    normalized.push({ weekday, startTime: entry.startTime, endTime: entry.endTime })
  }

  try {
    const escortId = await ownEscortId(req.userId!)
    if (!escortId) { res.status(404).json({ message: 'Escort profile not found.' }); return }
    await pool.transaction(async query => {
      await query('DELETE FROM escort_weekly_availability WHERE escort_id = ?', [escortId])
      for (const entry of normalized) {
        await query(
          'INSERT INTO escort_weekly_availability (escort_id, weekday, start_time, end_time) VALUES (?,?,?,?)',
          [escortId, entry.weekday, entry.startTime, entry.endTime],
        )
      }
    })
    res.json({ success: true, weekly: normalized, timezone: 'Africa/Nairobi' })
  } catch {
    res.status(500).json({ message: 'Could not save your weekly availability.' })
  }
})

router.post('/profile/escort/availability/exceptions', requireAuth, async (req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  const { date, isAvailable, startTime, endTime } = (req.body ?? {}) as Record<string, any>
  if (typeof isAvailable !== 'boolean') {
    res.status(400).json({ message: 'isAvailable must be true or false.' })
    return
  }
  if (!isCalendarDate(date) || date < nairobiToday()) {
    res.status(400).json({ message: 'Choose a valid future date.' })
    return
  }
  if (isAvailable && !validateWindow(startTime, endTime)) {
    res.status(400).json({ message: 'A custom available date needs valid start and end times.' })
    return
  }

  try {
    const escortId = await ownEscortId(req.userId!)
    if (!escortId) { res.status(404).json({ message: 'Escort profile not found.' }); return }
    await pool.query(
      `INSERT INTO escort_availability_exceptions (escort_id, exception_date, is_available, start_time, end_time)
       VALUES (?,?,?,?,?)
       ON DUPLICATE KEY UPDATE is_available = VALUES(is_available), start_time = VALUES(start_time), end_time = VALUES(end_time)`,
      [escortId, date, isAvailable ? 1 : 0, isAvailable ? startTime : null, isAvailable ? endTime : null],
    )
    res.status(201).json({ success: true, date, isAvailable: !!isAvailable })
  } catch {
    res.status(500).json({ message: 'Could not save the date exception.' })
  }
})

router.delete('/profile/escort/availability/exceptions/:date', requireAuth, async (req: AuthRequest, res) => {
  const pool = getPool()
  if (!pool) { res.status(503).json({ message: 'Database not configured' }); return }
  const date = req.params.date
  if (!isCalendarDate(date)) { res.status(400).json({ message: 'Choose a valid date.' }); return }
  try {
    const escortId = await ownEscortId(req.userId!)
    if (!escortId) { res.status(404).json({ message: 'Escort profile not found.' }); return }
    await pool.query('DELETE FROM escort_availability_exceptions WHERE escort_id = ? AND exception_date = ?', [escortId, date])
    res.json({ success: true })
  } catch {
    res.status(500).json({ message: 'Could not remove the date exception.' })
  }
})

export default router
