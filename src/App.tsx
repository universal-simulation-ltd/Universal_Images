import { useEffect, useState } from 'react'
import { DropAnywhere, UniversalAppsNavBar, UpdateNotice, useFileDrop } from '@unisim/sdk'
import AppMenu, { ABOUT, MetadataRow } from './components/Header/AppMenu'
import { useT } from './i18n'
import { KNOWLEDGE_BASE } from './knowledge'
import ProductLogo from './components/Header/ProductLogo'
import LandingPage from './components/Landing/LandingPage'
import ImageGrid from './components/Grid/ImageGrid'
import ResizePanel from './components/Resize/ResizePanel'
import BackupDialog from './components/BackupDialog'
import LoadErrorNotice from './components/LoadErrorNotice'
import MetadataDialog from './components/Metadata/MetadataDialog'
import CollageDialog from './components/Collage/CollageDialog'
import { useImageStore } from './stores/imageStore'
import { useThemeStore } from './stores/themeStore'
import { useSystemBarsStyle } from './lib/systemBars'
import EditShortcuts from './components/Header/EditShortcuts'
import { CONTAINER, EDITOR_CONTAINER } from './lib/layout'
import { PHONE } from './native/shell'
import { ImagesPhoneBar, ImagesPhoneLayers } from './native/PhoneApp'

const REPO_URL = 'https://github.com/universal-simulation-ltd/Universal_Images'

