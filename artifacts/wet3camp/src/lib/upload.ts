import { getToken } from '@/lib/api'
import { compressImageForUpload } from '@/lib/imageUpload'

/**
 * Upload transport for the site.
 *
 * The production host's Apache/ModSecurity rejects any request body over
 * 128 KB before Node runs, and answers raw binary bodies with 406. So:
 *   - small images go up as one base64 JSON request,
 *   - everything else (full-size photos, videos, voice notes, documents) is cut
 *     into ~60 KB slices that the API reassembles into one file.
 * Neither path can produce a body the host will reject.
 */

export interface UploadTarget {
  /** API upload type: avatar | gallery | room | feed | blog | banner | chat | claim-video */
  type: string
  filename?: string
}

/** Photos are re-encoded to this budget: ~675 KB of WebP, still one request each slice-wise. */
export const MAX_PHOTO_DATA_URL = 900_000

const SINGLE_REQUEST_CHARS = 90_000
const CHUNK_BYTES = 60_000

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Could not read that file.'))
    reader.readAsDataURL(blob)
  })
}

async function postJson(path: string, body: Record<string, unknown>): Promise<any> {
  const token = getToken()
  if (!token) throw new Error('Please sign in again to upload files.')
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok) {
    const message = json?.message
      || (res.status === 413 ? 'That file is too large for the server to accept. Please choose a smaller one.' : '')
      || (res.status === 406 ? 'The server could not accept that file. Please try again.' : '')
      || (res.status === 401 ? 'Your session expired. Please sign in again.' : '')
      || res.statusText
    throw new Error(message)
  }
  return json ?? {}
}

async function uploadChunked(blob: Blob, target: UploadTarget): Promise<{ url?: string; token?: string }> {
  const total = Math.max(1, Math.ceil(blob.size / CHUNK_BYTES))
  const uploadId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
  const mimeType = blob.type || 'application/octet-stream'
  let last: any = {}
  for (let index = 0; index < total; index += 1) {
    const slice = blob.slice(index * CHUNK_BYTES, Math.min(blob.size, (index + 1) * CHUNK_BYTES))
    const dataUrl = await readAsDataUrl(slice)
    last = await postJson('/api/upload/chunk', {
      uploadId,
      index,
      total,
      data: dataUrl.slice(dataUrl.indexOf(',') + 1),
      filename: target.filename,
      mimeType,
      type: target.type,
    })
  }
  return { url: last?.url, token: last?.token }
}

/** Upload any file, choosing a single request or slices automatically. */
export async function uploadBlob(blob: Blob, target: UploadTarget): Promise<{ url?: string; token?: string }> {
  if (blob.type.startsWith('image/')) {
    const dataUrl = await readAsDataUrl(blob)
    if (dataUrl.length <= SINGLE_REQUEST_CHARS) {
      const json = await postJson('/api/upload', { data: dataUrl, filename: target.filename, type: target.type })
      return { url: json.url, token: json.token }
    }
  }
  return uploadChunked(blob, target)
}

/** Upload an image that has already been encoded (registration previews, admin forms). */
export async function uploadDataUrl(dataUrl: string, target: UploadTarget): Promise<{ url?: string; token?: string }> {
  if (dataUrl.length <= SINGLE_REQUEST_CHARS) {
    const json = await postJson('/api/upload', { data: dataUrl, filename: target.filename, type: target.type })
    return { url: json.url, token: json.token }
  }
  const blob = await (await fetch(dataUrl)).blob()
  return uploadBlob(blob, target)
}

/** Compress a picked photo to the larger photo budget, then upload it. */
export async function uploadImage(
  file: File,
  options: { type: string; maxWidth?: number; filename?: string },
): Promise<{ url?: string }> {
  const dataUrl = await compressImageForUpload(file, {
    maxWidth: options.maxWidth ?? 1600,
    maxDataUrl: MAX_PHOTO_DATA_URL,
  })
  return uploadDataUrl(dataUrl, { type: options.type, filename: options.filename ?? file.name })
}
