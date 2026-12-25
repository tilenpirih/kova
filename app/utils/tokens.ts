import type { TokenScope } from '#shared/types/site'

/** What an access token may do, as its form offers it (server/utils/auth.ts tokenUser holds it to that). */
export function tokenScopes(): { value: TokenScope, title: string, subtitle: string }[] {
  return [
    { value: 'all', title: t('Everything'), subtitle: t('All that you can do yourself') },
    { value: 'write', title: t('Repositories'), subtitle: t('Code, issues, CI: not your account, nor the site\'s administration') },
    { value: 'read', title: t('Reading'), subtitle: t('Clone and look; it changes nothing') },
  ]
}

/** How many days a new token works for; 0: for good. */
export function tokenLives() {
  return [
    { value: 30, title: t('30 days') },
    { value: 90, title: t('90 days') },
    { value: 365, title: t('A year') },
    { value: 0, title: t('For good') },
  ]
}
export const expiresIn = (days: number) => days ? new Date(Date.now() + days * 86_400_000).toISOString() : undefined

/** "until 29.11.2026", said of a token that has an end. */
export function tokenEnd(expiresAt: string | null, date: (at: string) => string) {
  if (!expiresAt)
    return
  return Date.parse(expiresAt) > Date.now() ? t('until {date}', { date: date(expiresAt) }) : t('expired on {date}', { date: date(expiresAt) })
}
