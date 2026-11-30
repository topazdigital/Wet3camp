import { useEffect, useState } from 'react'
import { CalendarDays, Clock3, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
type WeeklyEntry = { weekday: number; enabled: boolean; startTime: string; endTime: string }
type ExceptionEntry = { exception_date: string; is_available: boolean | number; start_time: string | null; end_time: string | null }

function todayInNairobi() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

function dateLabel(value: string) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`)
  return new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

const defaultWeek = (): WeeklyEntry[] => WEEKDAYS.map((_, weekday) => ({ weekday, enabled: false, startTime: '09:00', endTime: '21:00' }))

export default function EscortAvailabilityEditor() {
  const [weekly, setWeekly] = useState<WeeklyEntry[]>(defaultWeek)
  const [exceptions, setExceptions] = useState<ExceptionEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [exceptionFormOpen, setExceptionFormOpen] = useState(false)
  const [exceptionSaving, setExceptionSaving] = useState(false)
  const [exceptionDate, setExceptionDate] = useState('')
  const [exceptionMode, setExceptionMode] = useState<'closed' | 'custom'>('closed')
  const [exceptionStart, setExceptionStart] = useState('09:00')
  const [exceptionEnd, setExceptionEnd] = useState('21:00')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const refresh = async () => {
    setLoading(true)
    try {
      const data = await api.availability.mine()
      setWeekly(defaultWeek().map(day => {
        const saved = data.weekly.find(entry => Number(entry.weekday) === day.weekday)
        return saved ? { ...day, enabled: true, startTime: String(saved.start_time).slice(0, 5), endTime: String(saved.end_time).slice(0, 5) } : day
      }))
      setExceptions(data.exceptions.map(item => ({ ...item, exception_date: String(item.exception_date).slice(0, 10) })))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load your schedule.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refresh() }, [])

  const updateDay = (weekday: number, update: Partial<WeeklyEntry>) => {
    setWeekly(current => current.map(day => day.weekday === weekday ? { ...day, ...update } : day))
  }

  const saveWeekly = async () => {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await api.availability.saveWeekly(weekly)
      setMessage('Weekly hours saved. Open slots start on the hour.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save your weekly hours.')
    } finally {
      setSaving(false)
    }
  }

  const addException = async () => {
    if (!exceptionDate) { setError('Choose a date first.'); return }
    setExceptionSaving(true)
    setError('')
    setMessage('')
    try {
      await api.availability.addException({
        date: exceptionDate,
        isAvailable: exceptionMode === 'custom',
        ...(exceptionMode === 'custom' ? { startTime: exceptionStart, endTime: exceptionEnd } : {}),
      })
      setExceptionDate('')
      setExceptionFormOpen(false)
      await refresh()
      setMessage(exceptionMode === 'closed' ? 'Day marked unavailable.' : 'Custom hours added for that date.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this date.')
    } finally {
      setExceptionSaving(false)
    }
  }

  const removeException = async (date: string) => {
    setError('')
    try {
      await api.availability.removeException(date)
      setExceptions(current => current.filter(item => String(item.exception_date).slice(0, 10) !== date))
      setMessage('Date exception removed.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove this date.')
    }
  }

  if (loading) return <div className="flex items-center gap-2 py-10 text-sm text-text-muted"><Loader2 size={16} className="animate-spin" /> Loading your schedule…</div>

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="rounded-2xl border border-color bg-card-bg p-4 sm:p-6">
        <div className="mb-5 flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#FFD700]/10 text-[#FFD700]"><CalendarDays size={19} /></span>
          <div>
            <h2 className="text-lg font-bold text-text-light">Weekly open hours</h2>
            <p className="mt-1 text-xs leading-relaxed text-text-muted">Set the times clients can request. Times use Africa/Nairobi (EAT); appointment starts are offered on the hour.</p>
          </div>
        </div>

        <div className="space-y-2">
          {weekly.map(day => (
            <div key={day.weekday} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-xl border border-color/70 bg-dark-bg/50 p-3 sm:grid-cols-[minmax(130px,1fr)_auto_auto_auto]">
              <label className="flex items-center gap-2.5 text-sm font-semibold text-text-light">
                <input type="checkbox" checked={day.enabled} onChange={event => updateDay(day.weekday, { enabled: event.target.checked })} className="h-4 w-4 accent-[#8B0000]" />
                {WEEKDAYS[day.weekday]}
              </label>
              {day.enabled ? (
                <>
                  <input aria-label={`${WEEKDAYS[day.weekday]} start time`} type="time" value={day.startTime} onChange={event => updateDay(day.weekday, { startTime: event.target.value })} className="min-w-0 rounded-lg border border-color bg-card-bg px-2 py-2 text-sm text-text-light" />
                  <span className="text-xs text-text-muted">to</span>
                  <input aria-label={`${WEEKDAYS[day.weekday]} end time`} type="time" value={day.endTime} onChange={event => updateDay(day.weekday, { endTime: event.target.value })} className="min-w-0 rounded-lg border border-color bg-card-bg px-2 py-2 text-sm text-text-light" />
                </>
              ) : <span className="col-span-1 text-right text-xs text-text-muted sm:col-span-3">Closed</span>}
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-[11px] text-text-muted"><Clock3 size={12} /> Pending and confirmed requests block that time.</p>
          <button type="button" disabled={saving} onClick={saveWeekly} className="inline-flex items-center gap-2 rounded-xl bg-[#8B0000] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#a00000] disabled:opacity-50">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save weekly hours
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-color bg-card-bg p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-text-light">Date exceptions</h2>
            <p className="mt-1 text-xs text-text-muted">Close a day or set different hours for a specific date.</p>
          </div>
          <button type="button" onClick={() => setExceptionFormOpen(value => !value)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFD700]/25 px-3 py-2 text-xs font-bold text-[#FFD700] hover:bg-[#FFD700]/10">
            <Plus size={14} /> Add date
          </button>
        </div>

        {exceptionFormOpen && (
          <div className="mt-4 grid gap-3 rounded-xl border border-color bg-dark-bg/50 p-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-text-muted">Date
              <input type="date" min={todayInNairobi()} value={exceptionDate} onChange={event => setExceptionDate(event.target.value)} className="mt-1.5 w-full rounded-lg border border-color bg-card-bg px-3 py-2 text-sm text-text-light" />
            </label>
            <label className="text-xs font-semibold text-text-muted">Change
              <select value={exceptionMode} onChange={event => setExceptionMode(event.target.value as 'closed' | 'custom')} className="mt-1.5 w-full rounded-lg border border-color bg-card-bg px-3 py-2 text-sm text-text-light">
                <option value="closed">Mark unavailable</option>
                <option value="custom">Use custom hours</option>
              </select>
            </label>
            {exceptionMode === 'custom' && (
              <div className="flex items-end gap-2 sm:col-span-2">
                <label className="flex-1 text-xs font-semibold text-text-muted">Starts
                  <input type="time" value={exceptionStart} onChange={event => setExceptionStart(event.target.value)} className="mt-1.5 w-full rounded-lg border border-color bg-card-bg px-3 py-2 text-sm text-text-light" />
                </label>
                <label className="flex-1 text-xs font-semibold text-text-muted">Ends
                  <input type="time" value={exceptionEnd} onChange={event => setExceptionEnd(event.target.value)} className="mt-1.5 w-full rounded-lg border border-color bg-card-bg px-3 py-2 text-sm text-text-light" />
                </label>
              </div>
            )}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" onClick={() => setExceptionFormOpen(false)} className="rounded-lg px-3 py-2 text-xs font-semibold text-text-muted hover:text-text-light">Cancel</button>
              <button type="button" disabled={exceptionSaving} onClick={addException} className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B0000] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                {exceptionSaving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Save date
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 divide-y divide-color/70">
          {exceptions.length === 0 ? (
            <p className="py-4 text-xs text-text-muted">No date exceptions have been added.</p>
          ) : exceptions.map(exception => {
            const date = String(exception.exception_date).slice(0, 10)
            const customOpen = Boolean(Number(exception.is_available))
            return (
              <div key={date} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-semibold text-text-light">{dateLabel(date)}</p>
                  <p className="mt-0.5 text-xs text-text-muted">{customOpen ? `Open ${String(exception.start_time).slice(0, 5)}–${String(exception.end_time).slice(0, 5)}` : 'Unavailable'}</p>
                </div>
                <button type="button" onClick={() => void removeException(date)} aria-label={`Remove exception for ${date}`} className="rounded-lg p-2 text-text-muted hover:bg-red-500/10 hover:text-red-300"><Trash2 size={15} /></button>
              </div>
            )
          })}
        </div>
      </div>

      {message && <p role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">{message}</p>}
      {error && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}
    </div>
  )
}
