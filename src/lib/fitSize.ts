// "Keep under this file size": the highest quality that fits, and only then a
// smaller picture. No imports, so `scripts/fitSize.test.mjs` can load it under
// Node.

export interface Fitted {
  blob: Blob
  width: number
  height: number
  /** False when even the smallest try is still over the limit. */
  fits: boolean
}

export interface FitOptions {
  encode: (width: number, height: number, quality: number) => Promise<Blob>
  width: number
  height: number
  quality: number
  /** False for PNG, where quality changes nothing: only the size can go. */
  lossy: boolean
  maxBytes: number
}

/** Below this a photo looks plainly worse, so it gets smaller instead. */
const MIN_QUALITY = 0.5

export async function encodeUnder({ encode, width, height, quality, lossy, maxBytes }: FitOptions): Promise<Fitted> {
  let blob = await encode(width, height, quality)
  if (blob.size <= maxBytes) return { blob, width, height, fits: true }
  let q = quality
  if (lossy && quality > MIN_QUALITY) {
    const low = await encode(width, height, MIN_QUALITY)
    if (low.size <= maxBytes) {
      let best = low
      let lo = MIN_QUALITY
      let hi = quality
      for (let i = 0; i < 4; i++) {
        const mid = (lo + hi) / 2
        const at = await encode(width, height, mid)
        if (at.size <= maxBytes) {
          best = at
          lo = mid
        } else hi = mid
      }
      return { blob: best, width, height, fits: true }
    }
    // Too big even there. Smaller, at a middling quality.
    q = 0.7
    blob = low
  }
  let w = width
  let h = height
  for (let i = 0; i < 10 && (w > 1 || h > 1); i++) {
    const k = Math.min(0.9, Math.sqrt(maxBytes / blob.size) * 0.95)
    w = Math.max(1, Math.floor(w * k))
    h = Math.max(1, Math.floor(h * k))
    blob = await encode(w, h, q)
    if (blob.size <= maxBytes) return { blob, width: w, height: h, fits: true }
  }
  return { blob, width: w, height: h, fits: false }
}
