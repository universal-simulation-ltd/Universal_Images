import { useEffect, useRef, useState } from 'react'
import { DropAnywhere, DropRing, buttonClass, phoneAlert, PrivacyNote, useFileDrop } from '@unisim/sdk'
import DropWatermark from './DropWatermark'
import { web } from '../Key'
import { PHONE } from '../../native/shell'
import { useImageStore } from '../../stores/imageStore'
import ImageIllustration from './ImageIllustration'
import { CONTAINER } from '../../lib/layout'
import { useThemeStore } from '../../stores/themeStore'
import { useT, type MessageKey } from '../../i18n'
// The third column of the closing grid. These are not features, they are the
// answer to "what does it cost me when it isn't money", so each one names the
// thing it is refusing — a struck-through cloud, eye and megaphone — rather than
// wearing the tick its neighbours do. Lucide's `cloud-off` / `eye-off` /
// `megaphone-off` outlines, drawn inline rather than typed as characters: a lone
// symbol falls back to whatever font happens to carry it.
//
// ⚠️ Twin of `PROMISES` in Universal PDF's LandingPage — the same three claims,
// in the same shape, deliberately. Change one and change the other; they are the
// suite making one promise, and two apps disagreeing about it would be worse
// than the duplication.
const PROMISES: { claim: MessageKey; paths: string[] }[] = [
  {
    claim: 'landing.no_uploads',
    paths: [
      'M5.78 5.78A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.3-.19',
      'M21.53 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7 7 0 0 0 10 5.07',
      'M2 2l20 20'
    ]
  },
  {
    claim: 'landing.no_scraping',
    paths: [
      'M9.88 9.88a3 3 0 1 0 4.24 4.24',
      'M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68',
      'M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61',
      'M2 2l20 20'
    ]
  },
  {
    claim: 'landing.no_ads',
    paths: [
      'M9.26 9.26 3 11v3l14.14 3.14',
      'M21 15.34V6l-7.31 2.03',
      'M11.6 16.8a3 3 0 1 1-5.8-1.6',
      'M2 2l20 20'
    ]
  }
]


