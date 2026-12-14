// vue-i18n's own options (@nuxtjs/i18n finds this file by its name). Which languages exist is i18n.locales.json.
// Not wrapped in defineI18nConfig: the macro is the identity function, and the plain function avoids its generics.

const TODO = 'TODO_TRANSLATION: '
const CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'] as const

/**
 * Which of a message's forms (`one | two | few | other`) a count takes, by the language's own rules (Intl): Slovenian
 * has four (1 veja, 2 veji, 3 veje, 5 vej). A message with fewer forms than the language has uses its last one for
 * the rest. English keeps vue-i18n's own rule, where a third form is for zero.
 */
function intlPlural(locale: string) {
  const rules = new Intl.PluralRules(locale)
  const order = CATEGORIES.filter(c => rules.resolvedOptions().pluralCategories.includes(c))
  return (count: number, forms: number) => Math.min(order.indexOf(rules.select(Math.abs(count))), forms - 1)
}

export default () => ({
  legacy: false,
  fallbackLocale: 'en',
  pluralRules: { sl: intlPlural('sl') },
  // Keys are English sentences, so most end in a full stop: vue-i18n walks a key as a path ("Saved." is the empty key
  // inside "Saved"). The literal key first; the path walk only for Vuetify's nested $vuetify.
  messageResolver: (obj: unknown, key: string) => {
    const table = obj as Record<string, any> | null
    if (table?.[key] != null)
      return table[key]
    return key.split('.').reduce<any>((node, part) => node?.[part], table) ?? null
  },
  // A string not translated yet reads as its English (the key) rather than as the marker pnpm i18n:extract leaves.
  postTranslation: (text: unknown) => typeof text === 'string' && text.startsWith(TODO) ? text.slice(TODO.length) : text,
})
