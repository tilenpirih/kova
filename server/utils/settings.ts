import type { Site } from '#shared/types/site'

/** Logo file extension → type (the logo is also the favicon). */
export const LOGO_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
}

const DEFAULTS: Site = { name: 'Git', color: '', style: 'tonalSpot', logo: '', registration: 'open', version: '0' }

// Read on every request (middleware), so kept in memory and dropped on save.
let cache: Site | undefined

export function getSite(): Site {
  return cache ??= { ...DEFAULTS, ...Object.fromEntries(all<{ key: string, value: string }>('SELECT key, value FROM settings').map(r => [r.key, r.value])) }
}

export function saveSite(values: Partial<Site>) {
  transaction(() => {
    for (const [key, value] of Object.entries({ ...values, version: String(Date.now()) }))
      run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, value)
  })
  cache = undefined
  return getSite()
}
