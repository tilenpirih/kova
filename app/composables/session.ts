import type { SessionUser, Site } from '#shared/types/site'

// Both filled on the server from the request (plugins/site.ts) and sent along with the page.
export const useSite = () => useState<Site>('site')
export const useUser = () => useState<SessionUser | null>('user', () => null)