export default function LandingPage() {
  const t = useT()
  // Set when the user arrives via "Convert" — the next picked files open the
  // editor with the Format & quality section expanded + highlighted.
  const convertIntentRef = useRef(false)
  const addFiles = useImageStore((s) => s.addFiles)
  const setConvertMode = useImageStore((s) => s.setConvertMode)
  const [loadingExample, setLoadingExample] = useState(false)
  const theme = useThemeStore((s) => s.effective)

  // The picker mechanics come from the SDK (shared with Compress, Converter and
  // the rest), so re-picking the same file still fires. The circle itself is the
  // click target; the two buttons below open the same picker with a different
  // intent through `openPicker`.
  //
  // `pageWide`: the circle is where to aim, not where you have to land. It
  // replaces the `window` listener App.tsx used to keep for this, and with it the
  // stopPropagation wrappers this zone needed to stop that listener adding the
  // same files a second time — the hook skips any drop that landed inside a
  // `data-unisim-dropzone`, which this is.
  const picker = useFileDrop({
    onFiles: async (files) => {
      setConvertMode(convertIntentRef.current)
      convertIntentRef.current = false
      await addFiles(files)
    },
    accept: 'image/*,.heic,.heif,.svg',
    pageWide: true,
    label: t('landing.drop_label'),
  })

  function openPicker(convert: boolean) {
    convertIntentRef.current = convert
    picker.open()
  }

  // Opening from the circle is always a plain open, so it clears the intent
  // first: "Convert" sets the flag *before* its picker appears, and cancelling
  // that dialog would otherwise leave it set — the next click or drop would then
  // arrive in the editor with Format & quality expanded, for no reason the user
  // could see.
  function clearConvertIntent() {
    convertIntentRef.current = false
  }

  // A drop is always a plain open, and since `pageWide` the drop no longer has to
  // land on the circle to happen — so the intent is cleared the moment a file
  // drag enters the PAGE rather than on the zone's own drop handler, which a
  // dropped-in-the-margin file never reaches.
  useEffect(() => {
    if (picker.over) clearConvertIntent()
  }, [picker.over])

  async function loadExample() {
    if (loadingExample) return
    setLoadingExample(true)
    try {
      const url = `${import.meta.env.BASE_URL}Example_Image.jpg`
      const res = await fetch(url)
      if (!res.ok) throw new Error(t('landing.example_status', { status: res.status }))
      const blob = await res.blob()
      const file = new File([blob], 'Example_Image.jpg', {
        type: blob.type || 'image/jpeg'
      })
      await addFiles([file])
    } catch (err) {
      console.error(err)
      phoneAlert(t('landing.example_failed', { message: (err as Error).message }))
    } finally {
      setLoadingExample(false)
    }
  }

  return (
    <div className="h-full overflow-auto">
      <div className="min-h-full flex items-center">
        <div className={`${CONTAINER} py-8 lg:py-14`}>
          <div className="grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
            <div className="flex flex-col items-center lg:items-start gap-4 order-2 lg:order-1">
              <ImageIllustration />
            </div>

            <div className="order-1 lg:order-2">
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Universal Images,
                <br />
                {t.rich('landing.headline', {
                  em: <span className="text-orange-600 dark:text-orange-500">{t('landing.headline_em')}</span>,
                })}
              </h1>
              {/* What it does and where it happens, in the first line read —
                  the headline is the suite's promise shape and says neither.
                  "On your device" is the PrivacyNote's claim in short: that
                  note sits under the card, below the fold on most screens. */}
              <p className="mt-3 text-slate-600 max-w-md dark:text-slate-300">
                {t(PHONE ? 'landing.lead_phone' : 'landing.lead')}
              </p>

              {/* The front door is where images come in, with nothing in
                  frame yet: the suite's Viewfinder box, empty (BRANDING.md →
                  Boxes, D), all four corners muted and no outline. It keeps its
                  white fill, which the drop circle is drawn for. The phone app
                  keeps its own card (see Key.tsx). */}
              <div className={web('@container u-box u-box--frame u-box--empty mt-7 bg-white rounded-lg p-5 sm:p-6 text-left dark:bg-slate-900', '@container mt-7 bg-white border border-slate-200 rounded-2xl shadow-sm p-5 sm:p-6 dark:bg-slate-900 dark:border-slate-800')}>
                {/* The suite's shared drop circle (`DropRing` + `useFileDrop`
                    from @unisim/sdk) rather than a copy, so this is the same
                    front door Universal Compress, PDF and the Converter's All
                    tab open on. It replaced a dashed rectangle: one look for
                    "drop a file here" across the suite. Always `idle` — nothing
                    runs on this page, and a busy chase on an empty page reads as
                    "still loading".

                    The drag handlers used to stop the event so App.tsx's own
                    `window` listener would not put the same files through
                    `addFiles` twice. That listener is gone — this zone is
                    `pageWide` now, and the hook recognises its own zones by the
                    `data-unisim-dropzone` marker it spreads on, so a drop that
                    lands here is never picked up a second time.

                    ⚠️ No `dark:` on anything inside the ring. DropRing paints
                    its interior #ffffff in BOTH themes, so the copy on it has
                    to stay dark ink on white whatever the page is doing. */}
                <div className="flex flex-col items-center">
                  <div
                    {...picker.dropzoneProps}
                    onClick={() => { clearConvertIntent(); picker.dropzoneProps.onClick?.() }}
                    onKeyDown={(e) => { clearConvertIntent(); picker.dropzoneProps.onKeyDown?.(e) }}
                    className={`relative w-full max-w-[260px] cursor-pointer rounded-full transition-transform focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-600 ${
                      picker.over ? 'scale-[1.02]' : ''
                    }`}
                  >
                    <DropRing size="100%" over={picker.over} motion="idle" watermark={<DropWatermark />}>
                      <svg
                        viewBox="0 0 24 24"
                        className={`mb-1 h-9 w-9 ${picker.over ? 'text-orange-500' : 'text-slate-400'}`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        {/* A framed picture — sun and hillside. The thing you
                            drop, not an upload tray. Nothing is uploaded. */}
                        <rect x="3" y="4" width="18" height="16" rx="2" />
                        <circle cx="8.5" cy="9.5" r="1.5" />
                        <path d="M21 15.5 16 11l-8 8" />
                      </svg>
                      <span className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
                        {/* Nothing is dropped or clicked on a phone. */}
                        {PHONE ? t('landing.choose_photos') : picker.over ? t('landing.drop_open') : t('landing.drop_here')}
                      </span>
                      {/* What it takes, on the circle itself — Compress and the
                          Converter both say so here, and until now this one
                          only said it once a drag was already under way. */}
                      <span className="text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                        JPEG · PNG · WebP · HEIC · GIF
                      </span>
                      {!PHONE && <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{t('landing.click_to_browse')}</span>}
                    </DropRing>
                  </div>
                  <input {...picker.inputProps} className="hidden" />
                </div>

                {/* Try-the-sample first, then the "or" divider, then the tool
                    that does something to your own file — the same order
                    Universal PDF reads in (example / recents, or, 1 Click
                    Compress). Convert &amp; compress was above the divider here,
                    which put a second ask for a file directly under the circle
                    and left the one thing you can press with nothing in hand
                    at the bottom of the card. */}
                <button
                  type="button"
                  onClick={loadExample}
                  disabled={loadingExample}
                  className={web(`${buttonClass()} mt-5 w-full disabled:cursor-wait`, 'mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 hover:border-orange-400 hover:bg-orange-50/40 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200 dark:hover:border-orange-500 dark:hover:bg-orange-500/10 disabled:opacity-60 disabled:cursor-wait transition-colors')}
                >
                  <span aria-hidden="true">🧪</span>
                  {loadingExample ? t('landing.loading_example') : t('landing.try_example')}
                </button>

                <div className="mt-4 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                  <span>{t('landing.or')}</span>
                  <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                </div>

                <button
                  type="button"
                  onClick={() => openPicker(true)}
                  className={web(`${buttonClass()} mt-3 w-full`, 'mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 hover:border-orange-400 hover:bg-orange-50/40 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200 dark:hover:border-orange-500 dark:hover:bg-orange-500/10 transition-colors')}
                >
                  <span aria-hidden="true">🔄</span>
                  {/* Suite buttons don't wrap: on a phone the tail ran past the
                      button's edge, so below `sm` it says just the action. */}
                  <span>{t('landing.convert')}<span className="hidden sm:inline">{t('landing.convert_tail')}</span></span>
                </button>

                {/* Universal PDF's closing grid, in the same shape (2026-08-29).
                    The six on the left used to name CAPABILITIES — "S / M / L
                    presets", "Aspect-ratio locked" — which answers a question
                    nobody arriving on the page is asking yet. Each now ends
                    "for free" instead, because that IS the question, and one
                    "all free" heading over a list does not answer it the way
                    the word next to each item does.

                    ⚠️ The layout follows the CARD's width (`@container` on the
                    card, `@min-[…]` here), not the viewport's. From `lg` the
                    card is half the page, so a viewport breakpoint handed the
                    three columns — which need ~552px — to a card with 398px
                    inside at 1024 and 526px at its widest: they ran out past
                    the card's right edge on every desktop (2026-09-14). Measured
                    on the Mac's system font:
                      - under 24rem (phones): one column, all nine;
                      - 24rem up (every desktop): the six in two columns, the
                        three promises on a line of their own beneath — ~383px;
                      - 36rem up (tablets): three columns, the promises in the
                        third via `grid-cols-subgrid`, so all three share one
                        `justify-between` and sit evenly spaced.

                    ⚠️ `auto` tracks + `justify-between`, NOT `max-content` and
                    NOT equal thirds. This app's claims are much longer than
                    Universal PDF's — "Redact (AI) image faces for free" is half
                    again "Sign PDF for free" — so equal thirds broke the middle
                    column onto two lines, and `max-content` never shrinks, which
                    is how it overflowed. `auto` sizes to the text when it fits
                    and wraps instead of overflowing when a wider font (Segoe UI
                    on Windows) doesn't.

                    ⚠️ `grid-flow-col` + `grid-rows-3` fills DOWN each column, so
                    the DOM order below IS the column order. */}
                <div className="mt-5 grid gap-x-3 gap-y-2 text-xs text-slate-600 dark:text-slate-300 @min-[36rem]:grid-cols-[repeat(3,auto)] @min-[36rem]:justify-between">
                <ul className="grid gap-x-3 gap-y-2 @min-[24rem]:grid-cols-[repeat(2,auto)] @min-[24rem]:grid-rows-3 @min-[24rem]:grid-flow-col @min-[24rem]:justify-between @min-[36rem]:col-span-2 @min-[36rem]:grid-cols-subgrid">
                  {([
                    'landing.free_edit',
                    'landing.free_resize',
                    'landing.free_convert',
                    'landing.free_background',
                    'landing.free_faces',
                    'landing.free_metadata'
                  ] as const).map((claim) => (
                    <li key={claim} className="flex items-center gap-2 pl-2 @min-[36rem]:pl-4">
                      <span className="text-orange-700 dark:text-orange-400" aria-hidden="true">✓</span>
                      {t(claim)}
                    </li>
                  ))}
                </ul>
                <ul className="grid gap-x-3 gap-y-2 @min-[24rem]:flex @min-[24rem]:justify-between @min-[36rem]:grid">
                  {PROMISES.map(({ claim, paths }) => (
                    <li key={claim} className="flex items-center gap-2 pl-2 @min-[36rem]:pl-4">
                      <svg
                        viewBox="0 0 24 24"
                        className="w-3.5 h-3.5 shrink-0 text-orange-700 dark:text-orange-400"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        {paths.map((d) => <path key={d} d={d} />)}
                      </svg>
                      {t(claim)}
                    </li>
                  ))}
                </ul>
                </div>
              </div>

              {/* Under the card, outside the box — the suite's placement.
                  `theme` is the RESOLVED one: the SDK cannot see the `.dark`
                  class this page uses, and 'system' has to arrive as a colour. */}
              <PrivacyNote
                className="mt-4"
                theme={theme}
                repo="https://github.com/universal-simulation-ltd/Universal_Images"
                proof="https://github.com/universal-simulation-ltd/Universal_Images/blob/main/PRIVACY.md"
                subject="Your images"
                plural
              />
            </div>
          </div>
        </div>
      </div>

      {/* The other half of `pageWide` — the circle lights up wherever the drag
          is, and this says why, in the margin where the pointer actually is. */}
      <DropAnywhere
        show={picker.pageOver}
        title={t('landing.drop_open')}
        hint={t('landing.drop_hint', { types: 'JPEG, PNG, WebP, HEIC, GIF' })}
        icon={<span aria-hidden="true">🖼</span>}
      />
    </div>
  )
}
