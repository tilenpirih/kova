import type { SQLInputValue } from 'node:sqlite'

// Searches in the database: SQL with its parameters, as [sql, params].

type Sql = [string, SQLInputValue[]]

/**
 * `text` (an SQL expression) holds `word`, in any case; with `before` empty it starts with it. LIKE ignores the case of
 * a to z only: a word with other letters ("čas") is compared through fold() (openDb), slower, so only then.
 */
export function holds(text: string, word: string, before = '%'): Sql {
  const other = /[^\0-\x7F]/.test(word) // eslint-disable-line no-control-regex
  return [`${other ? `fold(${text})` : `(${text})`} LIKE ? ESCAPE '\\'`, [`${before}${(other ? word.toLowerCase() : word).replace(/[%_\\]/g, '\\$&')}%`]]
}

/** `text` holds every word of `query` (its first ten), in any order; no words: everything does. */
export function holdsWords(text: string, query: unknown): Sql {
  const words = String(query ?? '').split(/\s+/).filter(Boolean).slice(0, 10).map(word => holds(text, word))
  return [words.map(([sql]) => sql).join(' AND ') || '1', words.flatMap(([, params]) => params)]
}
