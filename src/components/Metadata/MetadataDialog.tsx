import { useId, useMemo, useState } from 'react'
import { PhonePage, buttonClass } from '@unisim/sdk'
import { useImageStore } from '../../stores/imageStore'
import { web } from '../Key'
import type { ScrubResult } from '../../lib/metadata'
import { DIALOG_BODY, DIALOG_FOOTER, DIALOG_HEADER, DIALOG_OVERLAY, DIALOG_PANEL } from '../../lib/dialog'
import LocationMap from './LocationMap'
import { useDialog } from '../../lib/useDialog'
import { PHONE } from '../../native/shell'
import { useT } from '../../i18n'
import { errorText } from '../../lib/appError'

// A metadata row. On the website the Key box behind the list paints the fill
// (a row's own square fill would poke out of the box's rounded corners).
const FIELD_ROW = web('px-3 py-2', 'px-3 py-2 bg-white dark:bg-slate-900')

// The "Metadata (identification)" panel. Opened from the badge above the
// preview or from Actions → Metadata. Shows exactly what the selected photo
// says about where, when and on what it was taken, and strips it on request.

interface Props {
  onClose: () => void
}

export default function MetadataDialog({ onClose }: Props) {
  const t = useT()
  const images = useImageStore((s) => s.images)
  const selectedId = useImageStore((s) => s.selectedId)
  const metadataMap = useImageStore((s) => s.metadata)
  const scrubMetadata = useImageStore((s) => s.scrubMetadata)
  const scrubbing = useImageStore((s) => s.scrubbing)
  // Not on the phone, where it is a page (which has its own focus and Escape).
  const dialog = useDialog(onClose, !scrubbing, !PHONE)

  const selected = useMemo(
    () => images.find((i) => i.id === selectedId) ?? null,
    [images, selectedId]
  )
  const meta = selectedId ? metadataMap[selectedId] ?? null : null

  const [infoOpen, setInfoOpen] = useState(false)
  const infoId = useId()
  const [copied, setCopied] = useState(false)
  const [result, setResult] = useState<ScrubResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function onCopyCoordinates(gps: { latitude: number; longitude: number }) {
    try {
      await navigator.clipboard.writeText(`${gps.latitude}, ${gps.longitude}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard access can be refused outright (an insecure origin, a locked
      // down browser). The numbers are on screen to be selected either way.
    }
  }

  async function onScrub() {
    setError(null)
    try {
      setResult(await scrubMetadata())
    } catch (err) {
      setError(errorText(err, t('metadata.failed')))
    }
  }

  if (!selected) return null

  const scrubbed = result?.mode === 'lossless'
  const unsupported = result?.mode === 'unsupported'

  const body = (
    <>
        {/* Everything from here down scrolls; the title above and the actions
            below stay put. The "What is metadata?" disclosure moved INSIDE the
            scroller when the panel was capped to the visible viewport — it is
            content, not chrome, and pinning it cost the fields their room on a
            phone. */}
        <div className={`${DIALOG_BODY} px-5 pb-1 pt-1`}>
          {/* "What is metadata?" behind a small (i) — the panel should be about
              this photo, not a lecture, for anyone who already knows. */}
          <div className="my-3">
            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              aria-expanded={infoOpen}
              aria-controls={infoId}
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-orange-700 dark:text-slate-400 dark:hover:text-orange-400 transition-colors"
            >
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full border border-current flex items-center justify-center text-[10px] font-serif italic leading-none"
              >
                i
              </span>
              {t('metadata.what')}
            </button>
            {infoOpen && (
              <p id={infoId} className="mt-2 text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-lg px-3 py-2.5 dark:text-slate-300 dark:bg-slate-800/60">
                {t('metadata.what_body')}
              </p>
            )}
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 text-red-700 px-4 py-3 text-sm mb-3 dark:bg-red-950/40 dark:text-red-300">{error}</div>
          )}

          {scrubbed && (
            <div className="rounded-lg bg-emerald-50 text-emerald-700 px-4 py-3 text-sm font-medium mb-3 dark:bg-emerald-950/40 dark:text-emerald-300">
              {t.plural('metadata.removed', result!.removedBytes)}
              <span className="block text-[11px] font-normal text-emerald-600 mt-0.5 dark:text-emerald-400">
                {t('metadata.removed_note')}
              </span>
            </div>
          )}

          {unsupported && (
            <div className="rounded-lg bg-amber-50 text-amber-800 px-4 py-3 text-sm mb-3 dark:bg-amber-950/40 dark:text-amber-200">
              {t('metadata.unsupported')}
              <span className="block text-[11px] mt-0.5">
                {t('metadata.unsupported_note')}
              </span>
            </div>
          )}

          {selected.converted && (
            <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2.5 mb-3 dark:text-slate-300 dark:bg-slate-800/60">
              {t('metadata.converted')}
            </p>
          )}

          {!meta && !scrubbed && (
            // Nothing in frame (Boxes D · frame, empty) on the website.
            <div className={web('u-box u-box--frame u-box--empty text-slate-600 px-4 py-6 text-sm dark:text-slate-300', 'rounded-lg bg-slate-50 text-slate-600 px-4 py-3 text-sm dark:bg-slate-800/60 dark:text-slate-300')}>
              {t('metadata.nothing')}
            </div>
          )}

          {meta && (
            <>
              {meta.identifyingCount > 0 && !scrubbed && (
                <div className="rounded-lg bg-amber-50 text-amber-800 px-3 py-2 text-xs mb-3 dark:bg-amber-950/40 dark:text-amber-200">
                  {t.plural('metadata.identifying', meta.identifyingCount)}
                </div>
              )}

              {/* What the file carries: a record of values, so the suite's Key
                  box on the website (BRANDING.md → Boxes, C), its tab naming
                  the record and its standards. The phone keeps its own list. */}
              <div className={web('u-box u-box--key mt-4 p-0 pt-3 bg-white dark:bg-slate-900', '')}>
              {!PHONE && <span className="u-box__key">{t('common.metadata')} · EXIF, IPTC, XMP</span>}
              <dl className={web('divide-y divide-slate-100 dark:divide-slate-800', 'divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden dark:divide-slate-800 dark:border-slate-700')}>
                {meta.fields.map((f) => (
                  <div key={f.key} className={FIELD_ROW}>
                    <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
                      {t(f.label)}
                      {f.identifying && (
                        <span className="text-amber-600 normal-case tracking-normal dark:text-amber-400" title={t('common.can_identify')}>
                          ⚠
                        </span>
                      )}
                    </dt>
                    <dd className="text-sm text-slate-800 break-words tabular-nums dark:text-slate-100">{f.date ? f.date.toLocaleString(t.locale) : f.value}</dd>
                    {f.key === 'gps' && meta.gps && (
                      <dd className="mt-0.5">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('metadata.accuracy')}
                        </span>
                        {/* The map is drawn offline; the button is the only way
                            these coordinates reach anywhere else, and it takes
                            a deliberate press to do it. */}
                        <button
                          type="button"
                          onClick={() => onCopyCoordinates(meta.gps!)}
                          className="ml-1 text-[11px] text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 underline underline-offset-2"
                        >
                          {copied ? t('metadata.copied') : t('metadata.copy')}
                        </button>
                        <LocationMap
                          latitude={meta.gps.latitude}
                          longitude={meta.gps.longitude}
                        />
                      </dd>
                    )}
                  </div>
                ))}
                {meta.hasThumbnail && (
                  <div className={FIELD_ROW}>
                    <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
                      {t('metadata.thumbnail')}
                      <span className="text-amber-600 normal-case tracking-normal dark:text-amber-400" title={t('common.can_identify')}>
                        ⚠
                      </span>
                    </dt>
                    <dd className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('metadata.thumbnail_note')}
                    </dd>
                  </div>
                )}
                {meta.otherCount > 0 && (
                  <div className={FIELD_ROW}>
                    <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium">
                      {t('metadata.other')}
                    </dt>
                    <dd className="text-sm text-slate-800 dark:text-slate-100">
                      {t.plural('metadata.other_count', meta.otherCount)}
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        {t('metadata.other_note')}
                      </span>
                    </dd>
                  </div>
                )}
              </dl>
              </div>
            </>
          )}
        </div>

    </>
  )
  const actions = (
    <>
          <button
            onClick={onClose}
            disabled={scrubbing}
            className={web(buttonClass(), 'px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded text-sm font-medium text-slate-700 disabled:opacity-50 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200')}
          >
            {scrubbed ? t('common.done') : t('common.close')}
          </button>
          {meta && !scrubbed && (
            <button
              onClick={onScrub}
              disabled={scrubbing}
              className={web(buttonClass('primary'), 'px-4 py-2 bg-orange-700 hover:bg-orange-800 text-white rounded text-sm font-medium disabled:opacity-50')}
            >
              {scrubbing ? t('metadata.scrubbing') : t('metadata.scrub')}
            </button>
          )}
    </>
  )

  // The phone app opens this as a page of its own (back on a swipe from the
  // left edge), not a dialog over the editor: see src/native/.
  if (PHONE) {
    return (
      <PhonePage
        title={t('common.metadata')}
        onBack={onClose}
        canGoBack={!scrubbing}
        footer={<div className="flex items-center justify-end gap-2">{actions}</div>}
      >
        <p className="truncate px-5 pt-3 text-xs text-slate-500 dark:text-slate-400">{selected.name}</p>
        {body}
      </PhonePage>
    )
  }

  return (
    <div
      className={`${DIALOG_OVERLAY} bg-black/50`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !scrubbing) onClose()
      }}
    >
      <div {...dialog.panelProps} className={`${DIALOG_PANEL} bg-white rounded-xl shadow-2xl outline-none max-w-md sm:max-h-[85dvh] dark:bg-slate-900 dark:ring-1 dark:ring-slate-800`}>
        <div className={`${DIALOG_HEADER} flex items-start justify-between gap-3 border-b border-slate-100 px-5 pt-5 pb-3 dark:border-slate-800`}>
          <div className="min-w-0">
            <h2 id={dialog.titleId} className="text-lg font-semibold text-slate-900 flex items-center gap-2 dark:text-slate-100">
              <span aria-hidden="true">🏷</span>
              {t('common.metadata')}
            </h2>
            <p className="text-xs text-slate-500 truncate dark:text-slate-400" title={selected.name}>
              {selected.name}
            </p>
          </div>
          {!scrubbing && (
            <button
              onClick={onClose}
              aria-label={t('common.close')}
              className="shrink-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-2xl leading-none w-8 h-8 flex items-center justify-center"
            >
              ×
            </button>
          )}
        </div>

        {body}

        <div className={`${DIALOG_FOOTER} flex items-center gap-2 justify-end border-t border-slate-100 px-5 py-4 dark:border-slate-800`}>
          {actions}
        </div>
      </div>
    </div>
  )
}
