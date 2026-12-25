import { isUnturned, type Turn } from './orient'
import { supportsWebpEncode } from './imageResize'
import { AppError } from './appError'
import { getT } from '../i18n/runtime'

// The most pixels WebKit will put on one canvas. A bigger picture that cannot
// be drawn at full size is turned at this size instead of failing.
const SAFE_PIXELS = 16_000_000

async function draw(image: HTMLImageElement, turn: Turn, k: number, type: string): Promise<{ blob: Blob; width: number; height: number } | null> {
  const w = Math.max(1, Math.round(image.naturalWidth * k))
  const h = Math.max(1, Math.round(image.naturalHeight * k))
  const sideways = turn.quarters % 2 === 1
  const canvas = document.createElement('canvas')
  canvas.width = sideways ? h : w
  canvas.height = sideways ? w : h
  const width = canvas.width
  const height = canvas.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.translate(width / 2, height / 2)
  ctx.rotate((turn.quarters * Math.PI) / 2)
  if (turn.flipped) ctx.scale(-1, 1)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, -w / 2, -h / 2, w, h)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.95))
  canvas.width = 0
  canvas.height = 0
  return blob ? { blob, width, height } : null
}

/**
 * `base` rotated and flipped, as a new file. Always drawn from the unturned
 * file, so turning a photo four times costs one re-encode, and turning it back
 * gives the very file that was opened.
 */
export async function renderTurned(base: File, turn: Turn): Promise<{ file: File; width: number; height: number }> {
  const url = URL.createObjectURL(base)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (isUnturned(turn)) return { file: base, width: image.naturalWidth, height: image.naturalHeight }
    const type =
      base.type === 'image/jpeg' ? 'image/jpeg'
        : base.type === 'image/webp' && (await supportsWebpEncode()) ? 'image/webp'
          : 'image/png'
    const pixels = image.naturalWidth * image.naturalHeight
    const out =
      (await draw(image, turn, 1, type)) ??
      (pixels > SAFE_PIXELS ? await draw(image, turn, Math.sqrt(SAFE_PIXELS / pixels), type) : null)
    if (!out) throw new AppError(getT()('errors.canvas', { w: image.naturalWidth, h: image.naturalHeight }))
    const ext = type === 'image/jpeg' ? 'jpg' : type.slice(6)
    const name = `${base.name.replace(/\.[^.]+$/, '')}.${ext}`
    return { file: new File([out.blob], name, { type, lastModified: base.lastModified }), width: out.width, height: out.height }
  } finally {
    URL.revokeObjectURL(url)
  }
}
