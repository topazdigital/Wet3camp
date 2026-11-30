import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, CheckCircle2, Clock3, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'

type DaySlots = { date: string; slots: string[] }

function nairobiDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

function dayLabel(date: string) {
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${date}T12:00:00Z`))
}

export default function AvailabilityBookingModal({
  escortId,
  escortName,
  onClose,
}: {
  escortId: string | number
  escortName: string
  onClose: () => void
}) {
  const [days, setDays] = useState<DaySlots[]>([])
  const [selectedDate, setSelectedDate] = useState('')
  const [selectedTime, setSelectedTime] = useState('')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.availability.publicSlots(escortId, nairobiDate(), 14)
      .then(response => {
        if (!active) return
        setDays(response.days)
        setSelectedDate(response.days.find(day => day.slots.length > 0)?.date ?? '')
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load available times.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [escortId])

  const selectedDay = useMemo(() => days.find(day => day.date === selectedDate), [days, selectedDate])

  const submit = async () => {
    if (!selectedDate || !selectedTime) {
      setError('Choose an open date and time first.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      await api.bookings.create({
        escortId,
        date: selectedDate,
        time: selectedTime,
        duration: 1,
        type: 'hourly',
        notes: notes.trim() || undefined,
      })
      toast.success("Appointment request sent. Check your account's Appointment requests for updates.")
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not send the appointment request.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section role="dialog" aria-modal="true" aria-labelledby="booking-modal-title" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-[#ffffff18] bg-[#151515] p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#FFD700]">Appointment request</p>
            <h2 id="booking-modal-title" className="mt-1 text-xl font-black text-white">Choose a time with {escortName}</h2>
            <p className="mt-1 text-xs text-white/55">One-hour request · times shown in Africa/Nairobi (EAT)</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close appointment dialog" className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white">
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-white/60"><Loader2 size={17} className="animate-spin" /> Checking open times…</div>
        ) : error && !days.length ? (
          <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>
        ) : days.every(day => day.slots.length === 0) ? (
          <div className="rounded-xl border border-white/10 bg-white/[.03] p-5 text-center">
            <CalendarDays size={24} className="mx-auto mb-2 text-[#FFD700]" />
            <p className="text-sm font-semibold text-white">No open times in the next two weeks</p>
            <p className="mt-1 text-xs text-white/50">You can message {escortName} to ask about another date.</p>
          </div>
        ) : (
          <>
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/60">Available dates</h3>
              <div className="flex gap-2 overflow-x-auto pb-2">
                {days.filter(day => day.slots.length > 0).map(day => (
                  <button key={day.date} type="button" onClick={() => { setSelectedDate(day.date); setSelectedTime('') }} className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${selectedDate === day.date ? 'border-[#FFD700] bg-[#FFD700]/15 text-[#FFD700]' : 'border-white/10 bg-white/[.03] text-white/70 hover:border-white/25'}`}>
                    {dayLabel(day.date)}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-white/60"><Clock3 size={13} /> Open one-hour starts</h3>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {(selectedDay?.slots ?? []).map(time => (
                  <button key={time} type="button" onClick={() => setSelectedTime(time)} className={`rounded-lg border px-3 py-2.5 text-sm font-bold transition-colors ${selectedTime === time ? 'border-[#FFD700] bg-[#FFD700] text-black' : 'border-white/10 bg-white/[.03] text-white hover:border-[#FFD700]/50'}`}>
                    {time}
                  </button>
                ))}
              </div>
            </div>

            <label className="mt-4 block text-xs font-semibold text-white/70">
              Note for {escortName} <span className="font-normal text-white/40">(optional)</span>
              <textarea value={notes} onChange={event => setNotes(event.target.value.slice(0, 400))} rows={2} maxLength={400} className="mt-1.5 w-full resize-y rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-[#FFD700]/60" placeholder="Add a brief note about your request" />
            </label>

            <p className="mt-3 flex items-start gap-2 rounded-xl border border-[#FFD700]/15 bg-[#FFD700]/[.06] p-3 text-xs leading-relaxed text-white/65">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#FFD700]" />
              This sends an appointment request, not a payment. The client and profile owner arrange payment directly.
            </p>
          </>
        )}

        {error && days.length > 0 && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-white/70 hover:bg-white/5">Cancel</button>
          {!loading && !days.every(day => day.slots.length === 0) && (
            <button type="button" onClick={submit} disabled={submitting || !selectedDate || !selectedTime} className="inline-flex items-center gap-2 rounded-xl bg-[#8B0000] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#a00000] disabled:cursor-not-allowed disabled:opacity-50">
              {submitting && <Loader2 size={15} className="animate-spin" />} Send request
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
