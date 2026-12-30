// English left in the code instead of in src/i18n.
//
//   npm run test:i18n-hardcoded
//
// Reads every component, store and lib file with the TypeScript parser and
// reports text a person would see: words between tags, a word in an attribute
// that is read out or shown (title, aria-label, label…), an error message, an
// alert, and any other string that reads like a sentence. Comments, console
// lines, class names and imports are not text.
//
// Something that really is the same in every language goes in SAME; a string
// that is data rather than words goes in DATA, with the file it is in.

import { readFileSync, readdirSync } from 'node:fs'
import ts from 'typescript'

const ROOT = new URL('../src/', import.meta.url)

/** Names, formats and units: the same in every language. */
const SAME = new Set([
  'JPEG', 'PNG', 'WebP', 'AVIF', 'HEIC', 'GIF', 'EXIF', 'IPTC', 'XMP', 'px', 'PX', 'GitHub', 'MIT',
  'UNISIM.co.uk', 'Universal Images,', 'Universal Images', 'James Markey MBE', 'UNI·SIM', 'et al.',
  'i', '×', '1:1',
])

/** Files whose strings are data, named elsewhere in the app's language. */
const DATA = {
  'lib/collage.ts': /./, // layout and shape labels, for scripts/collage.test.mjs: named by id in CollageDialog
  'lib/socialPresets.ts': /./, // named by id in ResizePanel
  'lib/redact.ts': /^(Black|White|Grey|Orange)$/, // named by value in ResizePanel
  'lib/metadata.ts': /^[A-Z][A-Za-z]+$/, // EXIF tag names
  'components/Header/AppMenu.tsx': /^Your images$/, // the SDK translates its own privacy subjects
  'components/Landing/LandingPage.tsx': /^(Your images|Example_Image\.jpg)$/,
  'native/screens.tsx': /^Your images$/,
}

/** Attributes whose value a person sees or hears. */
const SHOWN = new Set([
  'title', 'aria-label', 'aria-valuetext', 'aria-description', 'alt', 'placeholder',
  'label', 'sub', 'info', 'hint', 'subject', 'subtitle', 'description', 'text',
])

const words = (s) => s.replace(/&[a-z]+;/g, ' ').trim()
const hasWord = (s) => /[A-Za-zÀ-ž]{2,}/.test(s)
/** "Fit photos", "Could not read", "Done", "Working…": capital first, then lower case. */
const readsLikeText = (s) => /^[^A-Za-z]*[A-Z][a-z’']+(…|\.|:|[ ,].*)?$/.test(s) || /[a-z]{2,} [a-z]{2,} [a-z]{2,}.*[.…?!]$/.test(s)
const known = (s) => words(s).split(/\s*[·,×\d]\s*/).every((part) => SAME.has(part) || SAME.has(`${part},`) || !hasWord(part))

export function scan(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found = []
  const report = (node, text) => {
    const clean = words(text)
    if (!hasWord(clean) || known(clean) || DATA[file]?.test(clean)) return
    const { line } = tree.getLineAndCharacterOfPosition(node.getStart())
    found.push(`src/${file}:${line + 1}  ${JSON.stringify(clean.slice(0, 90))}`)
  }
  const callee = (node) => (ts.isCallExpression(node) || ts.isNewExpression(node)) ? node.expression.getText() : ''

  const walk = (node, ctx) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return
    // console.* is for us; t(), nt() and getT()() take keys.
    if (ts.isCallExpression(node) && /^console\./.test(callee(node))) return
    if (ts.isJsxText(node)) return report(node, node.text)
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText()
      if (/class|style|^d$|^key$|^data-|^id$|^viewBox$|^fill$|^stroke/i.test(name)) return
      if (node.initializer) walk(node.initializer, { shown: SHOWN.has(name) })
      return
    }
    // Inside an attribute that is shown, only a call or a comparison is code.
    if (ts.isBinaryExpression(node) && /===|!==/.test(node.operatorToken.getText())) return
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (ts.isPropertyAssignment(node.parent) && node.parent.name === node) return
      if (ctx.shown ? hasWord(node.text) : readsLikeText(node.text)) report(node, node.text)
      return
    }
    if (ts.isTemplateExpression(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)]
      const whole = parts.join('0')
      if (ctx.shown || ctx.message ? parts.some(hasWord) : readsLikeText(whole)) report(node, whole)
      node.templateSpans.forEach((s) => walk(s.expression, {}))
      return
    }
    let next = ctx
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const name = callee(node)
      // A library's own message is English, so `setError(err.message)` puts
      // English on screen: errorText (lib/appError.ts) is the way.
      if (/^set\w*(Err|Error)$/.test(name) && /\bas Error\)\??\.message|\berr(or)?\??\.message/.test(node.getText())) report(node, node.getText())
      if (/(^|\.)((App)?Error|confirm|alert|phoneAlert)$/.test(name)) next = { shown: true, message: true }
      else next = {}
    }
    ts.forEachChild(node, (child) => walk(child, next))
  }
  walk(tree, {})
  return found
}

const SKIP = /^(i18n|knowledge|generated|data|types)\/|^native\/(strings|appStrings)\.ts$|\.d\.ts$/
const files = readdirSync(ROOT, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.tsx?$/.test(f) && !SKIP.test(f))
const found = files.flatMap((f) => scan(f, readFileSync(new URL(f, ROOT), 'utf8')))

// The scanner itself: each of these must be caught, or a clean run means nothing.
const PLANTED = [
  '<p>Drop images here</p>',
  '<button aria-label="Close" />',
  '<button title={open ? "Hide it" : undefined} />',
  '<b>{on ? "Done" : t("common.close")}</b>',
  '<b>{`Zipping ${n}…`}</b>',
  '<b aria-label={`Remove ${name}`} />',
  '(() => { throw new Error("no image") })()',
  '(() => { throw new AppError("no image") })()',
  '(() => { const label = "Fit photos"; return label })()',
  '(() => { try { go() } catch (err) { setError((err as Error).message) } })()',
  '(() => { try { go() } catch (err) { setError((err as Error)?.message || t("faces.failed")) } })()',
]
const missed = PLANTED.filter((code) => scan('planted.tsx', `const x = ${code}`).length === 0)
const clean = scan('planted.tsx', 'const x = <p className="flex items-center gap-2" title={t("common.close")}>{t("common.done")} · JPEG</p>')
if (missed.length || clean.length) {
  console.error('the scanner is broken:', { missed, clean })
  process.exit(1)
}

if (found.length) {
  console.error(found.map((f) => `  ✗ ${f}`).join('\n'))
  console.error(`\ni18n: ${found.length} hard-coded string(s). Move them to src/i18n/en.ts and every other language.`)
  process.exit(1)
}
console.log(`i18n: no hard-coded English in ${files.length} source files (${PLANTED.length} planted ones all caught)`)
