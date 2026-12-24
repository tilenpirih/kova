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

const DEFAULTS: Site = { name: 'Kova', theme: '', color: '', style: 'tonalSpot', colors: { light: {}, dark: {} }, logo: '', registration: 'open', twoFactor: 'optional', announcement: null, version: '0' }
// Stored as JSON text; the rest are plain strings.
const JSON_KEYS = new Set(['colors', 'announcement'])

// Read on every request (middleware), so kept in memory: dropped on save, and when another worker (server/cluster.mjs)
// has written to the database since (data_version counts other connections' commits only; one query, no table read).
let cache: Site | undefined
let cachedAt = -1

// Pages load the logo and manifest as ?v=<version>, cached for good: this changes with the built-in logo, so a new one
// reaches browsers that kept the old. ponytail: bump it by hand when the built-in logo changes.
const BUILT_IN = 'kova1'

export function getSite(): Site {
  const version = one<{ data_version: number }>('PRAGMA data_version')!.data_version
  if (!cache || version !== cachedAt) {
    cachedAt = version
    const saved = Object.fromEntries(all<{ key: string, value: string }>('SELECT key, value FROM settings WHERE key NOT IN (\'origin\', \'runner_token\', \'vapid\')').map(r => [r.key, JSON_KEYS.has(r.key) ? JSON.parse(r.value) : r.value]))
    cache = { ...DEFAULTS, ...saved, version: `${saved.version ?? DEFAULTS.version}.${BUILT_IN}` }
  }
  return cache
}

export function saveSite(values: Partial<Site>) {
  transaction(() => {
    for (const [key, value] of Object.entries({ ...values, version: String(Date.now()) }))
      run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, typeof value === 'string' ? value : JSON.stringify(value))
  })
  cache = undefined
  return getSite()
}
