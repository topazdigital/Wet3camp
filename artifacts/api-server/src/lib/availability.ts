import type { CompatQuery } from './db.js'

export type WeeklyWindow = { weekday: number; start_time: string; end_time: string }
export type AvailabilityException = {
  exception_date: string
  is_available: number | boolean
  start_time: string | null
  end_time: string | null
}
export type BusyBooking = {
  booking_date: string
  start_time: string
  duration_hrs: number
  status: string
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function nairobiToday(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

export function dateAfter(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function timeToMinutes(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}(?::\d{2})?$/.test(value)) return null
  const [hours, minutes] = value.split(':').map(Number)
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

function weekdayFor(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay()
}

function dateKey(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value ?? '').slice(0, 10)
}

function windowsForDate(
  date: string,
  weekly: WeeklyWindow[],
  exceptions: AvailabilityException[],
): { start: number; end: number } | null {
  const exception = exceptions.find(row => dateKey(row.exception_date) === date)
  if (exception) {
    if (!Boolean(Number(exception.is_available))) return null
    if (exception.start_time && exception.end_time) {
      const start = timeToMinutes(exception.start_time)
      const end = timeToMinutes(exception.end_time)
      return start !== null && end !== null && start < end ? { start, end } : null
    }
  }

  const window = weekly.find(row => Number(row.weekday) === weekdayFor(date))
  if (!window) return null
  const start = timeToMinutes(window.start_time)
  const end = timeToMinutes(window.end_time)
  return start !== null && end !== null && start < end ? { start, end } : null
}

function slotIsBusy(date: string, start: number, durationHours: number, bookings: BusyBooking[]): boolean {
  const end = start + durationHours * 60
  return bookings.some(booking => {
    if (dateKey(booking.booking_date) !== date || !['pending', 'confirmed'].includes(String(booking.status).toLowerCase())) return false
    const bookingStart = timeToMinutes(booking.start_time)
    if (bookingStart === null) return false
    const bookingEnd = bookingStart + Number(booking.duration_hrs || 1) * 60
    return start < bookingEnd && end > bookingStart
  })
}

export function availableSlotsForDate(
  date: string,
  weekly: WeeklyWindow[],
  exceptions: AvailabilityException[],
  bookings: BusyBooking[],
  durationHours = 1,
): string[] {
  const window = windowsForDate(date, weekly, exceptions)
  if (!window) return []

  const slots: string[] = []
  const firstStart = Math.ceil(window.start / 60) * 60
  for (let start = firstStart; start + durationHours * 60 <= window.end; start += 60) {
    if (slotIsBusy(date, start, durationHours, bookings)) continue
    const hours = String(Math.floor(start / 60)).padStart(2, '0')
    const minutes = String(start % 60).padStart(2, '0')
    slots.push(`${hours}:${minutes}`)
  }
  return slots
}

export async function loadAvailability(
  query: CompatQuery,
  escortId: string | number,
  from: string,
  days: number,
) {
  const to = dateAfter(from, days - 1)
  const [[weeklyRows], [exceptionRows], [bookingRows]] = await Promise.all([
    query('SELECT weekday, start_time, end_time FROM escort_weekly_availability WHERE escort_id = ?', [escortId]),
    query(
      'SELECT exception_date, is_available, start_time, end_time FROM escort_availability_exceptions WHERE escort_id = ? AND exception_date BETWEEN ? AND ?',
      [escortId, from, to],
    ),
    query(
      "SELECT booking_date, start_time, duration_hrs, status FROM bookings WHERE escort_id = ? AND booking_date BETWEEN ? AND ? AND status IN ('pending','confirmed')",
      [escortId, from, to],
    ),
  ])

  const weekly = weeklyRows as WeeklyWindow[]
  const exceptions = exceptionRows as AvailabilityException[]
  const bookings = bookingRows as BusyBooking[]
  const result: Array<{ date: string; slots: string[] }> = []
  for (let offset = 0; offset < days; offset++) {
    const date = dateAfter(from, offset)
    result.push({ date, slots: availableSlotsForDate(date, weekly, exceptions, bookings) })
  }
  return { timezone: 'Africa/Nairobi', days: result }
}

export async function validateAvailableBooking(
  query: CompatQuery,
  escortId: string | number,
  date: string,
  time: string,
  durationHours: number,
): Promise<boolean> {
  if (!isCalendarDate(date) || date < nairobiToday()) return false
  if (typeof time !== 'string' || !/^\d{2}:\d{2}$/.test(time)) return false
  const start = timeToMinutes(time)
  if (start === null || !Number.isInteger(durationHours) || durationHours < 1 || durationHours > 8) return false
  const [weeklyRows] = await query(
    'SELECT weekday, start_time, end_time FROM escort_weekly_availability WHERE escort_id = ?',
    [escortId],
  )
  const [exceptionRows] = await query(
    'SELECT exception_date, is_available, start_time, end_time FROM escort_availability_exceptions WHERE escort_id = ? AND exception_date = ?',
    [escortId, date],
  )
  const [bookingRows] = await query(
    "SELECT booking_date, start_time, duration_hrs, status FROM bookings WHERE escort_id = ? AND booking_date = ? AND status IN ('pending','confirmed')",
    [escortId, date],
  )
  const slots = availableSlotsForDate(date, weeklyRows as WeeklyWindow[], exceptionRows as AvailabilityException[], bookingRows as BusyBooking[], durationHours)
  return slots.includes(`${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`)
}
