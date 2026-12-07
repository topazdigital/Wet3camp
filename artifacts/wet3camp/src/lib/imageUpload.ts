/**
 * Client-side image preparation for uploads.
 *
 * Every image reaches the API as base64 inside a JSON body because the
 * production host runs Apache + ModSecurity in front of Node, which:
 *   - rejects any request body larger than 128 KB (131,072 bytes) with its own
 *     HTML 413 page, before Express ever runs, and
 *   - answers raw binary POST bodies with 406.
 *
 * So an upload only works if the encoded image plus JSON wrapper stays under
 * that ceiling. 100,000 base64 characters is ~75 KB of image and ~100 KB of
 * request body, which leaves ~30 KB of headroom for the JSON envelope.
 *
 * The encoder prefers keeping the picture large and drops quality only after
 * it has tried smaller widths, because a downscaled photo looks better than a
 * heavily compressed one.
 */

export const MAX_UPLOAD_DATA_URL = 100_000

export interface CompressImageOptions {
  /** Maximum width in pixels before the budget is considered. */
  maxWidth?: number
  /** Base64 character budget for the returned data URL. */
  maxDataUrl?: number
  /** Flat colour painted behind transparent pixels. */
  background?: string
}

const QUALITY = 0.7
const FALLBACK_QUALITIES = [0.62, 0.55, 0.48, 0.42, 0.36, 0.3]

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Could not read that file.'))
    reader.readAsDataURL(file)
  })
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('That file is not a readable image.'))
    img.src = source
  })
}

/**
 * Resize + re-encode an image so its data URL fits the upload budget.
 * Returns a WebP data URL when the browser can encode it, JPEG otherwise.
 */
export async function compressImageForUpload(
  file: Blob,
  options: CompressImageOptions = {},
): Promise<string> {
  const {
    maxWidth = 1400,
    maxDataUrl = MAX_UPLOAD_DATA_URL,
    background = '#ffffff',
  } = options

  if (file.size > 25 * 1024 * 1024) {
    throw new Error('That image is over 25 MB. Please pick a smaller one.')
  }

  const source = await readAsDataUrl(file)
  const img = await loadImage(source)
  const sourceWidth = img.width || maxWidth
  const sourceHeight = img.height || maxWidth

  const encode = (width: number, quality: number) => {
    const scale = Math.min(1, width / sourceWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sourceWidth * scale))
    canvas.height = Math.max(1, Math.round(sourceHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return source
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const webp = canvas.toDataURL('image/webp', quality)
    // Browsers without a WebP encoder answer with a PNG data URL instead.
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality)
  }

  const widths = [maxWidth, 1200, 1040, 900, 800, 700, 600, 500]
    .filter((width, index, all) => width <= maxWidth && all.indexOf(width) === index)

  let smallest = ''
  const keep = (encoded: string) => {
    if (!smallest || encoded.length < smallest.length) smallest = encoded
    return encoded
  }

  // Pass 1: full quality, shrinking the width until the payload fits.
  for (const width of widths) {
    const encoded = keep(encode(width, QUALITY))
    if (encoded.length <= maxDataUrl) return encoded
  }

  // Pass 2: already at the smallest width, so trade quality for size instead.
  for (const quality of FALLBACK_QUALITIES) {
    const encoded = keep(encode(widths[widths.length - 1], quality))
    if (encoded.length <= maxDataUrl) return encoded
  }

  // Nothing fit: hand back the smallest attempt so the server can explain.
  return smallest
}
