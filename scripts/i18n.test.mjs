// Every language has every string, saying it with the same placeholders.
//
//   npm run test:i18n
//
// The types already stop a missing or misspelt key in src/i18n. This checks
// what they cannot: placeholders, plural pairs, empty strings, a long dash
// (James: never in user-facing text), and the phone chrome's own two tables
// (src/native), which are typed loosely. Then the guides, which must call a
// button what the app calls it, and the formatting: file sizes,
// percentages and plurals in each language.

import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { en } from '../src/i18n/en.ts'
import { TRANSLATIONS } from '../src/i18n/languages.ts'
import { makeBasicTranslator, registerLanguages } from '../src/i18n/runtime.ts'
import { countryName } from '../src/i18n/countryNames.ts'
import { APP_STRINGS } from '../src/native/appStrings.ts'

const LANGS = ['fr', 'es', 'it', 'de', 'pt-BR', 'pt-PT', 'tr']
registerLanguages(TRANSLATIONS)

const failures = []
const check = (ok, why) => { if (!ok) failures.push(why) }

const flat = (dict) =>
  Object.fromEntries(Object.entries(dict).flatMap(([ns, keys]) =>
    typeof keys === 'string' ? [[ns, keys]] : Object.entries(keys).map(([k, v]) => [`${ns}.${k}`, v])))
const holes = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join(' ')

/** One table against its English. Returns how many strings it checked. */
function compare(table, english, dicts) {
  const source = flat(english)
  for (const [key, text] of Object.entries(source)) {
    check(!text.includes('—'), `${table} en ${key}: has a long dash`)
    if (/_one$/.test(key)) check(key.replace(/_one$/, '_other') in source, `${table} en ${key}: no matching _other`)
  }
  for (const lang of LANGS) {
    const own = flat(dicts[lang] ?? {})
    for (const [key, text] of Object.entries(source)) {
      const said = own[key]
      if (typeof said !== 'string' || said.trim() === '') { check(false, `${table} ${lang} ${key}: missing`); continue }
      check(holes(said) === holes(text), `${table} ${lang} ${key}: placeholders [${holes(said)}], English has [${holes(text)}]`)
      check(!said.includes('—'), `${table} ${lang} ${key}: has a long dash`)
    }
    for (const key of Object.keys(own)) check(key in source, `${table} ${lang} ${key}: not in English`)
  }
  return Object.keys(source).length
}

const count = compare('src/i18n', en, TRANSLATIONS)
const appCount = compare('src/native/appStrings', APP_STRINGS.en, APP_STRINGS)

// strings.ts imports the SDK, which node cannot load here, so its table is
// lifted out of the source and read on its own.
const chromeSource = readFileSync(new URL('../src/native/strings.ts', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const table = /const CHROME[^=]*= (\{[\s\S]*?\n\})\n/.exec(chromeSource)
assert.ok(table, 'could not find CHROME in src/native/strings.ts')
const CHROME = new Function(`return ${table[1]}`)()
const chromeCount = compare('src/native/strings', CHROME.en, CHROME)

// Every key is used somewhere, so the tables cannot fill with dead strings.
// Collage layouts are looked up by id, and plurals by their stem.
const src = readdirSync(new URL('../src/', import.meta.url), { recursive: true })
  .filter((f) => /\.tsx?$/.test(f) && !/^i18n\/(en|de|es|fr|it|pt-|tr)/.test(f))
  .map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n'))
  .join('\n')
const layouts = new Set([...src.matchAll(/\{ id: '(\w+)', label: '[^']+', slots:/g)].map((m) => `collage.${m[1]}`))
for (const key of Object.keys(flat(en))) {
  const stem = key.replace(/_(one|other)$/, '')
  check(src.includes(`'${key}'`) || src.includes(`'${stem}'`) || layouts.has(key), `src/i18n ${key}: nothing uses it`)
}

// ── The guides ───────────────────────────────────────────────────────────────
// A guide that sends someone to a button or a section has to call it what the
// app does. Apostrophes are straight in the guides and curly in the app.
const NAMED_IN_GUIDES = [
  'redact.title', 'shortcuts.redact', 'shortcuts.blur_faces', 'background.remove', 'metadata.scrub', 'backup.desktop',
]
const plain = (s) => s.replace(/’/g, "'")
for (const lang of ['en', ...LANGS]) {
  const { default: articles } = await import(`../src/knowledge/${lang}.ts`)
  const text = plain(articles.map((a) => `${a.title}\n${a.summary}\n${a.body}`).join('\n'))
  const own = flat(lang === 'en' ? en : TRANSLATIONS[lang])
  for (const key of NAMED_IN_GUIDES) {
    // The English guide says "Strip metadata" for the button "Scrub metadata".
    if (lang === 'en' && key === 'metadata.scrub') continue
    check(text.includes(plain(own[key])), `src/knowledge ${lang}: never says "${own[key]}" (${key}), so it names that control differently`)
    if (lang !== 'en' && own[key] !== flat(en)[key]) {
      check(!text.includes(flat(en)[key]), `src/knowledge ${lang}: uses the English name "${flat(en)[key]}" (${key})`)
    }
  }
}

// ── Formatting ───────────────────────────────────────────────────────────────
// English as it was before there were translations (formatBytes, `${n}%`).
const was = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`
const english = makeBasicTranslator('en-gb')
for (const n of [0, 1, 940, 1023, 1024, 627_000, 1_047_000, 1_048_576, 5_033_164, 48_000_000]) {
  check(english.bytes(n) === was(n), `English file size changed: ${n} is "${english.bytes(n)}", was "${was(n)}"`)
}
check(english.pct(87, '−') === '−87%', `English percentage: ${english.pct(87, '−')}`)

const say = (lang, fn) => fn(makeBasicTranslator(lang))
// No-break spaces count as spaces here.
const same = (got, want, what) => check(got.replace(/[\u00a0\u202f]/g, ' ') === want, `${what}: "${got}", expected "${want}"`)
same(say('de', (x) => x.bytes(5_033_164)), '4,80 MB', 'German file size')
same(say('fr', (x) => x.bytes(627_000)), '612,3 Ko', 'French file size')
same(say('de', (x) => x.pct(40)), '40 %', 'German percentage')
same(say('tr', (x) => x.pct(40)), '%40', 'Turkish percentage')
same(say('pt-BR', (x) => x.pct(40)), '40%', 'Brazilian percentage')
same(say('de', (x) => x.plural('common.images', 1)), '1 Bild', 'German singular')
same(say('de', (x) => x.plural('common.images', 1204)), '1.204 Bilder', 'German plural')
same(say('fr', (x) => x.plural('common.images', 0)), '0 image', 'French zero is singular')
same(say('it', (x) => x.plural('metadata.removed', 3)), 'Metadati rimossi: 3 byte in meno.', 'Italian bytes')

same(countryName('United Kingdom', 'en-GB'), 'United Kingdom', 'English country')
same(countryName('United Kingdom', 'de'), 'Vereinigtes Königreich', 'German country')
same(countryName('Dem. Rep. Congo', 'fr'), 'Congo-Kinshasa', 'A shortened country name')
same(countryName('N. Cyprus', 'fr'), 'N. Cyprus', 'A country the browser does not know')

if (failures.length) {
  console.error(failures.map((f) => `  ✗ ${f}`).join('\n'))
  console.error(`\ni18n: ${failures.length} problem(s)`)
  process.exit(1)
}
console.log(`i18n: ${count} app strings, ${appCount} phone rows and ${chromeCount} phone chrome words, all in ${LANGS.length} languages plus English`)
