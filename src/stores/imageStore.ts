import { create } from 'zustand'
import type { OutputFormat, RedactBox, ResizeTarget, SourceCrop, SourceImage } from '../types/image'
import {
  computeCenteredCoverCrop,
  computeContentBounds,
  contentCropForMode,
  loadImage,
  openingLadder,
  type AutoCropMode
} from '../lib/imageResize'
import { NO_TURN, addTurn, isUnturned, scaleRect, swapsSides, turnRect, type TurnOp } from '../lib/orient'
import { renderTurned } from '../lib/turnImage'
import { removeImageBackground, deriveNobgName, type BgProgress } from '../lib/backgroundRemoval'
import { detectFaces as runFaceDetection, renderRedactedFile, deriveBlurredName, type FaceBox, type FaceBlurStyle } from '../lib/faceBlur'
import { readImageMetadata, scrubImageMetadata, type ImageMetadata, type ScrubResult } from '../lib/metadata'
import { DEFAULT_REDACT_FILL, MIN_REDACT, clampBox, scaleRedactions } from '../lib/redact'
import { AppError } from '../lib/appError'
import { getT } from '../i18n/runtime'

function makeId() {
  return Math.random().toString(36).slice(2, 10)
}

/**
 * Make a user-typed name safe to hand to a download attribute: no path
 * separators (which browsers treat as directories), no control characters, no
 * surrounding space. Returns '' when nothing usable is left.
 */
function sanitiseFilename(name: string) {
  // eslint-disable-next-line no-control-regex
  return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().slice(0, 120)
}

/** The part of a filename before its extension ('photo.jpg' → 'photo'). */
function stemOf(name: string) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

/**
 * Swap the stem of a derived name, keeping whatever the derivation appended:
 * 'photo-nobg.png' with photo → holiday becomes 'holiday-nobg.png'.
 */
function reStem(name: string, oldStem: string, newStem: string) {
  if (name.startsWith(oldStem)) return newStem + name.slice(oldStem.length)
  const dot = name.lastIndexOf('.')
  return dot > 0 ? newStem + name.slice(dot) : newStem
}

/**
 * Per-image editing state, stashed when the user switches away so each image
 * keeps its own custom size, crop, background fill and background-removal
 * snapshots. The `edits` map only ever holds the NON-selected images — the
 * selected image's working state lives in the top-level active fields.
 */
interface ImageEdit {
  target: ResizeTarget
  crop: SourceCrop | null
  socialCrop: SourceCrop | null
  bgFill: string | null
  bgOriginal: SourceImage | null
  bgCutout: SourceImage | null
  faceOriginal: SourceImage | null
  faceBoxes: FaceBox[] | null
  redactBoxes: RedactBox[]
}

/** An image taken out by `takeImage`, with everything it needs to come back. */
export interface TakenImage {
  image: SourceImage
  /** Its place in the list. */
  index: number
  /** Its edits (the working state, if it was the open image). */
  edit: ImageEdit | undefined
  metadata: ImageMetadata | null | undefined
  /** It was the open image. */
  wasSelected: boolean
}

function revokeEditUrls(edit: ImageEdit | undefined) {
  if (!edit) return
  if (edit.bgOriginal) URL.revokeObjectURL(edit.bgOriginal.objectUrl)
  if (edit.bgCutout) URL.revokeObjectURL(edit.bgCutout.objectUrl)
  if (edit.faceOriginal) URL.revokeObjectURL(edit.faceOriginal.objectUrl)
}

/**
 * Free the bitmaps in `dropped` that we're no longer referencing. Snapshots are
 * shared by reference across the active fields, the `edits` stash and the image
 * list (a cut-out can be both "the image shown" and "the clean base held for
 * undo"), so anything still reachable must be spared — `keep` lists those.
 */
function revokeDropped(dropped: (SourceImage | null | undefined)[], keep: (SourceImage | null | undefined)[]) {
  const kept = new Set(keep.filter(Boolean).map((s) => s!.objectUrl))
  const freed = new Set<string>()
  for (const s of dropped) {
    if (!s || kept.has(s.objectUrl) || freed.has(s.objectUrl)) continue
    freed.add(s.objectUrl)
    URL.revokeObjectURL(s.objectUrl)
  }
}

/**
 * Render the face redaction that sits on top of `base` and wrap it as a
 * SourceImage. Pure — it touches no store state, so callers can bake the new
 * bitmap *before* swapping it in and never flash an un-redacted frame.
 *
 * `opaqueSource` is set when `base` is a background cut-out: the blur is then
 * rendered from that pre-removal photo (real, opaque pixels to resample) and
 * stencilled by the cut-out's alpha, so the blurred layer is erased in exactly
 * the same places the background was. Passing null blurs `base` directly.
 */
async function bakeFaceBlur(
  base: SourceImage,
  opaqueSource: SourceImage | null,
  boxes: FaceBox[],
  strength: number,
  style: FaceBlurStyle
): Promise<SourceImage> {
  const { blob, width, height } = await renderRedactedFile(
    (opaqueSource ?? base).file,
    boxes,
    strength,
    style,
    opaqueSource ? base.file : null
  )
  const name = deriveBlurredName(base.name)
  const file = new File([blob], name, { type: 'image/png' })
  return { id: base.id, name, file, width, height, objectUrl: URL.createObjectURL(file), bytes: file.size }
}

/**
 * Re-apply the redaction currently configured in `state` over a new base — the
 * fresh cut-out after a background removal, or the full image after a restore.
 * Returns `base` itself when there's nothing to redact, so callers can tell a
 * real bake from a pass-through by identity.
 */
function rebakeBlur(
  state: { faceBoxes: FaceBox[] | null; faceBlurStrength: number; faceBlurStyle: FaceBlurStyle },
  base: SourceImage,
  opaqueSource: SourceImage | null
): Promise<SourceImage> {
  const boxes = state.faceBoxes
  if (!boxes || boxes.length === 0) return Promise.resolve(base)
  return bakeFaceBlur(base, opaqueSource, boxes, state.faceBlurStrength, state.faceBlurStyle)
}

/**
 * Which face-blur bake is the latest. The panel re-bakes 180 ms after each
 * slider move, and a big photo takes longer than that to bake — so two bakes
 * overlap, and the older one finishing last used to (a) put the stale
 * strength on screen and (b) leak the newer bake's URL. Only the latest may
 * land; a clear invalidates any bake still running.
 */
let faceBakeGeneration = 0

function chooseDefaultFormat(file: File): OutputFormat {
  const t = file.type
  if (t === 'image/png') return 'image/png'
  if (t === 'image/webp') return 'image/webp'
  return 'image/jpeg'
}

