import type { H3Event } from 'h3'
import { AsyncLocalStorage } from 'node:async_hooks'
import i18nLocales from '../../i18n/i18n.locales.json' with { type: 'json' }
import en from '../../i18n/locales/en.json' with { type: 'json' }
import sl from '../../i18n/locales/sl.json' with { type: 'json' }

// The server's messages (errors the browser shows as they come, emails) in the shared catalog, as `$t('…')`: pnpm
// i18n:extract finds them here as it does in the app. Keys are the English text.

const CATALOGS: Record<string, Record<string, string>> = { en, sl }
const TODO = 'TODO_TRANSLATION: '
export const DEFAULT_LOCALE = i18nLocales.defaultLocale
export const LOCALES = i18nLocales.locales.map(l => l.code)

/** The language to answer in: the signed-in person's choice, the app's cookie, then the browser's languages in order. */
export function requestLocale(event: H3Event) {
  const chosen = event.context.user?.locale ?? getCookie(event, 'kova_locale')
  if (chosen && LOCALES.includes(chosen))
    return chosen
  const wanted = (getHeader(event, 'accept-language') ?? '').split(',').map(part => {
    const [tag = '', q] = part.trim().split(';q=')
    return { code: tag.split('-')[0]!.toLowerCase(), q: q === undefined ? 1 : Number(q) }
  })
  return wanted.sort((a, b) => b.q - a.q).find(w => LOCALES.includes(w.code))?.code ?? DEFAULT_LOCALE
}

/**
 * `key` in the language of the request being answered (server/middleware/context.ts decides it), of the job being run
 * (withLocale), or in `locale`'s (an email goes out in its reader's); else the default one. `{name}` takes
 * params.name; `{'@'}` is a literal, as in vue-i18n. With params.count, `a | b` are plural forms, as vue-i18n picks
 * them (app's i18n.config.ts).
 */
export function $t(key: string, params: Record<string, unknown> = {}, locale?: string | null) {
  const code = locale ?? currentLocale()
  const value = CATALOGS[code]?.[key]
  let text = !value || value.startsWith(TODO) ? key : value
  if (typeof params.count === 'number' && text.includes('|')) {
    const forms = text.split('|').map(f => f.trim())
    text = forms[pluralForm(code, params.count, forms.length)] ?? forms.at(-1)!
  }
  return text.replace(/\{'([^']*)'\}|\{(\w+)\}/g, (match, literal: string | undefined, name: string | undefined) =>
    literal ?? (name! in params ? String(params[name!]) : match))
}

/** Which of a message's plural forms `count` takes: as the app's i18n.config.ts picks them, so both read the same. */
function pluralForm(locale: string, count: number, forms: number) {
  count = Math.abs(count)
  if (locale === 'en')
    return forms === 2 ? Number(count !== 1) : Math.min(count, 2)
  const rules = new Intl.PluralRules(locale)
  const order = ['zero', 'one', 'two', 'few', 'many', 'other'].filter(c => rules.resolvedOptions().pluralCategories.includes(c as Intl.LDMLPluralRule))
  return Math.min(order.indexOf(rules.select(count)), forms - 1)
}

/** A list in the language: "a, b and c". */
export const listOf = (items: string[], locale?: string | null) => new Intl.ListFormat(locale ?? currentLocale(), { type: 'conjunction' }).format(items)

const jobLocale = new AsyncLocalStorage<string>()

/** Runs `fn` (a background job for one person, as an import) in their language. */
export const withLocale = <T>(locale: string | null | undefined, fn: () => T) => jobLocale.run(locale && LOCALES.includes(locale) ? locale : DEFAULT_LOCALE, fn)

/** The language of the job or request being answered; the default outside both. */
export function currentLocale(): string {
  const job = jobLocale.getStore()
  if (job)
    return job
  try {
    return useEvent().context.locale ?? DEFAULT_LOCALE
  }
  catch {
    return DEFAULT_LOCALE
  }
}
