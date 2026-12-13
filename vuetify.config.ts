import type { ThemeDefinition } from 'vuetify'
import type { ExternalVuetifyOptions } from 'vuetify-nuxt-module'

// Kova's theme (shared/themes.ts): Material 3's vibrant scheme seeded with Kova blue #2f6bdb, as app/utils/theme.ts
// makes it; here so a page has it before the site's theme is put on. Status colours from TIM: they pass 4.5:1 as
// text, as a chip and as a tonal variant; their containers are tones 90/10 (dark 30/90) of their own palettes, as
// Material's are. Git's own meanings: success = added/open/merged, error = deleted/closed, warning = modified/conflict.
const light: ThemeDefinition = {
  dark: false,
  colors: {
    'background': '#faf8ff',
    'surface': '#faf8ff',
    'surface-dim': '#d7d9e7',
    'surface-bright': '#faf8ff',
    'surface-container-lowest': '#ffffff',
    'surface-container-low': '#f2f3ff',
    'surface-container': '#ebedfb',
    'surface-container-high': '#e6e7f5',
    'surface-container-highest': '#e0e2ef',
    'surface-light': '#e6e7f5',
    'on-surface': '#181b25',
    'outline': '#737785',
    'outline-variant': '#c2c6d6',
    'primary': '#0058cc',
    'on-primary': '#ffffff',
    'primary-container': '#d9e2ff',
    'on-primary-container': '#00419c',
    'secondary': '#5a5b7e',
    'on-secondary': '#ffffff',
    'secondary-container': '#e1e0ff',
    'on-secondary-container': '#434465',
    'tertiary': '#645788',
    'on-tertiary': '#ffffff',
    'tertiary-container': '#e9ddff',
    'on-tertiary-container': '#4c3f6f',
    'error': '#ba1a1a',
    'on-error': '#ffffff',
    'error-container': '#ffdad6',
    'on-error-container': '#93000a',
    'success': '#276b2c',
    'on-success': '#ffffff',
    'success-container': '#abf4a5',
    'on-success-container': '#002204',
    'warning': '#9a4a00',
    'on-warning': '#ffffff',
    'warning-container': '#ffdbc7',
    'on-warning-container': '#311300',
    'info': '#0d5bb5',
    'on-info': '#ffffff',
    'info-container': '#d7e3ff',
    'on-info-container': '#001b3f',
  },
  // Vuetify's 0.6 leaves field labels, hints and card subtitles under 4.5:1; 0.75 passes on every surface.
  variables: { 'medium-emphasis-opacity': 0.75 },
}

const dark: ThemeDefinition = {
  dark: true,
  colors: {
    'background': '#10131c',
    'surface': '#10131c',
    'surface-dim': '#10131c',
    'surface-bright': '#363943',
    'surface-container-lowest': '#0b0e17',
    'surface-container-low': '#181b25',
    'surface-container': '#1c1f29',
    'surface-container-high': '#262a34',
    'surface-container-highest': '#31353f',
    'surface-light': '#262a34',
    'on-surface': '#e0e2ef',
    'outline': '#8c909f',
    'outline-variant': '#424654',
    'primary': '#b0c6ff',
    'on-primary': '#002d6f',
    'primary-container': '#00419c',
    'on-primary-container': '#d9e2ff',
    'secondary': '#c3c3eb',
    'on-secondary': '#2c2e4d',
    'secondary-container': '#434465',
    'on-secondary-container': '#e1e0ff',
    'tertiary': '#cebef7',
    'on-tertiary': '#352857',
    'tertiary-container': '#4c3f6f',
    'on-tertiary-container': '#e9ddff',
    'error': '#ffb4ab',
    'on-error': '#690005',
    'error-container': '#93000a',
    'on-error-container': '#ffdad6',
    'success': '#81c784',
    'on-success': '#000000',
    'success-container': '#075317',
    'on-success-container': '#abf4a5',
    'warning': '#ffb74d',
    'on-warning': '#000000',
    'warning-container': '#733600',
    'on-warning-container': '#ffdbc7',
    'info': '#90caf9',
    'on-info': '#000000',
    'info-container': '#00458f',
    'on-info-container': '#d7e3ff',
  },
  variables: { 'medium-emphasis-opacity': 0.75 },
}

export default {
  // Labs components are imported where they're used (CommandPalette.vue, TimeField.vue), not listed here: what's listed
  // is registered for every page and lands in its first download.
  theme: {
    defaultTheme: 'light',
    themes: { light, dark },
  },
  icons: {
    defaultSet: 'mdi-svg',
  },
  defaults: {
    VTextField: { variant: 'outlined', color: 'primary' },
    VPasswordInput: { variant: 'outlined', color: 'primary' },
    VTextarea: { variant: 'outlined', color: 'primary' },
    VSelect: { variant: 'outlined', color: 'primary', autoSelectFirst: true },
    VAutocomplete: { variant: 'outlined', color: 'primary', autoSelectFirst: true },
    VCombobox: { variant: 'outlined', color: 'primary' },
    VNumberInput: { variant: 'outlined', color: 'primary' },
    VFileInput: { variant: 'outlined', color: 'primary', prependIcon: null },
    // From TIM: the calendar menu hangs on the field's plain <div>, where aria-expanded/-haspopup aren't allowed and
    // aria-controls/-owns point at a menu that isn't rendered yet. null removes them; the date can still be typed.
    VDateInput: {
      variant: 'outlined',
      color: 'primary',
      menuProps: { activatorProps: { 'aria-haspopup': null, 'aria-expanded': null, 'aria-controls': null, 'aria-owns': null } },
    },
    // Its clock menu hangs on the field the same way.
    VTimeInput: {
      variant: 'outlined',
      color: 'primary',
      menuProps: { activatorProps: { 'aria-haspopup': null, 'aria-expanded': null, 'aria-controls': null, 'aria-owns': null } },
    },
    VDatePicker: { color: 'primary' },
    VTimePicker: { color: 'primary' },
    VCheckbox: { color: 'primary' },
    VSwitch: { color: 'primary', inset: true },
    VTabs: { sliderVariant: 'primary' },
    // A quiet icon over an empty list, GitHub's blankslate size: Vuetify's 96 px outweighs the page around it.
    VEmptyState: { size: 48 },
    // Above what they name, as Material's tooltips: Vuetify's default is to the right, off a toolbar's buttons.
    VTooltip: { location: 'top' },
  },
} satisfies ExternalVuetifyOptions

export const themeColors = Object.keys(light.colors!)
