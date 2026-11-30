// The themes the site ships (after Ventic's desktop presets): each one a light and a dark variant, as the
// light/dark/automatic switch picks between them. A variant is the colour it's about (accent) and, for themes with
// their own greys (Nord's blue-grey, Gruvbox's brown), its surface; Material 3 works out every other role from those
// (app/utils/theme.ts). `colors` lays back roles the generator gets wrong for that theme. An admin picks the site's
// theme (or "custom": one colour of their own); each person may pick another for themselves.

export interface ThemeVariant {
  accent: string
  /** Material's style for the generated roles (app/utils/theme.ts STYLES); tonal spot when left out. */
  style?: string
  surface?: string
  colors?: Record<string, string>
}

export interface ThemePreset {
  title: string
  light: ThemeVariant
  dark: ThemeVariant
}

/** Kova's own blue (the logo's), and the spark on it. */
export const KOVA_BLUE = '#2f6bdb'
export const KOVA_SPARK = '#ff8a3d'

// Catppuccin's surfaces are its own (crust → surface2), tinted, not walked from one grey.
const MOCHA = {
  'background': '#1e1e2e',
  'surface': '#1e1e2e',
  'surface-dim': '#181825',
  'surface-bright': '#45475a',
  'surface-container-lowest': '#11111b',
  'surface-container-low': '#181825',
  'surface-container': '#1e1e2e',
  'surface-container-high': '#313244',
  'surface-container-highest': '#45475a',
  'surface-light': '#45475a',
  'on-surface': '#cdd6f4',
  'outline': '#7f849c',
  'outline-variant': '#45475a',
}
const LATTE = {
  'background': '#eff1f5',
  'surface': '#eff1f5',
  'surface-dim': '#dce0e8',
  'surface-bright': '#eff1f5',
  'surface-container-lowest': '#ffffff',
  'surface-container-low': '#e6e9ef',
  'surface-container': '#e6e9ef',
  'surface-container-high': '#dce0e8',
  'surface-container-highest': '#ccd0da',
  'surface-light': '#dce0e8',
  'on-surface': '#4c4f69',
  'outline': '#7c7f93',
  'outline-variant': '#bcc0cc',
}

export const THEMES = {
  kova: { title: 'Kova', light: { accent: KOVA_BLUE, style: 'vibrant' }, dark: { accent: KOVA_BLUE, style: 'vibrant' } },
  catppuccin: { title: 'Catppuccin', light: { accent: '#8839ef', colors: LATTE }, dark: { accent: '#cba6f7', colors: MOCHA } },
  nord: { title: 'Nord', light: { accent: '#5e81ac', surface: '#eceff4' }, dark: { accent: '#88c0d0', surface: '#2e3440' } },
  tokyo: { title: 'Tokyo Night', light: { accent: '#2e7de9', surface: '#e1e2e7' }, dark: { accent: '#7aa2f7', surface: '#1a1b26' } },
  rosepine: { title: 'Rosé Pine', light: { accent: '#907aa9', surface: '#faf4ed' }, dark: { accent: '#ebbcba', surface: '#191724' } },
  gruvbox: { title: 'Gruvbox', light: { accent: '#af3a03', surface: '#fbf1c7' }, dark: { accent: '#fabd2f', surface: '#282828' } },
  solarized: { title: 'Solarized', light: { accent: '#268bd2', surface: '#fdf6e3' }, dark: { accent: '#2aa198', surface: '#002b36' } },
  dracula: { title: 'Dracula', light: { accent: '#644ac9', surface: '#fffbeb' }, dark: { accent: '#bd93f9', surface: '#282a36' } },
  forest: { title: 'Forest', light: { accent: '#0c6b4f', surface: '#eef4f0' }, dark: { accent: '#8fd8a8', surface: '#0e1512' } },
  graphite: { title: 'Graphite', light: { accent: '#3c3c43', style: 'monochrome' }, dark: { accent: '#d6d6dd', style: 'monochrome' } },
  // True black for OLED screens, where dark grey still glows; light as Kova's.
  midnight: { title: 'Midnight', light: { accent: KOVA_BLUE, style: 'vibrant' }, dark: { accent: '#9fd8ff', surface: '#000000', colors: { background: '#000000' } } },
} satisfies Record<string, ThemePreset>

export type ThemeName = keyof typeof THEMES
export const THEME_NAMES = Object.keys(THEMES) as ThemeName[]
export const isThemeName = (name: unknown): name is ThemeName => typeof name === 'string' && name in THEMES

/** The site's theme: the one picked, else "custom" for a site that set its own colour before there were themes. */
export function siteTheme(site: { theme?: string, color: string }): ThemeName | 'custom' {
  if (site.theme === 'custom' || isThemeName(site.theme))
    return site.theme
  return site.color ? 'custom' : 'kova'
}

/** The colour the built-in logo is drawn in: the site theme's light accent, or its own colour. */
export function brandColor(site: { theme?: string, color: string }) {
  const theme = siteTheme(site)
  return theme === 'custom' ? site.color || KOVA_BLUE : THEMES[theme].light.accent
}
