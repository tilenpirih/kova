import type { ThemeContext } from '@vuetify/v0'
import type { ThemeVariant } from '#shared/themes'
import type { Site } from '#shared/types/site'
import { argbFromHex, Hct, hexFromArgb, SchemeExpressive, SchemeFidelity, SchemeMonochrome, SchemeNeutral, SchemeTonalSpot, SchemeVibrant } from '@material/material-color-utilities'
import { dark, light } from '~~/theme'
import { isThemeName, siteTheme, THEMES } from '#shared/themes'

// Themes as the page's colours (theme.ts names them). A theme (shared/themes.ts) names its accent and maybe its surface; Material 3 builds every
// other role from the accent (same approach as TIM's generator and Ventic's), and a theme's own grey is walked out
// into the surface roles. Colours Material has no role for (success, warning, info) stay as in theme.ts.
// The site's "custom" theme is one colour and a style of the admin's; colours the admin set by hand win.

/** Material's styles: how colourful the scheme is and how far its other colours stray from the seed. */
export const STYLES = {
  tonalSpot: SchemeTonalSpot,
  vibrant: SchemeVibrant,
  expressive: SchemeExpressive,
  fidelity: SchemeFidelity,
  neutral: SchemeNeutral,
  monochrome: SchemeMonochrome,
}

// Theme colour ← Material role.
const ROLES = {
  'background': 'surface',
  'surface': 'surface',
  'surface-dim': 'surfaceDim',
  'surface-bright': 'surfaceBright',
  'surface-container-lowest': 'surfaceContainerLowest',
  'surface-container-low': 'surfaceContainerLow',
  'surface-container': 'surfaceContainer',
  'surface-container-high': 'surfaceContainerHigh',
  'surface-container-highest': 'surfaceContainerHighest',
  'surface-light': 'surfaceContainerHigh',
  'on-surface': 'onSurface',
  'outline': 'outline',
  'outline-variant': 'outlineVariant',
  'primary': 'primary',
  'on-primary': 'onPrimary',
  'primary-container': 'primaryContainer',
  'on-primary-container': 'onPrimaryContainer',
  'secondary': 'secondary',
  'on-secondary': 'onSecondary',
  'secondary-container': 'secondaryContainer',
  'on-secondary-container': 'onSecondaryContainer',
  'tertiary': 'tertiary',
  'on-tertiary': 'onTertiary',
  'tertiary-container': 'tertiaryContainer',
  'on-tertiary-container': 'onTertiaryContainer',
  'error': 'error',
  'on-error': 'onError',
  'error-container': 'errorContainer',
  'on-error-container': 'onErrorContainer',
} as const

// The server works a scheme out for every page it renders (2–3 % of a render): the same few, so kept. Callers only
// read them. ponytail: never emptied; it grows by two each time an admin picks another site colour.
const schemes = new Map<string, Record<string, string>>()

/** Material's roles for one colour, light or dark. */
export function scheme(color: string, style: string, dark: boolean): Record<string, string> {
  const key = `${color} ${style} ${dark}`
  let roles = schemes.get(key)
  if (!roles) {
    const Scheme = STYLES[style as keyof typeof STYLES] ?? SchemeTonalSpot
    const s = new Scheme(Hct.fromInt(argbFromHex(color)), dark, 0)
    roles = Object.fromEntries(Object.entries(ROLES).map(([key, role]) => [key, hexFromArgb(s[role])]))
    schemes.set(key, roles)
  }
  return roles
}

const isHex = (color: unknown): color is string => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
const rgb = (hex: string) => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16))
/** `amount` (0–1) of `b` blended into `a`. */
function mix(a: string, b: string, amount: number) {
  const [x, y] = [rgb(a), rgb(b)]
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * amount).toString(16).padStart(2, '0')).join('')}`
}

/**
 * From Ventic: the surface roles and the text and lines on them, walked out of a theme's own grey, toward white on a
 * dark theme and toward black on a light one. Keeps Nord's blue-grey or Gruvbox's brown, which the generator would
 * turn into the accent's neutral.
 */
function ramp(surface: string, dark: boolean) {
  const step = (amount: number) => mix(surface, dark ? '#ffffff' : '#000000', amount)
  return {
    'surface': surface,
    'background': surface,
    'surface-dim': dark ? surface : step(0.14),
    'surface-bright': dark ? step(0.17) : surface,
    'surface-container-lowest': dark ? mix(surface, '#000000', 0.25) : '#ffffff',
    'surface-container-low': step(0.04),
    'surface-container': step(0.06),
    'surface-container-high': step(0.1),
    'surface-container-highest': step(0.15),
    'surface-light': step(dark ? 0.17 : 0.07),
    'on-surface': step(0.9),
    'outline': step(0.55),
    'outline-variant': step(0.24),
  }
}

/** A theme variant's colours. */
export function variantColors(v: ThemeVariant, dark: boolean): Record<string, string> {
  return { ...scheme(v.accent, v.style ?? 'tonalSpot', dark), ...(v.surface && ramp(v.surface, dark)), ...v.colors }
}

/** The colours a theme paints with: one of THEMES, or the site's own ("custom"). */
export function themeColors(name: string, site: Pick<Site, 'color' | 'style'>, dark: boolean): Record<string, string> | undefined {
  if (isThemeName(name))
    return variantColors(THEMES[name][dark ? 'dark' : 'light'], dark)
  return isHex(site.color) ? scheme(site.color, site.style, dark) : undefined
}

/**
 * Puts a theme on the page's light and dark themes (vuetify0's, plugins/theme.ts): the person's own (`mine`) or the
 * site's, with the colours the admin set by hand on the site's.
 */
export function applyBrand(theme: ThemeContext, site: Pick<Site, 'theme' | 'color' | 'style' | 'colors'>, mine?: string | null) {
  const colors = brandColors(site, mine)
  for (const mode of ['light', 'dark'] as const) {
    const ticket = theme.get(mode)!
    // A new object: the ticket is shallowly reactive, and its CSS is rewritten when `value` is replaced.
    ticket.value = { ...ticket.value, ...colors[mode] }
  }
}

/** applyBrand's colours for both modes: the site plugin works them out on the server, so pages don't ship the generator. */
export function brandColors(site: Pick<Site, 'theme' | 'color' | 'style' | 'colors'>, mine?: string | null) {
  const name = isThemeName(mine) ? mine : siteTheme(site)
  const byHand = name === siteTheme(site)
  const colors = (mode: 'light' | 'dark') => Object.fromEntries(Object.entries({
    ...(mode === 'dark' ? dark : light),
    ...themeColors(name, site, mode === 'dark'),
    ...(byHand ? site.colors?.[mode] : undefined),
  }).filter(([, color]) => typeof color === 'string')) as Record<string, string>
  return { light: colors('light'), dark: colors('dark') }
}
