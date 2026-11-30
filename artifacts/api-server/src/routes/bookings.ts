import { Router } from 'express'
import { getPool } from '../lib/db.js'
import { requireAuth, type AuthRequest } from '../middlewares/requireAuth.js'
import { sendBookingNotification } from '../lib/mailer.js'
import { isCalendarDate, nairobiToday, validateAvailableBooking } from '../lib/availability.js'

const router = Router()

router.get('/bookings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    const [rows] = await pool.query<any[]>(
      `SELECT b.*, e.name AS escort_name, e.image AS escort_image, e.area AS escort_area, e.city AS escort_city
       FROM bookings b
       JOIN escorts e ON e.id = b.escort_id
       WHERE b.user_id = ?
       ORDER BY b.booking_date DESC, b.start_time DESC`,
      [req.userId]
    )

    res.json(rows.map((r: any) => ({
      id:          r.id,
      escortId:    String(r.escort_id),
      escortName:  r.escort_name,
      escortImage: r.escort_image,
      escortArea:  `${r.escort_area}, ${r.escort_city}`,
      date:        r.booking_date,
      time:        r.start_time,
      duration:    r.duration_hrs,
      type:        r.type,
      amount:      r.amount,
      location:    r.location,
      notes:       r.notes,
      status:      r.status,
      createdAt:   r.created_at,
    })))
  } catch {
    res.status(500).json({ message: 'Failed to fetch bookings' })
  }
})

router.post('/bookings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { escortId, date, time, duration = 1, type = 'hourly', notes, location } = req.body as Record<string, any>
    if (!escortId || !date || !time) { res.status(400).json({ message: 'escortId, date and time are required' }); return }
    const durationHours = Number(duration)
    if (!isCalendarDate(date) || date < nairobiToday() || !Number.isInteger(durationHours) || durationHours < 1 || durationHours > 8) {
      res.status(400).json({ message: 'Choose a valid date and a duration from 1 to 8 hours.' }); return
    }
    if (!['hourly', 'overnight', 'video'].includes(String(type))) {
      res.status(400).json({ message: 'Choose a supported appointment type.' }); return
    }

    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    const booking = await pool.transaction(async query => {
      const [[escort]] = await query('SELECT id, user_id, name, email, price_hourly, price_overnight, price_video, price_incall FROM escorts WHERE id = ? AND is_active = 1 FOR UPDATE', [escortId])
      if (!escort) return { error: 'not_found' as const }
      if (String(escort.user_id) === String(req.userId)) return { error: 'self_booking' as const }
      if (req.userRole !== 'user') return { error: 'client_only' as const }
      const available = await validateAvailableBooking(query, escortId, date, time, durationHours)
      if (!available) return { error: 'slot_unavailable' as const }

      const priceMap: Record<string, number> = {
        hourly: Number(escort.price_incall || escort.price_hourly || 0) * durationHours,
        overnight: Number(escort.price_overnight || 0),
        video: Number(escort.price_video || 0),
      }
      const amount = priceMap[type] ?? priceMap.hourly

      await query(
        'INSERT INTO bookings (user_id, escort_id, booking_date, start_time, duration_hrs, type, amount, notes, location, status) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [req.userId, escortId, date, time, durationHours, type, amount, notes ?? null, location ?? null, 'pending']
      )
      const [[created]] = await query(
        "SELECT id FROM bookings WHERE user_id = ? AND escort_id = ? AND booking_date = ? AND start_time = ? AND status = 'pending' ORDER BY id DESC LIMIT 1",
        [req.userId, escortId, date, time],
      )
      return { escort, amount, id: created?.id }
    })

    if ('error' in booking) {
      if (booking.error === 'not_found') { res.status(404).json({ message: 'Active profile not found.' }); return }
      if (booking.error === 'self_booking') { res.status(403).json({ message: 'You cannot request an appointment with your own profile.' }); return }
      if (booking.error === 'client_only') { res.status(403).json({ message: 'Only client accounts can request appointments.' }); return }
      res.status(409).json({ message: 'That time is no longer available. Please choose another open slot.' }); return
    }

    const [[client]] = await pool.query<any[]>('SELECT name, email FROM users WHERE id = ?', [req.userId]).catch(() => [[null]])
    sendBookingNotification({
      escortName:  booking.escort.name,
      escortEmail: booking.escort.email ?? null,
      clientName:  client?.name ?? 'Client',
      clientEmail: client?.email ?? '',
      date,
      time,
      duration: durationHours,
      type,
      amount: booking.amount,
      location:    location ?? null,
      notes:       notes ?? null,
    }).catch(() => {})

    res.status(201).json({ id: booking.id, escortId: String(escortId), date, time, duration: durationHours, type, amount: booking.amount, status: 'pending' })
  } catch {
    res.status(500).json({ message: 'Failed to create booking' })
  }
})

// ─── Escort-side: incoming bookings ──────────────────────────────────────────
router.get('/bookings/incoming', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    const [[escort]] = await pool.query<any[]>('SELECT id FROM escorts WHERE user_id = ?', [req.userId])
    if (!escort) { res.status(404).json({ message: 'No escort profile found for this account' }); return }

    const [rows] = await pool.query<any[]>(
      `SELECT b.*,
        COALESCE(u.display_name, u.username, u.name) AS client_name,
        u.email AS client_email,
        u.phone AS client_phone
       FROM bookings b
       LEFT JOIN users u ON u.id = b.user_id
       WHERE b.escort_id = ?
       ORDER BY b.booking_date DESC, b.start_time DESC`,
      [escort.id]
    )

    res.json(rows.map((r: any) => ({
      id:          r.id,
      clientName:  r.client_name || 'Client',
      clientEmail: r.client_email || null,
      clientPhone: r.client_phone || null,
      date:        r.booking_date,
      time:        r.start_time,
      duration:    r.duration_hrs,
      type:        r.type,
      amount:      r.amount,
      location:    r.location,
      notes:       r.notes,
      status:      r.status,
      createdAt:   r.created_at,
    })))
  } catch {
    res.status(500).json({ message: 'Failed to fetch incoming bookings' })
  }
})

// ─── Escort-side: update booking status (accept / decline / complete) ─────────
router.patch('/bookings/:id/status', requireAuth, async (req: AuthRequest, res) => {
  const { status } = req.body as { status: string }
  if (!['confirmed', 'cancelled', 'completed'].includes(status)) {
    res.status(400).json({ message: 'status must be confirmed, cancelled, or completed' }); return
  }

  try {
    const pool = getPool()
    if (!pool) { res.status(503).json({ message: 'Database not configured', code: 'NO_DB' }); return }

    const [[escort]] = await pool.query<any[]>('SELECT id FROM escorts WHERE user_id = ?', [req.userId])
    if (!escort) { res.status(403).json({ message: 'No escort profile — access denied' }); return }

    const [[booking]] = await pool.query<any[]>(
      'SELECT id FROM bookings WHERE id = ? AND escort_id = ?',
      [req.params!.id, escort.id]
    )
    if (!booking) { res.status(404).json({ message: 'Booking not found or not yours' }); return }

    await pool.query('UPDATE bookings SET status = ? WHERE id = ?', [status, req.params!.id])
    res.json({ success: true, status })
  } catch {
    res.status(500).json({ message: 'Failed to update booking status' })
  }
})

export default router
