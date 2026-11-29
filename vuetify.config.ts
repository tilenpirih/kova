import type { ThemeDefinition } from 'vuetify'
import type { ExternalVuetifyOptions } from 'vuetify-nuxt-module'

// Material 3's tonal-spot scheme seeded with indigo #3f51b5 (a placeholder until there's a brand). Status colours from
// TIM: they pass 4.5:1 as text, as a chip and as a tonal variant. Git's own meanings: success = added/open/merged,
// error = deleted/closed, warning = modified/conflict.
const light: ThemeDefinition = {
  dark: false,
  colors: {
    'background': '#fbf8ff',
    'surface': '#fbf8ff',
    'surface-dim': '#dbd9e0',
    'surface-bright': '#fbf8ff',
    'surface-container-lowest': '#ffffff',
    'surface-container-low': '#f5f2fa',
    'surface-container': '#efedf4',
    'surface-container-high': '#e9e7ef',
    'surface-container-highest': '#e4e1e9',
    'surface-light': '#e9e7ef',
    'on-surface': '#1b1b21',
    'outline': '#767680',
    'outline-variant': '#c6c5d0',
    'primary': '#4355b9',
    'on-primary': '#ffffff',
    'primary-container': '#dee0ff',
    'on-primary-container': '#00105c',
    'secondary': '#5b5d72',
    'on-secondary': '#ffffff',
    'secondary-container': '#e0e1f9',
    'on-secondary-container': '#181a2c',
    'tertiary': '#77536d',
    'on-tertiary': '#ffffff',
    'tertiary-container': '#ffd7f1',
    'on-tertiary-container': '#2d1228',
    'error': '#ba1a1a',
    'on-error': '#ffffff',
    'error-container': '#ffdad6',
    'on-error-container': '#410002',
    'success': '#276b2c',
    'on-success': '#ffffff',
    'warning': '#9a4a00',
    'on-warning': '#ffffff',
    'info': '#0d5bb5',
    'on-info': '#ffffff',
  },
  // Vuetify's 0.6 leaves field labels, hints and card subtitles under 4.5:1; 0.75 passes on every surface.
  variables: { 'medium-emphasis-opacity': 0.75 },
}

const dark: ThemeDefinition = {
  dark: true,
  colors: {
    'background': '#121318',
    'surface': '#121318',
    'surface-dim': '#121318',
    'surface-bright': '#39393f',
    'surface-container-lowest': '#0d0e13',
    'surface-container-low': '#1b1b21',
    'surface-container': '#1f1f25',
    'surface-container-high': '#2a292f',
    'surface-container-highest': '#34343a',
    'surface-light': '#2a292f',
    'on-surface': '#e4e1e9',
    'outline': '#90909a',
    'outline-variant': '#46464f',
    'primary': '#bac3ff',
    'on-primary': '#08218a',
    'primary-container': '#293ca0',
    'on-primary-container': '#dee0ff',
    'secondary': '#c3c5dd',
    'on-secondary': '#2d2f42',
    'secondary-container': '#43465a',
    'on-secondary-container': '#e0e1f9',
    'tertiary': '#e6bad7',
    'on-tertiary': '#44263d',
    'tertiary-container': '#5d3c55',
    'on-tertiary-container': '#ffd7f1',
    'error': '#ffb4ab',
    'on-error': '#690005',
    'error-container': '#93000a',
    'on-error-container': '#ffdad6',
    'success': '#81c784',
    'on-success': '#000000',
    'warning': '#ffb74d',
    'on-warning': '#000000',
    'info': '#90caf9',
    'on-info': '#000000',
  },
  variables: { 'medium-emphasis-opacity': 0.75 },
}

export default {
  theme: {
    defaultTheme: 'light',
    themes: { light, dark },
  },
  icons: {
    defaultSet: 'mdi-svg',
  },
  defaults: {
    VTextField: { variant: 'outlined', color: 'primary' },
    VTextarea: { variant: 'outlined', color: 'primary' },
    VSelect: { variant: 'outlined', color: 'primary', autoSelectFirst: true },
    VAutocomplete: { variant: 'outlined', color: 'primary', autoSelectFirst: true },
    VCombobox: { variant: 'outlined', color: 'primary' },
    VFileInput: { variant: 'outlined', color: 'primary', prependIcon: null },
    // From TIM: the calendar menu hangs on the field's plain <div>, where aria-expanded/-haspopup aren't allowed and
    // aria-controls/-owns point at a menu that isn't rendered yet. null removes them; the date can still be typed.
    VDateInput: {
      variant: 'outlined',
      color: 'primary',
      menuProps: { activatorProps: { 'aria-haspopup': null, 'aria-expanded': null, 'aria-controls': null, 'aria-owns': null } },
    },
    VDatePicker: { color: 'primary' },
    VTimePicker: { color: 'primary' },
    VCheckbox: { color: 'primary' },
    VSwitch: { color: 'primary', inset: true },
    VTabs: { sliderVariant: 'primary' },
    // Above what they name, as Material's tooltips: Vuetify's default is to the right, off a toolbar's buttons.
    VTooltip: { location: 'top' },
  },
} satisfies ExternalVuetifyOptions

export const themeColors = Object.keys(light.colors!)
