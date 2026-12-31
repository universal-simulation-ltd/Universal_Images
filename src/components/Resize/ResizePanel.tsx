import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BottomSheet, Chip, ChipToggle, SendToApp, buttonClass, phoneAlert, ValueChip } from '@unisim/sdk'
import { useImageStore } from '../../stores/imageStore'
import {
  computePresets,
  formatBytes,
  formatFilename,
  loadImage,
  processAndEncode,
  computeCenteredCoverCrop,
  supportsAvifEncode,
  supportsWebpEncode,
  imageHasAlpha,
  openingLadder
} from '../../lib/imageResize'
import { downloadBlob } from '../../lib/download'
import { encodeBatch } from '../../lib/batchExport'
import { encodeUnder, type Fitted } from '../../lib/fitSize'
import type { TurnOp } from '../../lib/orient'
import { groupedPresets } from '../../lib/socialPresets'
import { PHONE } from '../../native/shell'
import { DownloadIcon, Key, web } from '../Key'
import BatchSkippedNotice from './BatchSkippedNotice'
import { useT, type MessageKey, type Translator } from '../../i18n'
import { errorText } from '../../lib/appError'

// The panel's full-width action rows are the suite's key buttons (SDK 0.216,
// BRANDING.md → Buttons): a secondary with its emoji in the key, or a soft one
// for the "undo" state (Remove crop, Restore background, Remove blur). The
// phone app keeps its own rows (PHONE_ROW…), as before SDK 0.216: see Key.tsx.
const ACTION_ROW = `${buttonClass()} w-full justify-start`
const ACTION_ROW_ON = `${buttonClass('soft')} w-full justify-start`
const PHONE_ROW = 'w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:border-orange-400 hover:bg-orange-50/40 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200 dark:hover:border-orange-500 dark:hover:bg-orange-500/10 transition-colors'
const PHONE_ROW_WAIT = 'w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:border-orange-400 hover:bg-orange-50/40 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200 dark:hover:border-orange-500 dark:hover:bg-orange-500/10 disabled:opacity-60 disabled:cursor-wait transition-colors'
const PHONE_ROW_ON = 'w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-orange-300 bg-orange-50 text-sm text-orange-700 dark:border-orange-500/40 dark:bg-orange-500/10 dark:text-orange-300 dark:hover:bg-orange-500/20 hover:bg-orange-100 transition-colors'
import CropOverlay from './CropOverlay'
import SocialCropOverlay from './SocialCropOverlay'
import { RedactBoxesView, RedactEditor, viewFor } from './RedactLayer'
import { REDACT_SWATCHES, redactSignature } from '../../lib/redact'
import type { OutputFormat, PresetSize, RedactBox, ResizeTarget, SourceCrop, SourceImage } from '../../types/image'

// What upload forms commonly ask for, in KB. 1 KB is 1,000 bytes here, so a
// file made to fit is under the limit however the form counts.
const LIMITS_KB = [100, 200, 500, 1000, 2000, 5000]

// Each button's picture: an arrow round a corner, or two halves about a line.
const TURNS: { op: TurnOp; label: MessageKey; path: string }[] = [
  { op: 'left', label: 'turn.left', path: 'M4 9a8 8 0 1 1 1.5 8M4 4v5h5' },
  { op: 'right', label: 'turn.right', path: 'M20 9a8 8 0 1 0-1.5 8M20 4v5h-5' },
  { op: 'flipH', label: 'turn.flip_h', path: 'M12 3v18M8 8 3 17h5zM16 8l5 9h-5z' },
  { op: 'flipV', label: 'turn.flip_v', path: 'M3 12h18M8 8l9-5v5zM8 16l9 5v-5z' }
]

/** The picture at these settings, kept under the file size limit if there is one. */
async function encodeOutput(
  image: HTMLImageElement,
  cut: SourceCrop | null,
  target: ResizeTarget,
  width: number,
  height: number,
  bgFill: string | null,
  redactions: RedactBox[]
): Promise<Fitted> {
  const encode = (w: number, h: number, quality: number) =>
    processAndEncode(image, cut, w, h, target.format, quality, target.allowTransparency, bgFill, redactions)
  if (!target.maxBytes) return { blob: await encode(width, height, target.quality), width, height, fits: true }
  return encodeUnder({ encode, width, height, quality: target.quality, lossy: target.format !== 'image/png', maxBytes: target.maxBytes })
}

const FORMAT_LABEL: Record<OutputFormat, string> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/avif': 'AVIF'
}

// Preset background-fill swatches. `value: null` = keep transparent. The custom
// "+" swatch (a native colour picker) covers everything else.
const BG_SWATCHES: { value: string | null; label: MessageKey; swatchClass: string }[] = [
  { value: null, label: 'common.transparent', swatchClass: 'checker-bg' },
  { value: '#000000', label: 'common.black', swatchClass: 'bg-black' },
  { value: '#ffffff', label: 'common.white', swatchClass: 'bg-white' },
  { value: '#ea580c', label: 'common.orange', swatchClass: 'bg-orange-600' }
]

// Named here, not in the lib files the values come from: those stay plain data.
const REDACT_NAMES: Record<string, MessageKey> = {
  '#000000': 'common.black',
  '#ffffff': 'common.white',
  '#64748b': 'common.grey',
  '#ea580c': 'common.orange'
}
const SOCIAL_NAMES: Record<string, MessageKey> = {
  'ig-square': 'social.square_post',
  'ig-portrait': 'social.portrait_post',
  'ig-story': 'social.story',
  'x-post': 'social.post_image',
  'x-header': 'social.header',
  'li-post': 'social.post_image',
  'li-banner': 'social.profile_banner',
  'yt-thumb': 'social.thumbnail',
  'yt-banner': 'social.channel_banner',
  'fb-post': 'social.post_image',
  'fb-cover': 'social.cover_photo'
}

interface ResizePanelProps {
  onShowGrid?: () => void
}