export default function App() {
  const t = useT()
  const images = useImageStore((s) => s.images)
  const loading = useImageStore((s) => s.loading)
  const selectedId = useImageStore((s) => s.selectedId)
  const addFiles = useImageStore((s) => s.addFiles)
  const metadataOpen = useImageStore((s) => s.metadataOpen)
  const setMetadataOpen = useImageStore((s) => s.setMetadataOpen)
  const collageOpen = useImageStore((s) => s.collageOpen)
  const setCollageOpen = useImageStore((s) => s.setCollageOpen)
  const clearAll = useImageStore((s) => s.clearAll)
  // The RESOLVED theme ('system' already turned into light or dark) — what the
  // SDK's bar and its dropdowns take. The preference itself is set from the
  // Actions menu; see stores/themeStore.ts.
  const theme = useThemeStore((s) => s.effective)
  // The native status bar (its strip on Android, and the glyphs) follows it.
  useSystemBarsStyle(theme)

  // Mobile image-picker overlay — hidden by default; shown when user taps the grid button.
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const hasImages = images.length > 0
  useEffect(() => {
    if (!hasImages) setMobileSidebarOpen(false)
  }, [hasImages])

  // Drop images anywhere on the page and they are added — the SDK's `pageWide`,
  // not the hand-rolled `window` listener this used to be. That copy predated the
  // hook and paid its whole cost: a depth counter, a bubble-phase drop handler,
  // and a SECOND capture-phase one whose only job was to clear the overlay after
  // the landing circle stopped the event so one file was not added twice. All
  // three now live once, in `useFileDrop`, which skips any drop that landed
  // inside a `data-unisim-dropzone` rather than asking the zone to stop it.
  //
  // This one covers the EDITOR only. The landing page runs its own page-wide zone
  // around the drop circle, and `disabled` hands the page to it — the hook picks
  // the last-mounted zone that isn't disabled, and the landing page mounts inside
  // this component.
  const pageDrop = useFileDrop({
    onFiles: addFiles,
    clickToBrowse: false,
    pageWide: true,
    disabled: !hasImages,
  })
  // ⚠️ `pageOver` goes true for any page drag whether or not this zone is
  // disabled — the hook lights every page-wide zone and only checks `disabled`
  // when deciding who TAKES the file. Promising a drop that will not be taken is
  // a lie, so the hint is gated on the same condition.
  const showDropHint = pageDrop.pageOver && hasImages

  return (
    // ⚠️ pt-[env(safe-area-inset-top)] is for the native (Capacitor) build, not
    // the web one. Capacitor runs the app in a FULL-SCREEN WKWebView, and
    // index.html asks for `viewport-fit=cover`, so without this the bar renders
    // UNDERNEATH the status bar and Dynamic Island. It matters more here than
    // in most apps because with an image open this bar IS the editor's toolbar
    // — losing its top edge behind the notch takes the edit controls with it.
    // In a browser the inset is 0, so it is a no-op on web and on desktop.
    //
    // The phone app (PHONE) has no navbar at all: its bar pads itself under
    // the status bar, and everything the navbar's dropdowns and dialogs held is
    // a page or a bottom sheet (`src/native/`).
    <div className={`flex flex-col h-full bg-slate-100 dark:bg-slate-950 ${PHONE ? '' : 'pt-[env(safe-area-inset-top)]'}`}>
      {/* With an image open the bar stops being a navbar and becomes the
          editor's toolbar: identity out for a home button, brand claim out for
          the quick edits, and the whole row widened to the viewport so its two
          ends line up with the full-bleed editor below. Universal PDF's
          open-document chrome is the shape being matched.

          `clearAll` for home rather than following productHomeHref: navigating
          would reload and drop the open images anyway, and this brings the
          landing page straight back.

          ⚠️ `actions` is passed on the landing page too, not only once an
          image is open. The cost is that the pill reads "Actions" here instead
          of greeting — which the suite has settled is fine; a BLANK pill is
          what must never ship.

          `themeStore` puts this app's colour scheme override in the SDK's App
          preferences dialog (Follow global / Light / Dark / System, since SDK
          0.143). `theme` stays the RESOLVED value the bar paints with. */}
      {PHONE ? <ImagesPhoneBar /> : <UniversalAppsNavBar
        // Signed in, the bar says whose it is: "Bradley’s Images" ("James’ Images",
        // "My Images" with no name), and Tune this app gets the account area (James, 2026-11-10 rollout).
        // In the app's language; only English says “’s”, and a name ending in s takes the apostrophe alone.
        personalTitle={(name) => {
          if (!name) return t('app.personal_title_mine')
          const title = t('app.personal_title', { name })
          return /s$/i.test(name.trim()) ? title.replace(`${name}’s`, `${name}’`) : title
        }}
        // The account box is Tune this app ▸ Your Universal ID (Call me, App name — "Your …" or the
        // product's own name — email, the hub, Sign out), as BlackBook and PDF; no greeting in the bar
        // (James, 2026-10-30: "make this style the global rule"). Under `noAccounts` (main.tsx) nothing
        // changes on screen until Tune's discreet Sign in brings a session; it matches the rest of the suite.
        accountInTune
        product="images"
        productLogo={<ProductLogo />}
        productHomeHref={import.meta.env.BASE_URL}
        onHome={hasImages ? clearAll : undefined}
        // Below 768px the bar has no room for three buttons (the last one sat
        // under Actions), so there they are in the dock at the foot.
        centre={hasImages ? <div className="hidden md:block"><EditShortcuts /></div> : undefined}
        actions={<AppMenu />}
        // Tune this app ▸ Advanced ▸ Metadata (with an image selected) and the
        // knowledge base at Tune's foot (SDK 0.308.0; they were Actions ▸
        // Advanced).
        advanced={hasImages && selectedId ? <MetadataRow /> : undefined}
        knowledgeBase={KNOWLEDGE_BASE}
        about={ABOUT}
        theme={theme}
        themeStore={useThemeStore}
        suiteSwitcherIconSrc={`${import.meta.env.BASE_URL}unisim-icon.png`}
        contentClassName={hasImages ? EDITOR_CONTAINER : CONTAINER}
      />}

      {/* Renders nothing until this tab is genuinely running superseded code.
          See the SDK's useAppUpdate: an autoUpdate PWA hands the new worker
          control but leaves the running page on its old JavaScript. */}
      <div className={`${hasImages ? EDITOR_CONTAINER : CONTAINER} pt-4 empty:hidden`}>
        <UpdateNotice />
        <LoadErrorNotice />
      </div>

      <main className={`flex-1 min-h-0 flex relative ${PHONE ? 'pb-[env(safe-area-inset-bottom)]' : ''}`}>
        {loading && !hasImages ? (
          <div className="flex-1 flex items-center justify-center text-slate-500 dark:text-slate-400">
            {t('app.decoding')}
          </div>
        ) : hasImages ? (
          <>
            {/* Thumbnail sidebar — always visible on desktop, hidden on mobile */}
            <div className="hidden md:flex shrink-0">
              <ImageGrid />
            </div>

            {/* Editor panel — full-width on mobile since sidebar is hidden */}
            <ResizePanel onShowGrid={() => setMobileSidebarOpen(true)} />

            {/* Mobile image-picker overlay. On the phone app it is a page of
                its own (ImageGrid draws it), so no overlay box here. */}
            {mobileSidebarOpen && PHONE && (
              <ImageGrid mobileExpanded onBack={() => setMobileSidebarOpen(false)} />
            )}
            {mobileSidebarOpen && !PHONE && (
              <div className="absolute inset-0 z-30 flex md:hidden">
                <ImageGrid
                  mobileExpanded
                  onBack={() => setMobileSidebarOpen(false)}
                />
              </div>
            )}
          </>
        ) : (
          <div className="flex-1 min-h-0">
            <LandingPage />
          </div>
        )}
      </main>

      {/* The website at phone width: the way to the image list, docked at the
          foot (BRANDING.md → "On a phone, navigation sits at the bottom"; the
          SDK's u-tabs--dock, which floats above the suite bar at
          var(--u-bar-bottom) and pads <body> by its height — #root is
          height: 100% of body's border-box, so the editor's scroller ends
          above it). It used to be a small grid button in the filename row,
          the only way there. A second tap goes back to the editor. Hidden
          from 768px, where the list is the sidebar; the phone app keeps its
          own button. The quick edits sit beside it, in the thumb's reach. */}
      {hasImages && !PHONE && (
        <div className="u-tabs u-tabs--dock md:hidden" role="group" aria-label={t('app.dock')}>
          <EditShortcuts />
          <button
            type="button"
            className="u-tab"
            aria-pressed={mobileSidebarOpen}
            onClick={() => setMobileSidebarOpen((open) => !open)}
          >
            <svg viewBox="0 0 12 12" className="w-3.5 h-3.5 shrink-0" fill="currentColor" aria-hidden="true">
              <rect x="0.5" y="0.5" width="4.5" height="4.5" rx="0.75" />
              <rect x="7" y="0.5" width="4.5" height="4.5" rx="0.75" />
              <rect x="0.5" y="7" width="4.5" height="4.5" rx="0.75" />
              <rect x="7" y="7" width="4.5" height="4.5" rx="0.75" />
            </svg>
            <span className="tabular-nums">{t('app.all_images_count', { n: t.num(images.length) })}</span>
          </button>
        </div>
      )}

      {/* The website's footer. The phone app's credit is on its About page. */}
      {!hasImages && !loading && !PHONE && (
        <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className={`${CONTAINER} py-4 flex flex-col sm:flex-row items-center gap-3 sm:gap-4 text-xs text-slate-500 dark:text-slate-400`}>
            <span>
              {t.rich('app.footer', {
                heart: (
                  <>
                    <span aria-hidden="true" className="text-orange-600">&hearts;</span>
                    <span className="sr-only">{t('app.footer_love')}</span>
                  </>
                ),
                link: (
                  <a href="https://www.unisim.co.uk" target="_blank" rel="noreferrer" className="text-slate-700 hover:text-orange-700 underline-offset-2 hover:underline dark:text-slate-200 dark:hover:text-orange-400">
                    UNISIM.co.uk
                  </a>
                ),
              })}
            </span>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              aria-label={t('app.github_aria')}
              title={t('app.github_title')}
              className="sm:ml-auto inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition-colors"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5" aria-hidden="true">
                <path d="M12 .5C5.65.5.5 5.65.5 12.02c0 5.09 3.29 9.4 7.86 10.92.57.1.78-.25.78-.55 0-.27-.01-1-.02-1.96-3.2.69-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.7 1.25 3.36.95.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.18 1.18.92-.26 1.91-.39 2.89-.39.98 0 1.97.13 2.89.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.18 1.82 1.18 3.08 0 4.42-2.69 5.39-5.26 5.68.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .3.21.66.79.55 4.57-1.52 7.86-5.83 7.86-10.92C23.5 5.65 18.35.5 12 .5z" />
              </svg>
              <span className="hidden sm:inline">GitHub</span>
            </a>
          </div>
        </footer>
      )}

      {/* The suite's shared page-wide hint, replacing a per-app overlay. Same
          sentence, same orange, but now identical to the one Compress, PDF,
          Video and Signatures show. */}
      <DropAnywhere
        show={showDropHint}
        title={t('app.drop_title')}
        hint="JPEG, PNG, WebP, HEIC, GIF"
        icon={<span aria-hidden="true">🖼</span>}
      />

      <BackupDialog />
      {metadataOpen && <MetadataDialog onClose={() => setMetadataOpen(false)} />}
      {collageOpen && hasImages && <CollageDialog onClose={() => setCollageOpen(false)} />}
      {PHONE && <ImagesPhoneLayers />}
    </div>
  )
}
