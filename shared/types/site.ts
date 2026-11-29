/** The signed-in user, as pages see it. */
export interface SessionUser {
  id: number
  name: string
  fullName: string
  email: string
  isAdmin: boolean
  /** Display preferences; null: the browser's time zone, the default formats. */
  timezone: string | null
  dateFormat: string | null
  timeFormat: string | null
}

/** The site's own settings (admin → Branding). */
export interface Site {
  name: string
  /** Seed colour of the Material theme, '#rrggbb'; '' for the built-in one. */
  color: string
  /** Material's scheme style (app/utils/theme.ts STYLES). */
  style: string
  /** Theme colours set by hand ('#rrggbb' by name), over the scheme's. */
  colors: { light: Partial<Record<string, string>>, dark: Partial<Record<string, string>> }
  /** The uploaded logo's file extension; '' for the built-in icon. */
  logo: string
  registration: 'open' | 'closed'
  /** Changes on every save: the logo URL carries it, so browsers fetch a new one. */
  version: string
}
