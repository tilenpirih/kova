// t(), getLocale() and withLocale() are wordbake's (auto-imported): the request's language, or a job's.

/** A list in the language: "a, b and c". */
export const listOf = (items: string[], locale?: string | null) => new Intl.ListFormat(locale ?? getLocale(), { type: 'conjunction' }).format(items)