interface ImageStore {
  images: SourceImage[]
  selectedId: string | null
  target: ResizeTarget | null
  loading: boolean
  /**
   * Files the last drop/pick could not decode, by name. A skipped file used to
   * be a `console.warn` and nothing else, so dropping three iPhone HEICs that
   * the decoder choked on looked exactly like dropping nothing at all — the
   * page just sat there. Cleared by the next successful add, or by dismissing.
   */
  loadErrors: { name: string; reason: string }[]
  dismissLoadErrors: () => void
  /**
   * Free-form, non-destructive crop on the selected image (any aspect ratio).
   * Lives only in memory and is consumed by the export pipeline — the source
   * image is never rewritten, so changing the size preset just re-exports the
   * same region at a new resolution. Mutually exclusive with `socialCrop`.
   */
  crop: SourceCrop | null
  /**
   * Non-destructive crop applied when a social-media preset is active.
   * Lives only in memory and is consumed by the export pipeline — the source
   * image is never rewritten. Cleared when the user picks a non-social size.
   */
  socialCrop: SourceCrop | null
  /**
   * EXIF / IPTC / XMP read per image, keyed by image id. Populated in the
   * background as images are added so the editor can show the "Metadata"
   * badge only for photos that actually carry any. A `null` entry means the
   * read finished and found nothing.
   */
  metadata: Record<string, ImageMetadata | null>
  /** True while the metadata panel is open. */
  metadataOpen: boolean
  setMetadataOpen: (open: boolean) => void
  /**
   * Strip the selected image's metadata, replacing it in place with a
   * losslessly-rewritten copy. Resolves with what actually happened so the UI
   * can be honest about formats it can't rewrite.
   */
  scrubMetadata: () => Promise<ScrubResult | null>
  /** Rotate or flip the selected image, with its crop and boxes. */
  turnImage: (op: TurnOp) => Promise<void>
  /** True while `turnImage` is redrawing. */
  turning: boolean
  /** What a turned picture's metadata was, to put back when it is turned back. */
  turnedMetadata: Record<string, ImageMetadata | null>
  /** True while a scrub is running. */
  scrubbing: boolean
  /** Add one or more files; only successfully-decoded images are appended. */
  addFiles: (files: File[] | FileList) => Promise<void>
  selectImage: (id: string) => void
  /**
   * Rename an image (the name shown in the toolbar / grid, and the stem of the
   * exported file). Trailing/leading space and path separators are stripped;
   * an empty result is ignored.
   */
  renameImage: (id: string, name: string) => void
  removeImage: (id: string) => void
  /**
   * Take an image out so it can be put back: the phone's swipe, which offers
   * Undo. Nothing is freed until `forgetImage`, so its edits come back too.
   */
  takeImage: (id: string) => TakenImage | null
  /** Put an image from `takeImage` back where it was (open again if it was open). */
  restoreImage: (taken: TakenImage) => void
  /** The Undo has gone: free what `takeImage` kept. */
  forgetImage: (taken: TakenImage) => void
  clearAll: () => void
  setTarget: (partial: Partial<ResizeTarget>) => void
  /** Recompute target defaults (size + format) from the currently selected image. */
  resetTargetToSelected: () => void
  /** Set / replace the free-form crop (clamped to the image). null clears it. */
  setCrop: (rect: { x: number; y: number; width: number; height: number } | null) => void
  /** Drop a default centered crop (~60%) so touch users get an editable box. */
  addCenteredCrop: () => void
  /**
   * Trim the whitespace around the selected image and set the result as the
   * free-form crop. `max` gives the tightest box, `square` a centred 1:1, and
   * `ratio` keeps the source aspect. Async — it decodes the image to inspect
   * its pixels.
   *
   * Always scans the whole image and replaces any crop already set: the point
   * is to find the subject, so a crop drawn through it must not narrow the
   * search. When the result would be the crop the user already has, nothing is
   * changed and `autoCropNote` explains why.
   */
  autoCrop: (mode: AutoCropMode) => Promise<void>
  /** True while `autoCrop` is decoding + scanning the image. */
  autoCropping: boolean
  /**
   * Why the last `autoCrop` left the crop untouched (e.g. the image has no
   * blank border to trim), or null when it did trim. Shown in the panel so a
   * no-op never looks like a broken button. Cleared by any other crop change.
   */
  autoCropNote: string | null
  /** Forget the free-form crop — the whole image exports again. */
  clearCrop: () => void
  /**
   * Pick a social-media preset: set the output dimensions and initialise a
   * centered, max-size crop at that aspect ratio so the source isn't squished.
   */
  applySocialPreset: (width: number, height: number) => void
  /** Move the social-crop rectangle while keeping its size. */
  moveSocialCrop: (x: number, y: number) => void
  /** Forget the social crop — the source aspect controls again. */
  clearSocialCrop: () => void
  /**
   * One-click AI background removal (runs in-browser). Replaces the selected
   * image in place with a transparent-background PNG, switches the output to
   * PNG-with-transparency, and stashes the pre-removal image so it can be
   * restored. `onProgress` (0..1) tracks the first-use model download.
   */
  removeBackground: (onProgress?: BgProgress) => Promise<void>
  /** True while the segmentation model is downloading / running. */
  removingBg: boolean
  /** 0..1 progress of the current removal (model fetch + inference). */
  bgProgress: number
  /**
   * Snapshot of the selected image *before* its background was removed, kept so
   * "Restore background" can undo it. Null when the selected image hasn't had
   * its background removed (or the snapshot was cleared on select/remove).
   * Always the CLEAN version — never a face-blur bake — so it doubles as the
   * opaque source the blur is re-rendered from while a cut-out is shown.
   */
  bgOriginal: SourceImage | null
  /**
   * Cached cut-out for the selected image, kept after a "Restore background" so
   * that clicking "Remove background" again swaps it straight back in without
   * re-running the model. Held only while that image stays selected (revoked on
   * select-away / remove / clear). Mutually exclusive with `bgOriginal`: whichever
   * version isn't currently shown is the one cached. Clean (un-blurred), like
   * `bgOriginal` — the face blur is re-baked on top after the swap.
   */
  bgCutout: SourceImage | null
  /**
   * Put the pre-removal image back. The cut-out is kept in `bgCutout` (not
   * discarded) so re-removing is instant.
   */
  restoreBackground: () => void
  /**
   * Solid background fill (a CSS colour) composited behind the selected image on
   * preview + export — the "replace the transparent background with a colour"
   * control. Null = leave transparent. Only meaningful when the image has
   * transparency; reset whenever the selected image / its version changes.
   */
  bgFill: string | null
  setBgFill: (color: string | null) => void
  /**
   * Detected face boxes for the selected image (source-pixel space), each with
   * an `enabled` flag so individual faces can be kept un-redacted. Null until
   * the user runs face detection; an empty array means "detected, none found".
   */
  faceBoxes: FaceBox[] | null
  /** True while the on-device face detector is downloading / running. */
  detectingFaces: boolean
  /**
   * Snapshot of the selected image *before* faces were blurred, kept so
   * "Remove blur" can undo it in one tap. Non-null exactly when a redaction is
   * currently applied to the selected image. Cleared on select/remove.
   *
   * The blur sits *above* the background edit: this is the un-blurred image for
   * whichever background state is current — the full original, or the cut-out
   * once the background has been removed — and the blur is re-baked from it
   * whenever that state changes.
   */
  faceOriginal: SourceImage | null
  /** Redaction strength 0..100 (higher = heavier blur / bigger pixels). */
  faceBlurStrength: number
  /** Redaction style — a soft blur or a blocky pixelate. */
  faceBlurStyle: FaceBlurStyle
  setFaceBlurStrength: (n: number) => void
  setFaceBlurStyle: (style: FaceBlurStyle) => void
  /**
   * Detect faces in the selected image on-device (MediaPipe BlazeFace in a
   * worker), then bake a blur over every detected face. The pre-blur image is
   * stashed in `faceOriginal` for undo. The picture is never uploaded.
   */
  detectFaces: () => Promise<void>
  /** Toggle a single face's redaction on/off, then re-render the blur. */
  setFaceEnabled: (id: string, enabled: boolean) => void
  /**
   * Re-render the redaction from the clean original using the current boxes +
   * strength + style. Called by the detect flow and whenever a control changes.
   */
  applyFaceBlur: () => Promise<void>
  /** Put the un-blurred original back. Detected boxes are kept so re-blurring is instant. */
  clearFaceBlur: () => void
  /**
   * Solid redaction boxes drawn on the selected image (source pixels), the
   * Universal PDF tool's model: movable until the picture leaves the app, then
   * painted into the pixels of every exported file. See lib/redact.ts.
   */
  redactBoxes: RedactBox[]
  /** True while the preview is in "draw boxes" mode — drags draw, taps drop. */
  redacting: boolean
  setRedacting: (on: boolean) => void
  /** Colour the next box is drawn in. Picking one also recolours the selected box. */
  redactFill: string
  setRedactFill: (fill: string) => void
  /** The box the handles are on, or null. */
  selectedRedactId: string | null
  selectRedactBox: (id: string | null) => void
  /** Add a box (clamped to the image) and select it. Returns its id. */
  addRedactBox: (rect: { x: number; y: number; width: number; height: number }) => string | null
  /** Move / resize a box, clamped to the image. */
  updateRedactBox: (id: string, rect: { x: number; y: number; width: number; height: number }) => void
  removeRedactBox: (id: string) => void
  clearRedactBoxes: () => void
  /**
   * The boxes for ANY open image — the active list for the selected one, the
   * stashed edit for the rest. What the ZIP and the collage paint with, so each
   * picture gets its own boxes and nobody else's.
   */
  redactionsFor: (id: string) => RedactBox[]
  /**
   * Saved editing state for every image that ISN'T currently selected, so
   * switching images preserves each one's size/crop/fill/background edits.
   * Keyed by image id; the selected image's state lives in the active fields.
   */
  edits: Record<string, ImageEdit>
  /** "Back up this image" (backup file) dialog open state. */
  backupOpen: boolean
  setBackupOpen: (open: boolean) => void
  /** The collage dialog — several of the open images on one canvas. */
  collageOpen: boolean
  setCollageOpen: (open: boolean) => void
  /**
   * Set when the user enters via the homepage "Convert" action — the editor
   * opens with the Format & quality section expanded and highlighted. Cleared
   * once the user has seen / dismissed it.
   */
  convertMode: boolean
  setConvertMode: (on: boolean) => void
}

