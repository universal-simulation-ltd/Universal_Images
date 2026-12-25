export type OutputFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif'

export interface SourceImage {
  id: string
  name: string
  file: File
  /** Original bitmap dimensions (px). */
  width: number
  height: number
  /** Object URL for cheap previews — revoked when the image is removed. */
  objectUrl: string
  /** Source bytes — used for "untouched" size comparisons. */
  bytes: number
  /**
   * True when the dropped file wasn't directly usable and was re-encoded on
   * import (HEIC → JPEG, SVG → PNG). That conversion already discards the
   * original's EXIF, which the metadata panel needs to say out loud.
   */
  converted?: boolean
  /**
   * Set while the picture is rotated or flipped: the unturned file it is drawn
   * from, and how. Turning back to where it started puts that file back.
   */
  turn?: { base: File; quarters: 0 | 1 | 2 | 3; flipped: boolean; converted?: boolean }
}

export interface ResizeTarget {
  /** Target output width in px. */
  width: number
  /** Target output height in px. */
  height: number
  /** When true, editing width/height keeps the source aspect ratio. */
  aspectLocked: boolean
  /** 0..1 — used for jpeg/webp, ignored for png. */
  quality: number
  format: OutputFormat
  /**
   * When false, a transparent (PNG) image is flattened onto a white background
   * on both preview and export. Only meaningful for PNG output — JPEG has no
   * alpha channel. Defaults to true so transparency is preserved.
   */
  allowTransparency: boolean
  /** Keep every saved file under this many bytes. Unset or null = no limit. */
  maxBytes?: number | null
}

export type PresetSize = 'S' | 'M' | 'L'

/** Crop rectangle in source-image pixel space. */
export interface SourceCrop {
  x: number
  y: number
  width: number
  height: number
}

/**
 * A solid redaction box in source-image pixel space. Movable markup while the
 * image is being edited; painted into the pixels of every exported file.
 */
export interface RedactBox {
  id: string
  x: number
  y: number
  width: number
  height: number
  /** Hex colour the box is painted with. */
  fill: string
}
