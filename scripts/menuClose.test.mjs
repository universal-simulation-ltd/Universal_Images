// Every Actions row that opens a screen closes the Actions menu first.
//
//   npm run test:menu-close
//
// WHAT THIS IS DEFENDING (James, 2026-09-18: "in images when clicking metadata
// it should auto close the actions menu when clicked to show the metadata
// screen")
//
// The rows in src/components/Header/AppMenu.tsx are ours, but they render
// inside the SDK's Actions dropdown, which <DropdownSurface> portals to <body>
// at z-index 2_147_483_000. Our dialogs are z-[1100] (see lib/dialog.ts, and
// mobileUi.test.mjs for why they are that high). So the menu is ALWAYS painted
// over a dialog a row has just opened — on a phone it covers the dialog's own
// title and close button. `useCloseAppMenu()` from the SDK is the supported way
// out; it is a no-op outside a menu, so it is safe to call unconditionally.
//
// A source assertion rather than a browser run, for the same reason as
// mobileUi.test.mjs: it is cheap enough to keep green forever. The rendered
// behaviour was verified in Playwright at 390×844 on 2026-09-18 — before the
// fix the menu sat over the metadata dialog, after it the dialog is alone.
//
// ⚠️ The picker row is the exception in HOW, not in whether. `Open images…` /
// `Add more images…` must NOT call closeMenu() itself: the <input type="file">
// it drives is rendered by AppMenu, so closing the menu as the picker opens
// unmounts the input while the OS dialog is still up, and the files chosen
// never arrive. Since SDK 0.183.0 the SDK's AppMenuProvider handles it: a click
// that reaches a file input HOLDS the menu's close until the input reports
// `change` or `cancel`, so the menu now closes AFTER the pick (or the cancel),
// with the files already delivered. That row is asserted below so a later
// tidy-up does not "finish the job" with an explicit closeMenu() and break the
// picker.

import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')

let pass = 0
let fail = 0
const ok = (cond, label, detail = '') => {
  if (cond) {
    pass++
    console.log(`  ok   ${label}`)
  } else {
    fail++
    console.log(`  FAIL ${label}${detail ? `\n       ${detail}` : ''}`)
  }
}

const menu = read('src/components/Header/AppMenu.tsx')

console.log('Actions rows that open a screen close the menu first:')

ok(
  /import \{[^}]*\buseCloseAppMenu\b[^}]*\} from '@unisim\/sdk'/.test(menu),
  'useCloseAppMenu is imported from the SDK',
  'the app used to have no handle on the dropdown at all',
)
ok(
  /const closeMenu = useCloseAppMenu\(\)/.test(menu),
  'and called once, at the top of AppMenu',
)

ok(
  /onClick=\{\(\) => \{ closeMenu\(\); setCollageOpen\(true\) \}\}/.test(menu),
  'Make a collage… closes the menu, then opens its screen',
  'setCollageOpen(true) on its own leaves the dropdown on top of the dialog',
)

// Metadata moved into Tune this app ▸ Advanced (SDK 0.308, 2026-12-16). There
// the SDK wraps the app's rows in an <AppMenuProvider close={onClose}>, which
// closes Tune when a [role="menuitem"] row is tapped, and <AdvancedMenuItem>
// renders exactly that. So the row must be an AdvancedMenuItem, must not carry
// data-keep-menu-open, and App.tsx must pass it in through `advanced`.
const app = read('src/App.tsx')
const metaRow = menu.slice(menu.indexOf('export function MetadataRow'))
ok(
  /<AdvancedMenuItem[\s\S]*?onSelect=\{\(\) => setMetadataOpen\(true\)\}/.test(metaRow) && !/data-keep-menu-open/.test(metaRow.slice(0, metaRow.indexOf('\n}\n'))),
  'Metadata is an SDK Advanced row, which closes Tune before its screen opens',
  'a hand-made row here would not be a menuitem, and Tune would stay over the Metadata dialog',
)
ok(
  /advanced[\s\S]{0,200}<MetadataRow/.test(app),
  'App.tsx hands Metadata to Tune this app ▸ Advanced',
)

// The negative control, and a real constraint — see the header.
ok(
  /onClick=\{picker\.open\}/.test(menu),
  'the image picker row opens the file dialog and leaves the close to the SDK',
  'an explicit closeMenu() here unmounts the <input> mid-pick; the SDK closes the menu after the pick instead',
)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