// Opens at M, not at the source size — see `openingLadder` (James, 2026-10-09).
function makeDefaultTarget(img: SourceImage): ResizeTarget {
  const format = chooseDefaultFormat(img.file)
  const [first] = openingLadder(img.width, img.height, format)
  return {
    width: first.width,
    height: first.height,
    aspectLocked: true,
    quality: first.quality,
    format,
    allowTransparency: true
  }
}

/** Clamp a crop rect to the image bounds, keeping at least 1px. */
function clampCrop(
  rect: { x: number; y: number; width: number; height: number },
  imgW: number,
  imgH: number
): SourceCrop {
  const width = Math.max(1, Math.min(imgW, Math.round(rect.width)))
  const height = Math.max(1, Math.min(imgH, Math.round(rect.height)))
  const x = Math.max(0, Math.min(imgW - width, Math.round(rect.x)))
  const y = Math.max(0, Math.min(imgH - height, Math.round(rect.y)))
  return { x, y, width, height }
}

/**
 * True when two crops are the same rectangle bar a pixel or two of rounding —
 * i.e. applying one over the other would change nothing on screen.
 */
function sameRect(a: SourceCrop, b: SourceCrop): boolean {
  return (
    Math.abs(a.x - b.x) <= 2 &&
    Math.abs(a.y - b.y) <= 2 &&
    Math.abs(a.width - b.width) <= 2 &&
    Math.abs(a.height - b.height) <= 2
  )
}

// Filenames like 'photo.heic' have no MIME type in some browsers, so we accept
// any file that *looks* like an image by name even when File.type is empty.
const NAME_IMAGE_RE = /\.(jpe?g|png|webp|gif|bmp|tiff?|avif|heic|heif|svg)$/i

function looksLikeImage(file: File) {
  return file.type.startsWith('image/') || NAME_IMAGE_RE.test(file.name)
}

/**
 * The decoders name the file in their errors, which is right for the console
 * but reads twice over in a notice that already has the name as its heading
 * ("Couldn't open IMG_9019.heic / Could not decode IMG_9019.heic"). Take the
 * name back out and tidy what is left.
 */
function reasonWithoutFilename(err: unknown, name: string) {
  // Only our own errors are in the person's language; a library's is not.
  const raw = err instanceof AppError ? err.message : ''
  const trimmed = raw
    .split(name)
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/^[\s—–:-]+|[\s—–:-]+$/g, '')
    .trim()
  return trimmed || getT()('errors.not_decoded')
}

