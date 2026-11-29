import type { ThemeInstance } from 'vuetify'
import type { Site } from '#shared/types/site'
import { argbFromHex, Hct, hexFromArgb, SchemeExpressive, SchemeFidelity, SchemeMonochrome, SchemeNeutral, SchemeTonalSpot, SchemeVibrant } from '@material/material-color-utilities'
import vuetifyConfig from '~~/vuetify.config'

// The site's theme from one seed colour, as Material 3 builds a scheme (same approach as TIM's generator). Colours
// Material has no role for (success, warning, info) stay as in vuetify.config.ts. Colours the admin set by hand win.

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

export function palette(color: string, style: string) {
  const source = Hct.fromInt(argbFromHex(color))
  const Scheme = STYLES[style as keyof typeof STYLES] ?? SchemeTonalSpot
  const colors = (dark: boolean) => {
    const scheme = new Scheme(source, dark, 0)
    return Object.fromEntries(Object.entries(ROLES).map(([key, role]) => [key, hexFromArgb(scheme[role])]))
  }
  return { light: colors(false), dark: colors(true) }
}

/** Puts the site's colours on Vuetify's themes, or back to vuetify.config.ts's when it has none. */
export function applyBrand(theme: ThemeInstance, site: Pick<Site, 'color' | 'style' | 'colors'>) {
  const generated = /^#[0-9a-f]{6}$/i.test(site.color) ? palette(site.color, site.style) : undefined
  for (const name of ['light', 'dark'] as const)
    Object.assign(theme.themes.value[name]!.colors, vuetifyConfig.theme.themes[name].colors, generated?.[name], site.colors?.[name])
}
