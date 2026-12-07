import React, { useState, useEffect, useCallback, useRef } from 'react'
import Header from '@/components/Header'
import Sidebar from '@/components/Sidebar'
import AdminPhotoGallery from '@/components/AdminPhotoGallery'
import AdminSupportInbox, { SUPPORT_UNREAD_REFRESH_EVENT } from '@/components/AdminSupportInbox'
import { useAuth } from '@/lib/auth-context'
import { broadcastAccountDeleted } from '@/lib/api'
import {
  Shield, Users, Calendar, BarChart2, Settings, Plus, Trash2, Edit2, CheckCircle2, XCircle,
  AlertTriangle, Lock, Mail, Eye, EyeOff, TrendingUp, Crown, Key, Instagram,
  Smartphone, Globe, MessageCircle, MessageSquare, Bell, Star, Save, RefreshCw, Camera, Radio, WifiOff,
  DollarSign, MapPin, Award, ChevronDown, GitMerge
} from 'lucide-react'
import { useSEO } from '@/lib/useSEO'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Cell
} from 'recharts'

async function adminFetch(path: string, opts?: RequestInit) {
  const token = localStorage.getItem('w3c_token')
  const headers = new Headers(opts?.headers)
  const bodyIsBinary = opts?.body instanceof Blob || opts?.body instanceof ArrayBuffer
  if (!headers.has('Content-Type') && !(opts?.body instanceof FormData) && !bodyIsBinary) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const res = await fetch(`/api${path}`, {
    ...opts,
    headers,
  })
  if (!res.ok) {
    const raw = await res.text()
    let message = raw
    try {
      const parsed = JSON.parse(raw)
      message = parsed.message ?? parsed.detail ?? raw
    } catch {}
    if (message.trimStart().startsWith('<')) {
      message = res.status === 413
        ? 'That image is too large for the server to accept. Try a smaller one.'
        : `Request failed (${res.status})`
    }
    throw new Error(message || `Request failed (${res.status})`)
  }
  return res.json()
}

const ADMIN_ESCORT_PAGE_SIZE = 500

async function fetchAllAdminEscorts(filters = '') {
  const params = new URLSearchParams(filters)
  params.set('limit', String(ADMIN_ESCORT_PAGE_SIZE))
  const escorts: any[] = []
  let offset = 0

  while (true) {
    params.set('offset', String(offset))
    const page = await adminFetch(`/admin/escorts?${params.toString()}`)
    if (!Array.isArray(page)) throw new Error('Invalid escort list response')
    escorts.push(...page)
    if (page.length < ADMIN_ESCORT_PAGE_SIZE) return escorts
    offset += page.length
  }
}

async function startAdminViewAs(userId: string | number) {
  const nonce = crypto.randomUUID()
  const target = window.open(`/view-as?nonce=${encodeURIComponent(nonce)}`, '_blank')
  if (!target) throw new Error('Allow pop-ups for this site, then try again.')

  return new Promise<void>((resolve, reject) => {
    let issuedSession: { token: string; user: Record<string, any> } | null = null
    let targetReady = false
    let settled = false
    let timeoutId: number | undefined

    const cleanup = () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      window.removeEventListener('message', onMessage)
    }
    const fail = (message: string) => {
      if (settled) return
      settled = true
      cleanup()
      target.close()
      reject(new Error(message))
    }
    const sendSession = () => {
      if (!issuedSession || !targetReady || settled) return
      target.postMessage({
        type: 'w3c-view-as-session',
        nonce,
        token: issuedSession.token,
        user: issuedSession.user,
      }, window.location.origin)
    }
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== target || event.data?.nonce !== nonce) return
      if (event.data?.type === 'w3c-view-as-ready') {
        targetReady = true
        sendSession()
      } else if (event.data?.type === 'w3c-view-as-started') {
        settled = true
        cleanup()
        resolve()
      } else if (event.data?.type === 'w3c-view-as-error') {
        fail(String(event.data.message || 'Could not start the user session.'))
      }
    }

    window.addEventListener('message', onMessage)
    timeoutId = window.setTimeout(() => fail('The user session did not start. Close the new tab and try again.'), 20000)
    adminFetch(`/admin/impersonate/${encodeURIComponent(String(userId))}`, { method: 'POST' })
      .then(data => {
        if (!data?.token || !data?.user) {
          fail(data?.message || 'Could not create the user session.')
          return
        }
        issuedSession = data
        sendSession()
      })
      .catch((error: any) => fail(error?.message || 'Could not create the user session.'))
  })
}

interface AdminEscort {
  id: string; name: string; city: string; tier: string
  online: boolean | number; is_active: boolean | number; verified: boolean | number
  approval_status?: string | null
  featured?: boolean | number; price_hourly?: number; bookings_count?: number
  image?: string; user_id?: string | number | null; user_role?: string | null
  merged_into_id?: string | number | null
  source_site?: string | null; source_url?: string | null
}

function isPendingAdminEscort(escort: any) {
  const status = String(escort.approval_status ?? '').toLowerCase()
  return !escort.merged_into_id &&
    !Boolean(escort.is_active) &&
    !Boolean(escort.verified) &&
    status !== 'rejected' &&
    status !== 'approved'
}

const IMPORT_SOURCE_LABELS: Record<string, string> = {
  nairobiraha: 'NairobiRaha',
  rahaescorts: 'Raha Escorts',
  'raha-ke': 'Raha Kenya',
  toplesskenya: 'Topless Kenya',
  nairobihot: 'Nairobi Hot',
  kenyaraha: 'Kenya Raha',
  escortamus: 'Escortamus',
  rahaanairobi: 'Raha Nairobi',
  mahabakenya: 'Mahaba Kenya',
  lovebiteglobal: 'Lovebite Global',
  'ladys-one': 'Ladys One',
}

function getAdminEscortSource(sourceSite?: string | null, sourceUrl?: string | null) {
  let safeUrl: URL | null = null
  if (sourceUrl?.trim()) {
    try {
      const parsed = new URL(sourceUrl.trim())
      if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) {
        safeUrl = parsed
      }
    } catch {}
  }

  const siteKey = sourceSite?.trim().toLowerCase() ?? ''
  const label = siteKey
    ? IMPORT_SOURCE_LABELS[siteKey] ?? sourceSite!.trim().replace(/[-_]+/g, ' ')
    : safeUrl?.hostname.replace(/^www\./i, '') ?? 'Not recorded'

  return { label, href: safeUrl?.href ?? null }
}

const TABS = ['Overview','Escorts','Gallery','Claims','Support','Clients','Bookings','Revenue','Moderators','Featured','Banner','Blog','API Keys','Settings','Reports']

interface Moderator { id: number; name: string; email: string; role: string; level: 1|2|3; status: 'active'|'inactive'; createdAt: string }

const INIT_MODS: Moderator[] = []


interface FeaturedRequest {
  id: number; name: string; city: string; plan: string; amount: number
  txRef: string; date: string; status: 'pending' | 'approved' | 'rejected'
  phone: string
}
const INIT_FEATURED: FeaturedRequest[] = []

function PayHeroTestButton() {
  const [phone, setPhone] = useState('')
  const [status, setStatus] = useState<'idle'|'loading'|'ok'|'err'>('idle')
  const [msg, setMsg] = useState('')

  const run = async () => {
    if (!phone.trim()) { setMsg('Enter a phone number first'); setStatus('err'); return }
    setStatus('loading'); setMsg('')
    try {
      const data = await adminFetch('/admin/payments/payhero/test', { method: 'POST', body: JSON.stringify({ phone: phone.trim() }) })
      setMsg(data.message ?? 'STK push sent ✓')
      setStatus('ok')
    } catch (e: any) {
      setMsg(e?.message ?? 'Test failed')
      setStatus('err')
    }
    setTimeout(() => { setStatus('idle'); setMsg('') }, 10000)
  }

  return (
    <div className="space-y-2">
      <label className="text-[10px] text-text-muted uppercase tracking-widest block">Test STK Push (KES 1)</label>
      <div className="flex gap-2">
        <input
          type="tel"
          value={phone}
          onChange={e => setPhone(e.target.value)}
          placeholder="0712345678"
          className="flex-1 px-3.5 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted/40 focus:outline-none focus:border-[#28a745] transition-all"
        />
        <button
          onClick={run}
          disabled={status === 'loading'}
          className="px-3 py-2.5 rounded-xl text-xs font-bold bg-[#28a745] text-white hover:bg-[#218838] disabled:opacity-60 flex items-center gap-1 transition-all"
        >
          {status === 'loading' ? <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <Smartphone size={12}/>}
          Test
        </button>
      </div>
      {msg && <p className={`text-[10px] ${status === 'err' ? 'text-[#EF4444]' : 'text-[#28a745]'}`}>{msg}</p>}
    </div>
  )
}

