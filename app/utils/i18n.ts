import type { TranslateOptions } from 'vue-i18n'

/**
 * t() for plain .ts files (stores, composables, utils), which can't have an <i18n> block of their own: the shared
 * catalog (i18n/locales), filled by pnpm i18n:extract like every other key. Call it inside the Nuxt app (a component's
 * setup or render, or a function called from one), as any use* helper.
 */
export function $t(key: string, values?: number | string | unknown[] | Record<string, unknown>, options?: TranslateOptions | string | null): string {
  return useNuxtApp().$i18n.t(key, values as any, (options ?? undefined) as any)
}
