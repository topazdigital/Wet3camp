const BASE = '/api'
const TOKEN_KEY = 'w3c_token'
const IMPERSONATION_KEY = 'w3c_ss_user'
export const ACCOUNT_DELETED_EVENT_KEY = 'w3c_account_deleted'

export function broadcastAccountDeleted(userId: string | number) {
  try {
    localStorage.setItem(ACCOUNT_DELETED_EVENT_KEY, JSON.stringify({
      userId: String(userId),
      at: Date.now(),
    }))
    localStorage.removeItem(ACCOUNT_DELETED_EVENT_KEY)
  } catch {}
}

export function getToken(): string | null {
  try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) } catch { return null }
}
export function setToken(t: string) {
  try {
    if (sessionStorage.getItem(IMPERSONATION_KEY)) sessionStorage.setItem(TOKEN_KEY, t)
    else localStorage.setItem(TOKEN_KEY, t)
  } catch {}
}
export function clearToken() {
  try {
    if (sessionStorage.getItem(IMPERSONATION_KEY)) {
      sessionStorage.removeItem(TOKEN_KEY)
    } else {
      localStorage.removeItem(TOKEN_KEY)
      sessionStorage.removeItem(TOKEN_KEY)
    }
  } catch {}
}

async function req<T>(path: string, opts?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const t = getToken()
  if (t) headers['Authorization'] = `Bearer ${t}`
  const res = await fetch(`${BASE}${path}`, {
    cache: 'no-store',
    ...opts,
    headers: { ...headers, ...opts?.headers },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: '' }))
    // Oversized bodies are answered by the host's Apache/WAF with its own HTML
    // error page, so there is no JSON message to show.
    const message = body.message
      || (res.status === 413 ? 'That photo is too large for the server to accept. Please choose a smaller one.' : '')
      || (res.status === 406 ? 'The server could not accept that file. Please try a JPG or PNG photo.' : '')
      || res.statusText
    const err = new Error(message) as Error & { status: number; code?: string }
    err.status = res.status
    err.code   = body.code
    throw err
  }
  return res.json()
}

export interface ApiEscort {
  id: string; name: string; age: number; city: string; area: string
  lat: number; lng: number; tier: string; rating: number; reviews_count: number
  bio: string; image: string; height: string; body_type: string
  ethnicity: string; hair_color: string
  price_hourly: number; price_overnight: number; price_video: number
  price_incall: number; price_outcall: number
  price_incall_overnight: number; price_outcall_overnight: number
  whatsapp: string; telegram: string
  available: boolean; verified: boolean; online: boolean; featured?: boolean
  follower_count?: number; views_count?: number
  languages: string[]
  services?: Array<{ name: string; available: boolean }>
  gallery?: string[]
  mergedRedirect?: boolean
}

export interface SavedSearch {
  id: string | number
  name: string
  search_term: string | null
  city: string | null
  area: string | null
  tier: string | null
  service: string | null
  available_only: boolean | number
  is_active: boolean | number
  created_at: string
  updated_at: string
}

export interface ApiLocationArea {
  citySlug: string
  cityName: string
  slug: string
  name: string
  filterArea: string
  sourceCity: string
  sourceArea: string
  profileCount: number
  indexable: boolean
}

export interface ApiLocationCity {
  name: string
  slug: string
  sourceCity: string
  profileCount: number
  indexable: boolean
  areas: ApiLocationArea[]
}

export interface ApiUser {
  id: string; name: string; email: string; role: 'user' | 'escort' | 'admin'
  avatar: string | null; phone: string | null
  approved?: boolean
  hasEscortProfile?: boolean
}

export interface SupportChatMessage {
  id: string
  senderType: 'customer' | 'admin'
  senderName: string
  content: string
  createdAt: string
  readAt: string | null
}

export interface SupportConversation {
  id: string
  userId: string | null
  customerName: string
  customerEmail: string
  category: string
  status: 'open' | 'resolved'
  adminUnreadCount: number
  customerUnreadCount: number
  lastMessageAt: string
  createdAt: string
  messages: SupportChatMessage[]
}

export interface FeedPostMedia {
  type: 'image' | 'video'
  url: string
}

export interface FeedPost {
  id: string
  escort_id: string
  user_id: string
  body: string
  media: FeedPostMedia[]
  created_at: string
  escort_name: string
  escort_image?: string | null
  city?: string
  area?: string
  tier?: string
  verified?: boolean
  online?: boolean
}

export type LoungeCategory = 'looking' | 'general'