export default function ResizePanel({ onShowGrid }: ResizePanelProps) {
  const t = useT()
  const socialName = (id: string, label: string) => (SOCIAL_NAMES[id] ? t(SOCIAL_NAMES[id]) : label)
  const foldId = useId()
  const images = useImageStore((s) => s.images)
  const selectedId = useImageStore((s) => s.selectedId)
  const target = useImageStore((s) => s.target)
  const setTarget = useImageStore((s) => s.setTarget)
  const resetTargetToSelected = useImageStore((s) => s.resetTargetToSelected)
  const crop = useImageStore((s) => s.crop)
  const setCrop = useImageStore((s) => s.setCrop)
  const addCenteredCrop = useImageStore((s) => s.addCenteredCrop)
  const autoCrop = useImageStore((s) => s.autoCrop)
  const autoCropping = useImageStore((s) => s.autoCropping)
  const autoCropNote = useImageStore((s) => s.autoCropNote)
  const clearCrop = useImageStore((s) => s.clearCrop)
  const convertMode = useImageStore((s) => s.convertMode)
  const setConvertMode = useImageStore((s) => s.setConvertMode)
  const socialCrop = useImageStore((s) => s.socialCrop)
  const applySocialPreset = useImageStore((s) => s.applySocialPreset)
  const moveSocialCrop = useImageStore((s) => s.moveSocialCrop)
  const clearSocialCrop = useImageStore((s) => s.clearSocialCrop)
  const removeBackground = useImageStore((s) => s.removeBackground)
  const restoreBackground = useImageStore((s) => s.restoreBackground)
  const removingBg = useImageStore((s) => s.removingBg)
  const bgProgress = useImageStore((s) => s.bgProgress)
  const bgOriginal = useImageStore((s) => s.bgOriginal)
  const bgFill = useImageStore((s) => s.bgFill)
  const setBgFill = useImageStore((s) => s.setBgFill)
  const faceBoxes = useImageStore((s) => s.faceBoxes)
  const detectingFaces = useImageStore((s) => s.detectingFaces)
  const faceOriginal = useImageStore((s) => s.faceOriginal)
  const faceBlurStrength = useImageStore((s) => s.faceBlurStrength)
  const faceBlurStyle = useImageStore((s) => s.faceBlurStyle)
  const setFaceBlurStrength = useImageStore((s) => s.setFaceBlurStrength)
  const setFaceBlurStyle = useImageStore((s) => s.setFaceBlurStyle)
  const detectFaces = useImageStore((s) => s.detectFaces)
  const setFaceEnabled = useImageStore((s) => s.setFaceEnabled)
  const applyFaceBlur = useImageStore((s) => s.applyFaceBlur)
  const clearFaceBlur = useImageStore((s) => s.clearFaceBlur)
  const metadataMap = useImageStore((s) => s.metadata)
  const setMetadataOpen = useImageStore((s) => s.setMetadataOpen)
  const renameImage = useImageStore((s) => s.renameImage)
  const redactBoxes = useImageStore((s) => s.redactBoxes)
  const redacting = useImageStore((s) => s.redacting)
  const setRedacting = useImageStore((s) => s.setRedacting)
  const redactFill = useImageStore((s) => s.redactFill)
  const setRedactFill = useImageStore((s) => s.setRedactFill)
  const selectedRedactId = useImageStore((s) => s.selectedRedactId)
  const selectRedactBox = useImageStore((s) => s.selectRedactBox)
  const addRedactBox = useImageStore((s) => s.addRedactBox)
  const updateRedactBox = useImageStore((s) => s.updateRedactBox)
  const removeRedactBox = useImageStore((s) => s.removeRedactBox)
  const clearRedactBoxes = useImageStore((s) => s.clearRedactBoxes)
  const redactionsFor = useImageStore((s) => s.redactionsFor)

  // The free-form crop and the social crop are mutually exclusive; either one
  // (if set) is the region the export pipeline should cut.
  const effectiveCrop = crop ?? socialCrop

  const selected = useMemo(
    () => images.find((i) => i.id === selectedId) ?? null,
    [images, selectedId]
  )

  const turnImage = useImageStore((s) => s.turnImage)
  const turning = useImageStore((s) => s.turning)

  const [limitOpen, setLimitOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [batchExporting, setBatchExporting] = useState(false)
  // The images the last "Download all" could not save.
  const [batchSkipped, setBatchSkipped] = useState<string[]>([])
  const [lastResult, setLastResult] = useState<{ bytes: number; width: number; height: number } | null>(null)
  const [socialOpen, setSocialOpen] = useState(false)
  const [autocropOpen, setAutocropOpen] = useState(false)
  // Crop, Background and the custom-size inputs are collapsed by default — Size
  // presets sit at the top of the column as the primary control.
  const [cropOpen, setCropOpen] = useState(false)
  const [bgOpen, setBgOpen] = useState(false)
  const [faceOpen, setFaceOpen] = useState(false)
  const [redactOpen, setRedactOpen] = useState(false)
  const [customSizeOpen, setCustomSizeOpen] = useState(false)
  const [bgError, setBgError] = useState<string | null>(null)
  const [faceError, setFaceError] = useState<string | null>(null)
  // Hidden native colour picker backing the "+" custom background-fill swatch.
  const customColorRef = useRef<HTMLInputElement>(null)
  // …and the one behind the "+" redaction-box colour.
  const redactColorRef = useRef<HTMLInputElement>(null)
  // Inline rename of the filename shown in the info bar.
  const [renaming, setRenaming] = useState(false)
  const [renameDraft, setRenameDraft] = useState('')
  // Whether the selected image has real transparency — gates the background-fill
  // swatches (which only make sense on a transparent image).
  const [hasAlpha, setHasAlpha] = useState(false)
  // AVIF encoding only works in Chromium browsers; probe once so we only offer
  // the format where it genuinely encodes (elsewhere it silently yields PNG).
  const [avifOk, setAvifOk] = useState(false)
  // Assumed until asked: every engine but Safari has it.
  const [webpOk, setWebpOk] = useState(true)
  // The export menu behind the caret: format, quality, the batch ZIP and the
  // backup dialog. Closed by default so the visible export UI is one button.
  // The homepage "Convert" entry opens it, so it's controlled state.
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  // The menu flips above the button when the panel has no room below it.
  const [exportMenuUp, setExportMenuUp] = useState(false)
  const exportWrapRef = useRef<HTMLDivElement>(null)

  // Hooks always run — the actual encode work is gated on having a real target.
  // While boxes are being drawn the preview is encoded WITHOUT them: the editor
  // draws them live on top, and re-encoding on every drag would only put the
  // old position on screen underneath the new one. Outside the mode they are
  // painted in, so the preview (and its size estimate) is the export.
  const previewRedactions = useMemo(() => (redacting ? [] : redactBoxes), [redacting, redactBoxes])
  const estimate = useEncodedPreview(selected, target, effectiveCrop, bgFill, !!selected && !!target, previewRedactions)

  // The opening ladder (`openingLadder`): while a newly opened image is still
  // as it opened and its estimate is no smaller than the original, step to the
  // next rung — and say nothing about the bigger figure in between, so the
  // first size anybody reads is a smaller one. Settled, per image, once the
  // estimate is smaller, the ladder runs out, or the user changes anything.
  const openingSettled = useRef(new Set<string>())
  const openingNext = (() => {
    if (!selected || !target || estimate.state !== 'ready') return null
    if (estimate.forKey !== estimateKey(selected, target)) return null
    if (openingSettled.current.has(selected.id)) return null
    if (crop || socialCrop || redactBoxes.length > 0 || bgOriginal) return null
    if (estimate.bytes < selected.bytes) return null
    const ladder = openingLadder(selected.width, selected.height, target.format)
    const at = ladder.findIndex(
      (r) =>
        r.width === target.width &&
        r.height === target.height &&
        (target.format === 'image/png' || Math.abs(r.quality - target.quality) < 0.001)
    )
    return at >= 0 && at < ladder.length - 1 ? ladder[at + 1] : null
  })()
  useEffect(() => {
    if (!selected || !target || estimate.state !== 'ready') return
    if (estimate.forKey !== estimateKey(selected, target)) return
    if (openingNext) setTarget({ width: openingNext.width, height: openingNext.height, quality: openingNext.quality })
    else openingSettled.current.add(selected.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estimate, openingNext])

  // Convert-mode entry: open the export menu when the flag flips on (e.g. the
  // editor mounts after the homepage "Convert" click) so the format buttons are
  // on screen without a hunt for them.
  useEffect(() => {
    if (convertMode) setExportMenuOpen(true)
  }, [convertMode])

  // Close the export menu on a click anywhere else, or on Escape. Both
  // listeners only exist while it is open. Clicks *inside* it are ignored —
  // format and quality are settings, so changing one must not shut the menu.
  // Dismissing the menu is also the end of convert mode — otherwise the card
  // keeps its orange ring after the thing it was pointing at is gone.
  function closeExportMenu() {
    setExportMenuOpen(false)
    if (convertMode) setConvertMode(false)
  }
  // On the phone the menu is a bottom sheet, which closes itself (scrim,
  // swipe down, Back): a tap inside it is not "outside" the button.
  useEffect(() => {
    if (!exportMenuOpen || PHONE) return
    const close = closeExportMenu
    function onPointerDown(e: MouseEvent) {
      if (!exportWrapRef.current?.contains(e.target as Node)) close()
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [exportMenuOpen, convertMode, setConvertMode])

  useEffect(() => {
    let alive = true
    supportsAvifEncode().then((ok) => { if (alive) setAvifOk(ok) })
    supportsWebpEncode().then((ok) => { if (alive) setWebpOk(ok) })
    return () => { alive = false }
  }, [])

  // A WebP source defaults to WebP out — which Safari can't write. PNG keeps
  // what WebP would have (transparency included) and says what it is.
  useEffect(() => {
    if (!webpOk && target?.format === 'image/webp') setTarget({ format: 'image/png' })
  }, [webpOk, target?.format, setTarget])

  // Live re-render of the face redaction when its controls change (strength,
  // style, or a per-face toggle) — debounced so dragging the slider doesn't
  // re-encode on every tick. Only runs while a redaction is applied.
  const faceApplied = !!faceOriginal
  const enabledSig = faceBoxes ? faceBoxes.map((f) => (f.enabled ? '1' : '0')).join('') : ''
  useEffect(() => {
    if (!faceApplied || detectingFaces || !faceBoxes || faceBoxes.length === 0) return
    const tid = window.setTimeout(() => { applyFaceBlur().catch((e) => console.error(e)) }, 180)
    return () => window.clearTimeout(tid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [faceBlurStrength, faceBlurStyle, enabledSig])

  // Detect transparency of the selected image (re-runs on any transform that
  // swaps its objectUrl — crop, background removal, restore).
  const selectedUrl = selected?.objectUrl ?? null
  const selectedFile = selected?.file ?? null
  useEffect(() => {
    let alive = true
    setHasAlpha(false)
    if (!selectedFile) return
    loadImage(selectedFile)
      .then(({ image, objectUrl }) => {
        if (!alive) { URL.revokeObjectURL(objectUrl); return }
        setHasAlpha(imageHasAlpha(image))
        URL.revokeObjectURL(objectUrl)
      })
      .catch(() => { /* undecodable — leave swatches locked */ })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUrl])

  if (!selected || !target) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 text-sm text-slate-500 dark:text-slate-400">
        {onShowGrid && (
          <button
            type="button"
            onClick={onShowGrid}
            className={web(`${buttonClass('primary')} md:hidden`, 'md:hidden inline-flex items-center gap-2 px-4 py-2.5 bg-orange-700 hover:bg-orange-800 text-white rounded-lg text-sm font-medium transition-colors shadow-sm')}
          >
            {t('panel.open_image')}
          </button>
        )}
        {t('panel.select_image')}
      </div>
    )
  }

  // When a free-form crop is active the size presets (and the aspect lock)
  // follow the crop's dimensions, so picking S/M/L re-exports the cropped
  // region at that size instead of resizing the whole image.
  const basisW = crop ? crop.width : selected.width
  const basisH = crop ? crop.height : selected.height
  const presets = computePresets(basisW, basisH)
  const aspect = basisW / basisH

  function setPreset(p: PresetSize) {
    const dim = presets[p]
    setTarget({ width: dim.width, height: dim.height })
  }

  function startRename() {
    setRenameDraft(selected!.name)
    setRenaming(true)
  }

  function commitRename() {
    renameImage(selected!.id, renameDraft)
    setRenaming(false)
  }

  // Preselect the stem only, so typing replaces the name but keeps ".jpg" —
  // the same thing Finder and Explorer do when you rename a file.
  function selectStem(input: HTMLInputElement) {
    const dot = input.value.lastIndexOf('.')
    input.setSelectionRange(0, dot > 0 ? dot : input.value.length)
  }

  function onWidth(nextRaw: number) {
    const next = Math.max(1, Math.round(nextRaw))
    if (target!.aspectLocked) {
      setTarget({ width: next, height: Math.max(1, Math.round(next / aspect)) })
    } else {
      setTarget({ width: next })
    }
  }
  function onHeight(nextRaw: number) {
    const next = Math.max(1, Math.round(nextRaw))
    if (target!.aspectLocked) {
      setTarget({ height: next, width: Math.max(1, Math.round(next * aspect)) })
    } else {
      setTarget({ height: next })
    }
  }


  const bgRemoved = !!bgOriginal && !!selected && bgOriginal.id === selected.id

  async function onRemoveBackground() {
    if (removingBg) return
    setBgError(null)
    try {
      await removeBackground()
    } catch (err) {
      setBgError(errorText(err, t('background.failed')))
    }
  }

  const faceBlurred = !!faceOriginal && !!selected && faceOriginal.id === selected.id
  const enabledFaceCount = faceBoxes ? faceBoxes.filter((f) => f.enabled).length : 0

  async function onDetectFaces() {
    if (detectingFaces) return
    setFaceError(null)
    try {
      await detectFaces()
    } catch (err) {
      setFaceError(errorText(err, t('faces.failed')))
    }
  }

  async function exportSelected() {
    if (exporting || !selected || !target) return
    setExporting(true)
    try {
      const { image, objectUrl } = await loadImage(selected.file)
      try {
        const { blob, width, height } = await encodeOutput(image, effectiveCrop, target, target.width, target.height, bgFill, redactBoxes)
        downloadBlob(blob, formatFilename(selected.name, width, height, target.format))
        setLastResult({ bytes: blob.size, width, height })
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    } catch (err) {
      console.error(err)
      phoneAlert(t('output.failed', { message: (err as Error).message }))
    } finally {
      setExporting(false)
    }
  }

  // Every picture as the batch export encodes it.
  function encodeEvery(target: ResizeTarget) {
    return encodeBatch(images, async (img) => {
      const { image, objectUrl } = await loadImage(img.file)
      try {
        let w = target.width
        let h = target.height
        let cropForImage: SourceCrop | null = null
        if (socialCrop) {
          // Per-image centered cover crop at the preset aspect — the user's
          // hand-positioned crop only applies to the currently-selected image.
          cropForImage = img.id === selected!.id
            ? socialCrop
            : computeCenteredCoverCrop(img.width, img.height, target.width, target.height)
        } else if (crop && img.id === selected!.id) {
          // A free-form crop only applies to the image it was drawn on.
          cropForImage = crop
        } else if (target.aspectLocked) {
          const longTarget = Math.max(target.width, target.height)
          const longSrc = Math.max(img.width, img.height)
          const ratio = Math.min(1, longTarget / longSrc)
          w = Math.max(1, Math.round(img.width * ratio))
          h = Math.max(1, Math.round(img.height * ratio))
        }
        // The bg fill is a property of the selected image's cut-out; only apply
        // it to that image in a batch, not to every image in the ZIP.
        const fillForImage = img.id === selected!.id ? bgFill : null
        // Each picture's own redaction boxes — never only the selected one's.
        const out = await encodeOutput(image, cropForImage, target, w, h, fillForImage, redactionsFor(img.id))
        return { name: formatFilename(img.name, out.width, out.height, target.format), blob: out.blob }
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    })
  }

  // What "Open in Universal PDF" passes on: the pictures as they would download,
  // every one of them when there are several, to become a page each.
  async function filesForPdf(): Promise<File[]> {
    if (!selected || !target) return []
    const asFile = (name: string, blob: Blob) => new File([blob], name, { type: blob.type })
    if (images.length > 1) {
      const { files, skipped } = await encodeEvery(target)
      setBatchSkipped(skipped)
      return files.map((f) => asFile(f.name, f.blob))
    }
    const { image, objectUrl } = await loadImage(selected.file)
    try {
      const { blob, width, height } = await encodeOutput(image, effectiveCrop, target, target.width, target.height, bgFill, redactBoxes)
      return [asFile(formatFilename(selected.name, width, height, target.format), blob)]
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  }

  async function exportAll() {
    if (batchExporting || !target) return
    setBatchExporting(true)
    setBatchSkipped([])
    try {
      const { default: JSZip } = await import('jszip')
      const { files, skipped } = await encodeEvery(target)
      setBatchSkipped(skipped)
      if (files.length === 0) return
      const zip = new JSZip()
      for (const f of files) zip.file(f.name, f.blob)
      const zipBlob = await zip.generateAsync({ type: 'blob' })
      const stamp = new Date().toISOString().slice(0, 10)
      downloadBlob(zipBlob, `universal-images_${stamp}.zip`)
    } catch (err) {
      console.error(err)
      phoneAlert(t('output.batch_failed', { message: (err as Error).message }))
    } finally {
      setBatchExporting(false)
    }
  }

  const showQuality = target.format !== 'image/png'

  // The export card is the last thing in the right-hand column, so a menu that
  // always dropped DOWN had its bottom items (the ZIP, Back up online) hanging
  // below the fold. Measure the room left under the button on open and flip
  // above it when there isn't enough; the estimate below is built from the
  // Tailwind heights of the rows the menu will actually render.
  function toggleExportMenu() {
    if (!exportMenuOpen) {
      const rect = exportWrapRef.current?.getBoundingClientRect()
      const height =
        26 + 34 + // "Format" label + the format grid
        (target!.format === 'image/png' ? 44 : 0) + // transparency toggle
        (showQuality ? 56 : 0) + // quality label + slider
        9 + // divider
        (images.length > 1 ? 37 : 0) + // Download all as .zip
        37 + // Back up online
        16 // the menu's own padding
      setExportMenuUp(!!rect && window.innerHeight - rect.bottom < height + 16)
    } else if (convertMode) {
      setConvertMode(false)
    }
    setExportMenuOpen(!exportMenuOpen)
  }
  const presetMatch: PresetSize | null = (['S', 'M', 'L'] as PresetSize[]).find(
    (p) => presets[p].width === target.width && presets[p].height === target.height
  ) ?? null

  // Only surfaced when the background read actually found something — a photo
  // with no EXIF shouldn't grow a badge that says "nothing here".
  const selectedMeta = selected ? metadataMap[selected.id] ?? null : null

  // The picture's own size and weight, in the row above the preview.
  const sourceInfoClass = `hidden shrink-0 ${crop ? 'sm:@min-[36rem]:inline' : socialCrop ? 'sm:@min-[42rem]:inline' : 'sm:inline'}`

  const social = groupedPresets()
  const activeSocialLabel = (() => {
    if (!socialCrop) return null
    for (const g of social) {
      const hit = g.items.find((p) => p.width === target.width && p.height === target.height)
      if (hit) return `${g.group} · ${socialName(hit.id, hit.label)}`
    }
    return null
  })()

  // What the ⌄ beside Download holds: format, transparency, quality, the
  // ZIP and the backup. A dropdown on the website; a bottom sheet on the phone,
  // rendered at the foot of this panel.
  const exportMenuItems = (
    <>
                  <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('common.format')}</p>
                  <div className="px-3">
                    {/* AVIF only appears where the browser can actually encode it. */}
                    {/* WebP only where it can be encoded too — not Safari. */}
                    <div className={[web('u-tabs grid w-full', 'grid gap-1.5'), avifOk && webpOk ? 'grid-cols-4' : avifOk || webpOk ? 'grid-cols-3' : 'grid-cols-2'].join(' ')}>
                      {(['image/jpeg', ...(webpOk ? ['image/webp'] : []), 'image/png', ...(avifOk ? ['image/avif'] : [])] as OutputFormat[]).map((f) => {
                        const isActive = target.format === f
                        return (
                          <button
                            key={f}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => {
                              setTarget({ format: f })
                              if (convertMode) setConvertMode(false)
                            }}
                            className={web('u-tab justify-center px-1 text-xs', [
                              'py-1.5 rounded-lg border text-xs font-medium transition-colors',
                              isActive
                                ? 'border-orange-500 bg-orange-50 text-orange-700 ring-1 ring-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300'
                                : 'border-slate-200 text-slate-600 hover:border-orange-400 dark:border-slate-600 dark:text-slate-300 dark:hover:border-orange-500'
                            ].join(' '))}
                          >
                            {FORMAT_LABEL[f]}
                          </button>
                        )
                      })}
                    </div>
                    {avifOk && target.format === 'image/avif' && (
                      <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {t('output.avif_note')}
                      </p>
                    )}
                    {target.format === 'image/png' && (
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{t('output.transparency')}</div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                            {t('output.transparency_hint')}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={target.allowTransparency}
                          onClick={() => setTarget({ allowTransparency: !target.allowTransparency })}
                          className={[
                            'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors',
                            target.allowTransparency ? 'bg-orange-600' : 'bg-slate-300 dark:bg-slate-600'
                          ].join(' ')}
                        >
                          <span
                            className={[
                              'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
                              target.allowTransparency ? 'translate-x-4' : 'translate-x-0.5'
                            ].join(' ')}
                          />
                        </button>
                      </div>
                    )}
                    {showQuality && (
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1 dark:text-slate-400">
                          <span className="font-semibold uppercase tracking-wide text-[10px] text-slate-500 dark:text-slate-400">{t('output.quality')}</span>
                          <span className="tabular-nums">{t.pct(Math.round(target.quality * 100))}</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          value={Math.round(target.quality * 100)}
                          onChange={(e) => setTarget({ quality: Number(e.target.value) / 100 })}
                          aria-label={t('output.quality')}
                          className="w-full accent-orange-600"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {t('output.quality_hint')}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="my-2 border-t border-slate-100 dark:border-slate-700" />

                  {images.length > 1 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false)
                        exportAll()
                      }}
                      disabled={batchExporting}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-orange-50/70 hover:text-orange-800 dark:text-slate-200 dark:hover:bg-orange-500/15 dark:hover:text-orange-300 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-700 dark:disabled:hover:bg-transparent dark:disabled:hover:text-slate-200 transition-colors"
                    >
                      <svg viewBox="0 0 20 20" className="w-4 h-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M10 3v10m0 0l-3.5-3.5M10 13l3.5-3.5M4 16h12" />
                      </svg>
                      {batchExporting ? t('output.zipping', { n: t.num(images.length) }) : t('output.download_all', { n: t.num(images.length) })}
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportMenuOpen(false)
                      useImageStore.setState({ backupOpen: true })
                    }}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-orange-50/70 hover:text-orange-800 dark:text-slate-200 dark:hover:bg-orange-500/15 dark:hover:text-orange-300 transition-colors"
                  >
                    <svg viewBox="0 0 20 20" className="w-4 h-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M16 17H4a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 4 3h8l4 4v8.5A1.5 1.5 0 0 1 16 17z M14 17v-6H6v6 M6 3v4h6" />
                    </svg>
                    {t('output.back_up')}
                  </button>
    </>
  )

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-y-auto lg:grid lg:grid-cols-[1fr_360px] lg:overflow-hidden">
      {/* shrink-0 on mobile: this is a stacked section inside the scroll
          container, so it must keep its natural height (the preview's 55vh min)
          and let the column scroll — otherwise flexbox shrinks it and the
          fixed-height preview overflows on top of the controls below.
          min-h-0 is still needed for the lg grid layout. */}
      <div className="flex flex-col bg-slate-100 shrink-0 lg:shrink lg:min-h-0 lg:min-w-0 dark:bg-slate-950">
        <div className="px-3 py-2 border-b border-slate-200 bg-white @container flex items-center gap-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          {/* The phone app: tap to open the image list. The website at phone
              width reaches it from the "All images (N)" dock at the foot
              instead (App.tsx), so this row is the file's own. */}
          {onShowGrid && PHONE && (
            <button
              type="button"
              onClick={onShowGrid}
              title={t('app.all_images')}
              className="md:hidden shrink-0 inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-md px-2 py-1 text-[11px] font-medium tabular-nums transition-colors dark:text-slate-300 dark:hover:text-white dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800"
            >
              <svg viewBox="0 0 12 12" className="w-3 h-3" fill="currentColor" aria-hidden="true">
                <rect x="0.5" y="0.5" width="4.5" height="4.5" rx="0.75" />
                <rect x="7" y="0.5" width="4.5" height="4.5" rx="0.75" />
                <rect x="0.5" y="7" width="4.5" height="4.5" rx="0.75" />
                <rect x="7" y="7" width="4.5" height="4.5" rx="0.75" />
              </svg>
              {images.length}
            </button>
          )}
          {/* The filename doubles as the rename control — click it to edit.
              Enter / blur commits, Escape reverts. It's the stem of every
              exported file, so this is the one place to change it. */}
          {renaming ? (
            <input
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onFocus={(e) => selectStem(e.currentTarget)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); commitRename() }
                else if (e.key === 'Escape') { e.preventDefault(); setRenaming(false) }
              }}
              aria-label={t('panel.file_name')}
              className="min-w-0 grow shrink-0 basis-12 sm:basis-[6.5rem] max-w-[22rem] font-medium text-slate-800 bg-white border border-orange-400 rounded px-1.5 py-0.5 text-xs outline-none ring-1 ring-orange-500/30 dark:text-slate-100 dark:bg-slate-950"
            />
          ) : (
            <button
              type="button"
              onClick={startRename}
              title={t('panel.rename_tip')}
              className="min-w-0 grow shrink-0 basis-12 sm:basis-[6.5rem] max-w-max inline-flex items-center gap-1 font-medium text-slate-700 truncate rounded px-1 -mx-1 py-0.5 hover:bg-slate-100 hover:text-slate-900 group/name transition-colors dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <span className="truncate">{selected.name}</span>
              <span aria-hidden="true" className="shrink-0 text-slate-400 opacity-0 group-hover/name:opacity-100 transition-opacity">✎</span>
            </button>
          )}
          <span className={sourceInfoClass}>·</span>
          <span className={sourceInfoClass}>{selected.width} × {selected.height} px</span>
          <span className={sourceInfoClass}>·</span>
          <span className={sourceInfoClass}>{formatBytes(selected.bytes)}</span>
          {/* The row can run out of width: a longer language, a crop, a narrow
              column. The name always keeps its basis (or its whole self, if
              shorter); below that the metadata warning is cut, and with a crop
              in a narrow column the size and weight go (the list of images has
              them). On a phone it is the badge's word, then the social size.
              One line always: the row growing would move the picture
              under a crop being drawn. */}
          <span className="ml-auto flex items-center gap-1.5 min-w-0">
            {/* Metadata badge — only when this photo actually carries any. It's
                the one thing in the bar the user may want to act on before
                sharing, so it sits in the main view rather than only in the
                Actions menu. */}
            {selectedMeta && (
              <button
                type="button"
                onClick={() => setMetadataOpen(true)}
                title={t('panel.metadata_tip')}
                className="min-w-8 shrink-[9999] inline-flex items-center gap-1 whitespace-nowrap text-amber-800 bg-amber-50 ring-1 ring-amber-200 hover:bg-amber-100 hover:ring-amber-300 dark:text-amber-200 dark:bg-amber-950/40 dark:ring-amber-800/60 dark:hover:bg-amber-900/40 dark:hover:ring-amber-700 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors"
              >
                <span aria-hidden="true">🏷</span>
                <span className="min-w-0 truncate sm:shrink-0">{t('common.metadata')}</span>
                {selectedMeta.identifyingCount > 0 && (
                  <span className="hidden sm:inline min-w-0 truncate font-normal">{t('panel.metadata_warn')}</span>
                )}
              </button>
            )}
            {crop && (
              <ValueChip size="sm" label={t('common.crop')} className="shrink-0 tabular-nums">
                {Math.round(crop.width)} × {Math.round(crop.height)}
              </ValueChip>
            )}
            {!crop && socialCrop && activeSocialLabel && (
              <Chip size="sm" icon={<span>📐</span>} className="min-w-0"><span className="truncate">{activeSocialLabel}</span></Chip>
            )}
          </span>
        </div>
        <PreviewArea
          image={selected}
          target={target}
          crop={crop}
          socialCrop={socialCrop}
          previewUrl={estimate.state === 'ready' || estimate.state === 'computing' ? estimate.previewUrl : null}
          onSetCrop={setCrop}
          onMoveSocialCrop={moveSocialCrop}
          redactBoxes={redactBoxes}
          redacting={redacting}
          redactFill={redactFill}
          selectedRedactId={selectedRedactId}
          onAddRedact={addRedactBox}
          onUpdateRedact={updateRedactBox}
          onRemoveRedact={removeRedactBox}
          onSelectRedact={selectRedactBox}
          onRedactDone={() => setRedacting(false)}
        />
      </div>

      <div className="border-t lg:border-t-0 lg:border-l border-slate-200 bg-white shrink-0 lg:shrink lg:overflow-y-auto dark:border-slate-800 dark:bg-slate-900">
        <div className="p-5 flex flex-col gap-6">
          {/* Size — presets + custom dimensions, the primary control, pinned to
              the top of the column. Custom width/height is a collapsed disclosure. */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('common.size')}</h2>
              <button
                type="button"
                onClick={resetTargetToSelected}
                className="-my-1.5 -mr-1.5 p-1.5 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {t('common.reset')}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['S', 'M', 'L'] as PresetSize[]).map((p) => {
                const dim = presets[p]
                const isActive = !socialCrop && presetMatch === p
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPreset(p)}
                    aria-pressed={isActive}
                    className={[
                      'p-3 rounded-lg border text-left transition-colors',
                      isActive
                        ? 'border-orange-500 bg-orange-50 ring-1 ring-orange-500/30 dark:bg-orange-500/10'
                        : 'border-slate-200 hover:border-orange-400 hover:bg-orange-50/40 dark:border-slate-700 dark:hover:border-orange-500 dark:hover:bg-orange-500/10'
                    ].join(' ')}
                  >
                    <div className={['text-xl font-semibold leading-none', isActive ? 'text-orange-700 dark:text-orange-400' : 'text-slate-700 dark:text-slate-200'].join(' ')}>
                      {p}
                    </div>
                    <div className="text-[10px] text-slate-600 mt-1 leading-tight dark:text-slate-400">
                      {dim.width}×{dim.height}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Custom width/height — collapsed by default */}
            <button
              type="button"
              onClick={() => setCustomSizeOpen((v) => !v)}
              aria-expanded={customSizeOpen}
              aria-controls={`${foldId}-custom-size`}
              className="mt-2 w-full flex items-center justify-between gap-2 py-1 group"
            >
              <span className="text-[11px] font-medium text-slate-500 group-hover:text-slate-700 dark:text-slate-400 dark:group-hover:text-slate-200">{t('panel.custom_size')}</span>
              <span
                aria-hidden="true"
                className={['text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300 text-xs transition-transform', customSizeOpen ? 'rotate-90' : ''].join(' ')}
              >
                ▸
              </span>
            </button>
            {customSizeOpen && (
              <div id={`${foldId}-custom-size`} className="mt-1.5">
                <div className="flex justify-end mb-2">
                  <button
                    type="button"
                    onClick={() => setTarget({ aspectLocked: !target.aspectLocked })}
                    title={target.aspectLocked ? t('panel.unlink_tip') : t('panel.link_tip')}
                    className={[
                      'inline-flex items-center gap-1 text-xs px-2 py-1 rounded ring-1 transition-colors',
                      target.aspectLocked
                        ? 'bg-orange-50 text-orange-700 ring-orange-300 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-500/40'
                        : 'bg-slate-100 text-slate-500 ring-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-600'
                    ].join(' ')}
                    aria-pressed={target.aspectLocked}
                  >
                    <span aria-hidden="true">{target.aspectLocked ? '🔗' : '🔓'}</span>
                    <span>{target.aspectLocked ? t('panel.linked') : t('panel.unlinked')}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block text-[11px] text-slate-500 mb-1 dark:text-slate-400">{t('common.width')}</span>
                    <input
                      type="number"
                      min={1}
                      value={target.width}
                      onChange={(e) => onWidth(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] text-slate-500 mb-1 dark:text-slate-400">{t('common.height')}</span>
                    <input
                      type="number"
                      min={1}
                      value={target.height}
                      onChange={(e) => onHeight(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                </div>
                <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {t('panel.aspect', { ratio: t.dec(aspect, 3), pct: t.pct(Math.round(target.width / selected.width * 100)) })}
                </div>
              </div>
            )}
          </div>

          {/* Rotate and flip */}
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">{t('turn.title')}</h2>
            <div className="grid grid-cols-4 gap-2">
              {TURNS.map(({ op, label, path }) => (
                <button
                  key={op}
                  type="button"
                  disabled={turning || removingBg || detectingFaces}
                  onClick={() => {
                    turnImage(op).catch((err) => phoneAlert(t('turn.failed', { message: errorText(err, (err as Error).message) })))
                  }}
                  title={t(label)}
                  aria-label={t(label)}
                  className={web(`${buttonClass()} justify-center px-0`, 'h-10 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700 hover:border-orange-400 dark:border-slate-700 dark:text-slate-200 disabled:opacity-60')}
                >
                  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={path} />
                  </svg>
                </button>
              ))}
            </div>
          </div>

          {/* File size limit, for upload forms. Collapsed by default. */}
          <div>
            <button
              type="button"
              onClick={() => setLimitOpen((v) => !v)}
              aria-expanded={limitOpen}
              aria-controls={`${foldId}-limit`}
              className="w-full flex items-center justify-between gap-2 py-1 group"
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 group-hover:text-slate-700 dark:text-slate-400 dark:group-hover:text-slate-200">{t('limit.title')}</span>
              <span className="flex items-center gap-1.5">
                {!!target.maxBytes && <Chip size="sm" className="tabular-nums">{limitLabel(t, target.maxBytes / 1000)}</Chip>}
                <span
                  aria-hidden="true"
                  className={['text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300 transition-transform', limitOpen ? 'rotate-90' : ''].join(' ')}
                >
                  ▶
                </span>
              </span>
            </button>
            {limitOpen && (
              <div id={`${foldId}-limit`} className="mt-2">
                <div className="u-chips flex flex-wrap">
                  {[0, ...LIMITS_KB].map((kb) => (
                    <ChipToggle
                      key={kb}
                      size="sm"
                      selected={(target.maxBytes ?? 0) === kb * 1000}
                      onClick={() => setTarget({ maxBytes: kb ? kb * 1000 : null })}
                    >
                      {kb ? limitLabel(t, kb) : t('limit.off')}
                    </ChipToggle>
                  ))}
                </div>
                <label className="block mt-2">
                  <span className="block text-[11px] text-slate-500 mb-1 dark:text-slate-400">{t('limit.other')}</span>
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={target.maxBytes ? Math.round(target.maxBytes / 1000) : ''}
                    onChange={(e) => setTarget({ maxBytes: Number(e.target.value) > 0 ? Math.round(Number(e.target.value)) * 1000 : null })}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
              </div>
            )}
            {!!target.maxBytes && estimate.state === 'ready' && estimate.forKey === estimateKey(selected, target) && (
              !estimate.fits ? (
                <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300" role="status">{t('limit.over', { size: limitLabel(t, target.maxBytes / 1000) })}</p>
              ) : estimate.width !== Math.round(target.width) ? (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400" role="status">{t('limit.shrunk', { width: estimate.width, height: estimate.height })}</p>
              ) : null
            )}
          </div>

          {/* Crop — collapsed by default */}
          <div>
            <button
              type="button"
              onClick={() => setCropOpen((v) => !v)}
              aria-expanded={cropOpen}
              aria-controls={`${foldId}-crop`}
              className="w-full flex items-center justify-between gap-2 py-1 group"
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 group-hover:text-slate-700 dark:text-slate-400 dark:group-hover:text-slate-200">{t('common.crop')}</span>
              <span className="flex items-center gap-1.5">
                {crop && (
                  <Chip size="sm" className="tabular-nums">
                    {Math.round(crop.width)}×{Math.round(crop.height)}
                  </Chip>
                )}
                <span
                  aria-hidden="true"
                  className={['text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300 transition-transform', cropOpen ? 'rotate-90' : ''].join(' ')}
                >
                  ▶
                </span>
              </span>
            </button>
            {cropOpen && (
              <div id={`${foldId}-crop`} className="mt-2">
                {crop ? (
                  <button
                    type="button"
                    onClick={clearCrop}
                    className={web(ACTION_ROW_ON, 'w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-orange-300 bg-orange-50 text-sm text-orange-700 dark:border-orange-500/40 dark:bg-orange-500/10 dark:text-orange-300 dark:hover:bg-orange-500/20 transition-colors')}
                  >
                    {/* SVG, not `✕` — U+2715 is a ▯?▯ box on iOS. */}
                    <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                      <path d="m4 4 8 8M12 4l-8 8" />
                    </svg>
                    <span className="flex-1 text-left">{t('crop.remove')}</span>
                    <span className="text-[10px] uppercase tracking-wide text-orange-500">{t('crop.esc')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={addCenteredCrop}
                    className={web(ACTION_ROW, PHONE_ROW)}
                  >
                    <Key>✂</Key>
                    <span className="flex-1 text-left">{t('crop.manual')}</span>
                    <span className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('crop.or_drag')}</span>
                  </button>
                )}

                {/* Autocrop — trims the whitespace/border around the content. */}
                <button
                  type="button"
                  onClick={() => setAutocropOpen((v) => !v)}
                  aria-expanded={autocropOpen}
                  aria-controls={`${foldId}-autocrop`}
                  className={web(`${ACTION_ROW} mt-2`, `mt-2 ${PHONE_ROW}`)}
                >
                  <Key>🪄</Key>
                  <span className="flex-1 text-left">{t('crop.auto')}</span>
                  <span
                    aria-hidden="true"
                    className={['text-slate-400 text-xs transition-transform', autocropOpen ? 'rotate-90' : ''].join(' ')}
                  >
                    ▸
                  </span>
                </button>
                {autocropOpen && (
                  <div id={`${foldId}-autocrop`} className="mt-2 rounded-lg border border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/40 p-2.5">
                    <p className="text-[11px] text-slate-500 leading-snug dark:text-slate-400 mb-2">
                      {crop
                        ? t('crop.auto_replace')
                        : t('crop.auto_trim')}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { mode: 'max' as const, label: t('crop.auto_max'), hint: t('crop.auto_max_hint') },
                        { mode: 'square' as const, label: '1:1', hint: t('crop.auto_square_hint') },
                        { mode: 'ratio' as const, label: t('crop.auto_ratio'), hint: t('crop.auto_ratio_hint') }
                      ]).map(({ mode, label, hint }) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => autoCrop(mode)}
                          disabled={autoCropping}
                          className="flex flex-col items-center gap-0.5 px-2 py-2 rounded-md border border-slate-200 bg-white hover:border-orange-400 hover:bg-orange-50/40 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-orange-500 dark:hover:bg-orange-500/10 text-xs font-medium disabled:opacity-60 disabled:cursor-wait transition-colors"
                        >
                          <span>{label}</span>
                          <span className="text-[9px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{hint}</span>
                        </button>
                      ))}
                    </div>
                    {autoCropping ? (
                      <p className="mt-2 text-[11px] text-orange-700 dark:text-orange-400">{t('crop.auto_scanning')}</p>
                    ) : autoCropNote ? (
                      // Autocrop left the crop as it was — say so, or a no-op
                      // reads as a broken button.
                      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400" role="status">{autoCropNote}</p>
                    ) : null}
                  </div>
                )}

                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {t('crop.hint')}
                </p>
              </div>
            )}
          </div>

          {/* Background — collapsed by default */}
          <div>
            <button
              type="button"
              onClick={() => setBgOpen((v) => !v)}
              aria-expanded={bgOpen}
              aria-controls={`${foldId}-background`}
              className="w-full flex items-center justify-between gap-2 py-1 group"
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 group-hover:text-slate-700 dark:text-slate-400 dark:group-hover:text-slate-200">{t('background.title')}</span>
              <span className="flex items-center gap-1.5">
                {bgRemoved && (
                  <Chip size="sm">{t('background.removed')}</Chip>
                )}
                <span
                  aria-hidden="true"
                  className={['text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300 transition-transform', bgOpen ? 'rotate-90' : ''].join(' ')}
                >
                  ▶
                </span>
              </span>
            </button>
            {bgOpen && (
              <div id={`${foldId}-background`} className="mt-2">
                {bgRemoved ? (
                  <button
                    type="button"
                    onClick={restoreBackground}
                    disabled={removingBg}
                    className={web(ACTION_ROW_ON, 'w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-orange-300 bg-orange-50 text-sm text-orange-700 dark:border-orange-500/40 dark:bg-orange-500/10 dark:text-orange-300 dark:hover:bg-orange-500/20 hover:bg-orange-100 disabled:opacity-60 transition-colors')}
                  >
                    <span aria-hidden="true">↩</span>
                    <span className="flex-1 text-left">{t('background.restore')}</span>
                    <span className="text-[10px] uppercase tracking-wide text-orange-500">{t('common.undo')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRemoveBackground}
                    disabled={removingBg}
                    className={web(`${ACTION_ROW} disabled:cursor-wait`, PHONE_ROW_WAIT)}
                  >
                    <Key>🪄</Key>
                    <span className="flex-1 text-left">{removingBg ? t('background.removing') : t('background.remove')}</span>
                    {!removingBg && <span className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('background.ai')}</span>}
                  </button>
                )}

                {removingBg && (
                  <div className="mt-2">
                    <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden dark:bg-slate-700">
                      <div
                        className="h-full bg-orange-500 transition-[width] duration-200"
                        style={{ width: `${Math.round(bgProgress * 100)}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500 leading-snug dark:text-slate-400">
                      {bgProgress > 0 && bgProgress < 1
                        ? t('background.downloading', { pct: t.pct(Math.round(bgProgress * 100)) })
                        : t('background.working')}
                      <br />
                      {t('background.first_use')}
                    </p>
                  </div>
                )}

                {bgError && !removingBg && (
                  <p className="mt-2 text-[11px] text-red-600 leading-snug dark:text-red-400">{bgError}</p>
                )}

                {!removingBg && !bgError && (
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {bgRemoved
                      ? t('background.ready')
                      : t('background.hint')}
                  </p>
                )}

                {/* Background fill — replace a transparent background with a colour */}
                <div className="mt-3">
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{t('background.fill')}</span>
                    {!hasAlpha && (
                      <span
                        title={t('background.fill_needs')}
                        className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-300 text-[9px] font-semibold cursor-help select-none"
                      >
                        i
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {BG_SWATCHES.map((sw) => {
                      const active = (sw.value === null && !bgFill) || bgFill === sw.value
                      return (
                        <button
                          key={sw.label}
                          type="button"
                          disabled={!hasAlpha}
                          onClick={() => setBgFill(sw.value)}
                          title={t(sw.label)}
                          aria-label={t(sw.label)}
                          aria-pressed={active}
                          className={[
                            'w-7 h-7 rounded-full ring-1 ring-slate-300 transition-all',
                            sw.swatchClass,
                            active ? 'ring-2 ring-orange-500 ring-offset-1 dark:ring-offset-slate-900' : 'hover:ring-slate-400 dark:ring-slate-600 dark:hover:ring-slate-500',
                            !hasAlpha ? 'opacity-40 cursor-not-allowed' : ''
                          ].join(' ')}
                        />
                      )
                    })}
                    {(() => {
                      const isCustom = !!bgFill && !BG_SWATCHES.some((s) => s.value === bgFill)
                      return (
                        <button
                          type="button"
                          disabled={!hasAlpha}
                          onClick={() => customColorRef.current?.click()}
                          title={t('common.custom_colour')}
                          aria-label={t('background.custom')}
                          aria-pressed={isCustom}
                          style={isCustom ? { backgroundColor: bgFill! } : undefined}
                          className={[
                            'w-7 h-7 rounded-full ring-1 ring-slate-300 flex items-center justify-center text-slate-500 dark:text-slate-400 transition-all',
                            isCustom ? 'ring-2 ring-orange-500 ring-offset-1 dark:ring-offset-slate-900' : 'hover:ring-slate-400 dark:ring-slate-600 dark:hover:ring-slate-500',
                            !hasAlpha ? 'opacity-40 cursor-not-allowed' : ''
                          ].join(' ')}
                        >
                          {!isCustom && <span aria-hidden="true" className="text-sm leading-none">+</span>}
                        </button>
                      )
                    })()}
                    <input
                      ref={customColorRef}
                      type="color"
                      className="sr-only"
                      value={bgFill && /^#[0-9a-fA-F]{6}$/.test(bgFill) ? bgFill : '#000000'}
                      onChange={(e) => setBgFill(e.target.value)}
                      disabled={!hasAlpha}
                      tabIndex={-1}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {hasAlpha
                      ? t('background.fill_hint')
                      : t('background.fill_hint_locked')}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Redact areas — solid boxes drawn over the picture, painted in on
              export (Universal PDF's redaction). Collapsed by default. */}
          <div>
            <button
              type="button"
              onClick={() => setRedactOpen((v) => !v)}
              aria-expanded={redactOpen}
              aria-controls={`${foldId}-redact`}
              className="w-full flex items-center justify-between gap-2 py-1 group"
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 group-hover:text-slate-700 dark:text-slate-400 dark:group-hover:text-slate-200">{t('redact.title')}</span>
              <span className="flex items-center gap-1.5">
                {redactBoxes.length > 0 && (
                  <ValueChip size="sm" label={t.num(redactBoxes.length)}>{t.plural('redact.box_word', redactBoxes.length)}</ValueChip>
                )}
                <span
                  aria-hidden="true"
                  className={['text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300 transition-transform', redactOpen ? 'rotate-90' : ''].join(' ')}
                >
                  ▶
                </span>
              </span>
            </button>
            {redactOpen && (
              <div id={`${foldId}-redact`} className="mt-2 space-y-3">
                <button
                  type="button"
                  onClick={() => setRedacting(!redacting)}
                  aria-pressed={redacting}
                  className={web(redacting ? ACTION_ROW_ON : ACTION_ROW, [
                    'w-full flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors',
                    redacting
                      ? 'border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100 dark:border-orange-500/40 dark:bg-orange-500/10 dark:text-orange-300 dark:hover:bg-orange-500/20'
                      : 'border-slate-200 hover:border-orange-400 hover:bg-orange-50/40 text-slate-700 dark:border-slate-700 dark:text-slate-200 dark:hover:border-orange-500 dark:hover:bg-orange-500/10'
                  ].join(' '))}
                >
                  {redacting ? <span aria-hidden="true">⬛</span> : <Key>⬛</Key>}
                  <span className="flex-1 text-left">{redacting ? t('redact.drawing') : t('redact.draw')}</span>
                </button>

                <div>
                  <div className="text-[11px] font-medium text-slate-600 mb-1.5 dark:text-slate-300">
                    {t('redact.colour')}{selectedRedactId && <span className="text-slate-500 dark:text-slate-400">{t('redact.colour_selected')}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    {REDACT_SWATCHES.map((sw) => {
                      const name = REDACT_NAMES[sw.value] ? t(REDACT_NAMES[sw.value]) : sw.label
                      const active = redactFill.toLowerCase() === sw.value
                      return (
                        <button
                          key={sw.value}
                          type="button"
                          onClick={() => setRedactFill(sw.value)}
                          title={name}
                          aria-label={t('redact.colour_boxes', { colour: name })}
                          aria-pressed={active}
                          style={{ backgroundColor: sw.value }}
                          className={[
                            'w-7 h-7 rounded-full ring-1 ring-slate-300 transition-all',
                            active ? 'ring-2 ring-orange-500 ring-offset-1 dark:ring-offset-slate-900' : 'hover:ring-slate-400 dark:ring-slate-600 dark:hover:ring-slate-500'
                          ].join(' ')}
                        />
                      )
                    })}
                    {(() => {
                      const isCustom = !REDACT_SWATCHES.some((sw) => sw.value === redactFill.toLowerCase())
                      return (
                        <button
                          type="button"
                          onClick={() => redactColorRef.current?.click()}
                          title={t('common.custom_colour')}
                          aria-label={t('redact.custom')}
                          aria-pressed={isCustom}
                          style={isCustom ? { backgroundColor: redactFill } : undefined}
                          className={[
                            'w-7 h-7 rounded-full ring-1 ring-slate-300 flex items-center justify-center text-slate-500 dark:text-slate-400 transition-all',
                            isCustom ? 'ring-2 ring-orange-500 ring-offset-1 dark:ring-offset-slate-900' : 'hover:ring-slate-400 dark:ring-slate-600 dark:hover:ring-slate-500'
                          ].join(' ')}
                        >
                          {!isCustom && <span aria-hidden="true" className="text-sm leading-none">+</span>}
                        </button>
                      )
                    })()}
                    <input
                      ref={redactColorRef}
                      type="color"
                      className="sr-only"
                      value={/^#[0-9a-fA-F]{6}$/.test(redactFill) ? redactFill : '#000000'}
                      onChange={(e) => setRedactFill(e.target.value)}
                      tabIndex={-1}
                      aria-hidden="true"
                    />
                  </div>
                </div>

                {redactBoxes.length > 0 && (
                  <button
                    type="button"
                    onClick={clearRedactBoxes}
                    className="text-[11px] font-medium text-orange-700 hover:text-orange-900 dark:text-orange-400 dark:hover:text-orange-300"
                  >
                    {t.plural('redact.remove_all', redactBoxes.length)}
                  </button>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {t('redact.hint')}
                </p>
              </div>
            )}
          </div>

          {/* Redact faces — on-device face blur. Collapsed by default. */}
          <div>
            <button
              type="button"
              onClick={() => setFaceOpen((v) => !v)}
              aria-expanded={faceOpen}
              aria-controls={`${foldId}-faces`}
              className="w-full flex items-center justify-between gap-2 py-1 group"
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 group-hover:text-slate-700 dark:text-slate-400 dark:group-hover:text-slate-200">{t('faces.title')}</span>
              <span className="flex items-center gap-1.5">
                {faceBlurred && enabledFaceCount > 0 && (
                  <ValueChip size="sm" label={t.num(enabledFaceCount)}>{t('faces.blurred')}</ValueChip>
                )}
                <span
                  aria-hidden="true"
                  className={['text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300 transition-transform', faceOpen ? 'rotate-90' : ''].join(' ')}
                >
                  ▶
                </span>
              </span>
            </button>
            {faceOpen && (
              <div id={`${foldId}-faces`} className="mt-2">
                {!faceBoxes ? (
                  <button
                    type="button"
                    onClick={onDetectFaces}
                    disabled={detectingFaces}
                    className={web(`${ACTION_ROW} disabled:cursor-wait`, PHONE_ROW_WAIT)}
                  >
                    <Key>🙈</Key>
                    <span className="flex-1 text-left">{detectingFaces ? t('faces.detecting') : t('faces.detect')}</span>
                    {!detectingFaces && <span className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('background.ai')}</span>}
                  </button>
                ) : faceBoxes.length === 0 ? (
                  // Nothing in frame (Boxes D · frame, empty) on the website.
                  <div className={web('u-box u-box--frame u-box--empty px-3 py-4', 'rounded-lg border border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/40 p-3')}>
                    <p className="text-[11px] text-slate-500 leading-snug dark:text-slate-400">{t('faces.none')}</p>
                    <button
                      type="button"
                      onClick={onDetectFaces}
                      disabled={detectingFaces}
                      className="mt-2 text-[11px] font-medium text-orange-700 hover:text-orange-900 dark:text-orange-400 dark:hover:text-orange-300 disabled:opacity-60"
                    >
                      {detectingFaces ? t('faces.scanning') : t('faces.scan_again')}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Redact / restore */}
                    {faceBlurred ? (
                      <button
                        type="button"
                        onClick={clearFaceBlur}
                        className={web(ACTION_ROW_ON, PHONE_ROW_ON)}
                      >
                        <span aria-hidden="true">↩</span>
                        <span className="flex-1 text-left">{t('faces.remove_blur')}</span>
                        <span className="text-[10px] uppercase tracking-wide text-orange-500">{t('common.undo')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => applyFaceBlur()}
                        className={web(ACTION_ROW, PHONE_ROW)}
                      >
                        <Key>🙈</Key>
                        <span className="flex-1 text-left">{t.plural('faces.blur', faceBoxes.length)}</span>
                      </button>
                    )}

                    {/* Style — blur vs pixelate */}
                    <div className={web('u-tabs grid w-full grid-cols-2', 'grid grid-cols-2 gap-2')}>
                      {(['blur', 'pixelate'] as const).map((style) => {
                        const isActive = faceBlurStyle === style
                        return (
                          <button
                            key={style}
                            type="button"
                            onClick={() => setFaceBlurStyle(style)}
                            aria-pressed={isActive}
                            className={web('u-tab justify-center capitalize', [
                              'py-1.5 rounded-lg border text-xs font-medium capitalize transition-colors',
                              isActive
                                ? 'border-orange-500 bg-orange-50 text-orange-700 ring-1 ring-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300'
                                : 'border-slate-200 text-slate-600 hover:border-orange-400 dark:border-slate-600 dark:text-slate-300 dark:hover:border-orange-500'
                            ].join(' '))}
                          >
                            {style === 'blur' ? t('faces.style_blur') : t('faces.style_pixelate')}
                          </button>
                        )
                      })}
                    </div>

                    {/* Strength */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1 dark:text-slate-400">
                        <span>{t('faces.strength')}</span>
                        <span className="tabular-nums">{t.pct(faceBlurStrength)}</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={faceBlurStrength}
                        onChange={(e) => setFaceBlurStrength(Number(e.target.value))}
                        aria-label={t('faces.strength_aria')}
                        aria-valuetext={t.pct(faceBlurStrength)}
                        className="w-full accent-orange-600"
                      />
                    </div>

                    {/* Per-face toggles */}
                    <div>
                      <div className="text-[11px] font-medium text-slate-600 mb-1.5 dark:text-slate-300">
                        {t('faces.list')}<span className="text-slate-500 dark:text-slate-400">{t('faces.list_hint')}</span>
                      </div>
                      <div className="u-chips flex flex-wrap">
                        {faceBoxes.map((f, i) => (
                          <ChipToggle
                            key={f.id}
                            size="sm"
                            selected={f.enabled}
                            icon={<span>👁</span>}
                            onClick={() => setFaceEnabled(f.id, !f.enabled)}
                            title={f.enabled ? t('faces.on_tip') : t('faces.off_tip')}
                          >
                            {t('faces.face_n', { n: t.num(i + 1) })}
                          </ChipToggle>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {faceError && !detectingFaces && (
                  <p className="mt-2 text-[11px] text-red-600 leading-snug dark:text-red-400">{faceError}</p>
                )}

                {!faceError && (
                  <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {detectingFaces
                      ? t('faces.first_use')
                      : t('faces.hint')}
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={() => setSocialOpen((v) => !v)}
              aria-expanded={socialOpen}
              aria-controls={`${foldId}-social`}
              className="w-full flex items-center justify-between gap-2 py-1 group"
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 group-hover:text-slate-700 dark:text-slate-400 dark:group-hover:text-slate-200">
                {t('social.title')}
              </span>
              <span className="flex items-center gap-1.5">
                {socialCrop && (
                  <Chip size="sm">{t('social.active')}</Chip>
                )}
                <span
                  aria-hidden="true"
                  className={[
                    'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300 transition-transform',
                    socialOpen ? 'rotate-90' : ''
                  ].join(' ')}
                >
                  ▶
                </span>
              </span>
            </button>
            {socialOpen && (
              <div id={`${foldId}-social`} className="mt-2 space-y-2.5">
                {socialCrop && (
                  <button
                    type="button"
                    onClick={clearSocialCrop}
                    className={web(`${buttonClass('soft', 'sm')} w-full justify-start`, 'w-full text-left text-[11px] text-orange-700 hover:text-orange-900 bg-orange-50 hover:bg-orange-100 rounded-md px-2 py-1.5 ring-1 ring-orange-200 dark:text-orange-300 dark:hover:text-orange-200 dark:bg-orange-500/10 dark:hover:bg-orange-500/20 dark:ring-orange-500/30 transition-colors')}
                  >
                    {t('social.clear')}
                  </button>
                )}
                {social.map((g) => (
                  <div key={g.group}>
                    {/* A brand name: in English, or Turkish capitals make it LİNKEDIN. */}
                    <div lang="en" className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">{g.group}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {g.items.map((p) => {
                        const isActive = !!socialCrop && target.width === p.width && target.height === p.height
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => applySocialPreset(p.width, p.height)}
                            title={`${p.width} × ${p.height} px`}
                            className={[
                              'px-2 py-1 rounded-md border text-[11px] font-medium transition-colors',
                              isActive
                                ? 'border-orange-500 bg-orange-50 text-orange-700 ring-1 ring-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300'
                                : 'border-slate-200 text-slate-600 hover:border-orange-400 hover:bg-orange-50/40 dark:border-slate-700 dark:text-slate-300 dark:hover:border-orange-500 dark:hover:bg-orange-500/10'
                            ].join(' ')}
                          >
                            {socialName(p.id, p.label)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {t('social.hint')}
                </p>
              </div>
            )}
          </div>

          {/* Export — one button and a caret, the shape Universal QR's export
              card took (2026-08-29, owner ask). Downloading with the defaults
              is a single press; format, quality, the batch ZIP and the backup
              dialog live behind the caret, where they used to be a
              permanently-open "Format & quality" disclosure plus two more
              buttons stacked under the download. The homepage "Convert" entry
              opens the menu and rings the card instead of that section. */}
          <div
            className={[
              // ⚠️ On a phone (the stacked layout, below lg) this card comes
              // FIRST, straight under the preview: last in the column, Download
              // sat ~1,100px down on a 390×844 screen (James, 2026-10-09).
              'space-y-2 pt-2 border-t border-slate-200 transition-colors dark:border-slate-800 max-lg:order-first max-lg:border-t-0 max-lg:pt-0',
              convertMode ? 'rounded-lg ring-2 ring-orange-500/60 bg-orange-50/50 -mx-1.5 px-1.5 pb-1.5 dark:bg-orange-500/10' : ''
            ].join(' ')}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('output.title')}</h2>
              {convertMode && (
                <Chip size="sm">{t('output.convert')}</Chip>
              )}
            </div>
            {/* The figure the export will produce: a record carrying a value,
                so the suite's Key box on the website (BRANDING.md → Boxes, C),
                its tab saying what it is. The phone keeps its own (Key.tsx). */}
            <div className={web('u-box u-box--key mt-4 bg-slate-50 px-3 pb-2 pt-4 text-[11px] text-slate-600 leading-relaxed dark:bg-slate-800/60 dark:text-slate-300', 'rounded-md bg-slate-50 ring-1 ring-slate-200 px-3 py-2 text-[11px] text-slate-600 leading-relaxed dark:bg-slate-800/60 dark:ring-slate-700 dark:text-slate-300')}>
              {!PHONE && <span className="u-box__key">{t('output.estimated')}</span>}
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">{PHONE ? t('output.estimated') : t('common.size')}</span>
                <span className="font-medium tabular-nums text-slate-800 dark:text-slate-100">
                  {estimate.state === 'ready' && !openingNext
                    ? formatBytes(estimate.bytes)
                    : estimate.state === 'computing' || openingNext
                      ? '…'
                      : '-'}
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span>{target.width}×{target.height} {target.format.replace('image/', '').toUpperCase()}</span>
                {estimate.state === 'ready' && !openingNext && (
                  <span>{sizeChange(t, estimate.bytes, selected.bytes)}</span>
                )}
              </div>
            </div>

            <div ref={exportWrapRef} className="relative">
              <div className="flex">
                <button
                  type="button"
                  onClick={exportSelected}
                  disabled={exporting}
                  className={web(`${buttonClass('primary')} flex-1 justify-start rounded-r-none disabled:cursor-wait`, 'flex-1 h-10 rounded-l-lg bg-orange-700 hover:bg-orange-800 text-white font-medium shadow-sm disabled:opacity-60 disabled:cursor-wait transition-colors')}
                >
                  <Key phone={null}><DownloadIcon /></Key>
                  {exporting ? t('output.exporting') : t('output.download', { format: FORMAT_LABEL[target.format] })}
                </button>
                <button
                  type="button"
                  onClick={toggleExportMenu}
                  aria-haspopup="menu"
                  aria-expanded={exportMenuOpen}
                  aria-label={t('output.more')}
                  title={t('output.more_tip')}
                  // The split's caret: the same primary, joined on (one outline).
                  className={web(`${buttonClass('primary')} shrink-0 w-11 px-0 -ml-px rounded-l-none`, 'shrink-0 inline-flex h-10 w-11 items-center justify-center rounded-r-lg border-l border-orange-800/40 bg-orange-700 hover:bg-orange-800 text-white shadow-sm transition-colors')}
                >
                  <svg
                    viewBox="0 0 20 20"
                    className={['w-4 h-4 transition-transform', exportMenuOpen ? 'rotate-180' : ''].join(' ')}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 7.5l5 5 5-5" />
                  </svg>
                </button>
              </div>

              {exportMenuOpen && !PHONE && (
                <div
                  role="menu"
                  className={[
                    // Dark: one step up from the slate-900 panel it floats
                    // over, the same lift the SDK's own dropdowns take.
                    'absolute right-0 z-20 w-full overflow-hidden rounded-xl border border-slate-200 bg-white py-2 shadow-lg dark:border-slate-700 dark:bg-slate-800 dark:shadow-black/50',
                    exportMenuUp ? 'bottom-full mb-2' : 'mt-2'
                  ].join(' ')}
                >
                  {exportMenuItems}
                </div>
              )}
            </div>
            {!PHONE && <SendToApp to="pdf" from="images" files={filesForPdf} />}
            {batchSkipped.length > 0 && (
              <BatchSkippedNotice names={batchSkipped} onDismiss={() => setBatchSkipped([])} />
            )}
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span aria-hidden="true">🔒</span>
              {t('output.stripped')}
            </p>
            {lastResult && (
              <div className={web('u-box u-box--key mt-4 text-[11px] text-slate-500 bg-slate-50 px-3 pb-2 pt-4 leading-relaxed dark:text-slate-400 dark:bg-slate-800/60', 'text-[11px] text-slate-500 bg-slate-50 rounded-md px-3 py-2 leading-relaxed dark:text-slate-400 dark:bg-slate-800/60')}>
                {/* The last download's result (Boxes C · key, neutral). */}
                {!PHONE && <span className="u-box__key">{t('output.last')}</span>}
                {t.rich('output.saved', {
                  size: <span className="font-medium text-slate-700 dark:text-slate-200">{lastResult.width}×{lastResult.height}</span>,
                  bytes: <span className="font-medium text-slate-700 dark:text-slate-200">{formatBytes(lastResult.bytes)}</span>,
                  change: sizeChange(t, lastResult.bytes, selected.bytes)
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {exportMenuOpen && PHONE && (
        <BottomSheet label={t('output.options')} onClose={closeExportMenu}>
          <div className="rounded-2xl border border-slate-200 bg-white py-3 dark:border-slate-700 dark:bg-slate-800">
            {exportMenuItems}
          </div>
        </BottomSheet>
      )}
    </div>
  )
}

type Estimate =
  | { state: 'idle' }
  // `previewUrl` carries the LAST good encoded preview through a recompute, so
  // changing a setting (format, quality, size) on a committed crop keeps showing
  // the cropped result instead of flashing the full source stretched to the crop
  // size. Null when the source image itself changed (nothing valid to hold).
  | { state: 'computing'; previewUrl: string | null }
  // `forKey` names the image and settings it was encoded for (`estimateKey`):
  // for one render after a change it is still the OLD target's figure.
  | { state: 'ready'; bytes: number; previewUrl: string; forKey: string; width: number; height: number; fits: boolean }
  | { state: 'error' }

/** Which image and output settings an estimate was encoded for. */
function estimateKey(image: SourceImage, target: ResizeTarget): string {
  return `${image.objectUrl}|${target.width}x${target.height}|${target.format}|${target.quality}|${target.allowTransparency}|${target.maxBytes ?? 0}`
}

/**
 * Debounced live encode of the currently-selected image at the current output
 * settings. Returns the resulting byte count for size estimation and a
 * preview object URL so the preview pane can reflect the chosen quality.
 *
 * The decoded HTMLImageElement is cached per selected image so each setting
 * tweak only pays the encode cost, not the decode cost.
 */
function useEncodedPreview(
  selected: SourceImage | null,
  target: ResizeTarget | null,
  socialCrop: SourceCrop | null,
  bgFill: string | null,
  enabled: boolean,
  redactions: RedactBox[]
): Estimate {
  const [estimate, setEstimate] = useState<Estimate>({ state: 'idle' })
  // `blobUrl` is the decoder's own URL from loadImage — distinct from `url`,
  // the image's objectUrl it is keyed on — and has to be revoked when the
  // decoded source is dropped. It used to be discarded on the spot, leaking a
  // URL (and pinning a whole cut-out or blur bake in memory) per source change.
  const sourceRef = useRef<{ url: string; image: HTMLImageElement; blobUrl: string } | null>(null)
  const dropSource = () => {
    if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.blobUrl)
    sourceRef.current = null
  }
  const previewUrlRef = useRef<string | null>(null)
  // Geometry (image + crop region) the held preview was encoded for. A held
  // preview may only be shown through a recompute when the geometry is unchanged
  // (a pure format/quality/resolution change). If the crop is added, removed or
  // resized, the held preview is the WRONG shape for the new target, so we drop
  // it and fall back to the true source — e.g. removing a crop must not briefly
  // "zoom into" the old cropped preview stretched to full size.
  const geomKeyRef = useRef<string | null>(null)

  // Cache the decoded source by objectUrl, not id: cropping replaces the
  // image's file/objectUrl in place while keeping the same id, so keying on id
  // would re-encode the stale (pre-crop) bitmap and the preview would never
  // update until the cropper was reopened.
  const surl = selected?.objectUrl ?? null
  const tw = target?.width ?? 0
  const th = target?.height ?? 0
  const tf = target?.format ?? 'image/jpeg'
  const tq = target?.quality ?? 1
  const ta = target?.allowTransparency ?? true
  const tm = target?.maxBytes ?? 0
  const cx = socialCrop?.x ?? null
  const cy = socialCrop?.y ?? null
  const cw = socialCrop?.width ?? null
  const ch = socialCrop?.height ?? null
  // Identity of the *shape* being previewed (source + crop region), independent
  // of output resolution/format/quality. Only when this is unchanged is a held
  // preview still valid to show during a recompute.
  // The boxes are part of the shape too: a held preview still carrying a box
  // the user has just moved or removed must not stay on screen under it.
  const rsig = redactSignature(redactions)
  const geomKey = surl === null ? null : `${surl}|${cx},${cy},${cw},${ch}|${rsig}`

  // When the underlying image changes identity — most importantly after a crop,
  // which swaps the file + objectUrl while keeping the same id — drop BOTH caches
  // synchronously. Without this, the debounced encode below could still hold the
  // pre-crop decoded bitmap (sourceRef) or the pre-crop encoded blob
  // (previewUrlRef) for a frame, and the preview would flash the full,
  // un-cropped image before the new encode lands. Revoking the stale preview
  // here also forces PreviewArea to fall back to the fresh (cropped)
  // `image.objectUrl` instead of a now-wrong encoded blob. This was the
  // mobile-visible "crop shows briefly, then reverts to the full image" bug —
  // the slower the device, the longer the stale frame was on screen.
  useEffect(() => {
    dropSource()
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    geomKeyRef.current = null
    // Source identity changed — no valid preview to hold, so computing carries null.
    setEstimate((prev) => (prev.state === 'idle' ? prev : { state: 'computing', previewUrl: null }))
  }, [surl])

  useEffect(() => {
    if (!enabled || !selected || !target) {
      setEstimate({ state: 'idle' })
      return
    }
    let cancelled = false
    // Hold the last good preview through the recompute ONLY when the crop
    // geometry is unchanged (a format/quality/resolution tweak) — so a committed
    // crop doesn't blink to the full source, but adding/removing/resizing the
    // crop drops the now-wrong-shape held preview instead of flashing it.
    const held = geomKeyRef.current === geomKey ? previewUrlRef.current : null
    setEstimate({ state: 'computing', previewUrl: held })
    const tid = window.setTimeout(async () => {
      try {
        let source = sourceRef.current
        if (!source || source.url !== selected.objectUrl) {
          const { image, objectUrl } = await loadImage(selected.file)
          if (cancelled) {
            URL.revokeObjectURL(objectUrl)
            return
          }
          dropSource()
          sourceRef.current = { url: selected.objectUrl, image, blobUrl: objectUrl }
          source = sourceRef.current
        }
        const { blob, width, height, fits } = await encodeOutput(source.image, socialCrop, target, target.width, target.height, bgFill, redactions)
        if (cancelled) return
        const url = URL.createObjectURL(blob)
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = url
        geomKeyRef.current = geomKey
        setEstimate({ state: 'ready', bytes: blob.size, previewUrl: url, forKey: estimateKey(selected, target), width, height, fits })
      } catch (err) {
        if (!cancelled) {
          console.error('Encode preview failed', err)
          setEstimate({ state: 'error' })
        }
      }
    }, 220)
    return () => {
      cancelled = true
      window.clearTimeout(tid)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, surl, tw, th, tf, tq, ta, tm, cx, cy, cw, ch, bgFill, rsig])

  useEffect(() => () => {
    dropSource()
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
  }, [])

  return estimate
}

interface PreviewAreaProps {
  image: SourceImage
  target: ResizeTarget
  crop: SourceCrop | null
  socialCrop: SourceCrop | null
  previewUrl: string | null
  onSetCrop: (rect: { x: number; y: number; width: number; height: number } | null) => void
  onMoveSocialCrop: (x: number, y: number) => void
  redactBoxes: RedactBox[]
  /** "Draw boxes" mode: the RedactEditor takes the pane over from the crop tools. */
  redacting: boolean
  redactFill: string
  selectedRedactId: string | null
  onAddRedact: (rect: { x: number; y: number; width: number; height: number }) => void
  onUpdateRedact: (id: string, rect: { x: number; y: number; width: number; height: number }) => void
  onRemoveRedact: (id: string) => void
  onSelectRedact: (id: string | null) => void
  onRedactDone: () => void
}

/**
 * Preview pane.
 *   - socialCrop active → pannable crop window (SocialCropOverlay)
 *   - otherwise → encoded-output preview with the live free-form CropOverlay
 *     layered on top (transparent until the user draws a crop, then it shows
 *     the source so the selection can be moved/resized).
 */
function PreviewArea({
  image,
  target,
  crop,
  socialCrop,
  previewUrl,
  onSetCrop,
  onMoveSocialCrop,
  redactBoxes,
  redacting,
  redactFill,
  selectedRedactId,
  onAddRedact,
  onUpdateRedact,
  onRemoveRedact,
  onSelectRedact,
  onRedactDone
}: PreviewAreaProps) {
  const t = useT()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  // Whether the active crop has been accepted. While a crop is being edited
  // (set but not committed) the encoded-output preview below is hidden, so it
  // can't peek out from behind the full-size source the CropOverlay draws.
  const [committed, setCommitted] = useState(false)
  useEffect(() => {
    if (!crop) setCommitted(false)
  }, [crop])

  useLayoutEffect(() => {
    const el = wrapperRef.current
    if (!el) return
    function update() {
      const node = wrapperRef.current
      if (!node) return
      setBox({ w: node.clientWidth, h: node.clientHeight })
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const PADDING = 48
  const availW = Math.max(1, box.w - PADDING)
  const availH = Math.max(1, box.h - PADDING)
  const fitScale = box.w && box.h
    ? Math.min(1, Math.min(availW / target.width, availH / target.height))
    : 1
  const displayW = Math.max(1, Math.round(target.width * fitScale))
  const displayH = Math.max(1, Math.round(target.height * fitScale))
  const pct = Math.round(fitScale * 100)
  // Where that preview lands in the pane. The img is centred in a padded box
  // that fills the pane, and the padding is symmetric, so centring in the pane
  // gives the same answer. CropOverlay needs it because on a committed crop
  // that box IS the crop region on screen — it hangs the adjust handles and the
  // crop-within-a-crop off it.
  const resultRect = box.w && box.h
    ? { left: (box.w - displayW) / 2, top: (box.h - displayH) / 2, width: displayW, height: displayH }
    : null
  // Changing the crop invalidates the encoded preview (it is the wrong shape
  // now), and the next one is a debounce + an encode away. Falling back to the
  // source in the meantime drew the WHOLE photo squashed into the crop-shaped
  // box — the "full image stretched to the crop size, then it flashes to the
  // right crop" every time a crop was adjusted. Show the crop region cut out of
  // the source with CSS instead: same picture the encode is about to produce,
  // on screen immediately, so there is nothing to flash away from.
  //
  // While boxes are being drawn the social crop is shown the same way — as its
  // result, not the pannable whole-photo window — so `shownCrop` covers both.
  const shownCrop = crop ?? (redacting ? socialCrop : null)
  const cropFallback = !previewUrl && shownCrop && shownCrop.width > 0 && shownCrop.height > 0
    ? (() => {
        const kx = displayW / shownCrop.width
        const ky = displayH / shownCrop.height
        return {
          backgroundImage: `url(${image.objectUrl})`,
          backgroundSize: `${image.width * kx}px ${image.height * ky}px`,
          backgroundPosition: `${-shownCrop.x * kx}px ${-shownCrop.y * ky}px`,
          backgroundRepeat: 'no-repeat'
        }
      })()
    : null
  // The part of the source the result preview shows, and so what redaction
  // boxes are mapped through to sit over it.
  const region: SourceCrop = shownCrop ?? { x: 0, y: 0, width: image.width, height: image.height }
  const showResult = !crop || committed || redacting

  return (
    // `checker-pane`: the pasteboard goes dark with the theme (index.css). The
    // preview <img> below keeps its own white ground and its pixels in both.
    <div ref={wrapperRef} className="relative flex flex-1 min-h-[55vh] lg:min-h-0 overflow-hidden checker-bg checker-pane">
      {socialCrop && !redacting ? (
        <SocialCropOverlay image={image} crop={socialCrop} onMove={onMoveSocialCrop} redactBoxes={redactBoxes} />
      ) : (
        <>
          {/* Encoded-output preview at the TARGET size. Hidden while a crop is
              being edited — the CropOverlay draws the full-size source then, and
              showing both at once made the target-size preview peek out behind
              it ("two overlapping images"). Shown again once the crop is
              committed, so the cropped result previews through. */}
          {showResult && (
            <div className="relative flex flex-1 min-h-0 items-center justify-center p-6">
              {cropFallback ? (
                <div
                  role="img"
                  aria-label={image.name}
                  data-preview="crop-fallback"
                  style={{ width: displayW, height: displayH, ...cropFallback }}
                  className="block shadow-lg ring-1 ring-slate-200 bg-white dark:ring-slate-700"
                />
              ) : (
                <img
                  src={previewUrl ?? image.objectUrl}
                  alt={image.name}
                  draggable={false}
                  style={{ width: displayW, height: displayH }}
                  className="block object-fill shadow-lg ring-1 ring-slate-200 bg-white dark:ring-slate-700"
                />
              )}
            </div>
          )}
          {!crop && !redacting && (
            <div className="absolute bottom-3 right-3 pointer-events-none flex items-center gap-2">
              <span className="bg-slate-900/85 text-white text-[11px] font-medium tabular-nums px-2 py-1 rounded-md">
                {target.width} × {target.height}
              </span>
              <span
                className={[
                  'text-[11px] font-medium tabular-nums px-2 py-1 rounded-md',
                  pct >= 100 ? 'bg-orange-700 text-white' : 'bg-slate-900/85 text-white'
                ].join(' ')}
                title={pct >= 100 ? t('panel.actual_tip') : t('panel.scaled_tip')}
              >
                {pct >= 100 ? '1:1' : t.pct(pct)}
              </span>
            </div>
          )}
          {/* The boxes over the result. Always drawn here as well as painted
              into the encode: a re-encode is a debounce away, and in the gap
              the picture underneath must never show what a box covers. */}
          {showResult && resultRect && !redacting && (
            <RedactBoxesView boxes={redactBoxes} view={viewFor(region, resultRect)} clip={resultRect} />
          )}
          {redacting ? (
            resultRect && (
              <RedactEditor
                imageWidth={image.width}
                imageHeight={image.height}
                region={region}
                rect={resultRect}
                boxes={redactBoxes}
                selectedId={selectedRedactId}
                fill={redactFill}
                onAdd={onAddRedact}
                onUpdate={onUpdateRedact}
                onRemove={onRemoveRedact}
                onSelect={onSelectRedact}
                onDone={onRedactDone}
              />
            )
          ) : (
            <CropOverlay
              image={image}
              crop={crop}
              onChange={onSetCrop}
              committed={committed}
              onCommittedChange={setCommitted}
              resultRect={resultRect}
              redactBoxes={redactBoxes}
            />
          )}
        </>
      )}
    </div>
  )
}

/** A limit in KB as it was asked for: "200 KB", "2 MB". */
function limitLabel(t: Translator, kb: number): string {
  return kb >= 1000 && kb % 100 === 0
    ? t('common.bytes_mb', { n: t.dec(kb / 1000, kb % 1000 ? 1 : 0) })
    : t('common.bytes_kb', { n: t.num(kb) })
}

/** "40% smaller", or "25% bigger" — never "-25% smaller". */
function sizeChange(t: Translator, after: number, before: number): string {
  const pct = Math.round((1 - after / before) * 100)
  if (pct > 0) return t('output.smaller', { pct: t.pct(pct) })
  if (pct < 0) return t('output.bigger', { pct: t.pct(-pct) })
  return t('output.same')
}
