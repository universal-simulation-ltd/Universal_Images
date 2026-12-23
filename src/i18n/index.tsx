/* eslint-disable react-refresh/only-export-components -- the translator hooks and helpers belong with I18nRoot; hot reload of this one file is not worth splitting it */
// The app's own translations: the same setup as Universal Painter's src/i18n.
//
// The SDK's language (`useLanguage()`): the suite's GLOBAL language, which it
// resolves from the saved choice, then the device's language, then English,
// unless this app has its own, set in Tune this app > Language. `language` is
// already that effective value, so the menus and this app always agree.
//
// Dictionaries live in `src/i18n/<lang>.ts`. English (en-GB) is the source of
// truth and defines the shape (`Messages`); every other language is typed
// against it, so `tsc` fails on a missing, misspelt or stale key.
// scripts/i18n.test.mjs checks the placeholders and plural forms, and
// scripts/i18nHardcoded.test.mjs looks for English left in the components.
//
// Keys are `<namespace>.<key>`. Placeholders are `{name}`. A plural is two keys
// sharing a stem, `images_one` and `images_other`, read through
// `t.plural('common.images', count)`, which picks the form with
// Intl.PluralRules and passes `{count}` for you.
import { Fragment, useEffect, useMemo, type ReactNode } from 'react'
import { useLanguage, SUPPORTED_LANGUAGES } from '@unisim/sdk'
import {
  fill,
  getT,
  intlLocale,
  lookup,
  makeBasicTranslator,
  registerLanguages,
  setActiveLanguage,
  type BasicTranslator,
  type MessageKey,
  type Messages,
  type PluralKey,
  type Vars,
} from './runtime.ts'
import { TRANSLATIONS } from './languages.ts'
import { en } from './en.ts'

export { getT, intlLocale }
export type { BasicTranslator, MessageKey, Messages, PluralKey, Vars }
export type Language = (typeof SUPPORTED_LANGUAGES)[number]

registerLanguages(TRANSLATIONS)

// DEV ONLY: `?pseudo` in the address shows every translated string in ⟦brackets⟧,
// so any text on screen WITHOUT them is still hard-coded — the quickest check
// that a screen is translatable before any translation exists. `import.meta.env.DEV`
// is a build-time constant, so none of this reaches a production bundle.
const PSEUDO = 'en-x-pseudo' as Language
const pseudo =
  import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('pseudo')
if (pseudo) {
  registerLanguages({
    [PSEUDO]: Object.fromEntries(
      Object.entries(en).map(([ns, keys]) => [ns, Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, `⟦${v}⟧`]))]),
    ) as Messages,
  })
}
const shown = (language: Language): Language => (pseudo ? PSEUDO : language)

export interface Translator extends BasicTranslator {
  /**
   * A sentence with React nodes in it: `t.rich('landing.headline', { em: <em…/> })`.
   * Text around the nodes stays one string, so a translator can move the node
   * to wherever the sentence needs it.
   */
  rich(key: MessageKey, nodes: Record<string, ReactNode>, vars?: Vars): ReactNode
  lang: Language
}

export function makeTranslator(lang: Language): Translator {
  const t = makeBasicTranslator(lang) as Translator
  t.rich = (key, nodes, vars) => {
    const parts = fill(lookup(lang, key), vars).split(/(\{\w+\})/)
    return parts.map((part, i) => {
      const m = /^\{(\w+)\}$/.exec(part)
      return <Fragment key={i}>{m && m[1] in nodes ? nodes[m[1]] : part}</Fragment>
    })
  }
  return t
}

/** The translator for a component. Re-renders when the language changes. */
export function useT(): Translator {
  const { language } = useLanguage()
  return useMemo(() => makeTranslator(shown(language)), [language])
}

/**
 * Mount once, just inside <UniversalProvider>. Keeps `getT()` and `<html lang>`
 * on the suite language. Set during render, not in an effect, so the children
 * rendered in this same pass already see it.
 */
export function I18nRoot({ children }: { children: ReactNode }) {
  // `language` is the EFFECTIVE one: this app's override, else the global.
  const { language, setAppLanguage } = useLanguage()
  setActiveLanguage(shown(language))
  if (typeof document !== 'undefined' && document.documentElement.lang !== language) {
    document.documentElement.lang = language
  }
  // The tab's title and the page's description follow it too. index.html holds
  // the English ones, which is what a crawler and the first paint read.
  useEffect(() => {
    const lang = shown(language)
    document.title = lookup(lang, 'app.meta_title')
    document.querySelector('meta[name="description"]')?.setAttribute('content', lookup(lang, 'app.meta_description'))
  }, [language])
  // For store screenshots and layout checks: drive the app in English, switch
  // language just before each capture. Only what a user can already do from
  // Tune this app: it sets this app's override.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as { __imagesSetLanguage?: (l: Language) => void }).__imagesSetLanguage = setAppLanguage
  }, [setAppLanguage])
  return <>{children}</>
}