export interface LoungeMessage {
  id: string
  isOwn: boolean
  category: LoungeCategory
  body: string
  authorName: string
  authorAvatar: string | null
  createdAt: string
}

export interface LoungeConversation {
  id: string
  otherName: string
  otherAvatar: string | null
  lastMessage: string
  lastMessageAt: string | null
  unreadCount: number
}

export interface LoungeDirectMessage {
  id: string
  isOwn: boolean
  body: string
  createdAt: string
}

export interface LoungeMember {
  id: string
  name: string
  avatar: string | null
  lastSeen: string
}

export const api = {
  escorts: {
    list: (p?: { city?: string; area?: string; tier?: string; available?: string; featured?: boolean; paidFeaturedOnly?: boolean; unclaimedOnly?: boolean; sort?: string; limit?: number; offset?: number; service?: string; exactLocation?: boolean; claimedOnly?: boolean; q?: string }) => {
      const params = new URLSearchParams()
      if (p?.city)      params.set('city',      p.city)
      if (typeof p?.area === 'string' && (p.area || p.exactLocation)) params.set('area', p.area)
      if (p?.tier)      params.set('tier',      p.tier)
      if (p?.available) params.set('available', p.available)
      if (p?.featured)  params.set('featured',  '1')
      if (p?.paidFeaturedOnly) params.set('paidFeaturedOnly', '1')
      if (p?.unclaimedOnly) params.set('unclaimedOnly', '1')
      if (p?.sort)      params.set('sort',      p.sort)
      if (p?.limit)     params.set('limit',     String(p.limit))
      if (p?.offset)    params.set('offset',    String(p.offset))
      if (p?.service)   params.set('service',   p.service)
      if (p?.q)         params.set('q',         p.q)
      if (p?.exactLocation) params.set('exactLocation', '1')
      if (p?.claimedOnly) params.set('claimedOnly', '1')
      const qs = params.toString()
      return req<{ data: ApiEscort[]; total: number }>(`/escorts${qs ? '?' + qs : ''}`)
    },
    locations: () => req<ApiLocationCity[]>('/escorts/locations'),
    meta: () => req<{ total: number; verified: number; online: number; cities: number; byCity: { city: string; count: number }[] }>('/escorts/stats'),
    get: (id: string) => req<ApiEscort>(`/escorts/${id}`),
    claim: (id: string, message?: string) =>
      req<{ success: boolean; message: string }>(`/escorts/${id}/claim`, {
        method: 'POST',
        body: JSON.stringify({ message: message || '' }),
      }),
    claimStatus: (id: string) =>
      req<{ status: string | null }>(`/escorts/${id}/claim-status`),
  },

  auth: {
    login:    (email: string, password: string) =>
      req<{ token: string; user: ApiUser }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
    register: (d: {
      name: string; email: string; password: string; phone?: string
      role?: string; city?: string; area?: string
      bio?: string; whatsapp?: string; telegram?: string
      telegramPromoOptIn?: boolean
      bodyType?: string; ethnicity?: string; height?: string; hairColor?: string
      rateIncall?: number; rateOutcall?: number
      rateIncallOvernight?: number; rateOutcallOvernight?: number
      rateVideo?: number
      languages?: string[]; services?: string[]
    }) =>
      req<{ token: string; user: ApiUser; escortId?: string }>('/auth/register', { method: 'POST', body: JSON.stringify(d) }),
    forgotPassword: (email: string) =>
      req<{ message: string }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
    resetPassword: (details: { email: string; token: string; password: string }) =>
      req<{ message: string }>('/auth/reset-password', { method: 'POST', body: JSON.stringify(details) }),
    me: () => req<ApiUser>('/auth/me'),
    telegramStatus: () =>
      req<{ available: boolean; linked: boolean; username: string | null }>('/auth/telegram/status'),
    startTelegramLink: (returnTo: string) =>
      req<{ authorizationUrl: string }>('/auth/telegram/link/start', {
        method: 'POST',
        body: JSON.stringify({ returnTo }),
      }),
  },

  reviews: {
    list: (escortId?: string) => {
      const qs = escortId ? `?escortId=${escortId}` : ''
      return req<any[]>(`/reviews${qs}`)
    },
    submit: (escortId: string, rating: number, text: string) =>
      req<{ id: number }>('/reviews', { method: 'POST', body: JSON.stringify({ escortId, rating, text }) }),
  },

  messages: {
    list:  ()                                       => req<any[]>('/messages'),
    send:  (escortId: number, content: string)      => req('/messages', { method: 'POST', body: JSON.stringify({ escortId, content }) }),
    markRead: (escortId: number)                    => req('/messages/read', { method: 'POST', body: JSON.stringify({ escortId }) }),
  },

  support: {
    current: () =>
      req<{ conversation: SupportConversation | null }>('/support/conversations/current'),
    create: (data: { category: string; content: string }) =>
      req<{ conversation: SupportConversation }>('/support/conversations', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    get: (id: string) =>
      req<{ conversation: SupportConversation }>(`/support/conversations/${encodeURIComponent(id)}`),
    send: (id: string, content: string) =>
      req<{ conversation: SupportConversation }>(`/support/conversations/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      }),
    startGuest: (data: { name: string; email: string; category: string; content: string }) =>
      req<{ conversation: SupportConversation; accessToken: string }>('/support/guest/conversations', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    getGuest: (id: string, token: string) =>
      req<{ conversation: SupportConversation }>(`/support/guest/conversations/${encodeURIComponent(id)}`, {
        headers: { 'X-Support-Guest-Token': token },
      }),
    sendGuest: (id: string, token: string, content: string) =>
      req<{ conversation: SupportConversation }>(`/support/guest/conversations/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        headers: { 'X-Support-Guest-Token': token },
        body: JSON.stringify({ content }),
      }),
  },

  notifications: {
    list:       ()          => req<any[]>('/notifications'),
    markRead:   (id: string)=> req(`/notifications/${id}/read`,   { method: 'PATCH' }),
    markAllRead:()          => req('/notifications/read-all',      { method: 'PATCH' }),
  },

  bookings: {
    list:     ()                        => req<any[]>('/bookings'),
    incoming: ()                        => req<any[]>('/bookings/incoming'),
    create:   (d: Record<string, unknown>) => req('/bookings', { method: 'POST', body: JSON.stringify(d) }),
    updateStatus: (id: string | number, status: 'confirmed' | 'cancelled' | 'completed') =>
      req<{ success: boolean; status: string }>(`/bookings/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
  },

  availability: {
    publicSlots: (escortId: string | number, from?: string, days = 14) => {
      const params = new URLSearchParams({ days: String(days) })
      if (from) params.set('from', from)
      return req<{ timezone: string; days: { date: string; slots: string[] }[] }>(`/escorts/${encodeURIComponent(String(escortId))}/availability?${params}`)
    },
    mine: () => req<{
      timezone: string
      weekly: { weekday: number; start_time: string; end_time: string }[]
      exceptions: { exception_date: string; is_available: number | boolean; start_time: string | null; end_time: string | null }[]
    }>('/profile/escort/availability'),
    saveWeekly: (weekly: { weekday: number; enabled: boolean; startTime: string; endTime: string }[]) =>
      req('/profile/escort/availability', { method: 'PUT', body: JSON.stringify({ weekly }) }),
    addException: (data: { date: string; isAvailable: boolean; startTime?: string; endTime?: string }) =>
      req('/profile/escort/availability/exceptions', { method: 'POST', body: JSON.stringify(data) }),
    removeException: (date: string) =>
      req(`/profile/escort/availability/exceptions/${encodeURIComponent(date)}`, { method: 'DELETE' }),
  },

  savedSearches: {
    list: () => req<SavedSearch[]>('/saved-searches'),
    create: (data: Pick<SavedSearch, 'name' | 'search_term' | 'city' | 'area' | 'tier' | 'service' | 'available_only'>) =>
      req<SavedSearch>('/saved-searches', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string | number, data: Partial<Pick<SavedSearch, 'name' | 'is_active'>>) =>
      req<SavedSearch>(`/saved-searches/${encodeURIComponent(String(id))}`, { method: 'PATCH', body: JSON.stringify(data) }),
    remove: (id: string | number) =>
      req(`/saved-searches/${encodeURIComponent(String(id))}`, { method: 'DELETE' }),
  },

  rooms: {
    list:   (p?: { city?: string; type?: string }) => {
      const params = new URLSearchParams()
      if (p?.city && p.city !== 'All') params.set('city', p.city)
      if (p?.type && p.type !== 'All') params.set('type', p.type)
      const qs = params.toString()
      return fetch(`/api/rooms${qs ? '?' + qs : ''}`).then(r => r.json()) as Promise<any[]>
    },
    add: (d: {
      name: string; hotel: string; city: string; area?: string; type?: string
      price_night: number; price_hourly?: number; amenities?: string[]; image?: string
    }) => req<any>('/rooms', { method: 'POST', body: JSON.stringify(d) }),
    book: (d: {
      roomId: number | string; guestName: string; guestEmail: string; guestPhone?: string
      checkIn: string; checkOut: string; guests?: number; notes?: string
    }) => fetch('/api/rooms/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).then(r => r.json()),
  },

  favorites: {
    list:   ()            => req<string[]>('/favorites'),
    toggle: (id: string)  => req<{ saved: boolean }>(`/favorites/${id}`, { method: 'POST' }),
  },
  follows: {
    list: () => req<string[]>('/follows'),
    set: (escortId: string, following: boolean) =>
      req<{ following: boolean; followerCount: number }>(`/follows/${encodeURIComponent(escortId)}`, {
        method: 'POST',
        body: JSON.stringify({ following }),
      }),
  },

  feed: {
    posts: () => req<FeedPost[]>('/feeds/posts'),
    createPost: (data: { body: string; media: FeedPostMedia[] }) =>
      req<FeedPost>('/feeds/posts', { method: 'POST', body: JSON.stringify(data) }),
    removePost: (id: string) =>
      req<{ success: boolean }>(`/feeds/posts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    reportPost: (id: string, data: { reason: string; details?: string }) =>
      req<{ success: boolean }>(`/feeds/posts/${encodeURIComponent(id)}/report`, { method: 'POST', body: JSON.stringify(data) }),
  },

  lounge: {
    list: (category?: LoungeCategory) =>
      req<LoungeMessage[]>(`/lounge/messages${category ? `?category=${encodeURIComponent(category)}` : ''}`),
    online: () =>
      req<{ count: number; members: LoungeMember[] }>('/lounge/online'),
    heartbeat: () =>
      req<{ ok: boolean }>('/lounge/presence', { method: 'POST' }),
    send: (category: LoungeCategory, body: string) =>
      req<LoungeMessage>('/lounge/messages', {
        method: 'POST',
        body: JSON.stringify({ category, body }),
      }),
    remove: (id: string) =>
      req<{ success: boolean }>(`/lounge/messages/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    openConversation: (messageId: string) =>
      req<{ id: string }>('/lounge/conversations', {
        method: 'POST',
        body: JSON.stringify({ messageId }),
      }),
    conversations: () =>
      req<LoungeConversation[]>('/lounge/conversations'),
    conversationMessages: (conversationId: string) =>
      req<LoungeDirectMessage[]>(`/lounge/conversations/${encodeURIComponent(conversationId)}/messages`),
    sendPrivate: (conversationId: string, body: string) =>
      req<LoungeDirectMessage>(`/lounge/conversations/${encodeURIComponent(conversationId)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      }),
  },

  profile: {
    get: () => req<ApiUser>('/profile'),
    getEscort: () => req<any>('/profile/escort'),
    update: (d: { name?: string; phone?: string; avatar?: string }) =>
      req<ApiUser>('/profile', { method: 'PATCH', body: JSON.stringify(d) }),
    updateEscort: (d: {
      bio?: string; city?: string; area?: string
      whatsapp?: string; telegram?: string
      telegramPromoOptIn?: boolean
      bodyType?: string; ethnicity?: string; height?: string; hairColor?: string
      rateIncall?: number; rateOutcall?: number
      rateIncallOvernight?: number; rateOutcallOvernight?: number
      rateVideo?: number
      available?: boolean; mapVisible?: boolean; languages?: string[]; services?: string[]
    }) =>
      req<any>('/profile/escort', { method: 'PATCH', body: JSON.stringify(d) }),
    getEarnings: () => req<any>('/profile/escort/earnings'),
    getFollowers: () => req<any>('/profile/escort/followers'),
  },

  upload: {
    photo: (data: string, type: 'avatar' | 'gallery' | 'room', filename?: string) =>
      req<{ success: boolean; url: string }>('/upload', {
        method: 'POST',
        body: JSON.stringify({ data, filename, type }),
      }),
    feed: (data: string, filename: string) =>
      req<{ success: boolean; url: string }>('/upload', {
        method: 'POST',
        body: JSON.stringify({ data, filename, type: 'feed' }),
      }),
    removeGallery: (url: string) =>
      req<{ success: boolean; image?: string | null; gallery?: string[] }>('/upload', {
        method: 'DELETE',
        body: JSON.stringify({ url }),
      }),
    setGalleryProfile: (url: string) =>
      req<{ success: boolean; image: string; gallery: string[] }>('/upload', {
        method: 'PATCH',
        body: JSON.stringify({ url }),
      }),
  },
}