export const useImageStore = create<ImageStore>((set, get) => ({
  images: [],
  selectedId: null,
  target: null,
  loading: false,
  loadErrors: [],
  dismissLoadErrors: () => set({ loadErrors: [] }),
  backupOpen: false,
  setBackupOpen: (backupOpen) => set({ backupOpen }),
  collageOpen: false,
  setCollageOpen: (collageOpen) => set({ collageOpen }),
  convertMode: false,
  setConvertMode: (convertMode) => set({ convertMode }),
  crop: null,
  socialCrop: null,
  autoCropping: false,
  autoCropNote: null,
  removingBg: false,
  bgProgress: 0,
  bgOriginal: null,
  bgCutout: null,
  bgFill: null,
  setBgFill: (bgFill) => set({ bgFill }),
  faceBoxes: null,
  detectingFaces: false,
  faceOriginal: null,
  faceBlurStrength: 60,
  faceBlurStyle: 'blur',
  setFaceBlurStrength: (faceBlurStrength) => set({ faceBlurStrength }),
  setFaceBlurStyle: (faceBlurStyle) => set({ faceBlurStyle }),
  redactBoxes: [],
  redacting: false,
  setRedacting: (redacting) => set(redacting ? { redacting } : { redacting, selectedRedactId: null }),
  redactFill: DEFAULT_REDACT_FILL,
  setRedactFill(fill) {
    const { selectedRedactId, redactBoxes } = get()
    set({
      redactFill: fill,
      redactBoxes: selectedRedactId
        ? redactBoxes.map((b) => (b.id === selectedRedactId ? { ...b, fill } : b))
        : redactBoxes
    })
  },
  selectedRedactId: null,
  selectRedactBox: (selectedRedactId) => set({ selectedRedactId }),
  addRedactBox(rect) {
    const { images, selectedId, redactBoxes, redactFill } = get()
    const img = images.find((i) => i.id === selectedId)
    if (!img) return null
    const whole = { x: 0, y: 0, width: img.width, height: img.height }
    const box: RedactBox = { id: makeId(), fill: redactFill, ...clampBox(rect, whole) }
    if (box.width < MIN_REDACT || box.height < MIN_REDACT) return null
    set({ redactBoxes: [...redactBoxes, box], selectedRedactId: box.id })
    return box.id
  },
  updateRedactBox(id, rect) {
    const { images, selectedId, redactBoxes } = get()
    const img = images.find((i) => i.id === selectedId)
    if (!img) return
    const whole = { x: 0, y: 0, width: img.width, height: img.height }
    const r = clampBox(rect, whole)
    set({ redactBoxes: redactBoxes.map((b) => (b.id === id ? { ...b, ...r } : b)) })
  },
  removeRedactBox(id) {
    const { redactBoxes, selectedRedactId } = get()
    set({
      redactBoxes: redactBoxes.filter((b) => b.id !== id),
      selectedRedactId: selectedRedactId === id ? null : selectedRedactId
    })
  },
  clearRedactBoxes: () => set({ redactBoxes: [], selectedRedactId: null }),
  redactionsFor(id) {
    const { selectedId, redactBoxes, edits } = get()
    return id === selectedId ? redactBoxes : edits[id]?.redactBoxes ?? []
  },
  edits: {},
  metadata: {},
  metadataOpen: false,
  scrubbing: false,
  turning: false,
  turnedMetadata: {},
  setMetadataOpen: (metadataOpen) => set({ metadataOpen }),

  async scrubMetadata() {
    const cur = get()
    const img = cur.images.find((i) => i.id === cur.selectedId)
    if (!img || cur.scrubbing) return null

    set({ scrubbing: true })
    try {
      const result = await scrubImageMetadata(img.file)
      if (result.mode === 'unsupported') return result

      // Same pixels, new container — swap the file (and its object URL, so
      // anything reading from it downstream sees the cleaned bytes) and mark
      // the cached read as empty.
      const objectUrl = URL.createObjectURL(result.file)
      URL.revokeObjectURL(img.objectUrl)
      set((s) => ({
        images: s.images.map((i) =>
          i.id === img.id
            ? { ...i, file: result.file, bytes: result.file.size, objectUrl, turn: undefined }
            : i
        ),
        metadata: { ...s.metadata, [img.id]: null }
      }))
      return result
    } finally {
      set({ scrubbing: false })
    }
  },

  async turnImage(op) {
    const cur = get()
    const img = cur.images.find((i) => i.id === cur.selectedId)
    if (!img || cur.turning || cur.removingBg || cur.detectingFaces) return
    set({ turning: true })
    faceBakeGeneration++
    const made = new Map<string, SourceImage>()
    try {
      // The picture on screen and every undo copy held for it turn together.
      for (const s of [img, cur.bgOriginal, cur.bgCutout, cur.faceOriginal]) {
        if (!s || made.has(s.objectUrl)) continue
        const base = s.turn?.base ?? s.file
        const turn = addTurn(s.turn ?? NO_TURN, op)
        const converted = s.turn ? s.turn.converted : s.converted
        const { file, width, height } = await renderTurned(base, turn)
        const back = isUnturned(turn)
        made.set(s.objectUrl, {
          ...s,
          file,
          width,
          height,
          objectUrl: URL.createObjectURL(file),
          converted: back ? converted : true,
          turn: back ? undefined : { base, ...turn, converted }
        })
      }
      // The picture may have changed while this drew.
      const now = get()
      if (now.selectedId !== img.id || !now.images.includes(img)) {
        for (const s of made.values()) URL.revokeObjectURL(s.objectUrl)
        return
      }
      const next = made.get(img.objectUrl)!
      const swap = <T extends SourceImage | null>(s: T): T => (s ? ((made.get(s.objectUrl) as T) ?? s) : s)
      // The size the turn should give. A very big picture can come out smaller.
      const k = next.width / (swapsSides(op) ? img.height : img.width)
      const move = <R extends { x: number; y: number; width: number; height: number }>(r: R) =>
        scaleRect(turnRect(r, op, img.width, img.height), k)
      let { target } = now
      if (target && swapsSides(op) && !now.socialCrop) {
        target = { ...target, width: target.height, height: target.width }
      }
      const socialCrop = now.socialCrop && target
        ? computeCenteredCoverCrop(next.width, next.height, target.width, target.height)
        : null
      // Metadata went with the redraw; it comes back with the original file.
      const metadata = { ...now.metadata }
      const turnedMetadata = { ...now.turnedMetadata }
      if (next.turn) {
        if (!img.turn && metadata[img.id] !== undefined) turnedMetadata[img.id] = metadata[img.id]!
        metadata[img.id] = null
      } else if (turnedMetadata[img.id] !== undefined) {
        metadata[img.id] = turnedMetadata[img.id]!
        delete turnedMetadata[img.id]
      }
      set({
        images: now.images.map((i) => (i.id === img.id ? next : i)),
        bgOriginal: swap(now.bgOriginal),
        bgCutout: swap(now.bgCutout),
        faceOriginal: swap(now.faceOriginal),
        faceBoxes: now.faceBoxes?.map(move) ?? null,
        redactBoxes: now.redactBoxes.map(move),
        crop: now.crop ? move(now.crop) : null,
        socialCrop,
        target,
        autoCropNote: null,
        metadata,
        turnedMetadata
      })
      for (const url of made.keys()) URL.revokeObjectURL(url)
    } catch (err) {
      for (const s of made.values()) URL.revokeObjectURL(s.objectUrl)
      throw err
    } finally {
      set({ turning: false })
    }
  },

  async addFiles(input) {
    const all = Array.from(input)
    const files = all.filter(looksLikeImage)
    // Something was handed over and none of it was an image — say so rather
    // than returning into silence.
    if (files.length === 0) {
      if (all.length > 0) {
        set({
          loadErrors: all.map((f) => ({ name: f.name, reason: getT()('errors.not_image') }))
        })
      }
      return
    }
    set({ loading: true, loadErrors: [] })
    try {
      const decoded: SourceImage[] = []
      const failed: { name: string; reason: string }[] = []
      // The file as the user dropped it, kept alongside the decoded image so the
      // metadata read sees the ORIGINAL — a HEIC loses its EXIF in the JPEG
      // conversion below, and reading the converted copy would wrongly report
      // a geotagged photo as clean.
      const originals: { id: string; file: File }[] = []
      for (const file of files) {
        try {
          // loadImage transparently converts HEIC → JPEG and returns the usable file.
          const { objectUrl, width, height, file: usableFile } = await loadImage(file)
          const id = makeId()
          decoded.push({
            id,
            name: usableFile.name,
            file: usableFile,
            width,
            height,
            objectUrl,
            bytes: usableFile.size,
            converted: usableFile !== file
          })
          originals.push({ id, file })
        } catch (err) {
          console.warn('Skipping unreadable image', file.name, err)
          failed.push({ name: file.name, reason: reasonWithoutFilename(err, file.name) })
        }
      }
      set({ loadErrors: failed })
      if (decoded.length === 0) return
      const existing = get().images
      const next = [...existing, ...decoded]
      const selectedId = get().selectedId ?? decoded[0]!.id
      const selected = next.find((i) => i.id === selectedId)!
      set({
        images: next,
        selectedId,
        target: get().target ?? makeDefaultTarget(selected)
      })

      // Read metadata in the background — it pulls in `exifr` on first use and
      // must never hold up showing the image.
      for (const { id, file } of originals) {
        readImageMetadata(file)
          .then((meta) => {
            // The image may have been removed while the read was in flight.
            if (!get().images.some((i) => i.id === id)) return
            set((s) => ({ metadata: { ...s.metadata, [id]: meta.hasAny ? meta : null } }))
          })
          .catch((err) => {
            console.warn('Could not read metadata for', file.name, err)
            set((s) => ({ metadata: { ...s.metadata, [id]: null } }))
          })
      }
    } finally {
      set({ loading: false })
    }
  },

  selectImage(id) {
    const cur = get()
    const img = cur.images.find((i) => i.id === id)
    if (!img || cur.selectedId === id) return
    const edits = { ...cur.edits }
    // Stash the outgoing image's working state so it's restored when re-selected.
    if (cur.selectedId && cur.target) {
      edits[cur.selectedId] = {
        target: cur.target,
        crop: cur.crop,
        socialCrop: cur.socialCrop,
        bgFill: cur.bgFill,
        bgOriginal: cur.bgOriginal,
        bgCutout: cur.bgCutout,
        faceOriginal: cur.faceOriginal,
        faceBoxes: cur.faceBoxes,
        redactBoxes: cur.redactBoxes
      }
    }
    // Load the incoming image's saved state (or fresh defaults) and remove it
    // from the map — it's the active image now.
    const saved = edits[id]
    delete edits[id]
    set({
      edits,
      selectedId: id,
      target: saved?.target ?? makeDefaultTarget(img),
      crop: saved?.crop ?? null,
      socialCrop: saved?.socialCrop ?? null,
      autoCropNote: null,
      bgFill: saved?.bgFill ?? null,
      bgOriginal: saved?.bgOriginal ?? null,
      bgCutout: saved?.bgCutout ?? null,
      faceOriginal: saved?.faceOriginal ?? null,
      faceBoxes: saved?.faceBoxes ?? null,
      redactBoxes: saved?.redactBoxes ?? [],
      selectedRedactId: null
    })
  },

  renameImage(id, name) {
    const cur = get()
    const img = cur.images.find((i) => i.id === id)
    const cleaned = sanitiseFilename(name)
    if (!img || !cleaned || cleaned === img.name) return

    // Undo snapshots (the pre-cut-out original, the un-blurred base) carry
    // derived names like "photo-nobg.png" and share the image's id. Rename
    // those too, or restoring one silently reverts the user's rename.
    const oldStem = stemOf(img.name)
    const newStem = stemOf(cleaned)
    const rename = <T extends SourceImage | null | undefined>(s: T): T =>
      s && s.id === id ? ({ ...s, name: reStem(s.name, oldStem, newStem) } as T) : s
    const edit = cur.edits[id]

    set({
      images: cur.images.map((i) => (i.id === id ? { ...i, name: cleaned } : i)),
      bgOriginal: rename(cur.bgOriginal),
      bgCutout: rename(cur.bgCutout),
      faceOriginal: rename(cur.faceOriginal),
      edits: edit
        ? {
            ...cur.edits,
            [id]: {
              ...edit,
              bgOriginal: rename(edit.bgOriginal),
              bgCutout: rename(edit.bgCutout),
              faceOriginal: rename(edit.faceOriginal)
            }
          }
        : cur.edits
    })
  },

  removeImage(id) {
    // Out, and freed at once: its preview, and its background and blur
    // snapshots (the active ones if it was the open image, else its stash).
    const taken = get().takeImage(id)
    if (taken) get().forgetImage(taken)
  },

  takeImage(id) {
    const cur = get()
    const index = cur.images.findIndex((i) => i.id === id)
    if (index < 0) return null
    const wasSelected = cur.selectedId === id
    const taken: TakenImage = {
      image: cur.images[index]!,
      index,
      // The open image's working state lives in the active fields, not the
      // stash: gather it the way selectImage does on the way out.
      edit:
        wasSelected && cur.target
          ? {
              target: cur.target,
              crop: cur.crop,
              socialCrop: cur.socialCrop,
              bgFill: cur.bgFill,
              bgOriginal: cur.bgOriginal,
              bgCutout: cur.bgCutout,
              faceOriginal: cur.faceOriginal,
              faceBoxes: cur.faceBoxes,
              redactBoxes: cur.redactBoxes
            }
          : cur.edits[id],
      metadata: cur.metadata[id],
      wasSelected
    }
    const edits = { ...cur.edits }
    delete edits[id]
    const metadata = { ...cur.metadata }
    delete metadata[id]

    const remaining = cur.images.filter((i) => i.id !== id)
    if (remaining.length === 0) {
      set({ images: [], selectedId: null, target: null, crop: null, socialCrop: null, autoCropNote: null, bgFill: null, bgOriginal: null, bgCutout: null, faceOriginal: null, faceBoxes: null, redactBoxes: [], redacting: false, selectedRedactId: null, edits: {}, metadata: {}, metadataOpen: false, collageOpen: false })
      return taken
    }
    if (cur.selectedId === id) {
      const next = remaining[0]!
      const saved = edits[next.id]
      delete edits[next.id]
      set({
        images: remaining,
        edits,
        metadata,
        selectedId: next.id,
        target: saved?.target ?? makeDefaultTarget(next),
        crop: saved?.crop ?? null,
        socialCrop: saved?.socialCrop ?? null,
        autoCropNote: null,
        bgFill: saved?.bgFill ?? null,
        bgOriginal: saved?.bgOriginal ?? null,
        bgCutout: saved?.bgCutout ?? null,
        faceOriginal: saved?.faceOriginal ?? null,
        faceBoxes: saved?.faceBoxes ?? null,
        redactBoxes: saved?.redactBoxes ?? [],
        selectedRedactId: null
      })
    } else {
      set({ images: remaining, edits, metadata })
    }
    return taken
  },

  restoreImage(taken) {
    const cur = get()
    const { image, index, edit, metadata, wasSelected } = taken
    if (cur.images.some((i) => i.id === image.id)) return
    const images = [...cur.images]
    images.splice(Math.min(index, images.length), 0, image)
    set({
      images,
      edits: edit ? { ...cur.edits, [image.id]: edit } : cur.edits,
      metadata: metadata !== undefined ? { ...cur.metadata, [image.id]: metadata } : cur.metadata
    })
    // Open again if it was open, or if nothing is (it was the last one).
    if (wasSelected || !cur.selectedId) get().selectImage(image.id)
  },

  forgetImage(taken) {
    if (get().images.some((i) => i.id === taken.image.id)) return
    URL.revokeObjectURL(taken.image.objectUrl)
    revokeEditUrls(taken.edit)
  },

  clearAll() {
    const cur = get()
    for (const img of cur.images) URL.revokeObjectURL(img.objectUrl)
    if (cur.bgOriginal) URL.revokeObjectURL(cur.bgOriginal.objectUrl)
    if (cur.bgCutout) URL.revokeObjectURL(cur.bgCutout.objectUrl)
    if (cur.faceOriginal) URL.revokeObjectURL(cur.faceOriginal.objectUrl)
    for (const e of Object.values(cur.edits)) revokeEditUrls(e)
    set({ images: [], selectedId: null, target: null, crop: null, socialCrop: null, autoCropNote: null, convertMode: false, bgOriginal: null, bgCutout: null, bgFill: null, faceOriginal: null, faceBoxes: null, redactBoxes: [], redacting: false, selectedRedactId: null, edits: {}, metadata: {}, turnedMetadata: {}, metadataOpen: false, collageOpen: false })
  },

  setTarget(partial) {
    const current = get().target
    if (!current) return
    // Editing dimensions manually drops any social-preset crop — the user is
    // back in "literal width × height" mode. A free-form crop is kept: the user
    // is just changing the export resolution of the region they chose.
    const sizeChanged = partial.width !== undefined || partial.height !== undefined
    const next: Partial<ImageStore> = { target: { ...current, ...partial } }
    if (sizeChanged) next.socialCrop = null
    set(next as ImageStore)
  },

  resetTargetToSelected() {
    const { images, selectedId } = get()
    const img = images.find((i) => i.id === selectedId)
    if (!img) return
    set({ target: makeDefaultTarget(img), crop: null, socialCrop: null })
  },

  setCrop(rect) {
    const { images, selectedId, target } = get()
    const img = images.find((i) => i.id === selectedId)
    if (!img) return
    if (!rect) {
      // Removing the crop reverts the export target to the image's original
      // size (format/quality/lock are kept — only the dimensions revert).
      set({ crop: null, autoCropNote: null, target: target ? { ...target, width: img.width, height: img.height } : target })
      return
    }
    const c = clampCrop(rect, img.width, img.height)
    // Keep the output target matched to the crop's native size so a crop never
    // squishes on export. Picking an S/M/L preset afterwards rescales from here;
    // moving the crop (same size) leaves the target untouched.
    const next: Partial<ImageStore> = { crop: c, socialCrop: null, autoCropNote: null }
    if (target && (target.width !== c.width || target.height !== c.height)) {
      next.target = { ...target, width: c.width, height: c.height }
    }
    set(next as ImageStore)
  },

  addCenteredCrop() {
    const { images, selectedId, crop, target } = get()
    const img = images.find((i) => i.id === selectedId)
    if (!img || crop) return
    const width = Math.round(img.width * 0.6)
    const height = Math.round(img.height * 0.6)
    const c = clampCrop({ x: (img.width - width) / 2, y: (img.height - height) / 2, width, height }, img.width, img.height)
    set({
      crop: c,
      socialCrop: null,
      autoCropNote: null,
      target: target ? { ...target, width: c.width, height: c.height } : target
    })
  },

  async autoCrop(mode) {
    const { images, selectedId, target, autoCropping, crop } = get()
    if (autoCropping) return
    const img = images.find((i) => i.id === selectedId)
    if (!img) return
    set({ autoCropping: true, autoCropNote: null })
    try {
      const { image, objectUrl } = await loadImage(img.file)
      try {
        // Always scan the whole image, replacing any crop that's already there.
        // Autocrop's job is to find the subject, and scanning inside the current
        // crop would let a crop drawn through the subject hide part of it — the
        // button would hand back the same rectangle and look broken.
        const full: SourceCrop = { x: 0, y: 0, width: img.width, height: img.height }
        const bounds = computeContentBounds(image, 24)

        // Nothing stands out from the background — a flat colour. Leave the
        // user's crop alone rather than replacing it with an arbitrary rectangle.
        if (!bounds) {
          set({ autoCropNote: getT()('crop.auto_nothing') })
          return
        }

        const c = clampCrop(contentCropForMode(bounds, mode, full), img.width, img.height)
        // The answer is the crop the user already has (or the whole image, when
        // they have none): there was no border to trim in this mode. Say so
        // rather than re-setting the same rectangle.
        if (sameRect(c, crop ?? full)) {
          set({ autoCropNote: getT()('crop.auto_nothing') })
          return
        }
        set({
          crop: c,
          socialCrop: null,
          target: target ? { ...target, width: c.width, height: c.height } : target
        })
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    } catch (err) {
      console.error('Autocrop failed', err)
      set({ autoCropNote: getT()('crop.auto_failed') })
    } finally {
      set({ autoCropping: false })
    }
  },

  clearCrop() {
    // Match setCrop(null): reverting the crop restores the original export size.
    const { images, selectedId, target } = get()
    const img = images.find((i) => i.id === selectedId)
    set({ crop: null, autoCropNote: null, target: img && target ? { ...target, width: img.width, height: img.height } : target })
  },

  applySocialPreset(width, height) {
    const { images, selectedId, target } = get()
    const img = images.find((i) => i.id === selectedId)
    if (!img || !target) return
    const crop = computeCenteredCoverCrop(img.width, img.height, width, height)
    set({
      target: { ...target, width, height, aspectLocked: false },
      crop: null,
      autoCropNote: null,
      socialCrop: crop
    })
  },

  moveSocialCrop(x, y) {
    const { socialCrop, images, selectedId } = get()
    const img = images.find((i) => i.id === selectedId)
    if (!socialCrop || !img) return
    const maxX = Math.max(0, img.width - socialCrop.width)
    const maxY = Math.max(0, img.height - socialCrop.height)
    set({
      socialCrop: {
        ...socialCrop,
        x: Math.max(0, Math.min(maxX, Math.round(x))),
        y: Math.max(0, Math.min(maxY, Math.round(y)))
      }
    })
  },

  clearSocialCrop() {
    set({ socialCrop: null })
  },

  async removeBackground(onProgress) {
    const { images, selectedId, removingBg, bgOriginal, bgCutout, faceOriginal } = get()
    if (removingBg) return
    const img = images.find((i) => i.id === selectedId)
    if (!img) return

    // Always segment the CLEAN image. A baked face blur destroys the detail the
    // model needs, and it answers by keeping the whole blurred block as
    // foreground — the opaque rectangle bug. The blur is re-baked on top of the
    // finished cut-out afterwards (see `applyFaceBlur`), so the layer order the
    // user sees is: photo → cut-out → blur, with the blur erased wherever the
    // background was.
    const blurred = !!faceOriginal && faceOriginal.id === img.id
    const clean = blurred ? faceOriginal! : img

    // Cache hit: the cut-out for this image is already computed (the user
    // restored it earlier). Swap it straight back in — no reprocessing.
    if (bgCutout && bgCutout.id === img.id) {
      // Re-bake the blur onto the cut-out first, so the swap never shows an
      // un-redacted frame.
      const shown = blurred ? await rebakeBlur(get(), bgCutout, clean) : bgCutout
      const cur = get()
      if (cur.bgCutout !== bgCutout || !cur.images.some((i) => i.id === img.id)) {
        revokeDropped([shown], [bgCutout])
        return
      }
      const t = cur.target
      // The blurred bake we're replacing is gone; `clean` lives on as bgOriginal.
      revokeDropped([img], [clean, bgCutout, shown])
      set({
        images: cur.images.map((i) => (i.id === img.id ? shown : i)),
        bgOriginal: clean, // the un-blurred original — enables Restore again
        bgCutout: null,
        // The crop is kept: the cached cut-out has the source's pixel size, so
        // the rectangle (and the target sized to it) still line up.
        target: t ? { ...t, format: 'image/png', allowTransparency: true } : t,
        bgFill: null,
        // The cut-out is the un-blurred base for this background state — it's
        // what "Remove blur" restores, and what the blur is re-baked over.
        faceOriginal: shown === bgCutout ? null : bgCutout
      })
      onProgress?.(1)
      return
    }

    set({ removingBg: true, bgProgress: 0 })
    try {
      const { blob, width, height } = await removeImageBackground(clean.file, (f) => {
        set({ bgProgress: f })
        onProgress?.(f)
      })

      // A different image may have been selected mid-run — only apply the result
      // to the image it was requested for.
      const current = get()
      if (!current.images.some((i) => i.id === img.id)) return

      const name = deriveNobgName(clean.name)
      const file = new File([blob], name, { type: 'image/png' })
      const objectUrl = URL.createObjectURL(file)
      const cutout: SourceImage = { id: img.id, name, file, width, height, objectUrl, bytes: file.size }
      // The model preserves the source size, so a crop drawn on the photo still
      // fits the cut-out and is kept. Only if it ever came back a different size
      // would the crop (and the target sized to it) stop lining up.
      const sameSize = width === clean.width && height === clean.height

      // Re-bake the blur over the finished cut-out (stencilled by it) before
      // swapping anything in, so the cut-out is never shown un-redacted. The
      // boxes are still valid: the cut-out has the source's pixel dimensions.
      const shown = blurred && current.selectedId === img.id
        ? await rebakeBlur(current, cutout, clean)
        : cutout
      // `shown === cutout` means no redaction was baked, so the cut-out itself
      // is what's displayed and there's nothing for "Remove blur" to restore.
      const cleanCutout = shown === cutout ? null : cutout

      const after = get()
      if (!after.images.some((i) => i.id === img.id)) {
        revokeDropped([cutout, shown], [])
        return
      }
      const nextImages = after.images.map((i) => (i.id === img.id ? shown : i))

      if (after.selectedId === img.id) {
        // Free the blurred bake we're replacing plus any stale snapshots for
        // this image — but never `clean`, which becomes the restore point.
        revokeDropped(
          [img, bgOriginal?.id === img.id ? bgOriginal : null, after.bgCutout?.id === img.id ? after.bgCutout : null],
          [clean, cutout, shown]
        )
        set({
          images: nextImages,
          bgOriginal: clean,
          bgCutout: null,
          // The cut-out has transparency, so force PNG output so it isn't
          // flattened onto white on export.
          target: after.target
            ? {
                ...after.target,
                ...(sameSize ? {} : { width, height }),
                format: 'image/png',
                allowTransparency: true
              }
            : after.target,
          ...(sameSize
            ? {}
            : {
                crop: null,
                autoCropNote: null,
                socialCrop: null,
                // Boxes are never dropped — a redaction that silently vanished
                // would export what the user covered. Rescale them instead.
                redactBoxes: scaleRedactions(after.redactBoxes, clean.width, clean.height, width, height)
              }),
          bgFill: null,
          // The cut-out is now the un-blurred base that "Remove blur" restores.
          faceOriginal: cleanCutout
        })
      } else {
        // The user switched away during the run — persist the result into the
        // image's saved edit rather than clobbering the now-different active
        // image. The boxes come along, so an un-baked blur is one tap away.
        const edits = { ...after.edits }
        const prev = edits[img.id]
        revokeDropped(
          [img, prev?.bgOriginal, prev?.bgCutout, prev?.faceOriginal],
          [clean, cutout, shown]
        )
        const base = prev?.target ?? makeDefaultTarget(img)
        edits[img.id] = {
          target: { ...base, ...(sameSize ? {} : { width, height }), format: 'image/png', allowTransparency: true },
          crop: sameSize ? prev?.crop ?? null : null,
          socialCrop: sameSize ? prev?.socialCrop ?? null : null,
          bgFill: null,
          bgOriginal: clean,
          bgCutout: null,
          faceOriginal: cleanCutout,
          faceBoxes: prev?.faceBoxes ?? null,
          redactBoxes: sameSize
            ? prev?.redactBoxes ?? []
            : scaleRedactions(prev?.redactBoxes ?? [], clean.width, clean.height, width, height)
        }
        set({ images: nextImages, edits })
      }
    } catch (err) {
      console.error('Background removal failed', err)
      throw err
    } finally {
      set({ removingBg: false, bgProgress: 0 })
    }
  },

  async restoreBackground() {
    const state = get()
    const { images, selectedId, bgOriginal, bgCutout, faceOriginal, target } = state
    if (!bgOriginal) return
    const isSelected = selectedId === bgOriginal.id
    const displayed = images.find((i) => i.id === bgOriginal.id) ?? null
    const blurred = isSelected && !!faceOriginal && faceOriginal.id === bgOriginal.id
    // Cache the CLEAN cut-out so re-removing is instant. With a blur applied the
    // shown image is a blurred bake of the cut-out, and the clean cut-out is the
    // one stashed in `faceOriginal`.
    const cutout = blurred ? faceOriginal! : displayed

    // Put the blur back on the full-background image before swapping it in —
    // undoing the cut-out shouldn't un-redact the faces, even for a frame. The
    // original is opaque, so it needs no stencil.
    const shown = blurred ? await rebakeBlur(state, bgOriginal, null) : bgOriginal
    // A second click (or another edit) may have landed while that rendered.
    if (get().bgOriginal !== bgOriginal) {
      revokeDropped([shown], [bgOriginal])
      return
    }

    // Drop the blurred bake we're replacing, plus any older cached cut-out
    // (shouldn't normally exist) — but never the cut-out we're caching.
    revokeDropped(
      [blurred ? displayed : null, bgCutout?.id === bgOriginal.id ? bgCutout : null],
      [cutout, bgOriginal, shown]
    )
    set({
      images: get().images.map((i) => (i.id === bgOriginal.id ? shown : i)),
      bgOriginal: null,
      bgCutout: cutout,
      // Only the format reverts (the cut-out forced PNG). The size and crop are
      // kept: the original has the cut-out's pixel size, so they still line up.
      target: isSelected && target ? { ...target, format: chooseDefaultFormat(bgOriginal.file), allowTransparency: true } : target,
      // The restored original is the un-blurred base again, and the boxes are
      // kept so the strength/style controls keep driving the re-bake.
      ...(isSelected ? { bgFill: null, faceOriginal: shown === bgOriginal ? null : bgOriginal } : {})
    })
  },

  async detectFaces() {
    const { images, selectedId, detectingFaces, faceOriginal, bgOriginal } = get()
    if (detectingFaces) return
    const img = images.find((i) => i.id === selectedId)
    if (!img) return
    // Always detect on the CLEAN image (the pre-blur original when a redaction is
    // already applied, otherwise the selected image itself) — and, when the
    // background has been removed, on the opaque pre-removal original rather
    // than the cut-out, which the detector reads as a face against black. Both
    // share the same pixel dimensions, so the boxes are valid either way.
    const base = faceOriginal && faceOriginal.id === img.id ? faceOriginal : img
    const clean = bgOriginal && bgOriginal.id === img.id ? bgOriginal : base
    set({ detectingFaces: true })
    try {
      const raw = await runFaceDetection(clean.file)
      // The user may have switched away mid-detection — only apply to the image
      // it was requested for.
      const cur = get()
      if (cur.selectedId !== img.id) return
      const boxes: FaceBox[] = raw.map((b, i) => ({ id: `face-${i}`, ...b, enabled: true }))
      set({ faceBoxes: boxes })
      if (boxes.length > 0) await get().applyFaceBlur()
    } catch (err) {
      console.error('Face detection failed', err)
      throw err
    } finally {
      set({ detectingFaces: false })
    }
  },

  setFaceEnabled(id, enabled) {
    const { faceBoxes } = get()
    if (!faceBoxes) return
    set({ faceBoxes: faceBoxes.map((f) => (f.id === id ? { ...f, enabled } : f)) })
  },

  async applyFaceBlur() {
    const { images, selectedId, faceBoxes, faceOriginal, bgOriginal, faceBlurStrength, faceBlurStyle } = get()
    if (!faceBoxes || faceBoxes.length === 0) return
    const img = images.find((i) => i.id === selectedId)
    if (!img) return
    // Bake from the clean base: the stashed original if a redaction is already
    // shown, otherwise the selected image (which then BECOMES the stashed original).
    const clean = faceOriginal && faceOriginal.id === img.id ? faceOriginal : img
    const firstApply = clean === img

    // With the background removed, the clean base is a transparent cut-out —
    // resampling it would smear its alpha and fray the silhouette, and a face at
    // the edge of the subject would blur into the transparency. So render the
    // blur from the opaque pre-removal original and stencil it with the cut-out:
    // the blurred layer then ends exactly where the background was removed.
    const opaqueSource = bgOriginal && bgOriginal.id === img.id ? bgOriginal : null

    const generation = ++faceBakeGeneration
    const redacted = await bakeFaceBlur(clean, opaqueSource, faceBoxes, faceBlurStrength, faceBlurStyle)

    const cur = get()
    if (
      generation !== faceBakeGeneration ||
      cur.selectedId !== img.id ||
      !cur.images.some((i) => i.id === img.id)
    ) {
      URL.revokeObjectURL(redacted.objectUrl)
      return
    }

    // Revoke whatever redaction is on screen NOW (not the one captured at the
    // start, which a faster bake may already have replaced) — but never the
    // clean original, which is held for undo.
    const shown = cur.images.find((i) => i.id === img.id)
    const original = firstApply ? clean : cur.faceOriginal ?? clean
    if (shown && shown.objectUrl !== original.objectUrl) URL.revokeObjectURL(shown.objectUrl)

    set({
      images: cur.images.map((i) => (i.id === img.id ? redacted : i)),
      faceOriginal: firstApply ? clean : cur.faceOriginal
    })
  },

  clearFaceBlur() {
    faceBakeGeneration++
    const { images, faceOriginal } = get()
    if (!faceOriginal) return
    // Revoke the shown redaction, then restore the clean original in place. The
    // detected boxes are kept so re-blurring is a single click.
    const shown = images.find((i) => i.id === faceOriginal.id)
    if (shown && shown.objectUrl !== faceOriginal.objectUrl) URL.revokeObjectURL(shown.objectUrl)
    set({
      images: images.map((i) => (i.id === faceOriginal.id ? faceOriginal : i)),
      faceOriginal: null
    })
  }
}))