function TextSettingField({ label, placeholder, settingKey, hint, type: inputType, allowClear = false }: { label: string; placeholder: string; settingKey: string; hint?: string; type?: string; allowClear?: boolean }) {
  const [value, setValue] = useState('')
  const [savedLabel, setSavedLabel] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    adminFetch('/admin/settings').then((s: Record<string,string>) => {
      if (s[settingKey] !== undefined) setValue(s[settingKey])
    }).catch(() => {})
  }, [settingKey])

  const save = async () => {
    if (!value.trim()) return
    setSaving(true); setErr(''); setSavedLabel('')
    try {
      await adminFetch('/admin/settings', { method: 'POST', body: JSON.stringify({ key: settingKey, value }) })
      setSavedLabel('Saved'); setTimeout(() => setSavedLabel(''), 2500)
    } catch {
      setErr('Save failed')
    }
    setSaving(false)
  }

  const clear = async () => {
    if (!allowClear) return
    setSaving(true); setErr(''); setSavedLabel('')
    try {
      await adminFetch('/admin/settings', { method: 'POST', body: JSON.stringify({ key: settingKey, value: '' }) })
      setValue('')
      setSavedLabel('Cleared'); setTimeout(() => setSavedLabel(''), 2500)
    } catch {
      setErr('Clear failed')
    }
    setSaving(false)
  }

  return (
    <div>
      <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">{label}</label>
      <div className="flex gap-2">
        <input
          type={inputType ?? 'text'}
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder={placeholder}
          className="flex-1 px-3.5 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted/40 focus:outline-none focus:border-[#FFD700] transition-all"
        />
        <button
          onClick={save}
          disabled={saving}
          className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${savedLabel ? 'bg-[#28a745] text-white' : 'bg-[#8B0000] text-white hover:bg-[#a00000]'} disabled:opacity-60`}
        >
          {saving ? <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <Save size={11} />}
          {savedLabel || 'Save'}
        </button>
        {allowClear && value.trim() && (
          <button
            onClick={clear}
            disabled={saving}
            className="px-3 py-2.5 rounded-xl text-xs font-bold text-[#EF4444] border border-[#EF4444]/40 hover:bg-[#EF4444]/10 transition-all disabled:opacity-60"
          >
            Clear
          </button>
        )}
      </div>
      {hint && <p className="text-[10px] text-text-muted mt-1">{hint}</p>}
      {err  && <p className="text-[10px] text-[#EF4444] mt-1">{err}</p>}
    </div>
  )
}

type PricingDraft = {
  profileTiers: { premium: string; vip: string; elite: string }
  featured: { threeDay: string; weekly: string; monthly: string }
}

function toPricingDraft(pricing: any): PricingDraft {
  return {
    profileTiers: {
      premium: String(pricing.profileTiers.premium),
      vip: String(pricing.profileTiers.vip),
      elite: String(pricing.profileTiers.elite),
    },
    featured: {
      threeDay: String(pricing.featured.threeDay),
      weekly: String(pricing.featured.weekly),
      monthly: String(pricing.featured.monthly),
    },
  }
}

function AdminPricingEditor() {
  const [draft, setDraft] = useState<PricingDraft | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    adminFetch('/admin/pricing')
      .then((data: any) => {
        if (active) setDraft(toPricingDraft(data.pricing))
      })
      .catch((err: any) => {
        if (active) setError(err?.message ?? 'Could not load pricing settings.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const updateTierPrice = (key: keyof PricingDraft['profileTiers'], value: string) => {
    setDraft(current => current
      ? { ...current, profileTiers: { ...current.profileTiers, [key]: value } }
      : current)
    setSaved(false)
  }

  const updateFeaturedPrice = (key: keyof PricingDraft['featured'], value: string) => {
    setDraft(current => current
      ? { ...current, featured: { ...current.featured, [key]: value } }
      : current)
    setSaved(false)
  }

  const save = async () => {
    if (!draft) return
    const parsePrice = (value: string) => {
      if (!/^\d+$/.test(value.trim())) return null
      const amount = Number(value)
      return Number.isSafeInteger(amount) && amount > 0 ? amount : null
    }
    const premium = parsePrice(draft.profileTiers.premium)
    const vip = parsePrice(draft.profileTiers.vip)
    const elite = parsePrice(draft.profileTiers.elite)
    const threeDay = parsePrice(draft.featured.threeDay)
    const weekly = parsePrice(draft.featured.weekly)
    const monthly = parsePrice(draft.featured.monthly)

    if ([premium, vip, elite, threeDay, weekly, monthly].some(value => value === null)) {
      setError('Enter a whole-number KES price greater than zero in every field.')
      setSaved(false)
      return
    }

    setSaving(true)
    setError('')
    setSaved(false)
    try {
      const result = await adminFetch('/admin/pricing', {
        method: 'PUT',
        body: JSON.stringify({
          profileTiers: { premium, vip, elite },
          featured: { threeDay, weekly, monthly },
        }),
      })
      setDraft(toPricingDraft(result.pricing))
      setSaved(true)
    } catch (err: any) {
      setError(err?.message ?? 'Could not save pricing settings.')
    } finally {
      setSaving(false)
    }
  }

  const renderPriceField = (
    label: string,
    value: string,
    onChange: (value: string) => void,
  ) => (
    <label key={label} className="block">
      <span className="mb-1.5 block text-[10px] text-text-muted uppercase tracking-widest">{label}</span>
      <div className="flex items-center gap-2">
        <span className="text-xs text-text-muted">KES</span>
        <input
          type="number"
          min="1"
          step="1"
          inputMode="numeric"
          value={value}
          onChange={event => onChange(event.target.value)}
          disabled={loading || saving}
          className="min-w-0 flex-1 rounded-xl border border-color bg-dark-bg px-3 py-2 text-sm text-text-light focus:border-[#FFD700] focus:outline-none disabled:opacity-60"
        />
      </div>
    </label>
  )

  return (
    <section className="bg-card-bg border border-[#FFD700]/20 rounded-2xl p-5" aria-labelledby="admin-pricing-heading">
      <div className="mb-4">
        <h3 id="admin-pricing-heading" className="text-sm font-bold text-text-light flex items-center gap-2">
          <Crown size={14} className="text-[#FFD700}" /> Advertised Pricing
        </h3>
        <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
          Monthly tier prices update the escort and tier pages. Featured placement prices also control their M-Pesa charges.
        </p>
      </div>

      {loading ? (
        <p className="py-4 text-xs text-text-muted" role="status">Loading saved prices…</p>
      ) : draft ? (
        <div className="space-y-5">
          <div>
            <h4 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-[#d5b66b]">Monthly profile tiers</h4>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {renderPriceField('Premium / month', draft.profileTiers.premium, value => updateTierPrice('premium', value))}
              {renderPriceField('VIP / month', draft.profileTiers.vip, value => updateTierPrice('vip', value))}
              {renderPriceField('Elite / month', draft.profileTiers.elite, value => updateTierPrice('elite', value))}
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-[#d5b66b]">Featured placement</h4>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {renderPriceField('3 days', draft.featured.threeDay, value => updateFeaturedPrice('threeDay', value))}
              {renderPriceField('Weekly', draft.featured.weekly, value => updateFeaturedPrice('weekly', value))}
              {renderPriceField('Monthly', draft.featured.monthly, value => updateFeaturedPrice('monthly', value))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-color pt-4">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#8B0000] px-5 py-2.5 text-xs font-bold text-white transition-all hover:bg-[#a00000] disabled:opacity-60"
            >
              {saving ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
              {saving ? 'Saving…' : 'Save pricing'}
            </button>
            {saved && <span className="text-xs text-[#28a745]" role="status">Saved. Public prices and featured checkout are updated.</span>}
          </div>
        </div>
      ) : null}

      {error && <p className="mt-3 text-xs text-[#EF4444]" role="alert">{error}</p>}
    </section>
  )
}

function TestAllConnectionsButton() {
  const [status, setStatus] = useState<'idle'|'loading'|'done'>('idle')
  const [results, setResults] = useState<Record<string,{ok:boolean;message:string}>>({})

  const run = async () => {
    setStatus('loading'); setResults({})
    try {
      const data = await adminFetch('/admin/test-connections', { method: 'POST' })
      setResults(data.results ?? {})
    } catch (e: any) {
      setResults({ error: { ok: false, message: e?.message ?? 'Request failed' } })
    }
    setStatus('done')
    setTimeout(() => setStatus('idle'), 12000)
  }

  return (
    <div className="space-y-2">
      <button
        onClick={run}
        disabled={status === 'loading'}
        className="w-full py-3 bg-gradient-to-r from-[#8B0000] to-[#a00000] text-white font-black text-sm rounded-xl hover:from-[#a00000] hover:to-[#8B0000] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
      >
        {status === 'loading' ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <RefreshCw size={14} />}
        {status === 'loading' ? 'Testing…' : 'Test All Connections'}
      </button>
      {status === 'done' && Object.keys(results).length > 0 && (
        <div className="space-y-1.5">
          {Object.entries(results).map(([name, r]) => (
            <div key={name} className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs ${r.ok ? 'bg-[#28a745]/10 border border-[#28a745]/20' : 'bg-[#EF4444]/10 border border-[#EF4444]/20'}`}>
              <span className={`font-bold uppercase tracking-wider w-16 flex-shrink-0 ${r.ok ? 'text-[#28a745]' : 'text-[#EF4444]'}`}>{name}</span>
              <span className={r.ok ? 'text-[#28a745]' : 'text-[#EF4444]'}>{r.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ApiKeyField({ label, placeholder, icon: Icon, hint, settingKey }: { label: string; placeholder: string; icon: React.ComponentType<{size:number;className?:string}>; hint?: string; settingKey?: string }) {
  const [visible, setVisible] = useState(false)
  const [value, setValue] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!settingKey) return
    adminFetch('/admin/settings').then((s: Record<string,string>) => {
      if (s[settingKey]) setValue(s[settingKey])
    }).catch(() => {})
  }, [settingKey])

  const save = async () => {
    if (!value.trim()) return
    setSaving(true); setErr('')
    try {
      if (settingKey) {
        await adminFetch('/admin/settings', { method: 'POST', body: JSON.stringify({ key: settingKey, value }) })
      }
      setSaved(true); setTimeout(() => setSaved(false), 2500)
    } catch {
      setErr('Save failed')
    }
    setSaving(false)
  }
  return (
    <div>
      <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5 flex items-center gap-1.5">
        <Icon size={10} className="text-text-muted" /> {label}
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            type={visible ? 'text' : 'password'}
            value={value}
            onChange={e => setValue(e.target.value)}
            placeholder={placeholder}
            className="w-full pl-3.5 pr-9 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted/40 focus:outline-none focus:border-[#8B0000] transition-all font-mono text-xs"
          />
          <button type="button" onClick={() => setVisible(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-light">
            {visible ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        </div>
        <button
          onClick={save}
          disabled={saving}
          className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${saved ? 'bg-[#28a745] text-white' : 'bg-[#8B0000] text-white hover:bg-[#a00000]'} disabled:opacity-60`}
        >
          {saving ? <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <Save size={11} />}
          {saved ? 'Saved' : 'Save'}
        </button>
      </div>
      {hint && <p className="text-[10px] text-text-muted mt-1">{hint}</p>}
      {err  && <p className="text-[10px] text-[#EF4444] mt-1">{err}</p>}
    </div>
  )
}

function ClientsTab() {
  const [clients, setClients] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError]   = useState('')
  const [actionError, setActionError] = useState('')
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    adminFetch('/admin/users?limit=200')
      .then((data: any[]) => setClients(data))
      .catch(() => setError('Failed to load clients'))
      .finally(() => setLoading(false))
  }, [])

  const deactivate = async (client: any) => {
    const id = String(client.id)
    setActionError('')
    setActionLoading(`deactivate-${id}`)
    try {
      await adminFetch(`/admin/users/${id}/deactivate`, { method: 'POST' })
      setClients(p => p.map(c => String(c.id) === id ? { ...c, is_active: 0 } : c))
    } catch (err: any) {
      setActionError(err?.message || 'Could not deactivate this account.')
    } finally {
      setActionLoading(null)
    }
  }

  const activate = async (client: any) => {
    const id = String(client.id)
    setActionError('')
    setActionLoading(`activate-${id}`)
    try {
      await adminFetch(`/admin/users/${id}/activate`, { method: 'POST' })
      setClients(p => p.map(c => String(c.id) === id ? { ...c, is_active: 1 } : c))
    } catch (err: any) {
      setActionError(err?.message || 'Could not activate this account.')
    } finally {
      setActionLoading(null)
    }
  }

  const approveEscortProfile = async (client: any) => {
    const escortId = client.escort_profile_id
    if (!escortId) return
    setActionError('')
    setActionLoading(`approve-profile-${escortId}`)
    try {
      await adminFetch(`/admin/escorts/${escortId}/verify`, { method: 'POST' })
      setClients(p => p.map(c => String(c.id) === String(client.id)
        ? { ...c, escort_profile_active: 1, escort_profile_verified: 1 }
        : c))
    } catch (err: any) {
      setActionError(err?.message || 'Could not approve this escort profile.')
    } finally {
      setActionLoading(null)
    }
  }

  const deletePermanently = async (client: any) => {
    const id = String(client.id)
    const name = client.display_name || client.username || client.email || `User ${id}`
    if (!window.confirm(`Permanently delete "${name}" and all account data, including any linked escort profile?\n\nThis cannot be undone.`)) return
    setActionError('')
    setActionLoading(`delete-${id}`)
    try {
      const result = await adminFetch(`/admin/users/${id}/permanent/delete`, { method: 'POST' })
      broadcastAccountDeleted(result.deletedUserId ?? id)
      setClients(p => p.filter(c => String(c.id) !== id))
    } catch (err: any) {
      setActionError(err?.message || 'Could not permanently delete this account.')
    } finally {
      setActionLoading(null)
    }
  }

  const viewAs = async (client: any) => {
    setActionError('')
    setActionLoading(`view-${client.id}`)
    try {
      await startAdminViewAs(String(client.id))
    } catch (err: any) {
      setActionError(err?.message || 'Could not open this user session.')
    } finally {
      setActionLoading(null)
    }
  }

  return (
    <div className="bg-card-bg border border-color rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-color flex items-center justify-between">
        <h3 className="text-sm font-bold text-text-light">Registered Users</h3>
        {!loading && <span className="text-[10px] text-text-muted">{clients.length} total</span>}
      </div>
      {actionError && <div role="alert" className="mx-4 mt-4 p-3 bg-[#EF4444]/10 border border-[#EF4444]/20 rounded-xl text-xs text-[#EF4444]">{actionError}</div>}
      {loading && <div className="flex items-center justify-center py-16 gap-2 text-text-muted"><div className="w-4 h-4 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin"/><span className="text-sm">Loading…</span></div>}
      {!loading && error && <div className="m-4 p-3 bg-[#EF4444]/10 border border-[#EF4444]/20 rounded-xl"><p className="text-xs text-[#EF4444]">{error}</p></div>}
      {!loading && !error && (
        <div className="overflow-x-auto admin-responsive-table">
          <table className="w-full text-xs">
            <thead className="bg-dark-bg border-b border-color">
              <tr>{['Name','Email','Role','Phone','Joined','Account','Profile','Actions'].map(h=><th key={h} scope="col" className="px-4 py-3 text-left font-semibold text-text-muted">{h}</th>)}</tr>
            </thead>
            <tbody>
              {clients.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-text-muted">No users yet.</td></tr>}
              {clients.map(c=>(
                <tr key={c.id} className="border-b border-color/40 hover:bg-dark-bg transition-colors">
                  <td data-label="Name" className="px-4 py-3 font-semibold text-text-light">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar className="size-7 border border-color bg-dark-bg">
                        {c.avatar && <AvatarImage src={c.avatar} alt="" className="object-cover" />}
                        <AvatarFallback className="bg-[#8B0000]/15 text-[10px] font-bold text-[#FFD700]">
                          {(c.display_name || c.username || c.email || '?').trim().charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="truncate">{c.display_name || c.username || '—'}</span>
                    </div>
                  </td>
                  <td data-label="Email" className="px-4 py-3 text-text-muted">{c.email}</td>
                  <td data-label="Role" className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.role==='admin'?'bg-[#8B0000]/20 text-[#8B0000]':c.role==='escort'?'bg-[#B8860B]/20 text-[#FFD700]':'bg-[#FFD700]/10 text-[#FFD700]'}`}>{c.role}</span>
                  </td>
                  <td data-label="Phone" className="px-4 py-3 text-text-muted">{c.phone || '—'}</td>
                  <td data-label="Joined" className="px-4 py-3 text-text-muted">{c.created_at ? new Date(c.created_at).toLocaleDateString() : '—'}</td>
                  <td data-label="Account" className="px-4 py-3">
                    <span title="Login account status" className={`text-[10px] font-bold ${c.is_active?'text-[#28a745]':'text-[#EF4444]'}`}>{c.is_active?'Active':'Inactive'}</span>
                  </td>
                  <td data-label="Profile" className="px-4 py-3">
                    {c.role !== 'escort' ? (
                      <span className="text-text-muted">—</span>
                    ) : !c.escort_profile_id ? (
                      <span className="text-[10px] font-semibold text-text-muted">Setup incomplete</span>
                    ) : Boolean(c.escort_profile_active) && Boolean(c.escort_profile_verified) ? (
                      <span className="text-[10px] font-semibold text-[#28a745]">
                        Approved
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-semibold text-[#FFD700]">
                          {Boolean(c.escort_profile_verified) ? 'Inactive profile' : 'Pending review'}
                        </span>
                        <button
                          onClick={() => approveEscortProfile(c)}
                          disabled={actionLoading === `approve-profile-${c.escort_profile_id}`}
                          className="px-2 py-1 bg-[#28a745]/15 text-[#28a745] text-[9px] font-bold rounded-lg border border-[#28a745]/30 hover:bg-[#28a745]/25 disabled:opacity-50"
                          aria-label={`${Boolean(c.escort_profile_verified) ? 'Activate' : 'Approve'} ${c.display_name || c.username || 'escort'} profile`}
                        >
                          {actionLoading === `approve-profile-${c.escort_profile_id}`
                            ? 'Saving…'
                            : Boolean(c.escort_profile_verified) ? 'Activate' : 'Approve'}
                        </button>
                      </div>
                    )}
                  </td>
                  <td data-label="Actions" className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      {c.role !== 'admin' && (
                        <button
                          onClick={() => viewAs(c)}
                          disabled={actionLoading === `view-${c.id}`}
                          title={c.role === 'escort' && !c.escort_profile_id ? 'View profile setup' : 'View As User'}
                          data-testid={`button-view-as-user-${c.id}`}
                          className="p-1.5 text-[#FFD700] rounded-lg hover:bg-dark-bg disabled:opacity-50"
                        >{actionLoading === `view-${c.id}` ? <div className="w-3 h-3 border border-current/40 border-t-current rounded-full animate-spin"/> : <Eye size={13}/>}</button>
                      )}
                      {c.role !== 'admin' && (
                        <>
                          {Boolean(c.is_active) ? (
                            <button
                              onClick={() => deactivate(c)}
                              disabled={actionLoading === `deactivate-${c.id}`}
                              title="Deactivate account"
                              aria-label={`Deactivate ${c.display_name || c.username || 'user'} account`}
                              data-testid={`button-deactivate-user-${c.id}`}
                              className="p-1.5 text-[#FFD700] rounded-lg hover:bg-dark-bg disabled:opacity-50"
                            >{actionLoading === `deactivate-${c.id}` ? <div className="w-3 h-3 border border-current/40 border-t-current rounded-full animate-spin"/> : <XCircle size={13}/>}</button>
                          ) : (
                            <button
                              onClick={() => activate(c)}
                              disabled={actionLoading === `activate-${c.id}`}
                              title="Activate account"
                              aria-label={`Activate ${c.display_name || c.username || 'user'} account`}
                              data-testid={`button-activate-user-${c.id}`}
                              className="p-1.5 text-[#28a745] rounded-lg hover:bg-dark-bg disabled:opacity-50"
                            >{actionLoading === `activate-${c.id}` ? <div className="w-3 h-3 border border-current/40 border-t-current rounded-full animate-spin"/> : <CheckCircle2 size={13}/>}</button>
                          )}
                          <button
                            onClick={() => deletePermanently(c)}
                            disabled={actionLoading === `delete-${c.id}`}
                            title="Permanently delete account"
                            data-testid={`button-delete-user-${c.id}`}
                            className="p-1.5 text-[#EF4444] rounded-lg hover:bg-dark-bg disabled:opacity-50"
                          >{actionLoading === `delete-${c.id}` ? <div className="w-3 h-3 border border-current/40 border-t-current rounded-full animate-spin"/> : <Trash2 size={13}/>}</button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function BookingsTab() {
  const [bookings, setBookings] = useState<any[]>([])
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState('')
  const statusColor: Record<string,string> = { confirmed:'#28a745', pending:'#FFD700', completed:'#6B7280', cancelled:'#EF4444' }

  useEffect(() => {
    setLoading(true)
    adminFetch('/admin/bookings?limit=200')
      .then((data: any[]) => setBookings(data))
      .catch(() => setError('Failed to load bookings'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="bg-card-bg border border-color rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-color flex items-center justify-between">
        <h3 className="text-sm font-bold text-text-light">All Bookings</h3>
        {!loading && <span className="text-[10px] text-text-muted">{bookings.length} total</span>}
      </div>
      {loading && <div className="flex items-center justify-center py-16 gap-2 text-text-muted"><div className="w-4 h-4 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin"/><span className="text-sm">Loading…</span></div>}
      {!loading && error && <div className="m-4 p-3 bg-[#EF4444]/10 border border-[#EF4444]/20 rounded-xl"><p className="text-xs text-[#EF4444]">{error}</p></div>}
      {!loading && !error && (
        <div className="divide-y divide-color/40">
          {bookings.length === 0 && <p className="text-center text-text-muted text-sm py-10">No bookings yet.</p>}
          {bookings.map(b=>(
            <div key={b.id} className="flex items-start sm:items-center gap-3 sm:gap-4 px-3 sm:px-4 py-3 hover:bg-dark-bg transition-colors">
              <div className="min-w-0 flex-1">
                <p className="break-words text-xs font-semibold text-text-light">{b.clientName} → {b.escortName}</p>
                <p className="break-words text-[10px] text-text-muted">{b.date} {b.time} · {b.duration}hr{b.duration>1?'s':''} · {b.type}</p>
                {b.location && <p className="break-words text-[10px] text-text-muted">{b.location}</p>}
              </div>
              <div className="shrink-0 text-right">
                <p className="whitespace-nowrap text-xs font-bold text-[#FFD700]">KES {Number(b.amount).toLocaleString()}</p>
                <span className="text-[9px] font-semibold capitalize px-2 py-0.5 rounded-full" style={{color:statusColor[b.status]??'#aaa',backgroundColor:(statusColor[b.status]??'#aaa')+'20'}}>{b.status}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function PlatformSettingsForm() {
  const keys = [
    { label: 'Platform Name',              key: 'platform_name',      def: 'Wet3 Camp',                              section: 'general' },
    { label: 'Tagline',                    key: 'tagline',            def: "Kenya's #1 Premium Escort Platform",  section: 'general' },
    { label: 'Support Email',              key: 'support_email',      def: 'support@wet3camp.com',                   section: 'general' },
    { label: 'Min Escort Rate (KES)',      key: 'min_rate',           def: '1500',                                   section: 'general' },
    { label: 'Commission %',              key: 'commission_pct',     def: '10',                                     section: 'general' },
    { label: 'Elite Tier Price (KES/mo)', key: 'tier_elite_monthly', def: '8500',                                   section: 'tiers' },
    { label: 'VIP Tier Price (KES/mo)',   key: 'tier_vip_monthly',   def: '4500',                                   section: 'tiers' },
    { label: 'Premium Tier Price (KES/mo)',key:'tier_premium_monthly',def: '2200',                                   section: 'tiers' },
    { label: 'Standard Tier Price (KES/mo)',key:'tier_standard_monthly',def:'0',                                    section: 'tiers' },
    { label: 'Featured 3-Day (KES)',      key: 'featured_3day',      def: '500',                                    section: 'featured' },
    { label: 'Featured Weekly (KES)',     key: 'featured_weekly',    def: '1500',                                   section: 'featured' },
    { label: 'Featured Monthly (KES)',    key: 'featured_monthly',   def: '4500',                                   section: 'featured' },
  ]
  const [values, setValues]   = useState<Record<string,string>>({})
  const [approval, setApproval] = useState(true)
  const [saving, setSaving]   = useState(false)
  const [saved, setSaved]     = useState(false)
  const [err, setErr]         = useState('')

  useEffect(() => {
    adminFetch('/admin/settings').then((s: Record<string,string>) => {
      const v: Record<string,string> = {}
      for (const { key, def } of keys) v[key] = s[key] ?? def
      setValues(v)
      if (s.require_approval !== undefined) setApproval(s.require_approval === '1')
    }).catch(() => {
      const v: Record<string,string> = {}
      for (const { key, def } of keys) v[key] = def
      setValues(v)
    })
  }, [])

  const save = async () => {
    setSaving(true); setErr('')
    try {
      await adminFetch('/admin/settings/bulk', {
        method: 'POST',
        body: JSON.stringify({ ...values, require_approval: approval ? '1' : '0' }),
      })
      setSaved(true); setTimeout(() => setSaved(false), 2500)
    } catch {
      setErr('Failed to save settings')
    }
    setSaving(false)
  }

  const sections = [
    { id: 'general',       label: 'General'                 },
    { id: 'tiers',         label: 'Tier Subscription Prices' },
    { id: 'featured',      label: 'Featured Placement Prices' },
  ]

  return (
    <div className="space-y-6">
      {sections.map(sec => (
        <div key={sec.id} className="space-y-3">
          <p className="text-[10px] font-black text-text-muted uppercase tracking-widest border-b border-color pb-1.5">{sec.label}</p>
          {keys.filter(k => k.section === sec.id).map(({ label, key }) => (
            <div key={key}>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">{label}</label>
              <input
                value={values[key] ?? ''}
                onChange={e => setValues(p => ({ ...p, [key]: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none focus:border-[#8B0000] transition-all"
              />
            </div>
          ))}
        </div>
      ))}
      <div className="flex items-center gap-3 mt-2">
        <input type="checkbox" checked={approval} onChange={e => setApproval(e.target.checked)} id="approval" className="w-3.5 h-3.5 accent-[#8B0000]"/>
        <label htmlFor="approval" className="text-xs text-text-muted cursor-pointer">Require admin approval for new escort registrations</label>
      </div>
      {err && <p className="text-[10px] text-[#EF4444]">{err}</p>}
      <button
        onClick={save}
        disabled={saving}
        className={`px-6 py-2.5 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 ${saved?'bg-[#28a745]':'bg-[#8B0000] hover:bg-[#a00000]'} disabled:opacity-60`}
      >
        {saving ? <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <Save size={12}/>}
        {saved ? '✓ Saved' : 'Save Settings'}
      </button>
    </div>
  )
}

function OverviewStats() {
  const [stats, setStats] = useState<{users:number;escorts:number;pending:number;bookings:number;reviews:number;room_bookings:number}|null>(null)
  useEffect(() => {
    adminFetch('/admin/stats').then(setStats).catch(() => {})
  }, [])
  const items = [
    { icon: Users,      label: 'Total Escorts',  value: stats ? String(stats.escorts)  : '…', color: '#8B0000'  },
    { icon: Users,      label: 'Registered Users',value: stats ? String(stats.users)   : '…', color: '#FFD700'  },
    { icon: Calendar,   label: 'Total Bookings', value: stats ? String(stats.bookings)  : '…', color: '#28a745' },
    { icon: Star,       label: 'Pending Approval',value: stats ? String(stats.pending) : '…', color: '#FFD700'  },
  ]
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {items.map(s => {
        const Icon = s.icon
        return (
          <div key={s.label} className="bg-card-bg border border-color rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-2"><Icon size={14} style={{color:s.color}}/><span className="text-[10px] text-text-muted uppercase tracking-widest">{s.label}</span></div>
            <p className="text-xl font-black text-text-light">{s.value}</p>
          </div>
        )
      })}
    </div>
  )
}

function PendingApprovals() {
  const [escorts, setEscorts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [reviewingEscort, setReviewingEscort] = useState<any>(null)
  const [reviewPhotos, setReviewPhotos] = useState<{profile:string|null; gallery:any[]}>({ profile: null, gallery: [] })
  const [reviewLoading, setReviewLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')

  useEffect(() => {
    fetchAllAdminEscorts('status=pending')
      .then((data: any[]) => setEscorts(data.filter(isPendingAdminEscort)))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const handleApprovalAction = async (id: string, action: 'verify' | 'reject') => {
    setActionLoading(`${id}_${action}`)
    setActionError('')
    setActionNotice('')
    try {
      const result = await adminFetch(`/admin/escorts/${id}/${action}`, { method: 'POST' })
      if (action === 'verify' && result.telegramPromotion) {
        const promotion = result.telegramPromotion
        setActionNotice(promotion.status === 'sent'
          ? 'Approved and posted to the Telegram channel.'
          : promotion.status === 'failed'
            ? `Approved, but the Telegram post failed: ${promotion.message}`
            : `Approved. ${promotion.message}`)
      }
      setEscorts((current) => current.filter((escort) => String(escort.id) !== String(id)))
      if (String(reviewingEscort?.id) === String(id)) setReviewingEscort(null)
    } catch (error: any) {
      setActionError(error?.message || `Could not ${action === 'verify' ? 'approve' : 'reject'} this profile.`)
    } finally {
      setActionLoading(null)
    }
  }

  const openReview = async (e: any) => {
    setReviewingEscort(e)
    setReviewLoading(true)
    try {
      const data = await adminFetch(`/admin/escorts/${e.id}`)
      setReviewPhotos({ profile: data.image ?? null, gallery: Array.isArray(data.gallery) ? data.gallery : [] })
    } catch { setReviewPhotos({ profile: e.image ?? null, gallery: [] }) }
    setReviewLoading(false)
  }

  return (
    <>
      <div className="bg-card-bg border border-color rounded-2xl p-4">
        <h3 className="text-sm font-bold text-text-light mb-3 flex items-center gap-2"><AlertTriangle size={14} className="text-[#FFD700]"/>Pending Approvals</h3>
        {actionError && <p role="alert" data-testid="admin-approval-error" className="mb-3 text-xs text-[#EF4444]">{actionError}</p>}
        {actionNotice && <p role="status" data-testid="admin-telegram-promotion-status" className="mb-3 text-xs text-text-muted">{actionNotice}</p>}
        {loading && <div className="w-4 h-4 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin mx-auto my-4"/>}
        {!loading && escorts.length === 0 && <p className="text-xs text-text-muted">No pending approvals.</p>}
        <div className="space-y-2">
          {escorts.slice(0,5).map(e=>(
            <div key={e.id} data-testid={`row-pending-escort-${e.id}`} className="flex items-center gap-3 p-3 bg-dark-bg rounded-xl border border-color/50">
              {e.image
                ? <img src={e.image} alt={e.name} className="w-8 h-8 rounded-full object-cover flex-shrink-0"/>
                : <div className="w-8 h-8 rounded-full bg-[#8B0000]/20 flex items-center justify-center text-xs font-bold text-[#8B0000] flex-shrink-0">{(e.name||'?').charAt(0)}</div>
              }
              <div className="flex-1 min-w-0"><p className="text-xs font-semibold text-text-light truncate">{e.name}</p><p className="text-[10px] text-text-muted">{e.city||'—'} · {e.tier||'Standard'}</p></div>
              <div className="flex gap-1.5 flex-shrink-0">
                <button data-testid={`button-review-escort-${e.id}`} disabled={reviewLoading || !!actionLoading} onClick={() => openReview(e)} className="px-2.5 py-1 bg-[#FFD700]/10 text-[#FFD700] text-[10px] font-bold rounded-lg border border-[#FFD700]/30 hover:bg-[#FFD700]/20 disabled:opacity-50">Photos</button>
                <button data-testid={`button-approve-escort-${e.id}`} disabled={!!actionLoading} onClick={() => handleApprovalAction(String(e.id), 'verify')} className="px-2.5 py-1 bg-[#28a745]/20 text-[#28a745] text-[10px] font-bold rounded-lg border border-[#28a745]/30 hover:bg-[#28a745]/30 disabled:opacity-50">{actionLoading === `${e.id}_verify` ? 'Approving…' : 'Approve'}</button>
                <button data-testid={`button-reject-escort-${e.id}`} disabled={!!actionLoading} onClick={() => handleApprovalAction(String(e.id), 'reject')} className="px-2.5 py-1 bg-[#EF4444]/20 text-[#EF4444] text-[10px] font-bold rounded-lg border border-[#EF4444]/30 hover:bg-[#EF4444]/30 disabled:opacity-50">{actionLoading === `${e.id}_reject` ? 'Rejecting…' : 'Reject'}</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Photo review modal */}
      {reviewingEscort && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={e => { if (e.target === e.currentTarget) setReviewingEscort(null) }}>
          <div className="bg-card-bg border border-color rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b border-color">
              <div>
                <h3 className="text-sm font-bold text-text-light">{reviewingEscort.name} — Photo Review</h3>
                <p className="text-[10px] text-text-muted">{reviewingEscort.city||'—'} · {reviewingEscort.tier||'standard'} · Review before approving</p>
              </div>
              <button onClick={() => setReviewingEscort(null)} className="p-1.5 text-text-muted hover:text-text-light rounded-lg"><XCircle size={16}/></button>
            </div>
            <div className="p-4 space-y-4">
              {reviewLoading ? (
                <div className="flex items-center justify-center py-12 gap-2 text-text-muted">
                  <div className="w-5 h-5 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin"/>
                  <span className="text-sm">Loading photos…</span>
                </div>
              ) : (
                <>
                  <div>
                    <p className="text-[10px] text-text-muted uppercase tracking-widest mb-2">Profile Photo</p>
                    {reviewPhotos.profile ? (
                      <img src={reviewPhotos.profile} alt="Profile" className="w-32 h-32 object-cover rounded-xl border border-color"/>
                    ) : (
                      <div className="w-32 h-32 rounded-xl border border-dashed border-color bg-dark-bg flex items-center justify-center text-text-muted">
                        <Camera size={24}/>
                      </div>
                    )}
                  </div>
                  {reviewPhotos.gallery.length > 0 && (
                    <div>
                      <p className="text-[10px] text-text-muted uppercase tracking-widest mb-2">Uploaded Photos ({reviewPhotos.gallery.length})</p>
                      <div className="grid grid-cols-3 gap-2">
                        {reviewPhotos.gallery.map((p: any) => (
                          <img key={p.id} src={p.image_url} alt="" className="w-full aspect-square object-cover rounded-xl border border-color"/>
                        ))}
                      </div>
                    </div>
                  )}
                  {!reviewPhotos.profile && reviewPhotos.gallery.length === 0 && (
                    <p className="text-xs text-text-muted text-center py-6">No photos uploaded yet.</p>
                  )}
                </>
              )}
            </div>
            <div className="flex gap-3 p-4 border-t border-color">
              <button data-testid={`button-reject-reviewed-escort-${reviewingEscort.id}`} disabled={!!actionLoading} onClick={() => handleApprovalAction(String(reviewingEscort.id), 'reject')} className="flex-1 py-2.5 bg-[#EF4444]/20 text-[#EF4444] text-sm font-bold rounded-xl border border-[#EF4444]/30 hover:bg-[#EF4444]/30 transition-all disabled:opacity-50">{actionLoading === `${reviewingEscort.id}_reject` ? 'Rejecting…' : 'Reject'}</button>
              <button data-testid={`button-approve-reviewed-escort-${reviewingEscort.id}`} disabled={!!actionLoading} onClick={() => handleApprovalAction(String(reviewingEscort.id), 'verify')} className="flex-1 py-2.5 bg-[#28a745] text-white text-sm font-bold rounded-xl hover:bg-[#1e7e34] transition-all disabled:opacity-50">{actionLoading === `${reviewingEscort.id}_verify` ? 'Approving…' : 'Approve'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function SmtpTestButton() {
  const [status, setStatus] = useState<'idle'|'loading'|'ok'|'err'>('idle')
  const [msg, setMsg] = useState('')
  const [toEmail, setToEmail] = useState('')
  const [dns, setDns] = useState<any>(null)
  const [dnsLoading, setDnsLoading] = useState(false)

  const send = async (recipient?: string) => {
    setStatus('loading'); setMsg('')
    try {
      let data: any
      if (recipient) {
        data = await adminFetch('/admin/test-email-to', { method: 'POST', body: JSON.stringify({ to: recipient }) })
      } else {
        data = await adminFetch('/admin/test-email', { method: 'POST' })
      }
      setStatus('ok'); setMsg(data.message ?? 'Test email sent!')
    } catch (e: any) {
      setStatus('err'); setMsg(e?.message ?? 'SMTP test failed.')
    }
    setTimeout(() => setStatus('idle'), 8000)
  }

  const checkDns = async () => {
    setDnsLoading(true); setDns(null)
    try {
      const data = await adminFetch('/admin/check-email-dns')
      setDns(data)
    } catch (e: any) {
      setDns({ error: e?.message ?? 'DNS check failed' })
    }
    setDnsLoading(false)
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button
          onClick={() => send()}
          disabled={status === 'loading'}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${status==='ok'?'bg-[#28a745] text-white':status==='err'?'bg-[#EF4444] text-white':'bg-[#FFD700]/10 text-[#FFD700] border border-[#FFD700]/30 hover:bg-[#FFD700]/20'}`}
        >
          {status==='loading' ? <div className="w-3 h-3 border-2 border-[#FFD700]/30 border-t-[#FFD700] rounded-full animate-spin" /> : <Mail size={12}/>}
          {status==='loading'?'Sending…':status==='ok'?'✓ Sent':status==='err'?'✕ Failed':'Test (self)'}
        </button>
        <input
          type="email"
          value={toEmail}
          onChange={e => setToEmail(e.target.value)}
          placeholder="or send to another email…"
          className="flex-1 bg-[#1a0000] border border-[#2a0000] rounded-xl px-3 py-2 text-xs text-white placeholder-[#444] focus:outline-none focus:border-[#8B0000]"
        />
        <button
          onClick={() => { if (toEmail.includes('@')) send(toEmail) }}
          disabled={status === 'loading' || !toEmail.includes('@')}
          className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-[#8B0000]/30 text-[#ff6b6b] border border-[#8B0000]/40 hover:bg-[#8B0000]/50 disabled:opacity-40 transition-all whitespace-nowrap"
        >
          <Mail size={11}/> Send
        </button>
      </div>
      {msg && <p className={`text-[10px] ${status==='ok'?'text-[#28a745]':'text-[#EF4444]'}`}>{msg}</p>}

      {/* DNS Deliverability Check */}
      <div className="border-t border-[#1a0000] pt-3">
        <button
          onClick={checkDns}
          disabled={dnsLoading}
          className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold bg-[#FFD700]/10 text-[#FFD700] border border-[#FFD700]/30 hover:bg-[#FFD700]/20 transition-all whitespace-nowrap"
        >
          {dnsLoading ? <div className="w-3 h-3 border-2 border-[#FFD700]/30 border-t-[#FFD700] rounded-full animate-spin" /> : <Globe size={12}/>}
          {dnsLoading ? 'Checking DNS…' : '🔍 Check Email Deliverability (SPF/DKIM/DMARC)'}
        </button>
        {dns && !dns.error && (
          <div className="mt-2 bg-[#080e14] border border-[#1a3a5a]/40 rounded-xl p-3 space-y-2 text-[10px]">
            <div className="flex items-center justify-between">
              <span className="text-[#aaa]">Domain: <strong className="text-white">{dns.domain}</strong></span>
              <span className="text-[#aaa]">Server IP: <strong className="text-white">{dns.serverIp}</strong></span>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${dns.spf?.found ? (dns.spf?.serverIncluded ? 'bg-green-900 text-green-300' : 'bg-yellow-900 text-yellow-300') : 'bg-red-900 text-red-300'}`}>
                SPF {dns.spf?.found ? (dns.spf?.serverIncluded ? '✓ OK' : '⚠ IP missing') : '✕ MISSING'}
              </span>
              <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${dns.dkim?.found ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'}`}>
                DKIM {dns.dkim?.found ? '✓ OK' : '✕ MISSING'}
              </span>
              <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${dns.dmarc?.found ? 'bg-green-900 text-green-300' : 'bg-orange-900 text-orange-300'}`}>
                DMARC {dns.dmarc?.found ? '✓ OK' : '✕ MISSING'}
              </span>
              <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${dns.mx ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'}`}>
                MX {dns.mx ? '✓ OK' : '✕ MISSING'}
              </span>
              {dns.ptr?.record && (
                <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${dns.ptr?.record?.includes(dns.domain) ? 'bg-green-900 text-green-300' : 'bg-yellow-900 text-yellow-300'}`}>
                  PTR {dns.ptr?.record?.includes(dns.domain) ? '✓ OK' : `⚠ ${dns.ptr.record}`}
                </span>
              )}
            </div>
            {dns.spf?.record && <p className="text-[#666] font-mono break-all">SPF: {dns.spf.record}</p>}
            {dns.dmarc?.record && <p className="text-[#666] font-mono break-all">DMARC: {dns.dmarc.record}</p>}
            <p className={`whitespace-pre-wrap leading-relaxed ${dns.ok ? 'text-green-400' : 'text-yellow-300'}`}>{dns.fix}</p>
          </div>
        )}
        {dns?.error && <p className="mt-1 text-[10px] text-red-400">{dns.error}</p>}
      </div>
    </div>
  )
}

function OverviewBulkToggle() {
  const [cities, setCities] = useState<string[]>([])
  const [selectedCity, setSelectedCity] = useState('all')
  const [bulkLoading, setBulkLoading] = useState<'online'|'offline'|null>(null)
  const [feedback, setFeedback] = useState<{msg:string;ok:boolean}|null>(null)

  useEffect(() => {
    adminFetch('/admin/escorts?limit=500').then((data: any) => {
      const arr: string[] = Array.from(new Set(
        (Array.isArray(data) ? data : data?.data ?? []).map((e: any) => e.city).filter(Boolean)
      )).sort() as string[]
      setCities(arr)
    }).catch(() => {})
  }, [])

  const doBulk = async (online: boolean) => {
    setBulkLoading(online ? 'online' : 'offline')
    try {
      const body: Record<string, any> = { online }
      if (selectedCity !== 'all') body.city = selectedCity
      const result = await adminFetch('/admin/escorts/bulk-online', { method: 'PATCH', body: JSON.stringify(body) })
      const label = selectedCity === 'all' ? 'All escorts' : `${selectedCity} escorts`
      setFeedback({ msg: `✓ ${label} set ${online ? 'online' : 'offline'} (${result.affected ?? 0} updated)`, ok: true })
    } catch {
      setFeedback({ msg: 'Failed — check connection', ok: false })
    }
    setBulkLoading(null)
    setTimeout(() => setFeedback(null), 4000)
  }

  return (
    <div className="bg-card-bg border border-color rounded-2xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <Radio size={14} className="text-[#8B0000]" />
        <h3 className="text-sm font-bold text-text-light">Quick Online Status Toggle</h3>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <select
          value={selectedCity}
          onChange={e => setSelectedCity(e.target.value)}
          className="px-3 py-2 bg-dark-bg border border-color rounded-xl text-xs text-text-light focus:outline-none focus:border-[#8B0000] transition-all"
        >
          <option value="all">All Cities</option>
          {cities.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <button
          onClick={() => doBulk(true)}
          disabled={!!bulkLoading}
          className="flex items-center gap-1.5 px-4 py-2 bg-[#28a745] text-white text-xs font-bold rounded-xl hover:bg-[#22a041] disabled:opacity-50 transition-all"
        >
          <Radio size={11} /> {bulkLoading === 'online' ? 'Setting…' : 'All Online'}
        </button>
        <button
          onClick={() => doBulk(false)}
          disabled={!!bulkLoading}
          className="flex items-center gap-1.5 px-4 py-2 bg-dark-bg border border-[#EF4444]/40 text-[#EF4444] text-xs font-bold rounded-xl hover:bg-[#EF4444]/10 disabled:opacity-50 transition-all"
        >
          <WifiOff size={11} /> {bulkLoading === 'offline' ? 'Setting…' : 'All Offline'}
        </button>
      </div>
      {feedback && (
        <p className={`mt-2 text-[11px] font-semibold ${feedback.ok ? 'text-[#28a745]' : 'text-[#EF4444]'}`}>{feedback.msg}</p>
      )}
    </div>
  )
}

function AdminLogin() {
  const [email, setEmail] = useState('admin@wet3camp.com')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { loginWithApi } = useAuth()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('')
    if (!email || !password) { setError('Please fill all fields.'); return }
    setLoading(true)
    const result = await loginWithApi(email, password)
    if (result.success && result.user?.role === 'admin') {
    } else if (result.success) {
      setError('You do not have admin privileges.')
    } else {
      setError(result.error ?? 'Invalid admin credentials.')
    }
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-dark-bg flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#8B0000] to-[#FFD700] flex items-center justify-center mx-auto mb-4 shadow-xl shadow-[#8B0000]/30">
            <Shield size={28} className="text-white" />
          </div>
          <h1 className="text-2xl font-black text-text-light">Admin Access</h1>
          <p className="text-sm text-text-muted mt-1">Restricted area — authorized personnel only</p>
        </div>
        <div className="bg-card-bg border border-color rounded-2xl p-6">
          {error && (
            <div className="mb-4 flex items-center gap-2 p-3 bg-[#EF4444]/10 border border-[#EF4444]/20 rounded-xl">
              <AlertTriangle size={14} className="text-[#EF4444]" />
              <p className="text-xs text-[#EF4444]">{error}</p>
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Admin Email</label>
              <div className="relative"><Mail size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} className="w-full pl-9 pr-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none focus:border-[#8B0000] transition-all"/></div>
            </div>
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Password</label>
              <div className="relative"><Lock size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"/><input type={showPass?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Admin password" className="w-full pl-9 pr-9 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted focus:outline-none focus:border-[#8B0000] transition-all"/><button type="button" onClick={()=>setShowPass(v=>!v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted">{showPass?<EyeOff size={13}/>:<Eye size={13}/>}</button></div>
            </div>
            <button type="submit" disabled={loading} className="w-full py-3 bg-gradient-to-r from-[#8B0000] to-[#a00000] text-white font-bold rounded-xl transition-all shadow-lg shadow-[#8B0000]/30 disabled:opacity-60 flex items-center justify-center gap-2">
              {loading && <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/>}
              {loading?'Authenticating…':'Enter Admin Panel →'}
            </button>
          </form>
          <p className="text-center text-[10px] text-text-muted mt-4">Use the admin credentials you set up via /api/auth/setup-admin</p>
        </div>
      </div>
    </div>
  )
}

function OnlineToggle({ id, online, onToggle }: { id: string; online: boolean; onToggle: (id: string, val: boolean) => void }) {
  const [loading, setLoading] = useState(false)
  const toggle = async () => {
    setLoading(true)
    try {
      await adminFetch(`/admin/escorts/${id}/online`, { method: 'PATCH', body: JSON.stringify({ online: !online }) })
      onToggle(id, !online)
    } catch {}
    setLoading(false)
  }
  return (
    <button
      onClick={toggle}
      disabled={loading}
      title={online ? 'Set offline' : 'Set online'}
      className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 transition-colors duration-200 focus:outline-none disabled:opacity-50 ${online ? 'bg-[#28a745] border-[#28a745]' : 'bg-gray-600 border-gray-600'}`}
    >
      <span className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow transform transition-transform duration-200 mt-px ${online ? 'translate-x-3.5' : 'translate-x-0.5'}`} />
    </button>
  )
}

function BulkOnlinePanel({ escorts, onBulkToggle }: { escorts: AdminEscort[]; onBulkToggle: (city: string | null, online: boolean, affected: number) => void }) {
  const cities = Array.from(new Set(escorts.map(e => e.city).filter(Boolean))).sort()
  const [selectedCity, setSelectedCity] = useState<string>('all')
  const [bulkLoading, setBulkLoading] = useState<'online' | 'offline' | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const doBulk = async (online: boolean) => {
    setBulkLoading(online ? 'online' : 'offline')
    setFeedback(null)
    try {
      const body: Record<string, unknown> = { online }
      if (selectedCity !== 'all') body.city = selectedCity
      const result = await adminFetch('/admin/escorts/bulk-online', {
        method: 'PATCH',
        body: JSON.stringify(body),
      })
      const label = selectedCity === 'all' ? 'All escorts' : `All ${selectedCity} escorts`
      setFeedback(`✓ ${label} set ${online ? 'online' : 'offline'} (${result.affected} updated)`)
      onBulkToggle(selectedCity === 'all' ? null : selectedCity, online, result.affected)
    } catch {
      setFeedback('Failed to update. Check your connection.')
    }
    setBulkLoading(null)
    setTimeout(() => setFeedback(null), 4000)
  }

  const cityCount = selectedCity === 'all'
    ? escorts.length
    : escorts.filter(e => e.city === selectedCity).length
  const cityOnline = selectedCity === 'all'
    ? escorts.filter(e => Boolean(e.online)).length
    : escorts.filter(e => e.city === selectedCity && Boolean(e.online)).length

  return (
    <div className="bg-card-bg border border-[#28a745]/20 rounded-2xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <Radio size={13} className="text-[#28a745]" />
        <h3 className="text-sm font-bold text-text-light">Bulk Online Toggle</h3>
        <span className="text-[10px] text-text-muted ml-1">Set all escorts in a city online or offline at once</span>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <select
          value={selectedCity}
          onChange={e => setSelectedCity(e.target.value)}
          className="px-3 py-2 bg-dark-bg border border-color rounded-xl text-xs text-text-light focus:outline-none focus:border-[#28a745] transition-all min-w-[160px]"
        >
          <option value="all">All Cities ({escorts.length})</option>
          {cities.map(city => {
            const count = escorts.filter(e => e.city === city).length
            const online = escorts.filter(e => e.city === city && Boolean(e.online)).length
            return <option key={city} value={city}>{city} — {online}/{count} online</option>
          })}
        </select>
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-dark-bg border border-color rounded-xl">
          <Radio size={10} className="text-[#28a745]" />
          <span className="text-[10px] text-text-muted">{cityOnline}/{cityCount} online</span>
        </div>
        <button
          onClick={() => doBulk(true)}
          disabled={!!bulkLoading}
          className="flex items-center gap-1.5 px-4 py-2 bg-[#28a745] hover:bg-[#22a03a] text-white text-xs font-bold rounded-xl transition-all disabled:opacity-50"
        >
          {bulkLoading === 'online' ? <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Radio size={12} />}
          All Online
        </button>
        <button
          onClick={() => doBulk(false)}
          disabled={!!bulkLoading}
          className="flex items-center gap-1.5 px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white text-xs font-bold rounded-xl transition-all disabled:opacity-50"
        >
          {bulkLoading === 'offline' ? <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <WifiOff size={12} />}
          All Offline
        </button>
        {feedback && (
          <span className={`text-xs font-semibold px-3 py-1.5 rounded-xl border ${feedback.startsWith('✓') ? 'text-[#28a745] bg-[#28a745]/10 border-[#28a745]/30' : 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/30'}`}>
            {feedback}
          </span>
        )}
      </div>
    </div>
  )
}

function EditEscortModal({ escort, onClose, onSaved }: { escort: AdminEscort; onClose: () => void; onSaved: (e: any) => void }) {
  const [form, setForm] = useState({
    name: escort.name ?? '',
    city: escort.city ?? '',
    area: '',
    age: '',
    tier: escort.tier ?? 'standard',
    bio: '',
    whatsapp: '',
    telegram: '',
    gender: 'Female',
    price_incall: '',
    price_outcall: '',
    price_incall_overnight: '',
    price_outcall_overnight: '',
    price_video: '',
    image: escort.image ?? '',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [photoUploading, setPhotoUploading] = useState(false)
  const photoRef = useRef<HTMLInputElement>(null)
  const [gallery, setGallery] = useState<any[]>([])
  const [galleryUploading, setGalleryUploading] = useState(false)
  const [deletingPhoto, setDeletingPhoto] = useState<string|null>(null)
  const [settingProfile, setSettingProfile] = useState<string|null>(null)
  const galleryRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    adminFetch(`/admin/escorts/${escort.id}`)
      .then((data: any) => {
        setForm({
          name: data.name ?? '',
          city: data.city ?? '',
          area: data.area ?? '',
          age: data.age ? String(data.age) : '',
          tier: data.tier ?? 'standard',
          bio: data.bio ?? '',
          whatsapp: data.whatsapp ?? '',
          telegram: data.telegram ?? '',
          gender: data.gender ?? 'Female',
          price_incall: data.price_incall ? String(data.price_incall) : '',
          price_outcall: data.price_outcall ? String(data.price_outcall) : '',
          price_incall_overnight: data.price_incall_overnight ? String(data.price_incall_overnight) : '',
          price_outcall_overnight: data.price_outcall_overnight ? String(data.price_outcall_overnight) : '',
          price_video: data.price_video ? String(data.price_video) : '',
          image: data.image ?? '',
        })
        setGallery(Array.isArray(data.gallery) ? data.gallery : [])
      })
      .catch(() => setError('Could not load escort details.'))
      .finally(() => setLoading(false))
  }, [escort.id])

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setGalleryUploading(true)
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = reject
        reader.onload = () => {
          const img = new Image()
          img.onerror = reject
          img.onload = () => {
            const scale = Math.min(1, 1200 / Math.max(img.width, img.height))
            const canvas = document.createElement('canvas')
            canvas.width = Math.round(img.width * scale)
            canvas.height = Math.round(img.height * scale)
            canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
            resolve(canvas.toDataURL('image/jpeg', 0.85))
          }
          img.src = reader.result as string
        }
        reader.readAsDataURL(file)
      })
      const uploadData = await adminFetch('/upload', { method: 'POST', body: JSON.stringify({ data: base64, filename: file.name, type: 'admin-gallery' }) })
      if (uploadData?.url) {
        const updated = await adminFetch(`/admin/escorts/${escort.id}/gallery`, {
          method: 'POST',
          body: JSON.stringify({ image_url: uploadData.url })
        })
        setGallery(Array.isArray(updated) ? updated : [])
      }
    } catch (err: any) { setError(err?.message || 'Gallery upload failed.') }
    setGalleryUploading(false)
    e.target.value = ''
  }

  const deleteGalleryPhoto = async (photoId: string) => {
    setDeletingPhoto(photoId)
    try {
      const data = await adminFetch(`/admin/escorts/${escort.id}/gallery/${photoId}/delete`, { method: 'POST' })
      if (Array.isArray(data.gallery)) {
        setGallery(data.gallery)
      } else {
        setGallery(g => g.filter(p => String(p.id) !== photoId))
      }
      if (data.image !== undefined) setForm(f => ({ ...f, image: data.image ?? '' }))
    } catch (err: any) { setError(err?.message || 'Failed to delete photo.') }
    setDeletingPhoto(null)
  }

  const setAsProfilePhoto = async (photoId: string) => {
    setSettingProfile(photoId)
    try {
      const data = await adminFetch(`/admin/escorts/${escort.id}/gallery/${photoId}/set-profile`, { method: 'POST' })
      if (data?.image) setForm(f => ({ ...f, image: data.image }))
      if (Array.isArray(data?.gallery)) setGallery(data.gallery)
    } catch (err: any) { setError(err?.message || 'Failed to set profile photo.') }
    setSettingProfile(null)
  }

  const compressImage = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = reject
      reader.onload = () => {
        const img = new Image()
        img.onerror = reject
        img.onload = () => {
          const scale = Math.min(1, 1200 / Math.max(img.width, img.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.round(img.width * scale)
          canvas.height = Math.round(img.height * scale)
          canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
          resolve(canvas.toDataURL('image/jpeg', 0.85))
        }
        img.src = reader.result as string
      }
      reader.readAsDataURL(file)
    })

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setPhotoUploading(true); setError('')
    try {
      const base64 = await compressImage(file)
      const data = await adminFetch('/upload', { method: 'POST', body: JSON.stringify({ data: base64, filename: file.name, type: 'admin-profile' }) })
      if (data?.url) setForm(f => ({ ...f, image: data.url }))
    } catch (err: any) { setError(err?.message || 'Photo upload failed.') }
    setPhotoUploading(false)
    e.target.value = ''
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) { setError('Name is required.'); return }
    const nullableInt = (value: string) => {
      if (!value.trim()) return null
      const parsed = Number.parseInt(value, 10)
      return Number.isFinite(parsed) ? parsed : null
    }
    setSaving(true); setError('')
    try {
      const data = await adminFetch(`/admin/escorts/${escort.id}/update`, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          age: nullableInt(form.age),
          price_incall: nullableInt(form.price_incall),
          price_outcall: nullableInt(form.price_outcall),
          price_incall_overnight: nullableInt(form.price_incall_overnight),
          price_outcall_overnight: nullableInt(form.price_outcall_overnight),
          price_video: nullableInt(form.price_video),
        }),
      })
      onSaved(data)
    } catch (err: any) {
      setError(err?.message ?? 'Failed to save changes.')
    } finally {
      setSaving(false)
    }
  }

  const inputCls = 'w-full min-w-0 px-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted/50 focus:outline-none focus:border-[#8B0000] transition-all'
  const priceCls = 'w-full min-w-0 px-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted/50 focus:outline-none focus:border-[#FFD700] transition-all'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-2 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-edit-escort-title"
        data-testid="admin-edit-escort-dialog"
        className="flex max-h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-color bg-card-bg sm:max-h-[calc(100dvh-2rem)]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-color p-3 sm:p-5">
          <h3 id="admin-edit-escort-title" className="flex min-w-0 items-center gap-2 break-words text-sm font-bold text-text-light">
            <Edit2 size={14} className="shrink-0 text-[#8B0000]"/>Edit — {escort.name}
          </h3>
          <button type="button" onClick={onClose} aria-label="Close edit escort dialog" data-testid="admin-edit-escort-close" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-text-muted hover:text-text-light">
            <XCircle size={16}/>
          </button>
        </div>
        {loading ? (
          <div className="flex min-h-0 flex-1 items-center justify-center gap-2 overflow-y-auto py-16 text-text-muted">
            <div className="w-5 h-5 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin"/>
            <span className="text-sm">Loading…</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} data-testid="admin-edit-escort-form" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3 sm:p-5">
            {error && <p role="alert" aria-live="polite" data-testid="admin-edit-escort-error" className="break-words rounded-lg bg-[#EF4444]/10 px-3 py-2 text-xs text-[#EF4444]">{error}</p>}

            {/* Profile Photo */}
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-2">Profile Photo</label>
              <div className="flex items-center gap-3">
                {form.image ? (
                  <div className="relative w-16 h-16 rounded-xl overflow-hidden border border-[#28a745]/40 flex-shrink-0">
                    <img src={form.image} alt="Preview" className="w-full h-full object-cover"/>
                    <button type="button" onClick={() => setForm(f => ({ ...f, image: '' }))} aria-label="Remove profile photo" className="absolute right-0.5 top-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-red-600"><XCircle size={13}/></button>
                  </div>
                ) : (
                  <div className="w-16 h-16 rounded-xl border border-dashed border-color bg-dark-bg flex items-center justify-center text-text-muted flex-shrink-0"><Camera size={18}/></div>
                )}
                <label className={`flex-1 flex items-center justify-center gap-2 py-2.5 border border-dashed rounded-xl text-xs font-semibold cursor-pointer transition-all ${photoUploading ? 'border-color text-text-muted opacity-60' : 'border-[#8B0000]/40 text-text-muted hover:border-[#8B0000] hover:text-text-light'}`}>
                  <input ref={photoRef} type="file" accept="image/*" className="hidden" disabled={photoUploading} onChange={handlePhotoUpload}/>
                  {photoUploading ? <><div className="w-3 h-3 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin"/>Uploading…</> : <><Camera size={13}/>{form.image ? 'Change Photo' : 'Upload Photo'}</>}
                </label>
              </div>
            </div>

            {/* Gallery Management */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-[10px] text-text-muted uppercase tracking-widest">Gallery Photos ({gallery.length})</label>
                <label className={`flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 text-[10px] font-bold cursor-pointer transition-all ${galleryUploading ? 'bg-dark-bg text-text-muted opacity-60' : 'bg-[#8B0000]/20 text-[#8B0000] hover:bg-[#8B0000]/30 border border-[#8B0000]/30'}`}>
                  <input ref={galleryRef} type="file" accept="image/*" className="hidden" disabled={galleryUploading} onChange={handleGalleryUpload}/>
                  {galleryUploading ? <><div className="w-2.5 h-2.5 border-2 border-[#8B0000]/30 border-t-[#8B0000] rounded-full animate-spin"/>Adding…</> : <><Plus size={10}/>Add Photo</>}
                </label>
              </div>
              {gallery.length === 0 ? (
                <div className="border border-dashed border-color rounded-xl py-6 flex items-center justify-center text-text-muted text-xs">No gallery photos yet</div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {gallery.map(p => {
                    const pid = String(p.id)
                    const isCurrentProfile = p.image_url === form.image
                    return (
                      <div key={pid} className={`relative group rounded-xl overflow-hidden border aspect-square ${isCurrentProfile ? 'border-[#28a745]' : 'border-color'}`}>
                        <img src={p.image_url} alt="" className="w-full h-full object-cover"/>
                        {isCurrentProfile && (
                          <div className="absolute left-1 top-1 z-10 rounded-full bg-[#28a745] px-1.5 py-0.5 text-[8px] font-bold text-white">Profile</div>
                        )}
                        {/* Keep gallery actions available on touch devices; reveal on hover for desktop. */}
                        <div className="absolute inset-0 flex flex-col items-center justify-end gap-1.5 bg-gradient-to-t from-black/90 via-black/35 to-transparent p-2 opacity-100 transition-opacity sm:justify-center sm:bg-black/60 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100">
                          {!isCurrentProfile && (
                            <button
                              type="button"
                              disabled={settingProfile === pid}
                              onClick={() => setAsProfilePhoto(pid)}
                              className="min-h-9 w-full rounded-lg bg-[#28a745] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:bg-[#1e7e34] disabled:opacity-60"
                            >
                              {settingProfile === pid ? '…' : 'Set Profile'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={deletingPhoto === pid}
                            onClick={() => deleteGalleryPhoto(pid)}
                            className="min-h-9 w-full rounded-lg bg-[#EF4444] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:bg-[#c62828] disabled:opacity-60"
                          >
                            {deletingPhoto === pid ? '…' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Name *</label>
                <input value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} placeholder="e.g. Amara K." className={inputCls}/>
              </div>
              <div className="min-w-0">
                <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Gender</label>
                <select value={form.gender} onChange={e=>setForm(f=>({...f,gender:e.target.value}))} className={inputCls}>
                  {['Female','Male','Trans Woman','Trans Man','Non-Binary'].map(g=><option key={g}>{g}</option>)}
                </select>
              </div>
              <div className="min-w-0">
                <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">City</label>
                <input value={form.city} onChange={e=>setForm(f=>({...f,city:e.target.value}))} placeholder="e.g. Nairobi" className={inputCls}/>
              </div>
              <div className="min-w-0">
                <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Area / Estate</label>
                <input value={form.area} onChange={e=>setForm(f=>({...f,area:e.target.value}))} placeholder="e.g. Westlands" className={inputCls}/>
              </div>
              <div className="min-w-0">
                <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Age</label>
                <input type="number" min="18" max="70" value={form.age} onChange={e=>setForm(f=>({...f,age:e.target.value}))} placeholder="e.g. 24" className={inputCls}/>
              </div>
              <div className="min-w-0">
                <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Tier</label>
                <select value={form.tier} onChange={e=>setForm(f=>({...f,tier:e.target.value}))} className={inputCls}>
                  {['standard','premium','vip','elite'].map(t=><option key={t} value={t}>{t.charAt(0).toUpperCase()+t.slice(1)}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Bio</label>
              <textarea rows={3} value={form.bio} onChange={e=>setForm(f=>({...f,bio:e.target.value}))} placeholder="Short profile bio…" className={inputCls + ' resize-none'}/>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">WhatsApp</label>
                <input value={form.whatsapp} onChange={e=>setForm(f=>({...f,whatsapp:e.target.value}))} placeholder="+254712345678" className={inputCls}/>
              </div>
              <div className="min-w-0">
                <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Telegram</label>
                <input value={form.telegram} onChange={e=>setForm(f=>({...f,telegram:e.target.value}))} placeholder="@handle" className={inputCls}/>
              </div>
            </div>

            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-2">Rates (KES)</label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {[
                  { label: 'Incall / hr', key: 'price_incall' as const },
                  { label: 'Outcall / hr', key: 'price_outcall' as const },
                  { label: 'Incall Overnight', key: 'price_incall_overnight' as const },
                  { label: 'Outcall Overnight', key: 'price_outcall_overnight' as const },
                  { label: 'Video Call', key: 'price_video' as const },
                ].map(({ label, key }) => (
                  <div key={key}>
                    <label className="text-[9px] text-text-muted uppercase tracking-widest block mb-1">{label}</label>
                    <input type="number" min="0" value={form[key]} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))} placeholder="0" className={priceCls}/>
                  </div>
                ))}
              </div>
            </div>

            <div className="sticky bottom-0 -mx-3 -mb-3 grid grid-cols-1 gap-2 border-t border-color bg-card-bg/95 px-3 py-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:grid-cols-2 sm:px-5 sm:py-4">
              <button type="button" onClick={onClose} data-testid="admin-edit-escort-cancel" className="min-h-11 rounded-xl border border-color py-2.5 text-sm text-text-muted transition-all hover:border-text-muted/50">Cancel</button>
              <button type="submit" disabled={saving} data-testid="admin-edit-escort-save" className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#8B0000] py-2.5 text-sm font-bold text-white transition-all hover:bg-[#a00000] disabled:opacity-60">
                {saving ? <><div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"/>Saving…</> : <><Save size={13}/>Save Changes</>}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

function AddEscortModal({ onClose, onCreated }: { onClose: () => void; onCreated: (e: any) => void }) {
  const [form, setForm] = useState({
    name: '', city: '', area: '', age: '', tier: 'standard',
    bio: '', whatsapp: '', telegram: '', gender: 'Female',
    price_incall: '', price_outcall: '',
    price_incall_overnight: '', price_outcall_overnight: '',
    price_video: '', image: '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [photoUploading, setPhotoUploading] = useState(false)
  const photoRef = useRef<HTMLInputElement>(null)

  const [citySuggestions, setCitySuggestions] = useState<string[]>([])
  const [showCitySugg, setShowCitySugg] = useState(false)
  const cityPickedRef = useRef(false)

  useEffect(() => {
    if (cityPickedRef.current || !form.city || form.city.length < 2) { setCitySuggestions([]); return }
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(form.city)}&format=json&addressdetails=1&limit=6&countrycodes=ke`)
        const data = await r.json()
        const names: string[] = []
        for (const d of data) {
          const a = d.address ?? {}
          const n = a.city || a.town || a.village || a.county || d.display_name.split(',')[0]
          if (n && !names.includes(n)) names.push(n)
        }
        setCitySuggestions(names.slice(0, 5))
        setShowCitySugg(names.length > 0)
      } catch {}
    }, 450)
    return () => clearTimeout(t)
  }, [form.city])

  const compressImage = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = reject
      reader.onload = () => {
        const img = new Image()
        img.onerror = reject
        img.onload = () => {
          const scale = Math.min(1, 1200 / Math.max(img.width, img.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.round(img.width * scale)
          canvas.height = Math.round(img.height * scale)
          canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
          resolve(canvas.toDataURL('image/jpeg', 0.85))
        }
        img.src = reader.result as string
      }
      reader.readAsDataURL(file)
    })

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setPhotoUploading(true); setError('')
    try {
      const base64 = await compressImage(file)
      const data = await adminFetch('/upload', { method: 'POST', body: JSON.stringify({ data: base64, filename: file.name, type: 'gallery' }) })
      if (data?.url) setForm(f => ({ ...f, image: data.url }))
    } catch { setError('Photo upload failed.') }
    setPhotoUploading(false)
    e.target.value = ''
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.city) { setError('Name and city are required.'); return }
    setSaving(true); setError('')
    try {
      const data = await adminFetch('/admin/escorts', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          age: form.age ? parseInt(form.age) : 0,
          price_incall:           form.price_incall           ? parseInt(form.price_incall)           : 0,
          price_outcall:          form.price_outcall          ? parseInt(form.price_outcall)          : 0,
          price_incall_overnight: form.price_incall_overnight ? parseInt(form.price_incall_overnight) : 0,
          price_outcall_overnight:form.price_outcall_overnight? parseInt(form.price_outcall_overnight): 0,
          price_video:            form.price_video            ? parseInt(form.price_video)            : 0,
        }),
      })
      onCreated(data)
      onClose()
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create escort.')
    }
    setSaving(false)
  }

  const inputCls = 'w-full px-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted/50 focus:outline-none focus:border-[#8B0000] transition-all'
  const priceCls = 'w-full px-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted/50 focus:outline-none focus:border-[#FFD700] transition-all'

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-start justify-center p-4 overflow-y-auto" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="bg-card-bg border border-color rounded-2xl w-full max-w-lg my-4">
        <div className="flex items-center justify-between p-5 border-b border-color">
          <h3 className="text-sm font-bold text-text-light flex items-center gap-2"><Plus size={14} className="text-[#8B0000]"/>Add Escort Profile</h3>
          <button onClick={onClose} className="p-1.5 text-text-muted hover:text-text-light rounded-lg"><XCircle size={16}/></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && <p className="text-xs text-[#EF4444] bg-[#EF4444]/10 px-3 py-2 rounded-lg">{error}</p>}

          {/* Profile Photo */}
          <div>
            <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-2">Profile Photo</label>
            <div className="flex items-center gap-3">
              {form.image ? (
                <div className="relative w-16 h-16 rounded-xl overflow-hidden border border-[#28a745]/40 flex-shrink-0">
                  <img src={form.image} alt="Preview" className="w-full h-full object-cover"/>
                  <button type="button" onClick={() => setForm(f => ({ ...f, image: '' }))} className="absolute top-0.5 right-0.5 w-5 h-5 bg-black/70 rounded-full flex items-center justify-center text-white hover:bg-red-600 transition-colors"><XCircle size={10}/></button>
                </div>
              ) : (
                <div className="w-16 h-16 rounded-xl border border-dashed border-color bg-dark-bg flex items-center justify-center text-text-muted flex-shrink-0"><Camera size={18}/></div>
              )}
              <label className={`flex-1 flex items-center justify-center gap-2 py-2.5 border border-dashed rounded-xl text-xs font-semibold cursor-pointer transition-all ${photoUploading ? 'border-color text-text-muted opacity-60' : 'border-[#8B0000]/40 text-text-muted hover:border-[#8B0000] hover:text-text-light'}`}>
                <input ref={photoRef} type="file" accept="image/*" className="hidden" disabled={photoUploading} onChange={handlePhotoUpload}/>
                {photoUploading ? <><div className="w-3 h-3 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin"/>Uploading…</> : <><Camera size={13}/>{form.image ? 'Change Photo' : 'Upload Photo'}</>}
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Name *</label>
              <input value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} placeholder="e.g. Amara K." className={inputCls}/>
            </div>
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Gender</label>
              <select value={form.gender} onChange={e=>setForm(f=>({...f,gender:e.target.value}))} className={inputCls}>
                {['Female','Male','Trans Woman','Trans Man','Non-Binary'].map(g=><option key={g}>{g}</option>)}
              </select>
            </div>
            {/* City with geocoding */}
            <div className="relative">
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">City *</label>
              <input
                value={form.city}
                onChange={e => { cityPickedRef.current = false; setForm(f => ({...f, city: e.target.value})) }}
                onBlur={() => setTimeout(() => setShowCitySugg(false), 150)}
                placeholder="Type city name…"
                className={inputCls}
                autoComplete="off"
              />
              {showCitySugg && citySuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-card-bg border border-color rounded-xl shadow-xl z-50 overflow-hidden">
                  {citySuggestions.map(s => (
                    <button key={s} type="button" className="w-full text-left px-3 py-2 text-xs text-text-light hover:bg-dark-bg border-b border-color/30 last:border-0 transition-colors"
                      onMouseDown={() => { cityPickedRef.current = true; setForm(f => ({...f, city: s})); setShowCitySugg(false) }}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Area / Estate</label>
              <input value={form.area} onChange={e=>setForm(f=>({...f,area:e.target.value}))} placeholder="e.g. Westlands" className={inputCls}/>
            </div>
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Age</label>
              <input type="number" min="18" max="70" value={form.age} onChange={e=>setForm(f=>({...f,age:e.target.value}))} placeholder="e.g. 24" className={inputCls}/>
            </div>
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Tier</label>
              <select value={form.tier} onChange={e=>setForm(f=>({...f,tier:e.target.value}))} className={inputCls}>
                {['standard','premium','vip','elite'].map(t=><option key={t} value={t}>{t.charAt(0).toUpperCase()+t.slice(1)}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Bio</label>
            <textarea value={form.bio} onChange={e=>setForm(f=>({...f,bio:e.target.value}))} rows={3} placeholder="Short profile description…" className={`${inputCls} resize-none`}/>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">WhatsApp</label>
              <input value={form.whatsapp} onChange={e=>setForm(f=>({...f,whatsapp:e.target.value}))} placeholder="254712345678" className={inputCls}/>
            </div>
            <div>
              <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Telegram</label>
              <input value={form.telegram} onChange={e=>setForm(f=>({...f,telegram:e.target.value}))} placeholder="@username" className={inputCls}/>
            </div>
          </div>

          {/* Pricing — 2-column incall/outcall grid */}
          <div>
            <p className="text-[10px] text-text-muted uppercase tracking-widest mb-2 border-b border-color pb-1.5">Pricing (KES)</p>
            {/* Header row */}
            <div className="grid grid-cols-2 gap-3 mb-1">
              <p className="text-[10px] font-bold text-[#8B0000] uppercase tracking-widest text-center">Incall</p>
              <p className="text-[10px] font-bold text-[#FFD700] uppercase tracking-widest text-center">Outcall</p>
            </div>
            {/* Short 1hr */}
            <p className="text-[9px] text-text-muted uppercase tracking-widest mb-1 mt-2">Short (1hr)</p>
            <div className="grid grid-cols-2 gap-3">
              <input type="number" value={form.price_incall} onChange={e=>setForm(f=>({...f,price_incall:e.target.value}))} placeholder="e.g. 3000" className={priceCls}/>
              <input type="number" value={form.price_outcall} onChange={e=>setForm(f=>({...f,price_outcall:e.target.value}))} placeholder="e.g. 5000" className={priceCls}/>
            </div>
            {/* Overnight */}
            <p className="text-[9px] text-text-muted uppercase tracking-widest mb-1 mt-3">Overnight</p>
            <div className="grid grid-cols-2 gap-3">
              <input type="number" value={form.price_incall_overnight} onChange={e=>setForm(f=>({...f,price_incall_overnight:e.target.value}))} placeholder="e.g. 20000" className={priceCls}/>
              <input type="number" value={form.price_outcall_overnight} onChange={e=>setForm(f=>({...f,price_outcall_overnight:e.target.value}))} placeholder="e.g. 25000" className={priceCls}/>
            </div>
            {/* Video Call */}
            <p className="text-[9px] text-text-muted uppercase tracking-widest mb-1 mt-3">Video Call</p>
            <input type="number" value={form.price_video} onChange={e=>setForm(f=>({...f,price_video:e.target.value}))} placeholder="e.g. 1500" className={priceCls}/>
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-color text-text-muted text-sm rounded-xl hover:bg-dark-bg transition-all">Cancel</button>
            <button type="submit" disabled={saving || photoUploading} className="flex-1 py-2.5 bg-[#8B0000] text-white text-sm font-bold rounded-xl hover:bg-[#a00000] disabled:opacity-60 transition-all flex items-center justify-center gap-2">
              {saving && <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"/>}
              {saving ? 'Creating…' : 'Create Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ReportsTab() {
  const [reports, setReports] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState<number | null>(null)
  const [feedReports, setFeedReports] = useState<any[]>([])
  const [feedLoading, setFeedLoading] = useState(true)
  const [feedError, setFeedError] = useState('')
  const [feedUpdating, setFeedUpdating] = useState<number | null>(null)

  useEffect(() => {
    setLoading(true)
    adminFetch('/admin/reports')
      .then((data: any[]) => setReports(Array.isArray(data) ? data : []))
      .catch(() => setReports([]))
      .finally(() => setLoading(false))
    setFeedLoading(true)
    adminFetch('/admin/feed-post-reports')
      .then((data: any[]) => { setFeedReports(Array.isArray(data) ? data : []); setFeedError('') })
      .catch((error: Error) => setFeedError(error.message || 'Could not load feed reports.'))
      .finally(() => setFeedLoading(false))
  }, [])

  const updateStatus = async (id: number, status: string) => {
    setUpdating(id)
    try {
      await adminFetch(`/admin/reports/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      setReports(p => p.map(r => r.id === id ? { ...r, status } : r))
    } catch {}
    setUpdating(null)
  }

  const statusColor: Record<string, string> = {
    pending: '#FFD700',
    reviewed: '#FFD700',
    dismissed: '#6B7280',
    actioned: '#EF4444',
  }

  const updateFeedStatus = async (id: number, status: string) => {
    setFeedUpdating(id)
    setFeedError('')
    try {
      await adminFetch(`/admin/feed-post-reports/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      })
      setFeedReports(current => current.map(report => report.id === id
        ? { ...report, status, post_is_active: status === 'actioned' ? 0 : report.post_is_active }
        : report
      ))
    } catch (error) {
      setFeedError(error instanceof Error ? error.message : 'Could not update feed report.')
    } finally {
      setFeedUpdating(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-text-muted">Profile reports submitted by users. Review and take action as needed.</p>
        <span className="shrink-0 self-start px-3 py-1 bg-[#EF4444]/10 border border-[#EF4444]/20 text-[#EF4444] text-xs font-bold rounded-xl">
          {reports.filter(r => r.status === 'pending').length} pending
        </span>
      </div>
      {loading ? (
        <div className="text-center py-10 text-xs text-text-muted">Loading reports…</div>
      ) : reports.length === 0 ? (
        <div className="text-center py-10 text-xs text-text-muted">No reports yet.</div>
      ) : (
        <div className="bg-card-bg border border-color rounded-2xl overflow-hidden">
          <div className="admin-table-scroll admin-responsive-table">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-color bg-dark-bg">
                {['Escort','Reporter','Reason','Details','Status','Date','Actions'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left text-[10px] font-bold text-text-muted uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reports.map((r, i) => (
                <tr key={r.id} className={`border-b border-color hover:bg-dark-bg/50 transition-colors ${i % 2 === 0 ? '' : 'bg-dark-bg/20'}`}>
                  <td data-label="Escort" className="px-3 py-2.5">
                    <p className="font-semibold text-text-light">{r.escort_name ?? `#${r.escort_id}`}</p>
                    {r.escort_city && <p className="text-[10px] text-text-muted">{r.escort_city}</p>}
                  </td>
                  <td data-label="Reporter" className="px-3 py-2.5 text-text-muted">
                    {r.reporter_name ? <><p>{r.reporter_name}</p><p className="text-[10px]">{r.reporter_email}</p></> : <span className="italic">Anonymous</span>}
                  </td>
                  <td data-label="Reason" className="px-3 py-2.5">
                    <span className="px-2 py-0.5 bg-[#EF4444]/10 text-[#EF4444] border border-[#EF4444]/20 rounded-lg text-[10px] font-bold whitespace-nowrap">{r.reason}</span>
                  </td>
                  <td data-label="Details" className="px-3 py-2.5 text-text-muted max-w-[150px]">
                    <p className="truncate" title={r.details ?? ''}>{r.details || <span className="italic text-[10px]">—</span>}</p>
                  </td>
                  <td data-label="Status" className="px-3 py-2.5">
                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold border" style={{ color: statusColor[r.status] ?? '#fff', borderColor: (statusColor[r.status] ?? '#fff') + '44', background: (statusColor[r.status] ?? '#fff') + '11' }}>
                      {r.status}
                    </span>
                  </td>
                  <td data-label="Date" className="px-3 py-2.5 text-text-muted text-[10px] whitespace-nowrap">
                    {r.created_at ? new Date(r.created_at).toLocaleDateString() : '—'}
                  </td>
                  <td data-label="Actions" className="px-3 py-2.5">
                    {r.status === 'pending' && (
                      <div className="flex gap-1">
                        <button disabled={updating === r.id} onClick={() => updateStatus(r.id, 'reviewed')} className="px-2 py-1 bg-[#FFD700]/10 border border-[#FFD700]/30 text-[#FFD700] text-[10px] font-bold rounded-lg hover:bg-[#FFD700]/20 transition-colors disabled:opacity-50">Review</button>
                        <button disabled={updating === r.id} onClick={() => updateStatus(r.id, 'actioned')} className="px-2 py-1 bg-[#EF4444]/10 border border-[#EF4444]/30 text-[#EF4444] text-[10px] font-bold rounded-lg hover:bg-[#EF4444]/20 transition-colors disabled:opacity-50">Action</button>
                        <button disabled={updating === r.id} onClick={() => updateStatus(r.id, 'dismissed')} className="px-2 py-1 bg-dark-bg border border-color text-text-muted text-[10px] font-bold rounded-lg hover:border-text-muted transition-colors disabled:opacity-50">Dismiss</button>
                      </div>
                    )}
                    {r.status !== 'pending' && (
                      <button disabled={updating === r.id} onClick={() => updateStatus(r.id, 'pending')} className="px-2 py-1 bg-dark-bg border border-color text-text-muted text-[10px] rounded-lg hover:border-text-muted transition-colors disabled:opacity-50">Reopen</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <section className="space-y-3 border-t border-color pt-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-text-light">Feed post reports</h3>
            <p className="mt-1 text-xs text-text-muted">Review reports on posts published by escort accounts. Hiding a post removes it from the public feed.</p>
          </div>
          <span className="shrink-0 self-start rounded-xl border border-[#EF4444]/20 bg-[#EF4444]/10 px-3 py-1 text-xs font-bold text-[#EF4444]">
            {feedReports.filter(report => report.status === 'pending').length} pending
          </span>
        </div>
        {feedError && <p role="alert" className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#EF4444]">{feedError}</p>}
        {feedLoading ? (
          <div className="py-8 text-center text-xs text-text-muted">Loading feed reports…</div>
        ) : feedReports.length === 0 && !feedError ? (
          <div className="rounded-xl border border-color bg-card-bg py-8 text-center text-xs text-text-muted">No feed post reports yet.</div>
        ) : (
          <div className="space-y-3">
            {feedReports.map(report => {
              let media: Array<{ type: string; url: string }> = []
              try {
                const parsed = typeof report.media_json === 'string' ? JSON.parse(report.media_json) : report.media_json
                if (Array.isArray(parsed)) media = parsed
              } catch {}
              return (
                <article key={report.id} className="rounded-xl border border-color bg-card-bg p-3 sm:p-4">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    {media[0]?.url && (
                      media[0].type === 'video'
                        ? <video src={media[0].url} controls preload="metadata" className="h-28 w-full rounded-lg bg-black object-contain sm:w-40" />
                        : <img src={media[0].url} alt="Reported post media" loading="lazy" className="h-28 w-full rounded-lg bg-black object-contain sm:w-40" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-text-light">{report.escort_name ?? `Escort #${report.escort_id}`}</span>
                        <span className="rounded-lg border px-2 py-0.5 text-[10px] font-bold" style={{ color: statusColor[report.status] ?? '#fff', borderColor: `${statusColor[report.status] ?? '#fff'}55`, background: `${statusColor[report.status] ?? '#fff'}15` }}>{report.status}</span>
                        <span className="text-[10px] text-text-muted">{report.created_at ? new Date(report.created_at).toLocaleString() : ''}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-text-light">{report.post_body || <span className="italic text-text-muted">Media-only post</span>}</p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-text-muted">
                        <span>Reason: <strong className="text-[#ff9d9d]">{report.reason}</strong></span>
                        {report.reporter_name && <span>Reporter: {report.reporter_name}</span>}
                        {report.details && <span className="max-w-full break-words">Details: {report.details}</span>}
                        <span>Post {report.post_is_active ? 'is public' : 'is hidden'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-color/60 pt-3">
                    {report.status === 'pending' && (
                      <>
                        <button disabled={feedUpdating === report.id} onClick={() => updateFeedStatus(report.id, 'reviewed')} className="rounded-lg border border-[#FFD700]/30 bg-[#FFD700]/10 px-3 py-1.5 text-[10px] font-bold text-[#FFD700] disabled:opacity-50">Mark reviewed</button>
                        <button disabled={feedUpdating === report.id} onClick={() => updateFeedStatus(report.id, 'actioned')} className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-1.5 text-[10px] font-bold text-[#EF4444] disabled:opacity-50">Hide post</button>
                        <button disabled={feedUpdating === report.id} onClick={() => updateFeedStatus(report.id, 'dismissed')} className="rounded-lg border border-color bg-dark-bg px-3 py-1.5 text-[10px] font-bold text-text-muted disabled:opacity-50">Dismiss</button>
                      </>
                    )}
                    {report.status !== 'pending' && (
                      <button disabled={feedUpdating === report.id} onClick={() => updateFeedStatus(report.id, 'pending')} className="rounded-lg border border-color bg-dark-bg px-3 py-1.5 text-[10px] text-text-muted disabled:opacity-50">Reopen report</button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}

function ClaimsTab({ onClaimsChanged }: { onClaimsChanged: () => void }) {
  const [claims, setClaims] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null)
  const [videoLoading, setVideoLoading] = useState<string | null>(null)
  const [selectedVideo, setSelectedVideo] = useState<{ claimId: string; url: string; escortName: string } | null>(null)

  useEffect(() => () => {
    if (selectedVideo?.url) URL.revokeObjectURL(selectedVideo.url)
  }, [selectedVideo?.url])

  const openVerificationVideo = async (claim: any) => {
    const id = String(claim.id)
    setVideoLoading(id)
    try {
      const token = localStorage.getItem('w3c_token')
      const response = await fetch(`/api/admin/claims/${encodeURIComponent(id)}/video`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!response.ok) {
        const raw = await response.text()
        let errorMessage = raw
        try { errorMessage = JSON.parse(raw).message || raw } catch {}
        throw new Error(errorMessage || `Request failed (${response.status})`)
      }
      const url = URL.createObjectURL(await response.blob())
      setSelectedVideo({ claimId: id, url, escortName: String(claim.escort_name || 'Profile claim') })
    } catch (error: any) {
      setFeedback({ ok: false, msg: error?.message || 'Could not load the private verification video.' })
    }
    setVideoLoading(null)
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await adminFetch('/admin/claims')
      setClaims(Array.isArray(data) ? data : [])
    } catch {
      setClaims([])
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const handleAction = async (id: string, action: 'approve' | 'reject') => {
    setActionLoading(id + '_' + action)
    try {
      const result = await adminFetch(`/admin/claims/${id}/${action}`, { method: 'POST' }) ?? {}
      setClaims(prev => prev.map(c => String(c.id) === id ? { ...c, status: action === 'approve' ? 'approved' : 'rejected' } : c))
      onClaimsChanged()
      const emailNote = result?.emailSent
        ? ' Claimant was notified by email.'
        : ' No email was sent; the claimant can check the claim page for updates.'
      setFeedback({
        ok: true,
        msg: action === 'approve'
          ? result?.merged
            ? `Claim approved and merged into ${result?.primaryProfile?.name || 'the existing profile'}.${emailNote}`
            : `Claim approved — profile linked to user.${emailNote}`
          : `Claim rejected.${emailNote}`,
      })
    } catch (error: any) {
      setFeedback({ ok: false, msg: error?.message || 'Action failed. Please try again.' })
    }
    setActionLoading(null)
    setTimeout(() => setFeedback(null), 4000)
  }

  const pending = claims.filter(c => c.status === 'pending')
  const resolved = claims.filter(c => c.status !== 'pending')

  return (
    <div className="space-y-5">
      {feedback && (
        <div className={`flex items-center gap-2 p-3 rounded-xl border ${feedback.ok ? 'bg-[#28a745]/10 border-[#28a745]/20 text-[#28a745]' : 'bg-[#EF4444]/10 border-[#EF4444]/20 text-[#EF4444]'}`}>
          <p className="text-xs font-semibold">{feedback.msg}</p>
        </div>
      )}
      <div className="admin-two-up-grid grid grid-cols-2 gap-3">
        <div className="bg-card-bg border border-[#FFD700]/20 rounded-2xl p-4">
          <p className="text-[10px] text-text-muted uppercase tracking-widest mb-1">Pending</p>
          <p className="text-2xl font-black text-[#FFD700]">{pending.length}</p>
        </div>
        <div className="bg-card-bg border border-color rounded-2xl p-4">
          <p className="text-[10px] text-text-muted uppercase tracking-widest mb-1">Resolved</p>
          <p className="text-2xl font-black text-text-light">{resolved.length}</p>
        </div>
      </div>
      <div className="bg-card-bg border border-color rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-color flex items-center justify-between">
          <h3 className="text-sm font-bold text-text-light">Profile Claim Requests</h3>
          <button onClick={load} className="p-1 text-text-muted hover:text-text-light rounded-lg" title="Refresh"><RefreshCw size={12}/></button>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-12 gap-2 text-text-muted">
            <div className="w-4 h-4 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin"/>
            <span className="text-sm">Loading…</span>
          </div>
        ) : claims.length === 0 ? (
          <p className="text-center py-12 text-sm text-text-muted">No claim requests yet.</p>
        ) : (
          <div className="divide-y divide-color/40">
            {[...pending, ...resolved].map(c => (
              <div key={c.id} className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-start sm:gap-4 sm:px-4 sm:py-4 hover:bg-dark-bg transition-colors">
                <div className="w-8 h-8 rounded-full bg-[#8B0000]/20 flex items-center justify-center text-xs font-bold text-[#8B0000] flex-shrink-0">
                  {(c.user_name || c.user_email || 'U').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-text-light">{c.user_name || c.user_email}</p>
                  <p className="text-[10px] text-text-muted">
                    claiming <span className="text-text-light font-semibold">{c.escort_name}</span>
                    {c.escort_city && <span> ({c.escort_city})</span>}
                  </p>
                  {c.merge_into_name && (
                    <p className="mt-1 text-[10px] text-[#FFD700]">
                      Duplicate claim — merge into <span className="font-bold">{c.merge_into_name}</span>
                      {c.merge_into_city && <span> ({c.merge_into_city})</span>}
                    </p>
                  )}
                  <p className="mt-1 text-[10px] text-text-muted">
                    Verification: <span className="font-semibold text-text-light">{String(c.verification_method || 'manual').toUpperCase()}</span>
                    {(c.has_video === true || Number(c.has_video) === 1) && <span className="ml-2 text-[#FFD700]">Private video attached</span>}
                  </p>
                  {c.message && <p className="text-[10px] text-text-muted italic mt-0.5">"{c.message}"</p>}
                  <p className="text-[9px] text-text-muted mt-0.5">{new Date(c.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </div>
                <div className="flex w-full justify-end sm:w-auto sm:flex-shrink-0">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {(c.has_video === true || Number(c.has_video) === 1) && (
                      <button
                        onClick={() => openVerificationVideo(c)}
                        disabled={!!videoLoading}
                        className="px-2.5 py-1 bg-[#FFD700]/10 text-[#FFD700] text-[9px] font-bold rounded-lg border border-[#FFD700]/20 hover:bg-[#FFD700]/20 disabled:opacity-50"
                      >
                        {videoLoading === String(c.id) ? 'Loading…' : 'Review video'}
                      </button>
                    )}
                    {c.status === 'pending' ? (
                    <>
                      <button
                        onClick={() => handleAction(String(c.id), 'approve')}
                        disabled={!!actionLoading}
                        className="px-2.5 py-1 bg-[#28a745]/20 text-[#28a745] text-[9px] font-bold rounded-lg border border-[#28a745]/30 hover:bg-[#28a745]/30 disabled:opacity-50 flex items-center gap-1"
                      >
                        {actionLoading === c.id + '_approve' ? <div className="w-2.5 h-2.5 border border-[#28a745]/40 border-t-[#28a745] rounded-full animate-spin"/> : <CheckCircle2 size={10}/>}
                        {c.merge_into_name ? 'Approve & merge' : 'Approve'}
                      </button>
                      <button
                        onClick={() => handleAction(String(c.id), 'reject')}
                        disabled={!!actionLoading}
                        className="px-2.5 py-1 bg-[#EF4444]/20 text-[#EF4444] text-[9px] font-bold rounded-lg border border-[#EF4444]/30 hover:bg-[#EF4444]/30 disabled:opacity-50 flex items-center gap-1"
                      >
                        {actionLoading === c.id + '_reject' ? <div className="w-2.5 h-2.5 border border-[#EF4444]/40 border-t-[#EF4444] rounded-full animate-spin"/> : <XCircle size={10}/>}
                        Reject
                      </button>
                    </>
                    ) : (
                      <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full capitalize ${c.status === 'approved' ? 'bg-[#28a745]/20 text-[#28a745]' : 'bg-[#EF4444]/20 text-[#EF4444]'}`}>{c.status}</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {selectedVideo && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Private claim verification video"
          onClick={event => {
            if (event.target === event.currentTarget) setSelectedVideo(null)
          }}
        >
          <div className="w-full max-w-2xl rounded-2xl border border-color bg-card-bg p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-text-light">Private verification video — {selectedVideo.escortName}</h3>
              <button onClick={() => setSelectedVideo(null)} className="rounded-lg border border-color px-3 py-1.5 text-xs text-text-muted hover:text-text-light">Close</button>
            </div>
            <video src={selectedVideo.url} controls autoPlay playsInline className="max-h-[70vh] w-full rounded-xl bg-black" />
          </div>
        </div>
      )}
    </div>
  )
}

function RevenueDashboard() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    adminFetch('/admin/revenue')
      .then(d => { setData(d); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  if (loading) return <div className="flex items-center justify-center h-40"><div className="w-6 h-6 border-2 border-[#8B0000] border-t-[#FFD700] rounded-full animate-spin"/></div>
  if (!data) return <div className="text-center py-10 text-text-muted text-sm">Failed to load revenue data.</div>

  const { summary, daily, topEscorts, byCity } = data
  const tierColor: Record<string, string> = { elite: '#8B0000', vip: '#B8860B', premium: '#FFD700', standard: '#6c757d' }
  const cityColors = ['#8B0000','#FFD700','#B8860B','#a00000','#6c757d','#e6c200','#5c0000']

  const statCards = [
    { label: 'Total Revenue', value: `KES ${Number(summary.totalRevenue).toLocaleString()}`, icon: DollarSign, color: '#FFD700' },
    { label: 'Paid Transactions', value: summary.paidCount, icon: CheckCircle2, color: '#28a745' },
    { label: 'Pending Payments', value: summary.pendingCount, icon: AlertTriangle, color: '#FFD700' },
    { label: 'Average Payment', value: summary.paidCount > 0 ? `KES ${Math.round(summary.totalRevenue / summary.paidCount).toLocaleString()}` : '—', icon: TrendingUp, color: '#FFD700' },
  ]

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {statCards.map(c => (
          <div key={c.label} className="min-w-0 bg-card-bg border border-color rounded-2xl p-3 sm:p-4">
            <div className="flex items-center gap-2 mb-2">
              <c.icon size={14} style={{ color: c.color }} />
              <span className="text-[10px] text-text-muted uppercase tracking-widest">{c.label}</span>
            </div>
            <p className="break-words text-lg font-black text-text-light sm:text-xl">{c.value}</p>
          </div>
        ))}
      </div>

      {/* 30-day daily revenue chart */}
      <div className="bg-card-bg border border-color rounded-2xl p-4 sm:p-5">
        <h3 className="text-sm font-bold text-text-light mb-4 flex items-center gap-2">
          <TrendingUp size={14} className="text-[#28a745]"/>Daily Revenue — Last 30 Days
        </h3>
        {daily.length === 0
          ? <p className="text-xs text-text-muted text-center py-6">No paid transactions yet. Revenue will appear here when users pay for optional services.</p>
          : (
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={daily} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e0000" />
                <XAxis dataKey="day" tick={{ fontSize: 9, fill: '#666' }} tickFormatter={v => v?.slice(5) ?? ''} />
                <YAxis tick={{ fontSize: 9, fill: '#666' }} tickFormatter={v => `${v/1000}k`} />
                <Tooltip
                  contentStyle={{ background: '#0d0000', border: '1px solid #2a0000', borderRadius: 8, fontSize: 11 }}
                  formatter={(v: any) => [`KES ${Number(v).toLocaleString()}`, 'Revenue']}
                />
                <Line type="monotone" dataKey="revenue" stroke="#8B0000" strokeWidth={2} dot={{ fill: '#FFD700', r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          )
        }
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Top escorts */}
        <div className="bg-card-bg border border-color rounded-2xl p-4 sm:p-5">
          <h3 className="text-sm font-bold text-text-light mb-4 flex items-center gap-2">
            <Award size={14} className="text-[#FFD700]"/>Top Escorts by Revenue
          </h3>
          {topEscorts.length === 0
            ? <p className="text-xs text-text-muted text-center py-6">No paid transactions yet.</p>
            : (
              <div className="space-y-2">
                {topEscorts.map((e: any, i: number) => (
                  <div key={e.id} className="flex items-center gap-3 py-2 border-b border-color last:border-0">
                    <span className="text-xs font-black text-text-muted w-4">#{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-text-light truncate">{e.name}</p>
                      <p className="text-[10px] text-text-muted">{e.city} · <span style={{ color: tierColor[e.tier] ?? '#888' }}>{e.tier}</span></p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold text-[#FFD700]">KES {Number(e.total).toLocaleString()}</p>
                      <p className="text-[10px] text-text-muted">{e.txns} payment{e.txns !== 1 ? 's' : ''}</p>
                    </div>
                  </div>
                ))}
              </div>
            )
          }
        </div>

        {/* Revenue by city */}
        <div className="bg-card-bg border border-color rounded-2xl p-4 sm:p-5">
          <h3 className="text-sm font-bold text-text-light mb-4 flex items-center gap-2">
            <MapPin size={14} className="text-[#FFD700]"/>Revenue by City
          </h3>
          {byCity.length === 0
            ? <p className="text-xs text-text-muted text-center py-6">No city data yet.</p>
            : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={byCity} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e0000" />
                  <XAxis dataKey="city" tick={{ fontSize: 9, fill: '#666' }} />
                  <YAxis tick={{ fontSize: 9, fill: '#666' }} tickFormatter={v => `${v/1000}k`} />
                  <Tooltip
                    contentStyle={{ background: '#0d0000', border: '1px solid #2a0000', borderRadius: 8, fontSize: 11 }}
                    formatter={(v: any) => [`KES ${Number(v).toLocaleString()}`, 'Revenue']}
                  />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                    {byCity.map((_: any, idx: number) => (
                      <Cell key={idx} fill={cityColors[idx % cityColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )
          }
        </div>
      </div>
    </div>
  )
}

function MergeProfilesModal({
  escorts,
  onClose,
  onMerged,
}: {
  escorts: AdminEscort[]
  onClose: () => void
  onMerged: (message: string) => void
}) {
  const mergeable = escorts.filter(escort => Number(escort.is_active) === 1 && !escort.merged_into_id)
  const [keepId, setKeepId] = useState(mergeable[0]?.id ?? '')
  const [mergeId, setMergeId] = useState(mergeable.find(escort => escort.id !== mergeable[0]?.id)?.id ?? '')
  const [confirmation, setConfirmation] = useState('')
  const [identityVerified, setIdentityVerified] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const keepProfile = mergeable.find(escort => escort.id === keepId)
  const mergeProfile = mergeable.find(escort => escort.id === mergeId)
  const profilesBelongToDifferentAccounts = Boolean(
    keepProfile?.user_id &&
    mergeProfile?.user_id &&
    String(keepProfile.user_id) !== String(mergeProfile.user_id)
  )
  const inputClass = 'w-full px-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none focus:border-[#FFD700]'

  const submit = async () => {
    if (!keepProfile || !mergeProfile || keepProfile.id === mergeProfile.id) {
      setError('Choose two different active profiles.')
      return
    }
    if (profilesBelongToDifferentAccounts) {
      setError('These profiles belong to different accounts. Confirm ownership before using a manual merge.')
      return
    }
    if (!identityVerified) {
      setError('Confirm that you verified both listings belong to the same person.')
      return
    }
    if (confirmation !== 'MERGE') {
      setError('Type MERGE exactly to confirm.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const result = await adminFetch('/admin/escorts/merge', {
        method: 'POST',
        body: JSON.stringify({
          keepProfileId: keepProfile.id,
          mergeProfileId: mergeProfile.id,
          confirmation,
          identityVerified,
        }),
      })
      onMerged(result.message || `${keepProfile.name} was kept and the duplicate was archived.`)
      onClose()
    } catch (err: any) {
      setError(err?.message || 'Could not merge these profiles.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-3 sm:p-5"
      onClick={event => { if (event.target === event.currentTarget && !loading) onClose() }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="merge-profiles-title"
        className="w-full max-w-xl rounded-2xl border border-[#FFD700]/25 bg-card-bg p-4 shadow-2xl sm:p-6"
      >
        <div className="mb-4 flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFD700]/10 text-[#FFD700]">
            <GitMerge size={19} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="merge-profiles-title" className="text-lg font-black text-text-light">Merge duplicate profiles</h2>
            <p className="mt-1 text-xs leading-relaxed text-text-muted">
              Choose which profile stays in place. The other profile will be archived and its old link will redirect to the one you keep.
            </p>
          </div>
          <button onClick={onClose} disabled={loading} aria-label="Close merge dialog" className="text-text-muted hover:text-text-light disabled:opacity-50">×</button>
        </div>

        {mergeable.length < 2 ? (
          <p className="rounded-xl border border-[#FFD700]/20 bg-[#FFD700]/5 p-3 text-sm text-text-muted">
            At least two active profiles are required.
          </p>
        ) : (
          <div className="space-y-4">
            <div>
              <label htmlFor="merge-keep-profile" className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-text-muted">Keep this profile</label>
              <select
                id="merge-keep-profile"
                value={keepId}
                onChange={event => {
                  const nextId = event.target.value
                  setKeepId(nextId)
                  if (nextId === mergeId) {
                    setMergeId(mergeable.find(escort => escort.id !== nextId)?.id ?? '')
                  }
                  setIdentityVerified(false)
                  setConfirmation('')
                  setError('')
                }}
                className={inputClass}
              >
                {mergeable.map(profile => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name} · {profile.city || 'No city'} · #{profile.id}
                  </option>
                ))}
              </select>
              {keepProfile && <p className="mt-1 text-[10px] text-text-muted">{keepProfile.user_id ? 'Linked to an account' : 'No account linked'}</p>}
            </div>

            <div>
              <label htmlFor="merge-source-profile" className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-text-muted">Merge this profile into it</label>
              <select
                id="merge-source-profile"
                value={mergeId}
                onChange={event => {
                  setMergeId(event.target.value)
                  setIdentityVerified(false)
                  setConfirmation('')
                  setError('')
                }}
                className={inputClass}
              >
                {mergeable.filter(profile => profile.id !== keepId).map(profile => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name} · {profile.city || 'No city'} · #{profile.id}
                  </option>
                ))}
              </select>
              {mergeProfile && <p className="mt-1 text-[10px] text-text-muted">{mergeProfile.user_id ? 'Linked to an account' : 'No account linked'}</p>}
            </div>

            {keepProfile && mergeProfile && (
              <div className="space-y-2 rounded-xl border border-[#FFD700]/20 bg-[#FFD700]/5 p-3">
                <p className="text-xs font-bold text-[#FFD700]">
                  {mergeProfile.name} → {keepProfile.name}
                </p>
                <p className="text-[11px] leading-relaxed text-text-muted">
                  Profile details, photos, services, and supported activity records move to {keepProfile.name}. The duplicate is not deleted: it becomes inactive and redirects to the kept profile.
                </p>
                <p className="text-[11px] leading-relaxed text-text-muted">
                  If only the duplicate is linked to an account, that account stays with the kept profile. Merges between two different accounts are blocked.
                </p>
                <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-relaxed text-text-light">
                  <input
                    type="checkbox"
                    checked={identityVerified}
                    onChange={event => { setIdentityVerified(event.target.checked); setError('') }}
                    className="mt-0.5 accent-[#FFD700]"
                  />
                  <span>I verified these listings belong to the same person.</span>
                </label>
                {profilesBelongToDifferentAccounts && (
                  <p role="alert" className="text-[11px] font-semibold text-[#EF4444]">
                    These profiles belong to different accounts. The merge is blocked to protect account ownership.
                  </p>
                )}
              </div>
            )}

            <div>
              <label htmlFor="merge-confirmation" className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-text-muted">
                Type MERGE to confirm
              </label>
              <input
                id="merge-confirmation"
                value={confirmation}
                onChange={event => setConfirmation(event.target.value)}
                placeholder="MERGE"
                className={inputClass}
                autoComplete="off"
              />
            </div>

            {error && <p role="alert" className="rounded-xl border border-[#EF4444]/20 bg-[#EF4444]/10 p-3 text-xs text-[#EF4444]">{error}</p>}
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button onClick={onClose} disabled={loading} className="rounded-xl border border-color px-4 py-2.5 text-xs font-bold text-text-muted hover:text-text-light disabled:opacity-50">
            Cancel
          </button>
          {mergeable.length >= 2 && (
            <button
              onClick={submit}
              disabled={loading || confirmation !== 'MERGE' || !identityVerified || profilesBelongToDifferentAccounts}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#8B0000] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#a00000] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? <><span className="h-3 w-3 animate-spin rounded-full border border-white/30 border-t-white" />Merging…</> : <><GitMerge size={13} />Merge profiles</>}
            </button>
          )}
        </div>
      </section>
    </div>
  )
}

function EscortsTab() {
  const [escorts, setEscorts] = useState<AdminEscort[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [approvalNotice, setApprovalNotice] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all'|'pending'|'active'>('all')
  const [actionLoading, setActionLoading] = useState<string|null>(null)
  const [cleanupLoading, setCleanupLoading] = useState(false)
  const [cleanupMsg, setCleanupMsg] = useState('')
  const [showMergeModal, setShowMergeModal] = useState(false)
  const [mergeMsg, setMergeMsg] = useState('')
  const [showAddModal, setShowAddModal] = useState(false)
  const [editEscort, setEditEscort] = useState<AdminEscort | null>(null)
  const [bulkApproveLoading, setBulkApproveLoading] = useState(false)
  const [bulkApproveMsg, setBulkApproveMsg] = useState('')

  const handleBulkApprove = async () => {
    if (!window.confirm('Approve ALL pending escorts at once? They will go live on the platform immediately.')) return
    setBulkApproveLoading(true); setBulkApproveMsg('')
    try {
      const data = await adminFetch('/admin/escorts/bulk-approve', { method: 'POST' })
      const promotionSummary = data.telegramPosted !== undefined
        ? ` Telegram posts: ${data.telegramPosted} sent, ${data.telegramFailed} failed.`
        : ''
      setBulkApproveMsg(`✓ ${data.message}.${promotionSummary}`)
      load()
    } catch {
      setBulkApproveMsg('Failed to bulk approve.')
    }
    setBulkApproveLoading(false)
    setTimeout(() => setBulkApproveMsg(''), 6000)
  }

  const handleCleanupFake = async () => {
    if (!window.confirm('This will permanently delete all seed/fake escorts (those without a real user account). Continue?')) return
    setCleanupLoading(true); setCleanupMsg('')
    try {
      const data = await adminFetch('/admin/cleanup-seed-escorts', { method: 'DELETE' })
      setCleanupMsg(`✓ Deleted ${data.deleted} fake escort profile${data.deleted !== 1 ? 's' : ''}.`)
      load()
    } catch {
      setCleanupMsg('Failed to delete fake escorts.')
    }
    setCleanupLoading(false)
  }

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const data = await fetchAllAdminEscorts()
      setEscorts(data)
    } catch {
      setError('Failed to load escorts')
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const handleToggle = (id: string, online: boolean) => {
    setEscorts(prev => prev.map(e => e.id === id ? { ...e, online } : e))
  }

  const handleBulkToggle = (city: string | null, online: boolean) => {
    setEscorts(prev => prev.map(e =>
      city === null || e.city === city ? { ...e, online } : e
    ))
  }

  const handleToggleVerified = async (id: string, currentlyVerified: boolean) => {
    setActionLoading(id + '_verified')
    try {
      await adminFetch(`/admin/escorts/${id}/toggle-verified`, { method: 'PATCH' })
      setEscorts(prev => prev.map(e => e.id === id ? { ...e, verified: !currentlyVerified, is_active: !currentlyVerified ? true : e.is_active } : e))
    } catch {}
    setActionLoading(null)
  }

  const handleApprove = async (id: string) => {
    setActionError('')
    setApprovalNotice('')
    setActionLoading(id + '_approve')
    try {
      const result = await adminFetch(`/admin/escorts/${id}/verify`, { method: 'POST' })
      const promotion = result.telegramPromotion
      if (promotion) {
        setApprovalNotice(promotion.status === 'sent'
          ? 'Approved and posted to the Telegram channel.'
          : promotion.status === 'failed'
            ? `Approved, but the Telegram post failed: ${promotion.message}`
            : `Approved. ${promotion.message}`)
      }
      setEscorts(prev => prev.map(e => e.id === id ? { ...e, is_active: true, verified: true, approval_status: 'approved' } : e))
    } catch (error: any) {
      setActionError(error?.message || 'Could not approve this profile.')
    } finally {
      setActionLoading(null)
    }
  }

  const handleReject = async (id: string) => {
    setActionError('')
    setActionLoading(id + '_reject')
    try {
      await adminFetch(`/admin/escorts/${id}/reject`, { method: 'POST' })
      setEscorts(prev => prev.map(e => e.id === id ? { ...e, is_active: false, verified: false, approval_status: 'rejected' } : e))
    } catch (error: any) {
      setActionError(error?.message || 'Could not reject this profile.')
    } finally {
      setActionLoading(null)
    }
  }

  const handleFeature = async (escort: AdminEscort) => {
    const { id } = escort
    const featured = !Boolean(escort.featured)
    setActionError('')
    setActionLoading(id + '_feature')
    try {
      const data = await adminFetch(`/admin/escorts/${id}/featured`, {
        method: 'POST',
        body: JSON.stringify({ featured }),
      })
      setEscorts(prev => prev.map(e => e.id === id ? { ...e, featured: data.featured ? 1 : 0 } : e))
    } catch (err: any) {
      setActionError(err?.message || 'Could not update featured placement.')
    } finally {
      setActionLoading(null)
    }
  }

  const handleDeleteForever = async (id: string, name: string) => {
    if (!window.confirm(`Permanently delete "${name}" and all associated data, including any linked login account?\n\nThis cannot be undone.`)) return
    setActionError('')
    setActionLoading(id + '_delete')
    try {
      const result = await adminFetch(`/admin/escorts/${id}/delete`, { method: 'POST' })
      if (result.deletedUserId) broadcastAccountDeleted(result.deletedUserId)
      const deletedIds = new Set([id, ...(result.deletedEscortIds ?? []).map((deletedId: string | number) => String(deletedId))])
      setEscorts(prev => prev.filter(e => !deletedIds.has(String(e.id))))
    } catch (err: any) {
      setActionError(err?.message || 'Could not permanently delete this escort.')
    } finally {
      setActionLoading(null)
    }
  }

  const pendingCount = escorts.filter(isPendingAdminEscort).length
  const mergeableCount = escorts.filter(e => Number(e.is_active) === 1 && !e.merged_into_id).length

  const filtered = escorts.filter(e => {
    const matchSearch = !search || e.name?.toLowerCase().includes(search.toLowerCase()) || e.city?.toLowerCase().includes(search.toLowerCase())
    const matchStatus = statusFilter === 'all' || (statusFilter === 'pending' ? isPendingAdminEscort(e) : (Boolean(e.is_active) && !e.merged_into_id))
    return matchSearch && matchStatus
  })

  const onlineCount = escorts.filter(e => Boolean(e.online)).length

  return (
    <div className="space-y-4">
      {actionError && <div role="alert" data-testid="admin-escort-action-error" className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/20 rounded-xl text-xs text-[#EF4444]">{actionError}</div>}
      {approvalNotice && <div role="status" data-testid="admin-telegram-promotion-status" className="p-3 bg-[#229ED9]/10 border border-[#229ED9]/20 rounded-xl text-xs text-text-light">{approvalNotice}</div>}
      {mergeMsg && <div role="status" className="p-3 bg-[#28a745]/10 border border-[#28a745]/20 rounded-xl text-xs text-[#28a745]">{mergeMsg}</div>}
      <BulkOnlinePanel escorts={escorts} onBulkToggle={handleBulkToggle} />
      <div className="flex flex-col items-start gap-2.5 p-3.5 bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-2xl sm:flex-row sm:items-center sm:gap-3">
        <Trash2 size={14} className="text-[#EF4444] flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-[#EF4444] font-semibold">Remove Fake / Seed Escorts</p>
          <p className="text-[10px] text-text-muted">Deletes all escort profiles that have no real user account (demo/seeded data). Run this before going live.</p>
          {cleanupMsg && <p className="text-[10px] text-[#28a745] mt-0.5 font-bold">{cleanupMsg}</p>}
        </div>
        <button onClick={handleCleanupFake} disabled={cleanupLoading} className="w-full justify-center px-3 py-1.5 bg-[#EF4444] hover:bg-red-700 text-white text-[10px] font-bold rounded-lg disabled:opacity-60 flex items-center gap-1.5 transition-all whitespace-nowrap sm:w-auto">
          {cleanupLoading ? <><div className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin"/>Deleting…</> : <><Trash2 size={10}/>Delete Fakes</>}
        </button>
      </div>
      {pendingCount > 0 && (
        <div className="flex flex-wrap items-center gap-2.5 p-3.5 bg-[#FFD700]/10 border border-[#FFD700]/30 rounded-2xl">
          <AlertTriangle size={14} className="text-[#FFD700] flex-shrink-0" />
          <div className="min-w-0 flex-1 basis-full sm:basis-auto">
            <p className="text-xs text-[#FFD700] font-semibold">{pendingCount} escort{pendingCount !== 1 ? 's' : ''} waiting for approval</p>
            {bulkApproveMsg && <p className="text-[10px] text-[#28a745] mt-0.5 font-bold">{bulkApproveMsg}</p>}
          </div>
          <button onClick={() => setStatusFilter('pending')} className="flex-1 justify-center px-3 py-1 bg-[#FFD700]/20 text-[#FFD700] text-[10px] font-bold rounded-lg border border-[#FFD700]/30 sm:flex-none">Review</button>
          <button onClick={handleBulkApprove} disabled={bulkApproveLoading} className="flex-1 justify-center px-3 py-1 bg-[#28a745] text-white text-[10px] font-bold rounded-lg disabled:opacity-60 flex items-center gap-1 sm:flex-none">
            {bulkApproveLoading ? <div className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin"/> : <CheckCircle2 size={10}/>}
            Approve All
          </button>
        </div>
      )}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-[#28a745]/10 border border-[#28a745]/30 rounded-xl">
            <Radio size={11} className="text-[#28a745]" />
            <span className="text-xs font-bold text-[#28a745]">{onlineCount} Online</span>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 bg-dark-bg border border-color rounded-xl">
            <WifiOff size={11} className="text-text-muted" />
            <span className="text-xs font-bold text-text-muted">{escorts.length - onlineCount} Offline</span>
          </div>
          <div className="flex gap-1">
            {(['all','pending','active'] as const).map(f => (
              <button key={f} onClick={() => setStatusFilter(f)} className={`px-2.5 py-1 text-[10px] font-bold rounded-lg capitalize transition-all ${statusFilter===f?'bg-[#8B0000] text-white':'bg-dark-bg border border-color text-text-muted'}`}>
                {f}{f==='pending'&&pendingCount>0?` (${pendingCount})`:''}
              </button>
            ))}
          </div>
          <button onClick={load} className="p-1.5 text-text-muted hover:text-text-light rounded-lg hover:bg-card-bg transition-colors" title="Refresh"><RefreshCw size={13} /></button>
        </div>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by name or city…"
          className="w-full sm:w-56 px-3 py-1.5 bg-dark-bg border border-color rounded-xl text-xs text-text-light placeholder-text-muted/50 focus:outline-none focus:border-[#8B0000] transition-all"
        />
      </div>

      <div className="bg-card-bg border border-color rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-color flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-text-light">All Escorts {!loading && `(${filtered.length})`}</h3>
            <p className="mt-1 text-[10px] text-text-muted">Boost individual profiles to feature them on the homepage and rank them ahead of non-featured listings. Inactive profiles remain hidden until activated.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => { setMergeMsg(''); setShowMergeModal(true) }}
              disabled={loading || mergeableCount < 2}
              className="flex items-center gap-1.5 rounded-xl border border-[#FFD700]/30 bg-[#FFD700]/10 px-3 py-1.5 text-xs font-bold text-[#FFD700] disabled:cursor-not-allowed disabled:opacity-50"
              title={mergeableCount < 2 ? 'At least two active profiles are required' : 'Combine duplicate profiles without deleting the old profile link'}
              data-testid="button-merge-escort-profiles"
            >
              <GitMerge size={12}/>Merge Profiles
            </button>
            <button onClick={() => setShowAddModal(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#8B0000] text-white text-xs font-bold rounded-xl"><Plus size={12}/>Add Escort</button>
          </div>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-16 gap-2 text-text-muted">
            <div className="w-4 h-4 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin" />
            <span className="text-sm">Loading escorts…</span>
          </div>
        )}
        {!loading && error && (
          <div className="flex items-center gap-2 m-4 p-3 bg-[#EF4444]/10 border border-[#EF4444]/20 rounded-xl">
            <AlertTriangle size={14} className="text-[#EF4444]" /><p className="text-xs text-[#EF4444]">{error}</p>
          </div>
        )}
        {!loading && !error && (
          <div className="overflow-x-auto admin-responsive-table admin-responsive-table-escorts">
            <table className="w-full text-xs">
              <thead className="bg-dark-bg border-b border-color">
                <tr>{['Photo','Name','City','Source','Tier','Active','Online Now','Verified','Featured','Actions'].map(h=><th key={h} scope="col" className="px-4 py-3 text-left font-semibold text-text-muted">{h}</th>)}</tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr><td colSpan={10} className="px-4 py-10 text-center text-text-muted">No escorts found.</td></tr>
                )}
                {filtered.map(e => (
                  <tr key={e.id} className="border-b border-color/40 hover:bg-dark-bg transition-colors">
                    <td data-label="Photo" className="px-2 py-2">
                      {e.image
                        ? <img src={e.image} alt={e.name} className="w-10 h-10 rounded-lg object-cover border border-color" onError={ev => { ev.currentTarget.style.display = 'none'; const fb = ev.currentTarget.parentElement?.querySelector<HTMLElement>('.img-fb'); if (fb) fb.style.display = 'flex' }} />
                        : null}
                      <div className="img-fb w-10 h-10 rounded-lg bg-[#8B0000]/20 border border-color items-center justify-center text-sm font-black text-[#8B0000]" style={{ display: e.image ? 'none' : 'flex' }}>
                        {(e.name || '?').charAt(0).toUpperCase()}
                      </div>
                    </td>
                    <td data-label="Name" className="px-4 py-3 font-semibold text-text-light">
                      {e.name}
                      {e.merged_into_id && <p className="mt-0.5 text-[9px] font-normal text-text-muted">Merged into profile #{e.merged_into_id}</p>}
                    </td>
                    <td data-label="City" className="px-4 py-3 text-text-muted">{e.city || '—'}</td>
                    <td data-label="Source" className="px-4 py-3">
                      {(() => {
                        const source = getAdminEscortSource(e.source_site, e.source_url)
                        return (
                          <div className="flex min-w-0 flex-col items-start gap-1">
                            <span className="max-w-40 truncate text-[10px] font-semibold text-text-light" title={source.label}>
                              {source.label}
                            </span>
                            {source.href && (
                              <a
                                href={source.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[9px] font-semibold text-[#FFD700] hover:underline"
                              >
                                Open source ↗
                              </a>
                            )}
                          </div>
                        )
                      })()}
                    </td>
                    <td data-label="Tier" className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold" style={{background:e.tier==='Elite'?'#8B000020':e.tier==='VIP'?'#B8860B20':e.tier==='Premium'?'#FFD70020':'#55555520',color:e.tier==='Elite'?'#8B0000':e.tier==='VIP'?'#B8860B':e.tier==='Premium'?'#FFD700':'#aaa'}}>
                        {e.tier || 'Standard'}
                      </span>
                    </td>
                    <td data-label="Active" className="px-4 py-3">
                      {Boolean(e.is_active)
                        ? <span className="flex items-center gap-1 text-[#28a745]"><CheckCircle2 size={11}/>Active</span>
                        : <span className="flex items-center gap-1 text-text-muted"><XCircle size={11}/>Inactive</span>}
                    </td>
                    <td data-label="Online Now" className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <OnlineToggle id={e.id} online={Boolean(e.online)} onToggle={handleToggle} />
                        <span className={`text-[10px] font-semibold ${Boolean(e.online) ? 'text-[#28a745]' : 'text-text-muted'}`}>
                          {Boolean(e.online) ? 'Online' : 'Offline'}
                        </span>
                      </div>
                    </td>
                    <td data-label="Verified" className="px-4 py-3">
                      <button
                        onClick={() => handleToggleVerified(e.id, Boolean(e.verified))}
                        disabled={actionLoading === e.id + '_verified'}
                        title={Boolean(e.verified) ? 'Click to unverify' : 'Click to verify'}
                        className={`flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-lg border transition-all disabled:opacity-50 ${Boolean(e.verified) ? 'text-[#FFD700] border-[#FFD700]/30 bg-[#FFD700]/10 hover:bg-[#FFD700]/20' : 'text-text-muted border-color bg-dark-bg hover:border-[#FFD700]/40 hover:text-[#FFD700]'}`}
                      >
                        {actionLoading === e.id + '_verified' ? <div className="w-2.5 h-2.5 border border-current/40 border-t-current rounded-full animate-spin" /> : Boolean(e.verified) ? <CheckCircle2 size={11}/> : <AlertTriangle size={11}/>}
                        {Boolean(e.verified) ? 'Verified' : 'Unverified'}
                      </button>
                    </td>
                    <td data-label="Featured" className="px-4 py-3">
                      <button
                        onClick={() => handleFeature(e)}
                        disabled={actionLoading === e.id + '_feature'}
                        aria-label={Boolean(e.featured) ? `Remove ${e.name} from featured placement` : `Feature ${e.name} and boost listing order`}
                        title={Boolean(e.featured) ? 'Remove from homepage featured section and boost ordering' : 'Feature on homepage and boost search ordering'}
                        className={`px-2.5 py-1 text-[9px] font-bold rounded-lg border transition-all flex items-center gap-1 disabled:opacity-50 ${Boolean(e.featured) ? 'bg-[#FFD700]/20 text-[#FFD700] border-[#FFD700]/40 hover:bg-[#FFD700]/30' : 'bg-dark-bg text-text-muted border-color hover:border-[#FFD700]/50 hover:text-[#FFD700]'}`}
                      >
                        {actionLoading === e.id + '_feature' ? <div className="w-2.5 h-2.5 border border-current/40 border-t-current rounded-full animate-spin" /> : <Crown size={10}/>}
                        {Boolean(e.featured) ? 'Boosted' : 'Boost'}
                      </button>
                    </td>
                    <td data-label="Actions" className="px-4 py-3">
                      <div className="flex gap-1.5 flex-wrap">
                        {e.merged_into_id ? (
                          <span className="rounded-lg border border-text-muted/20 bg-dark-bg px-2.5 py-1 text-[9px] font-bold text-text-muted">Archived redirect</span>
                        ) : isPendingAdminEscort(e) ? (
                          <>
                            <button
                              onClick={() => handleApprove(e.id)}
                              disabled={actionLoading === e.id + '_approve'}
                              className="px-2.5 py-1 bg-[#28a745]/20 text-[#28a745] text-[9px] font-bold rounded-lg border border-[#28a745]/30 hover:bg-[#28a745]/30 disabled:opacity-50 flex items-center gap-1"
                            >
                              {actionLoading === e.id + '_approve' ? <div className="w-2.5 h-2.5 border border-[#28a745]/40 border-t-[#28a745] rounded-full animate-spin" /> : <CheckCircle2 size={10}/>}
                              Approve
                            </button>
                            <button
                              onClick={() => handleReject(e.id)}
                              disabled={actionLoading === e.id + '_reject'}
                              className="px-2.5 py-1 bg-[#EF4444]/20 text-[#EF4444] text-[9px] font-bold rounded-lg border border-[#EF4444]/30 hover:bg-[#EF4444]/30 disabled:opacity-50 flex items-center gap-1"
                            >
                              {actionLoading === e.id + '_reject' ? <div className="w-2.5 h-2.5 border border-[#EF4444]/40 border-t-[#EF4444] rounded-full animate-spin" /> : <XCircle size={10}/>}
                              Reject
                            </button>
                            <button
                              onClick={() => handleDeleteForever(e.id, e.name)}
                              disabled={actionLoading === e.id + '_delete'}
                              title="Permanently delete profile and linked account"
                              data-testid={`button-delete-escort-${e.id}`}
                              className="p-1.5 text-[#EF4444] bg-[#EF4444]/10 rounded-lg hover:bg-[#EF4444]/20 disabled:opacity-50"
                            >
                              {actionLoading === e.id + '_delete'
                                ? <div className="w-3.5 h-3.5 border border-[#EF4444]/40 border-t-[#EF4444] rounded-full animate-spin" />
                                : <Trash2 size={13}/>}
                            </button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => setEditEscort(e)} className="p-1.5 text-text-muted hover:text-text-light rounded-lg hover:bg-dark-bg" title="Edit"><Edit2 size={13}/></button>
                            <button
                              onClick={() => {
                                if (!e.user_id) {
                                  window.open(`/profile/${encodeURIComponent(e.id)}`, '_blank', 'noopener,noreferrer')
                                  return
                                }
                                setActionError('')
                                setActionLoading(e.id + '_view')
                                startAdminViewAs(String(e.user_id))
                                  .catch((err: any) => setActionError(err?.message || 'Could not open this escort session.'))
                                  .finally(() => setActionLoading(null))
                              }}
                              disabled={actionLoading === e.id + '_view'}
                              className="p-1.5 text-[#FFD700] hover:bg-dark-bg rounded-lg disabled:opacity-50"
                              title={e.user_id ? 'View as linked escort account' : 'Preview public profile; no login account is linked'}
                              data-testid={`button-view-as-escort-${e.id}`}
                            >{actionLoading === e.id + '_view' ? <div className="w-3.5 h-3.5 border border-current/40 border-t-current rounded-full animate-spin"/> : <Eye size={13}/>}</button>
                            {Boolean(e.is_active) && (
                              <button
                                onClick={() => handleReject(e.id)}
                                disabled={actionLoading === e.id + '_reject'}
                                className="p-1.5 text-[#FFD700] rounded-lg hover:bg-dark-bg disabled:opacity-50"
                                title="Deactivate (reversible)"
                              >
                                {actionLoading === e.id + '_reject'
                                  ? <div className="w-3.5 h-3.5 border border-[#FFD700]/40 border-t-[#FFD700] rounded-full animate-spin" />
                                  : <XCircle size={13}/>}
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteForever(e.id, e.name)}
                              disabled={actionLoading === e.id + '_delete'}
                              className="p-1.5 text-[#EF4444] bg-[#EF4444]/10 rounded-lg hover:bg-[#EF4444]/20 disabled:opacity-50"
                              title="Delete Forever — removes from database permanently"
                              data-testid={`button-delete-escort-${e.id}`}
                            >
                              {actionLoading === e.id + '_delete'
                                ? <div className="w-3.5 h-3.5 border border-[#EF4444]/40 border-t-[#EF4444] rounded-full animate-spin" />
                                : <Trash2 size={13}/>}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {editEscort && (
        <EditEscortModal
          escort={editEscort}
          onClose={() => setEditEscort(null)}
          onSaved={updated => {
            setEscorts(prev => prev.map(e => e.id === updated.id ? { ...e, ...updated } : e))
            setEditEscort(null)
          }}
        />
      )}
      {showMergeModal && (
        <MergeProfilesModal
          escorts={escorts}
          onClose={() => setShowMergeModal(false)}
          onMerged={message => {
            setMergeMsg(message)
            load()
          }}
        />
      )}
      {showAddModal && (
        <AddEscortModal
          onClose={() => setShowAddModal(false)}
          onCreated={e => setEscorts(prev => [{ ...e, online: false, is_active: true, verified: false }, ...prev])}
        />
      )}
    </div>
  )
}

interface AdminBannerRow {
  id: string
  title: string
  description: string
  image: string
  link: string
  active: boolean
}

const EMPTY_BANNER_FORM = { id: '', title: '', description: '', image: '', link: '', active: true }
type AdminBannerForm = typeof EMPTY_BANNER_FORM

// Header banners never need more than ~1600px of width, so shrink the picture in
// the browser before it is sent. A 2 MB camera JPEG becomes ~100-250 KB here,
// which keeps the request well under the host's body limit (a big base64 body
// is what produces the HTML 413 page) and makes the upload feel instant.
const BANNER_MAX_WIDTH = 1600
// The live host sits behind a WAF that rejects any request body larger than
// 128 KB (131072 bytes) with its own HTML 413 page before Node ever sees it —
// that is the "image is too large for the server to accept" error. Keep the
// whole JSON body under that ceiling: 100000 base64 chars is ~75 KB of image
// plus field names, i.e. ~28 KB of headroom. A header banner is at most ~900 px
// wide on screen, so a 1200-1600 px source is more than enough.
const BANNER_MAX_DATA_URL = 100_000

async function compressBannerImage(file: File, maxDataUrl = BANNER_MAX_DATA_URL): Promise<string> {
  if (file.size > 25 * 1024 * 1024) throw new Error('That image is over 25 MB. Please pick a smaller one.')

  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read that file.'))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('That file is not a readable image.'))
    el.src = source
  })

  const encode = (maxWidth: number, quality: number) => {
    const scale = Math.min(1, maxWidth / img.width)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Your browser could not prepare that image.')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const webp = canvas.toDataURL('image/webp', quality)
    // Older browsers answer with a PNG data URL when WebP encoding is missing.
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality)
  }

  const attempts: Array<[number, number]> = [
    [BANNER_MAX_WIDTH, 0.8],
    [1400, 0.72],
    [1200, 0.66],
    [1000, 0.6],
    [900, 0.55],
    [800, 0.5],
    [700, 0.45],
    [600, 0.4],
  ]

  let smallest = ''
  for (const [width, quality] of attempts) {
    const encoded = encode(width, quality)
    if (!smallest || encoded.length < smallest.length) smallest = encoded
    if (encoded.length <= maxDataUrl) return encoded
  }
  return smallest
}

function AdminBanner() {
  const [banners, setBanners] = useState<AdminBannerRow[]>([])
  const [form, setForm] = useState<AdminBannerForm>(EMPTY_BANNER_FORM)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const loadBanners = useCallback(async () => {
    try {
      const data = await adminFetch('/admin/banners')
      setBanners(Array.isArray(data?.banners) ? data.banners : [])
      setLoadError('')
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load banners.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void loadBanners() }, [loadBanners])

  const resetForm = () => {
    setForm(EMPTY_BANNER_FORM)
    setLoadError('')
    setNotice('')
  }

  const editBanner = (banner: AdminBannerRow) => {
    setForm({
      id: banner.id,
      title: banner.title,
      description: banner.description,
      image: banner.image,
      link: banner.link,
      active: banner.active,
    })
    setLoadError('')
    setNotice('')
  }

  const uploadImage = async (file: File) => {
    setUploading(true)
    setLoadError('')
    setNotice('Optimising image…')
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 60_000)
    try {
      const send = (maxDataUrl: number) =>
        compressBannerImage(file, maxDataUrl).then(dataUrl => {
          setNotice('Uploading…')
          return adminFetch('/upload', {
            method: 'POST',
            body: JSON.stringify({ data: dataUrl, filename: file.name, type: 'banner' }),
            signal: controller.signal,
          }) as Promise<{ url?: string } | null>
        })

      let result: { url?: string } | null
      try {
        result = await send(BANNER_MAX_DATA_URL)
      } catch (firstErr: any) {
        // Some proxies on the way stop well below the documented limit. Shrink
        // hard and retry once before showing an error.
        const tooLarge = firstErr?.name !== 'AbortError' && /too large|413/i.test(firstErr?.message ?? '')
        if (!tooLarge) throw firstErr
        setNotice('Shrinking the image further…')
        result = await send(40_000)
      }
      const uploadedUrl = result?.url
      if (!uploadedUrl) throw new Error('Upload failed')
      setForm(current => ({ ...current, image: uploadedUrl }))
      setNotice('Image uploaded — save the banner to publish it.')
    } catch (err: any) {
      setNotice('')
      const aborted = err?.name === 'AbortError'
      setLoadError(
        aborted
          ? 'The upload timed out. Please check your connection and try again.'
          : (err?.message?.slice(0, 160) || 'Could not upload the image.'),
      )
    } finally {
      clearTimeout(timeout)
      setUploading(false)
    }
  }

  const save = async () => {
    if (!form.title.trim() && !form.image.trim()) {
      setLoadError('Add a headline or upload an image first.')
      return
    }
    setSaving(true)
    setLoadError('')
    try {
      const payload = {
        title: form.title,
        description: form.description,
        image: form.image,
        link: form.link,
        active: form.active,
      }
      if (form.id) {
        await adminFetch(`/admin/banners/${form.id}/update`, { method: 'POST', body: JSON.stringify(payload) })
      } else {
        await adminFetch('/admin/banners', { method: 'POST', body: JSON.stringify(payload) })
      }
      await loadBanners()
      setNotice(form.active ? 'Banner saved and live in the header.' : 'Banner saved but hidden until you activate it.')
      setForm(EMPTY_BANNER_FORM)
    } catch (err: any) {
      setLoadError(err?.message || 'Could not save the banner.')
    } finally {
      setSaving(false)
    }
  }

  const setActive = async (banner: AdminBannerRow, active: boolean) => {
    setBusyId(banner.id)
    setLoadError('')
    try {
      await adminFetch(`/admin/banners/${banner.id}/${active ? 'activate' : 'deactivate'}`, { method: 'POST' })
      await loadBanners()
      setNotice(active ? `“${banner.title || 'Banner'}” is now showing in the header.` : 'Banner hidden from the header.')
    } catch (err: any) {
      setLoadError(err?.message || 'Could not change the banner.')
    } finally {
      setBusyId(null)
    }
  }

  const removeBanner = async (banner: AdminBannerRow) => {
    if (!window.confirm('Delete this banner? This cannot be undone.')) return
    setBusyId(banner.id)
    setLoadError('')
    try {
      await adminFetch(`/admin/banners/${banner.id}/delete`, { method: 'POST' })
      setBanners(current => current.filter(item => item.id !== banner.id))
      if (form.id === banner.id) setForm(EMPTY_BANNER_FORM)
      setNotice('Banner deleted.')
    } catch (err: any) {
      setLoadError(err?.message || 'Could not delete the banner.')
    } finally {
      setBusyId(null)
    }
  }

  const inputClass = 'mt-1 w-full px-3.5 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted/40 focus:outline-none focus:border-[#FFD700] transition-all'
  const labelClass = 'block text-[10px] text-text-muted uppercase tracking-widest'

  return (
    <div className="space-y-5" data-testid="admin-banner">
      <div className="rounded-2xl border border-color bg-card-bg p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-black text-text-light">
              <Camera size={15} className="text-[#FFD700]" /> Header banner
            </h2>
            <p className="mt-1 max-w-xl text-[11px] leading-relaxed text-text-muted">
              Upload an advert to promote another site, offer or event. The active banner appears at the top of every page.
              Use a wide image — about 1600×240 — so it stays legible on phones and desktops.
            </p>
          </div>
          <button
            type="button"
            onClick={resetForm}
            data-testid="button-new-banner"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-color px-3 py-1.5 text-[11px] font-semibold text-text-light transition-all hover:border-[#FFD700]/60"
          >
            <Plus size={12} /> New banner
          </button>
        </div>

        {loadError && (
          <div className="mt-3 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-[11px] text-[#EF4444]">{loadError}</div>
        )}
        {notice && (
          <div className="mt-3 rounded-xl border border-[#28a745]/30 bg-[#28a745]/10 px-3 py-2 text-[11px] text-[#28a745]">{notice}</div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={labelClass}>
            Headline (alt text)
            <input
              value={form.title}
              onChange={e => setForm(current => ({ ...current, title: e.target.value }))}
              placeholder="e.g. Also visit wet3.camp sister site"
              maxLength={200}
              data-testid="input-banner-title"
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            Link (optional)
            <input
              value={form.link}
              onChange={e => setForm(current => ({ ...current, link: e.target.value }))}
              placeholder="https://example.com or /rooms"
              maxLength={500}
              data-testid="input-banner-link"
              className={inputClass}
            />
          </label>
          <label className={`${labelClass} sm:col-span-2`}>
            Caption (optional, shown when no image is uploaded)
            <input
              value={form.description}
              onChange={e => setForm(current => ({ ...current, description: e.target.value }))}
              placeholder="Short line of supporting text"
              maxLength={500}
              className={inputClass}
            />
          </label>
        </div>

        <div className="mt-4 rounded-xl border border-color bg-dark-bg/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              data-testid="input-banner-image"
              onChange={e => { const file = e.target.files?.[0]; if (file) void uploadImage(file); e.target.value = '' }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-color px-3 py-2 text-[11px] font-semibold text-text-light transition-all hover:border-[#FFD700]/60 disabled:opacity-50"
            >
              <Camera size={12} /> {uploading ? 'Uploading…' : form.image ? 'Replace image' : 'Upload image'}
            </button>
            <input
              value={form.image}
              onChange={e => setForm(current => ({ ...current, image: e.target.value }))}
              placeholder="…or paste an image URL"
              maxLength={500}
              className="min-w-0 flex-1 rounded-xl border border-color bg-dark-bg px-3 py-2 text-xs text-text-light placeholder-text-muted/40 focus:outline-none focus:border-[#FFD700] transition-all"
            />
            {form.image && (
              <button
                type="button"
                onClick={() => setForm(current => ({ ...current, image: '' }))}
                className="text-[11px] font-semibold text-[#EF4444] hover:underline"
              >
                Remove
              </button>
            )}
          </div>
          {form.image && (
            <div className="mt-3 overflow-hidden rounded-lg border border-color bg-black/40">
              <img src={form.image} alt="Banner preview" className="block h-auto max-h-32 w-full object-contain" />
            </div>
          )}
          <p className="mt-2 text-[10px] text-text-muted">PNG, JPG, WEBP or GIF · up to 8MB. Uploaded files are stored on your server.</p>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-text-light">
            <input
              type="checkbox"
              checked={form.active}
              onChange={e => setForm(current => ({ ...current, active: e.target.checked }))}
              className="h-4 w-4 accent-[#FFD700]"
              data-testid="checkbox-banner-active"
            />
            Show this banner in the header
          </label>
          <div className="flex items-center gap-2">
            {form.id && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-color px-4 py-2 text-xs font-semibold text-text-muted transition-all hover:text-text-light"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={save}
              disabled={saving || uploading}
              data-testid="button-save-banner"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B0000] px-4 py-2 text-xs font-bold text-white transition-all hover:bg-[#a00000] disabled:opacity-50"
            >
              <Save size={13} /> {saving ? 'Saving…' : form.id ? 'Save changes' : 'Save banner'}
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-color bg-card-bg">
        <div className="flex items-center justify-between border-b border-color px-4 py-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-text-light">Saved banners</h3>
          <span className="text-[10px] text-text-muted">{banners.length} total · only one is shown at a time</span>
        </div>
        {loading ? (
          <p className="px-4 py-6 text-center text-xs text-text-muted">Loading banners…</p>
        ) : banners.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-text-muted">No banners yet. Upload one above to start advertising.</p>
        ) : (
          <ul className="divide-y divide-color">
            {banners.map(banner => (
              <li key={banner.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="h-12 w-24 shrink-0 overflow-hidden rounded-lg border border-color bg-dark-bg">
                  {banner.image ? (
                    <img src={banner.image} alt={banner.title || 'Banner'} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[9px] font-bold uppercase text-text-muted">Text</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-xs font-bold text-text-light">{banner.title || 'Untitled banner'}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${banner.active ? 'bg-[#28a745]/15 text-[#28a745]' : 'bg-dark-bg text-text-muted'}`}>
                      {banner.active ? 'Live' : 'Hidden'}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-text-muted">{banner.link || 'No link'}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {banner.active ? (
                    <button
                      type="button"
                      disabled={busyId === banner.id}
                      onClick={() => setActive(banner, false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-color px-2.5 py-1.5 text-[10px] font-semibold text-text-muted transition-all hover:text-text-light disabled:opacity-50"
                    >
                      <XCircle size={11} /> Hide
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === banner.id}
                      onClick={() => setActive(banner, true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#28a745]/40 bg-[#28a745]/10 px-2.5 py-1.5 text-[10px] font-semibold text-[#28a745] transition-all hover:bg-[#28a745]/20 disabled:opacity-50"
                    >
                      <CheckCircle2 size={11} /> Activate
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => editBanner(banner)}
                    className="rounded-lg border border-color p-1.5 text-text-muted transition-all hover:text-[#FFD700]"
                    aria-label="Edit banner"
                  >
                    <Edit2 size={12} />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === banner.id}
                    onClick={() => removeBanner(banner)}
                    className="rounded-lg border border-[#EF4444]/30 p-1.5 text-[#EF4444] transition-all hover:bg-[#EF4444]/10 disabled:opacity-50"
                    aria-label="Delete banner"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function AdminDashboard() {
  const [activeTab, setActiveTab] = useState('Overview')
  const [supportUnreadCount, setSupportUnreadCount] = useState<number | null>(null)
  const [pendingClaimsCount, setPendingClaimsCount] = useState<number | null>(null)
  const [mods, setMods] = useState<Moderator[]>(INIT_MODS)
  const [modsLoading, setModsLoading] = useState(false)
  const [modsError, setModsError] = useState('')
  const [showAddMod, setShowAddMod] = useState(false)
  const [newMod, setNewMod] = useState({ name:'', email:'', role:'moderator', level: 1 as 1|2|3, password:'' })
  const [addingMod, setAddingMod] = useState(false)
  const [addModErr, setAddModErr] = useState('')
  const [featuredReqs, setFeaturedReqs] = useState<FeaturedRequest[]>(INIT_FEATURED)
  const { logout } = useAuth()
  const supportUnreadLabel = supportUnreadCount !== null && supportUnreadCount > 99 ? '99+' : String(supportUnreadCount ?? 0)
  const hasUnreadSupportMessages = (supportUnreadCount ?? 0) > 0
  const pendingClaimsLabel = pendingClaimsCount !== null && pendingClaimsCount > 99 ? '99+' : String(pendingClaimsCount ?? 0)
  const hasPendingClaims = (pendingClaimsCount ?? 0) > 0

  const refreshSupportUnreadCount = useCallback(async () => {
    try {
      const result = await adminFetch('/support/admin/unread-count')
      const count = Number(result?.unreadCount)
      if (Number.isSafeInteger(count) && count >= 0) setSupportUnreadCount(count)
    } catch {
      // Preserve the last known count if the admin API is temporarily unavailable.
    }
  }, [])

  const refreshPendingClaimsCount = useCallback(async () => {
    try {
      const result = await adminFetch('/admin/claims/pending-count')
      const count = Number(result?.pendingCount)
      if (Number.isSafeInteger(count) && count >= 0) setPendingClaimsCount(count)
    } catch {
      // Preserve the last known count if the admin API is temporarily unavailable.
    }
  }, [])

  useEffect(() => {
    void refreshSupportUnreadCount()
    const timer = window.setInterval(() => { void refreshSupportUnreadCount() }, 15000)
    const refreshFromInbox = () => { void refreshSupportUnreadCount() }
    window.addEventListener(SUPPORT_UNREAD_REFRESH_EVENT, refreshFromInbox)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener(SUPPORT_UNREAD_REFRESH_EVENT, refreshFromInbox)
    }
  }, [refreshSupportUnreadCount])

  useEffect(() => {
    void refreshPendingClaimsCount()
    const timer = window.setInterval(() => { void refreshPendingClaimsCount() }, 15000)
    return () => window.clearInterval(timer)
  }, [refreshPendingClaimsCount])

  useEffect(() => {
    if (activeTab !== 'Moderators') return
    setModsLoading(true); setModsError('')
    adminFetch('/admin/moderators')
      .then((data: any[]) => setMods(data.map(m => ({
        id: m.id,
        name: m.name || m.email,
        email: m.email,
        role: m.role,
        level: m.role === 'admin' ? 3 : 1,
        status: m.is_active ? 'active' : 'inactive',
        createdAt: m.created_at ? new Date(m.created_at).toLocaleDateString() : '—',
      }))))
      .catch(e => setModsError(e?.message ?? 'Failed to load moderators'))
      .finally(() => setModsLoading(false))
  }, [activeTab])

  const addMod = async () => {
    if (!newMod.name || !newMod.email || !newMod.password) { setAddModErr('Name, email and password are required'); return }
    setAddingMod(true); setAddModErr('')
    try {
      await adminFetch('/admin/moderators', { method: 'POST', body: JSON.stringify({ name: newMod.name, email: newMod.email, role: newMod.role, password: newMod.password }) })
      const data: any[] = await adminFetch('/admin/moderators')
      setMods(data.map(m => ({ id: m.id, name: m.name || m.email, email: m.email, role: m.role, level: m.role === 'admin' ? 3 : 1, status: m.is_active ? 'active' : 'inactive', createdAt: m.created_at ? new Date(m.created_at).toLocaleDateString() : '—' })))
      setNewMod({ name:'', email:'', role:'moderator', level: 1, password:'' }); setShowAddMod(false)
    } catch (e: any) {
      setAddModErr(e?.message ?? 'Failed to create moderator')
    }
    setAddingMod(false)
  }

  const approveFeatured = (id: number) => setFeaturedReqs(p => p.map(r => r.id === id ? { ...r, status: 'approved' } : r))
  const rejectFeatured  = (id: number) => setFeaturedReqs(p => p.map(r => r.id === id ? { ...r, status: 'rejected'  } : r))

  const statusColor: Record<string, '#28a745'|'#FFD700'|'#6B7280'|'#EF4444'> = {
    confirmed: '#28a745', pending: '#FFD700', completed: '#6B7280',
    active: '#28a745', inactive: '#EF4444', approved: '#28a745', rejected: '#EF4444',
  }

  return (
    <div className="admin-dashboard-shell flex min-h-screen bg-dark-bg flex-col lg:flex-row">
      <Sidebar />
      <div className="flex-1 w-full overflow-x-hidden lg:pb-0 pb-24 min-w-0">
        <Header />

        {/* Admin header */}
        <div className="w-full px-4 sm:px-6 py-4 bg-gradient-to-r from-[#8B0000]/20 to-transparent border-b border-color flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#8B0000]/20 border border-[#8B0000]/30 flex items-center justify-center">
              <Shield size={18} className="text-[#8B0000]" />
            </div>
            <div>
              <h1 className="text-base font-black text-text-light">Admin Panel</h1>
              <p className="text-[10px] text-text-muted">Platform management dashboard</p>
            </div>
          </div>
          {hasUnreadSupportMessages && (
            <button
              type="button"
              onClick={() => setActiveTab('Support')}
              aria-label={`Open support inbox, ${supportUnreadCount} unread messages`}
              data-testid="button-open-unread-support"
              className="xl:hidden inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#FFD700]/40 bg-[#FFD700]/10 px-2 py-1.5 text-[10px] font-semibold text-[#FFD700] hover:bg-[#FFD700]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD700] sm:gap-2 sm:px-3 sm:py-2 sm:text-xs"
            >
              <MessageCircle size={14} />
              <span className="hidden sm:inline">Support</span>
              <span className="rounded-full bg-[#FFD700] px-1.5 py-0.5 text-[9px] font-bold leading-none text-[#0a0a0a]" aria-live="polite">{supportUnreadLabel}</span>
            </button>
          )}
          {hasPendingClaims && (
            <button
              type="button"
              onClick={() => setActiveTab('Claims')}
              aria-label={`Open profile claims, ${pendingClaimsCount} pending`}
              data-testid="button-open-pending-claims"
              className="xl:hidden inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-2 py-1.5 text-[10px] font-semibold text-[#EF4444] hover:bg-[#EF4444]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444] sm:gap-2 sm:px-3 sm:py-2 sm:text-xs"
            >
              <CheckCircle2 size={14} />
              <span className="hidden sm:inline">Claims</span>
              <span className="rounded-full bg-[#EF4444] px-1.5 py-0.5 text-[9px] font-bold leading-none text-white" aria-live="polite">{pendingClaimsLabel}</span>
            </button>
          )}
          <button onClick={logout} className="px-3 py-1.5 border border-[#EF4444]/30 text-[#EF4444] text-xs rounded-xl hover:bg-[#EF4444]/10 transition-all">Sign Out</button>
        </div>

        {/* Tabs */}
        <div className="px-3 sm:px-6 border-b border-color">
          <div className="py-3 xl:hidden">
            <label htmlFor="admin-section-select" className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-text-muted">
              <span>Admin section</span>
              <span className="flex items-center gap-1 normal-case tracking-normal">Tap to switch <ChevronDown size={13} /></span>
            </label>
            <div className="relative">
              <select
                id="admin-section-select"
                data-testid="admin-section-select"
                aria-label="Choose an admin section"
                value={activeTab}
                onChange={event => setActiveTab(event.target.value)}
                className="w-full appearance-none rounded-xl border border-color bg-card-bg px-4 py-3 pr-11 text-base font-semibold text-text-light focus:border-[#FFD700] focus:outline-none focus:ring-1 focus:ring-[#FFD700]"
              >
                {TABS.map(tab => (
                  <option key={tab} value={tab}>
                    {tab === 'Support' && hasUnreadSupportMessages
                      ? `Support (${supportUnreadLabel} new)`
                      : tab === 'Claims' && hasPendingClaims
                        ? `Claims (${pendingClaimsLabel} pending)`
                        : tab}
                  </option>
                ))}
              </select>
              <ChevronDown size={17} aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[#FFD700]" />
            </div>
          </div>
          <div className="hidden xl:flex flex-wrap gap-x-1">
            {TABS.map(tab => (
              <button key={tab} onClick={() => setActiveTab(tab)} data-testid={`tab-admin-${tab.toLowerCase().replace(/\s+/g, '-')}`} aria-pressed={activeTab === tab} className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-3 text-[11px] font-semibold border-b-2 transition-all ${activeTab===tab?'text-[#FFD700] border-[#FFD700]':'text-text-muted border-transparent hover:text-text-light'}`}>
                {tab}
                {tab === 'Support' && hasUnreadSupportMessages && (
                  <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-[#FFD700] px-1 py-0.5 text-[9px] font-bold leading-none text-[#0a0a0a]" aria-label={`${supportUnreadCount} unread support messages`} data-testid="support-tab-unread-count">{supportUnreadLabel}</span>
                )}
                {tab === 'Claims' && hasPendingClaims && (
                  <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 py-0.5 text-[9px] font-bold leading-none text-white" aria-label={`${pendingClaimsCount} pending profile claims`} data-testid="claims-tab-pending-count">{pendingClaimsLabel}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="px-3 py-4 sm:px-6 sm:py-5">

          {/* ── OVERVIEW ── */}
          {activeTab === 'Overview' && (
            <div className="space-y-5">
              <OverviewStats />
              <OverviewBulkToggle />
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <PendingApprovals />
                <div className="bg-card-bg border border-color rounded-2xl p-4">
                  <h3 className="text-sm font-bold text-text-light mb-3 flex items-center gap-2"><TrendingUp size={14} className="text-[#28a745]"/>Revenue This Week</h3>
                  <div className="flex items-end gap-1.5 h-28">
                    {[40,65,48,85,60,92,75].map((h,i)=>(
                      <div key={i} className="flex-1 flex flex-col items-center gap-1">
                        <div className="w-full rounded-t-lg" style={{height:`${h}%`,background:'linear-gradient(to top,#8B0000,#FFD700)',opacity:i===5?1:0.5}}/>
                        <span className="text-[8px] text-text-muted">{['M','T','W','T','F','S','S'][i]}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              {/* Pending featured */}
              <div className="bg-card-bg border border-[#FFD700]/20 rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-bold text-text-light flex items-center gap-2"><Crown size={14} className="text-[#FFD700]"/>Featured Requests Pending</h3>
                  <button onClick={() => setActiveTab('Featured')} className="text-xs text-[#FFD700] hover:underline">View all →</button>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
                  {featuredReqs.filter(r=>r.status==='pending').slice(0,3).map(r=>(
                    <div key={r.id} className="w-full min-w-0 sm:flex-1 bg-dark-bg border border-color rounded-xl p-3">
                      <p className="text-xs font-bold text-text-light">{r.name}</p>
                      <p className="text-[10px] text-text-muted mb-2">{r.plan} · KES {r.amount.toLocaleString()}</p>
                      <div className="flex gap-1.5">
                        <button onClick={() => approveFeatured(r.id)} className="flex-1 py-1 bg-[#28a745]/20 text-[#28a745] text-[9px] font-bold rounded-lg border border-[#28a745]/30">✓ Approve</button>
                        <button onClick={() => rejectFeatured(r.id)}  className="flex-1 py-1 bg-[#EF4444]/20 text-[#EF4444]  text-[9px] font-bold rounded-lg border border-[#EF4444]/30">✕ Reject</button>
                      </div>
                    </div>
                  ))}
                  {featuredReqs.filter(r=>r.status==='pending').length === 0 && (
                    <p className="text-xs text-text-muted">No pending featured requests.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── ESCORTS ── */}
          {activeTab === 'Escorts' && <EscortsTab />}

          {/* ── GALLERY ── */}
          {activeTab === 'Gallery' && <AdminPhotoGallery adminFetch={adminFetch} />}

          {/* ── CLAIMS ── */}
          {activeTab === 'Claims' && <ClaimsTab onClaimsChanged={refreshPendingClaimsCount} />}

          {/* ── SUPPORT ── */}
          {activeTab === 'Support' && <AdminSupportInbox adminFetch={adminFetch} />}

          {/* ── CLIENTS ── */}
          {activeTab === 'Clients' && <ClientsTab />}

          {/* ── BOOKINGS ── */}
          {activeTab === 'Bookings' && <BookingsTab />}

          {/* ── REPORTS ── */}
          {activeTab === 'Reports' && <ReportsTab />}

          {/* ── REVENUE ── */}
          {activeTab === 'Revenue' && <RevenueDashboard />}

          {/* ── MODERATORS ── */}
          {activeTab === 'Moderators' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-text-muted">Admin and moderator accounts with platform access.</p>
                <button onClick={()=>{setShowAddMod(true);setAddModErr('')}} className="flex w-full items-center justify-center gap-1.5 px-4 py-2 bg-[#8B0000] text-white text-xs font-bold rounded-xl sm:w-auto"><Plus size={13}/>Add Moderator</button>
              </div>
              {showAddMod && (
                <div className="bg-card-bg border border-color rounded-2xl p-4 space-y-3">
                  <p className="text-xs font-bold text-text-light mb-1">New Moderator / Admin</p>
                  <div className="grid grid-cols-2 gap-3">
                    <input value={newMod.name} onChange={e=>setNewMod(p=>({...p,name:e.target.value}))} placeholder="Full Name" className="px-3 py-2 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted focus:outline-none focus:border-[#8B0000]"/>
                    <input value={newMod.email} onChange={e=>setNewMod(p=>({...p,email:e.target.value}))} placeholder="Email address" className="px-3 py-2 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted focus:outline-none focus:border-[#8B0000]"/>
                    <input type="password" value={newMod.password} onChange={e=>setNewMod(p=>({...p,password:e.target.value}))} placeholder="Temporary password" className="px-3 py-2 bg-dark-bg border border-color rounded-xl text-sm text-text-light placeholder-text-muted focus:outline-none focus:border-[#8B0000]"/>
                    <select value={newMod.role} onChange={e=>setNewMod(p=>({...p,role:e.target.value}))} className="px-3 py-2 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none">
                      <option value="moderator">Moderator</option><option value="admin">Admin</option>
                    </select>
                  </div>
                  {addModErr && <p className="text-[10px] text-[#EF4444]">{addModErr}</p>}
                  <div className="flex gap-2">
                    <button onClick={addMod} disabled={addingMod} className="px-4 py-2 bg-[#28a745] text-white text-xs rounded-xl font-bold disabled:opacity-60 flex items-center gap-1.5">
                      {addingMod && <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"/>}
                      {addingMod ? 'Creating…' : 'Create Account'}
                    </button>
                    <button onClick={()=>setShowAddMod(false)} className="px-4 py-2 border border-color text-text-muted text-xs rounded-xl">Cancel</button>
                  </div>
                </div>
              )}
              {modsLoading && <div className="flex items-center justify-center py-10 gap-2 text-text-muted"><div className="w-4 h-4 border-2 border-text-muted/30 border-t-text-muted rounded-full animate-spin"/><span className="text-sm">Loading…</span></div>}
              {modsError && <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/20 rounded-xl"><p className="text-xs text-[#EF4444]">{modsError}</p></div>}
              {!modsLoading && (
                <div className="bg-card-bg border border-color rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-color flex items-center justify-between">
                    <h3 className="text-sm font-bold text-text-light">Staff Accounts</h3>
                    <span className="text-[10px] text-text-muted">{mods.length} account{mods.length!==1?'s':''}</span>
                  </div>
                  <div className="admin-table-scroll admin-responsive-table">
                  <table className="w-full text-xs">
                    <thead className="bg-dark-bg border-b border-color"><tr>{['Name','Email','Role','Status','Joined','Actions'].map(h=><th key={h} scope="col" className="px-4 py-3 text-left font-semibold text-text-muted">{h}</th>)}</tr></thead>
                    <tbody>
                      {mods.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-text-muted text-xs">No staff accounts yet. Add a moderator above.</td></tr>}
                      {mods.map(m=>(
                        <tr key={m.id} className="border-b border-color/40 hover:bg-dark-bg transition-colors">
                          <td data-label="Name" className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-[#8B0000]/20 flex items-center justify-center text-[10px] font-bold text-[#8B0000]">{(m.name||'?').charAt(0).toUpperCase()}</div>
                              <span className="font-semibold text-text-light">{m.name}</span>
                            </div>
                          </td>
                          <td data-label="Email" className="px-4 py-3 text-text-muted">{m.email}</td>
                          <td data-label="Role" className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${m.role==='admin'?'bg-[#8B0000]/20 text-[#8B0000]':'bg-[#FFD700]/10 text-[#FFD700]'}`}>{m.role}</span></td>
                          <td data-label="Status" className="px-4 py-3">
                            <button
                              onClick={async ()=>{
                                try {
                                  await adminFetch(`/admin/users/${m.id}/toggle-active`, { method: 'PATCH' })
                                  setMods(p=>p.map(x=>x.id===m.id?{...x,status:x.status==='active'?'inactive':'active'}:x))
                                } catch {}
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${m.status==='active'?'bg-[#28a745]/20 text-[#28a745] hover:bg-[#28a745]/30':'bg-[#EF4444]/20 text-[#EF4444] hover:bg-[#EF4444]/30'}`}
                            >{m.status}</button>
                          </td>
                          <td data-label="Joined" className="px-4 py-3 text-text-muted">{m.createdAt}</td>
                          <td data-label="Actions" className="px-4 py-3">
                            {m.role !== 'admin' && (
                              <button
                                onClick={async ()=>{
                                  if (!confirm(`Remove ${m.name}?`)) return
                                  try {
                                    await adminFetch(`/admin/users/${m.id}`, { method: 'DELETE' })
                                    setMods(p=>p.filter(x=>x.id!==m.id))
                                  } catch {}
                                }}
                                className="p-1.5 text-[#EF4444] rounded-lg hover:bg-dark-bg transition-colors"
                                title="Remove"
                              ><Trash2 size={13}/></button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── FEATURED ── */}
          {activeTab === 'Featured' && (
            <div className="space-y-5">
              {/* Stats row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label:'Pending',  value: featuredReqs.filter(r=>r.status==='pending').length,  color:'#FFD700' },
                  { label:'Approved', value: featuredReqs.filter(r=>r.status==='approved').length, color:'#28a745' },
                  { label:'Rejected', value: featuredReqs.filter(r=>r.status==='rejected').length, color:'#EF4444' },
                  { label:'Revenue',  value:'KES '+(featuredReqs.filter(r=>r.status==='approved').reduce((a,r)=>a+r.amount,0)).toLocaleString(), color:'#FFD700' },
                ].map(s => (
                  <div key={s.label} className="bg-card-bg border border-color rounded-2xl p-4">
                    <p className="text-[10px] text-text-muted uppercase tracking-widest mb-1">{s.label}</p>
                    <p className="text-xl font-black" style={{ color: s.color }}>{s.value}</p>
                  </div>
                ))}
              </div>

              <AdminPricingEditor />

              {/* Request list */}
              <div className="bg-card-bg border border-color rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-color flex items-center justify-between">
                  <h3 className="text-sm font-bold text-text-light">All Featured Requests</h3>
                  <span className="text-[10px] text-text-muted">{featuredReqs.length} total</span>
                </div>
                <div className="divide-y divide-color/40">
                  {featuredReqs.map(r => (
                    <div key={r.id} className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-4 sm:py-3.5">
                      <div className="w-8 h-8 rounded-full bg-[#FFD700]/20 flex items-center justify-center text-sm font-bold text-[#FFD700] flex-shrink-0">{r.name.charAt(0)}</div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-text-light">{r.name}</p>
                        <p className="text-[10px] text-text-muted">{r.city} · {r.plan} · {r.date}</p>
                        <p className="text-[10px] text-text-muted font-mono">ref: {r.txRef} · {r.phone}</p>
                      </div>
                      <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:flex-shrink-0 sm:flex-col sm:items-end sm:text-right">
                        <p className="text-xs font-bold text-[#FFD700]">KES {r.amount.toLocaleString()}</p>
                        {r.status === 'pending' ? (
                          <div className="flex gap-1.5 mt-1">
                            <button onClick={() => approveFeatured(r.id)} className="px-2.5 py-1 bg-[#28a745]/20 text-[#28a745] text-[9px] font-bold rounded-lg border border-[#28a745]/30">✓ Approve</button>
                            <button onClick={() => rejectFeatured(r.id)}  className="px-2.5 py-1 bg-[#EF4444]/20 text-[#EF4444]  text-[9px] font-bold rounded-lg border border-[#EF4444]/30">✕ Reject</button>
                          </div>
                        ) : (
                          <span className="text-[9px] font-bold px-2 py-0.5 rounded-full capitalize" style={{color:(statusColor as any)[r.status],backgroundColor:(statusColor as any)[r.status]+'20'}}>{r.status}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── BLOG ── */}
          {activeTab === 'Banner' && <AdminBanner />}

          {activeTab === 'Blog' && <AdminBlog />}

          {/* ── API KEYS ── */}
          {activeTab === 'API Keys' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <div className="lg:col-span-2 flex items-start gap-3 p-4 bg-[#FFD700]/10 border border-[#FFD700]/20 rounded-2xl">
                <AlertTriangle size={14} className="text-[#FFD700] mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-bold text-[#FFD700] mb-0.5">Security Notice</p>
                  <p className="text-[10px] text-text-muted">API keys are stored securely and never exposed to the frontend. Only enter credentials in this panel. All keys are encrypted at rest.</p>
                </div>
              </div>

              {/* PayHero / M-Pesa */}
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Smartphone size={16} className="text-[#28a745]" />
                  <h3 className="text-sm font-bold text-text-light">PayHero (M-Pesa STK Push)</h3>
                  <a href="https://payhero.co.ke" target="_blank" rel="noopener noreferrer" className="ml-auto text-[10px] text-[#FFD700] hover:underline">payhero.co.ke ↗</a>
                </div>
                <div className="space-y-4">
                  <ApiKeyField label="PayHero API Key (Username)" placeholder="e.g. e2s7pxzvlsHZcaAIuo80" icon={Key} hint="Found in PayHero dashboard → Settings → API Keys" settingKey="payhero_api_key" />
                  <ApiKeyField label="PayHero Secret (Password)" placeholder="Enter your PayHero API password" icon={Lock} settingKey="payhero_secret" />
                  <TextSettingField label="Channel ID" placeholder="e.g. 5107" settingKey="payhero_channel_id" hint="PayHero → Payment Channels → Channel ID column" />
                  <TextSettingField label="Till / Paybill Number" placeholder="e.g. 9867233" settingKey="payhero_till" hint="Your M-Pesa till or paybill number for display" />
                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Callback URL (copy into PayHero)</label>
                    <input readOnly value="https://wet3.camp/api/payments/payhero/callback" className="w-full px-3.5 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none focus:border-[#28a745] transition-all font-mono text-xs cursor-text" onClick={e => (e.target as HTMLInputElement).select()}/>
                    <p className="text-[10px] text-text-muted mt-1">Copy this into PayHero → Payment Channels → Callback URL.</p>
                  </div>
                  <PayHeroTestButton />
                </div>
              </div>

              {/* Google OAuth */}
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Globe size={16} className="text-[#4285F4]" />
                  <h3 className="text-sm font-bold text-text-light">Google OAuth</h3>
                  <a href="https://console.cloud.google.com" target="_blank" rel="noopener noreferrer" className="ml-auto text-[10px] text-[#FFD700] hover:underline">Google Console ↗</a>
                </div>
                <div className="space-y-4">
                  <ApiKeyField label="Google Client ID" placeholder="xxxxxxxxxx.apps.googleusercontent.com" icon={Key} hint="Create OAuth 2.0 credentials in Google Cloud Console" settingKey="google_client_id" />
                  <ApiKeyField label="Google Client Secret" placeholder="GOCSPX-xxxxxxxxxxxxxxx" icon={Lock} settingKey="google_client_secret" />
                </div>
              </div>

              {/* Telegram OIDC Login */}
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Globe size={16} className="text-[#229ED9]" />
                  <h3 className="text-sm font-bold text-text-light">Telegram Login</h3>
                  <a href="https://core.telegram.org/bots/telegram-login" target="_blank" rel="noopener noreferrer" className="ml-auto text-[10px] text-[#FFD700] hover:underline">Telegram docs ↗</a>
                </div>
                <p className="text-[11px] leading-relaxed text-text-muted mb-4">
                  Create a Telegram Login app with @BotFather and allow <span className="font-mono text-text-light">wet3.camp</span>. Telegram does not provide an email, so new sign-ins verify an email and link to an existing account when it matches.
                </p>
                <div className="space-y-4">
                  <ApiKeyField label="Telegram Login Client ID" placeholder="Client ID from @BotFather" icon={Key} hint="Use the Login client ID, not the Telegram bot token." settingKey="telegram_client_id" />
                  <ApiKeyField label="Telegram Login Client Secret" placeholder="Client Secret from @BotFather" icon={Lock} settingKey="telegram_client_secret" />
                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Redirect URL (register in Telegram)</label>
                    <input readOnly value="https://wet3.camp/api/auth/telegram/callback" className="w-full px-3.5 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none focus:border-[#229ED9] transition-all font-mono text-xs cursor-text" onClick={e => (e.target as HTMLInputElement).select()} />
                    <p className="text-[10px] text-text-muted mt-1">The Telegram login button appears after both credentials are saved.</p>
                  </div>
                </div>
              </div>

              {/* Facebook OAuth */}
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Globe size={16} className="text-[#1877F2]" />
                  <h3 className="text-sm font-bold text-text-light">Facebook / Meta OAuth</h3>
                  <a href="https://developers.facebook.com" target="_blank" rel="noopener noreferrer" className="ml-auto text-[10px] text-[#FFD700] hover:underline">Meta Developers ↗</a>
                </div>
                <div className="space-y-4">
                  <ApiKeyField label="Facebook App ID" placeholder="123456789012345" icon={Key} hint="Create an app at Meta for Developers → Facebook Login product" settingKey="facebook_app_id" />
                  <ApiKeyField label="Facebook App Secret" placeholder="xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" icon={Lock} settingKey="facebook_app_secret" />
                </div>
              </div>

              {/* Apple Sign-In */}
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Globe size={16} className="text-text-light" />
                  <h3 className="text-sm font-bold text-text-light">Apple Sign-In</h3>
                  <a href="https://developer.apple.com" target="_blank" rel="noopener noreferrer" className="ml-auto text-[10px] text-[#FFD700] hover:underline">Apple Developer ↗</a>
                </div>
                <div className="space-y-4">
                  <ApiKeyField label="Apple Service ID" placeholder="com.wet3camp.auth" icon={Key} hint="Services ID registered in Apple Developer → Certificates, Identifiers & Profiles" settingKey="apple_service_id" />
                  <ApiKeyField label="Apple Team ID" placeholder="XXXXXXXXXX" icon={Key} settingKey="apple_team_id" />
                  <ApiKeyField label="Apple Key ID" placeholder="XXXXXXXXXX" icon={Key} hint="10-character key ID from Apple Developer Portal" settingKey="apple_key_id" />
                  <ApiKeyField label="Apple Private Key (.p8)" placeholder="-----BEGIN PRIVATE KEY-----..." icon={Lock} settingKey="apple_private_key" />
                </div>
              </div>

              {/* Instagram */}
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Instagram size={16} className="text-[#E91E63]" />
                  <h3 className="text-sm font-bold text-text-light">Instagram Import API</h3>
                  <a href="https://developers.facebook.com/docs/instagram-basic-display-api" target="_blank" rel="noopener noreferrer" className="ml-auto text-[10px] text-[#FFD700] hover:underline">Docs ↗</a>
                </div>
                <div className="space-y-4">
                  <ApiKeyField label="Instagram App ID" placeholder="Instagram Basic Display App ID" icon={Key} hint="Used so escorts can import their public posts from Instagram" />
                  <ApiKeyField label="Instagram App Secret" placeholder="Instagram App Secret" icon={Lock} />
                </div>
              </div>

              {/* Africa's Talking SMS */}
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-1">
                  <MessageSquare size={16} className="text-[#22c55e]" />
                  <h3 className="text-sm font-bold text-text-light">Africa's Talking (SMS)</h3>
                  <a href="https://account.africastalking.com" target="_blank" rel="noopener noreferrer" className="ml-auto text-[10px] text-[#FFD700] hover:underline">Dashboard ↗</a>
                </div>
                <p className="text-[11px] text-text-muted mb-4">Used to send OTP codes when escorts claim their profile via phone number verification.</p>
                <div className="space-y-4">
                  <TextSettingField label="AT Username" placeholder="sandbox  (or your production app name)" settingKey="at_username" hint="Use 'sandbox' for testing, or your app/team name for live" />
                  <ApiKeyField label="AT API Key" placeholder="atsk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" icon={Key} settingKey="at_api_key" hint="Settings → API Key inside your Sandbox or Team app on AT dashboard" />
                  <TextSettingField label="Sender ID (optional)" placeholder="WET3CAMP" settingKey="at_sender_id" hint="Custom SMS sender name — leave blank to use default AT short code. Requires approval from AT." />
                </div>
              </div>

              {/* Telegram */}
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <MessageCircle size={16} className="text-[#229ED9]" />
                  <h3 className="text-sm font-bold text-text-light">Telegram Bot (Notifications)</h3>
                  <a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer" className="ml-auto text-[10px] text-[#FFD700] hover:underline">@BotFather ↗</a>
                </div>
                <div className="space-y-4">
                  <ApiKeyField label="Telegram Bot Token" placeholder="1234567890:XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX" icon={Key} settingKey="telegram_token" hint="Create a bot via @BotFather on Telegram" />
                  <TextSettingField label="Admin Chat ID" placeholder="e.g. -1001234567890" settingKey="telegram_chat_id" allowClear hint="Optional private group for admin notifications. Do not use your public promotion channel here." />
                  <TextSettingField label="Public Channel ID or @username" placeholder="@wet3camp or -1001234567890" settingKey="telegram_channel_id" hint="Add this bot as a channel administrator with permission to post. New profiles are posted only after admin approval and escort opt-in." />
                </div>
              </div>

              {/* Email / SMTP */}
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Bell size={16} className="text-[#FFD700]" />
                  <h3 className="text-sm font-bold text-text-light">Email / SMTP (Notifications)</h3>
                </div>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <TextSettingField label="SMTP Host" placeholder="smtp.gmail.com" settingKey="smtp_host" />
                    <TextSettingField label="Port" placeholder="587" settingKey="smtp_port" type="number" />
                  </div>
                  <ApiKeyField label="SMTP Username" placeholder="noreply@wet3camp.com" icon={Mail} settingKey="smtp_user" />
                  <ApiKeyField label="SMTP Password / App Password" placeholder="xxxx xxxx xxxx xxxx" icon={Lock} settingKey="smtp_pass" />
                  <SmtpTestButton />
                </div>
              </div>

              <TestAllConnectionsButton />
            </div>
          )}

          {/* ── SETTINGS ── */}
          {activeTab === 'Settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <h3 className="text-sm font-bold text-text-light mb-4 flex items-center gap-2"><Settings size={14}/>Platform Settings</h3>
                <PlatformSettingsForm />
              </div>
              <div className="bg-card-bg border border-color rounded-2xl p-5">
                <h3 className="text-sm font-bold text-text-light mb-4">Admin Credentials</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-dark-bg border border-color rounded-xl p-3"><p className="text-[10px] text-text-muted mb-1">Email</p><p className="text-xs font-mono text-text-light">admin@wet3camp.com</p></div>
                  <div className="bg-dark-bg border border-color rounded-xl p-3"><p className="text-[10px] text-text-muted mb-1">Password</p><p className="text-xs font-mono text-[#FFD700]">••••••••••••••</p></div>
                </div>
                <p className="text-[10px] text-[#EF4444] mt-3 flex items-center gap-1"><Shield size={10}/>Keep credentials secure — never share admin access.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

interface AdminBlogPost {
  id: string; title: string; category: string; published: boolean
  published_at?: string; slug: string; source_url?: string | null
}
interface AdminBlogForm {
  id?: string; title: string; excerpt: string; content: string
  category: string; tags: string; imageUrl: string; published: boolean; sourceUrl?: string
}
interface AdminBlogImportSourceResult {
  id: string; name: string; discovered: number; parsed: number
  imported: number; skipped: number; error?: string
}

function BlogMediaToolbar({ onInsert }: { onInsert: (snippet: string) => void }) {
  const [uploading, setUploading] = useState<'image' | 'video' | null>(null)
  const [error, setError] = useState('')
  const imgInputRef = useRef<HTMLInputElement>(null)
  const vidInputRef = useRef<HTMLInputElement>(null)

  const upload = async (file: File, kind: 'image' | 'video') => {
    setError(''); setUploading(kind)
    try {
      const dataUrl: string = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      const result = await adminFetch('/upload', {
        method: 'POST',
        body: JSON.stringify({ data: dataUrl, filename: file.name, type: 'blog' }),
      })
      if (result?.url) {
        onInsert(kind === 'image' ? `\n\n![](${result.url})\n\n` : `\n\n[video](${result.url})\n\n`)
      } else {
        setError('Upload failed')
      }
    } catch (err: any) {
      setError(err?.message?.slice(0, 120) || 'Upload failed')
    } finally {
      setUploading(null)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 mb-1.5">
      <input ref={imgInputRef} type="file" accept="image/*" data-testid="input-blog-image-upload" className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) upload(f, 'image'); e.target.value = '' }} />
      <input ref={vidInputRef} type="file" accept="video/mp4,video/webm,video/quicktime" data-testid="input-blog-video-upload" className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) upload(f, 'video'); e.target.value = '' }} />
      <button type="button" data-testid="button-insert-blog-image" disabled={!!uploading} onClick={() => imgInputRef.current?.click()}
        className="px-2.5 py-1.5 bg-dark-bg border border-color text-[10px] text-text-light rounded-lg hover:border-[#8B0000]/50 transition-all disabled:opacity-50 flex items-center gap-1.5">
        <Camera size={11} /> {uploading === 'image' ? 'Uploading…' : 'Insert Image'}
      </button>
      <button type="button" data-testid="button-insert-blog-video" disabled={!!uploading} onClick={() => vidInputRef.current?.click()}
        className="px-2.5 py-1.5 bg-dark-bg border border-color text-[10px] text-text-light rounded-lg hover:border-[#8B0000]/50 transition-all disabled:opacity-50 flex items-center gap-1.5">
        <Radio size={11} /> {uploading === 'video' ? 'Uploading…' : 'Insert Video'}
      </button>
      {error && <span className="text-[10px] text-[#EF4444]">{error}</span>}
    </div>
  )
}

function AdminBlog() {
  const [posts, setPosts] = useState<AdminBlogPost[]>([])
  const [importedDraftCount, setImportedDraftCount] = useState(0)
  const [editing, setEditing] = useState<AdminBlogForm | null>(null)
  const [creating, setCreating] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [importing, setImporting] = useState(false)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [importStatus, setImportStatus] = useState('')
  const [importSources, setImportSources] = useState<AdminBlogImportSourceResult[]>([])
  const contentRef = useRef<HTMLTextAreaElement>(null)

  const blank: AdminBlogForm = { title: '', excerpt: '', content: '', category: 'Kenya Escorts Guide', tags: '', imageUrl: '', published: false }

  const loadPosts = useCallback(async () => {
    try {
      const data = await adminFetch('/admin/blog')
      setPosts((data.posts ?? []).map((p: any) => ({
        id: String(p.id), title: p.title, category: p.category,
        published: !!p.published, published_at: p.published_at, slug: p.slug,
        source_url: p.source_url ?? null,
      })))
      setImportedDraftCount(Number(data.importedDraftCount ?? 0))
      setLoadError('')
    } catch (err: any) {
      setLoadError('Could not load posts.')
    }
  }, [])

  useEffect(() => { loadPosts() }, [loadPosts])

  const save = async () => {
    if (!editing) return
    setSaving(true)
    setLoadError('')
    try {
      const payload = {
        title: editing.title, excerpt: editing.excerpt, content: editing.content,
        category: editing.category, tags: editing.tags, imageUrl: editing.imageUrl,
        published: editing.published,
      }
      if (editing.id) {
        await adminFetch(`/admin/blog/${editing.id}/update`, { method: 'POST', body: JSON.stringify(payload) })
      } else {
        await adminFetch('/admin/blog', { method: 'POST', body: JSON.stringify(payload) })
      }
      await loadPosts()
      setSaved(true); setTimeout(() => setSaved(false), 2000)
      setEditing(null); setCreating(false)
    } catch (err: any) {
      setLoadError(err?.message ? `Failed to save post: ${err.message}` : 'Failed to save post.')
    } finally {
      setSaving(false)
    }
  }

  const deletePost = async (id: string) => {
    if (!window.confirm('Delete this article? This cannot be undone.')) return
    setActionLoading(`${id}_delete`)
    setLoadError('')
    try {
      await adminFetch(`/admin/blog/${id}/delete`, { method: 'POST' })
      setPosts(p => p.filter(x => x.id !== id))
    } catch (error: any) {
      setLoadError(error?.message ? `Failed to delete post: ${error.message}` : 'Failed to delete post.')
    } finally {
      setActionLoading(null)
    }
  }

  const togglePublish = async (id: string, currentlyPublished: boolean) => {
    setActionLoading(`${id}_publish`)
    setLoadError('')
    try {
      const result = await adminFetch(`/admin/blog/${id}/publish`, { method: 'POST', body: JSON.stringify({ published: !currentlyPublished }) })
      setPosts(current => current.map(p => p.id === id ? { ...p, published: Boolean(result.published) } : p))
    } catch (error: any) {
      setLoadError(error?.message ? `Failed to update publish state: ${error.message}` : 'Failed to update publish state.')
    } finally {
      setActionLoading(null)
    }
  }

  const publishImportedDrafts = async () => {
    if (importedDraftCount < 1) return
    const countLabel = `${importedDraftCount} imported draft${importedDraftCount === 1 ? '' : 's'}`
    if (!window.confirm(`Publish ${countLabel} now? These articles will become public on the Blog page.`)) return
    setActionLoading('publish-imported')
    setLoadError('')
    try {
      const result = await adminFetch('/admin/blog/publish-imported-drafts', { method: 'POST' })
      await loadPosts()
      const published = Number(result?.published ?? 0)
      setImportStatus(`Published ${published} imported draft${published === 1 ? '' : 's'}.`)
    } catch (error: any) {
      setLoadError(error?.message ? `Failed to publish imported drafts: ${error.message}` : 'Failed to publish imported drafts.')
    } finally {
      setActionLoading(null)
    }
  }

  const importSourceBlogs = async () => {
    setImporting(true)
    setImportStatus('Starting import from approved sites…')
    setImportSources([])
    setLoadError('')
    try {
      let job = await adminFetch('/admin/blog/import-sources', {
        method: 'POST',
        body: JSON.stringify({ sourceId: 'all' }),
      })
      while (job.status === 'running') {
        setImportSources(job.sources ?? [])
        setImportStatus(`Checking approved sites… ${job.imported ?? 0} articles published`)
        await new Promise(resolve => setTimeout(resolve, 2000))
        job = await adminFetch(`/admin/blog/import-sources/${encodeURIComponent(job.jobId)}`)
      }
      setImportSources(job.sources ?? [])
      await loadPosts()
      if (job.status === 'failed') throw new Error(job.error || 'The blog import did not finish.')
      setImportStatus(`Import finished: ${job.imported ?? 0} new articles published, ${job.skipped ?? 0} already imported.`)
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to import source blogs.')
      setImportStatus('')
    } finally {
      setImporting(false)
    }
  }

  const startEdit = async (id: string) => {
    try {
      const post = await adminFetch(`/admin/blog/${id}`)
      setEditing({
        id: String(post.id), title: post.title, excerpt: post.excerpt ?? '',
        content: post.content ?? '', category: post.category ?? 'Kenya Escorts Guide',
        tags: (Array.isArray(post.tags) ? post.tags : []).join(', '),
        imageUrl: post.image_url ?? '', published: !!post.published,
        sourceUrl: post.source_url ?? '',
      })
      setCreating(false)
    } catch { setLoadError('Failed to load post for editing.') }
  }

  // Insert a media snippet at the current cursor position in the content textarea.
  const insertAtCursor = (snippet: string) => {
    setEditing(e => {
      if (!e) return e
      const el = contentRef.current
      const start = el?.selectionStart ?? e.content.length
      const end = el?.selectionEnd ?? e.content.length
      const nextContent = e.content.slice(0, start) + snippet + e.content.slice(end)
      // Restore focus + cursor after the inserted snippet on next tick.
      requestAnimationFrame(() => {
        if (el) { el.focus(); const pos = start + snippet.length; el.setSelectionRange(pos, pos) }
      })
      return { ...e, content: nextContent }
    })
  }

  if (editing || creating) {
    const form = editing ?? blank
    const set = (k: keyof AdminBlogForm, v: string | boolean) => setEditing((e: any) => e ? { ...e, [k]: v } : { ...blank, [k]: v })
    return (
      <div className="max-w-2xl space-y-4">
        <div className="flex items-center gap-3 mb-2">
          <button data-testid="button-back-blog-editor" onClick={() => { setEditing(null); setCreating(false) }} className="text-xs text-text-muted hover:text-text-light">← Back</button>
          <h3 className="text-sm font-black text-text-light">{creating ? 'New Article' : 'Edit Article'}</h3>
        </div>
        {form.sourceUrl && (
          <p className="text-[10px] text-text-muted">
            Imported from{' '}
            <a href={form.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[#FFD700] underline break-all">
              {form.sourceUrl}
            </a>
          </p>
        )}
        {(['title','excerpt','imageUrl'] as const).map(field => (
          <div key={field}>
            <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">{field === 'imageUrl' ? 'Cover Image URL' : field}</label>
            <input value={(form as any)[field] ?? ''} onChange={e => set(field, e.target.value)} className="w-full px-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none focus:border-[#8B0000] transition-all" />
          </div>
        ))}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[10px] text-text-muted uppercase tracking-widest block">Story Content</label>
          </div>
          <BlogMediaToolbar onInsert={insertAtCursor} />
          <textarea
            ref={contentRef}
            value={form.content}
            onChange={e => set('content', e.target.value)}
            rows={16}
            placeholder={'Write the story here. Use the buttons above to embed a photo or video right where the cursor is — it will appear inline between the paragraphs, exactly where you place it.'}
            className="w-full px-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none focus:border-[#8B0000] transition-all font-mono text-xs resize-none"
          />
          <p className="text-[10px] text-text-muted mt-1">Tip: place your cursor between two paragraphs before clicking Insert Image/Video — the media drops in exactly there.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Category</label>
            <input value={form.category} onChange={e => set('category', e.target.value)} placeholder="Enter a category" required className="w-full px-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none focus:border-[#8B0000] transition-all" />
          </div>
          <div>
            <label className="text-[10px] text-text-muted uppercase tracking-widest block mb-1.5">Tags (comma-separated)</label>
            <input value={form.tags} onChange={e => set('tags', e.target.value)} className="w-full px-3 py-2.5 bg-dark-bg border border-color rounded-xl text-sm text-text-light focus:outline-none focus:border-[#8B0000] transition-all" />
          </div>
        </div>
        {loadError && <p className="text-[11px] text-[#EF4444]">{loadError}</p>}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button data-testid="button-toggle-blog-published" onClick={() => set('published', !form.published)} className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${form.published ? 'bg-[#28a745]/20 border-[#28a745]/40 text-[#28a745]' : 'bg-dark-bg border-color text-text-muted'}`}>
            {form.published ? '● Published' : '○ Draft'}
          </button>
          <button data-testid="button-save-blog-article" onClick={save} disabled={saving} className={`px-5 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-60 ${saved ? 'bg-[#28a745] text-white' : 'bg-[#8B0000] text-white hover:bg-[#a00000]'}`}>
            {saved ? '✓ Saved' : saving ? 'Saving…' : 'Save Article'}
          </button>
          {form.published && <span className="text-[10px] text-text-muted">Publishing instantly pings Bing/Yandex for fast indexing.</span>}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-black text-text-light">Blog Management</h3>
          <p className="text-[10px] text-text-muted mt-0.5">{posts.length} articles total · {posts.filter(p=>p.published).length} published</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button data-testid="button-import-approved-blogs" onClick={importSourceBlogs} disabled={importing} className="px-3 py-2 bg-dark-bg border border-color text-text-light text-xs font-bold rounded-xl hover:border-[#FFD700]/50 transition-all flex items-center gap-1.5 disabled:opacity-60">
            <RefreshCw size={12} className={importing ? 'animate-spin' : ''} />
            {importing ? 'Importing blogs…' : 'Import from approved sites'}
          </button>
          {importedDraftCount > 0 && (
            <button data-testid="button-publish-imported-drafts" onClick={publishImportedDrafts} disabled={!!actionLoading || importing} className="px-3 py-2 bg-[#28a745]/15 border border-[#28a745]/30 text-[#28a745] text-xs font-bold rounded-xl hover:bg-[#28a745]/25 transition-all flex items-center gap-1.5 disabled:opacity-60">
              <CheckCircle2 size={12} />
              {actionLoading === 'publish-imported' ? 'Publishing…' : `Publish ${importedDraftCount} imported draft${importedDraftCount === 1 ? '' : 's'}`}
            </button>
          )}
          <button data-testid="button-new-blog-article" onClick={() => { setCreating(true); setEditing({ ...blank }) }} className="px-3 py-2 bg-[#8B0000] text-white text-xs font-bold rounded-xl hover:bg-[#a00000] transition-all flex items-center gap-1.5">
            + New Article
          </button>
        </div>
      </div>
      {loadError && <p className="text-[11px] text-[#EF4444]">{loadError}</p>}
      {importStatus && <p className="text-[10px] text-text-muted" role="status">{importStatus}</p>}
      {importSources.length > 0 && (
        <details className="rounded-xl border border-color bg-dark-bg px-3 py-2">
          <summary className="cursor-pointer text-[10px] font-semibold text-text-muted">View source results</summary>
          <ul className="mt-2 space-y-1">
            {importSources.map(source => (
              <li key={source.id} className="text-[10px] text-text-muted">
                {source.name}: {source.imported} articles published from {source.parsed} found
                {source.error ? ` · ${source.error}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="space-y-2">
        {posts.map(post => (
          <div key={post.id} className="flex flex-col gap-2 p-3 bg-card-bg border border-color rounded-xl sm:flex-row sm:items-center sm:gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-text-light truncate">{post.title}</p>
              <p className="text-[10px] text-text-muted mt-0.5">{post.category}{post.published_at ? ` · ${new Date(post.published_at).toLocaleDateString()}` : ''}</p>
              {post.source_url && (
                <a href={post.source_url} target="_blank" rel="noopener noreferrer" className="block text-[9px] text-[#B8860B] truncate hover:underline">
                  Source article
                </a>
              )}
            </div>
            <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${post.published ? 'bg-[#28a745]/20 text-[#28a745]' : 'bg-[#6B7280]/20 text-[#6B7280]'}`}>
              {post.published ? 'Published' : 'Draft'}
            </span>
            <div className="flex w-full items-center justify-end gap-1.5 flex-wrap sm:w-auto sm:flex-shrink-0">
              <button data-testid={`button-blog-publish-${post.id}`} disabled={!!actionLoading} onClick={() => togglePublish(post.id, post.published)} className="px-2 py-1 bg-dark-bg border border-color text-[9px] text-text-muted rounded-lg hover:border-[#8B0000]/50 transition-all disabled:opacity-50">
                {actionLoading === `${post.id}_publish` ? 'Saving…' : post.published ? 'Unpublish' : 'Publish'}
              </button>
              <button data-testid={`button-blog-edit-${post.id}`} disabled={!!actionLoading} onClick={() => startEdit(post.id)} className="px-2 py-1 bg-[#8B0000]/20 border border-[#8B0000]/30 text-[#8B0000] text-[9px] rounded-lg hover:bg-[#8B0000]/30 transition-all disabled:opacity-50">Edit</button>
              <button data-testid={`button-blog-delete-${post.id}`} disabled={!!actionLoading} onClick={() => deletePost(post.id)} className="px-2 py-1 bg-[#EF4444]/20 border border-[#EF4444]/30 text-[#EF4444] text-[9px] rounded-lg hover:bg-[#EF4444]/30 transition-all disabled:opacity-50">{actionLoading === `${post.id}_delete` ? 'Deleting…' : 'Delete'}</button>
            </div>
          </div>
        ))}
        {posts.length === 0 && !loadError && (
          <p className="text-xs text-text-muted text-center py-6">No articles yet — create your first one.</p>
        )}
      </div>
    </div>
  )
}

export default function AdminPage() {
  useSEO({ title: 'Admin Dashboard', noIndex: true })
  const { isAdmin } = useAuth()
  if (!isAdmin) return <AdminLogin />
  return <AdminDashboard />
}
