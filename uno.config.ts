import * as mdi from '@mdi/js'
import presetWind4 from '@unocss/preset-wind4'
import { defineConfig } from 'unocss'
import { themeColors } from './theme'

// Same setup as TIM: UnoCSS writes the utilities, in their own CSS layers (their order: nuxt.config.ts).
export default defineConfig({
  presets: [
    presetWind4({
      preflights: { reset: false },
      dark: { dark: '[data-theme="dark"]', light: '[data-theme="light"]' },
    }),
  ],
  outputToCssLayers: {
    cssLayerName: layer => layer === 'properties' ? null : `uno-${layer}`,
  },
  theme: {
    // Material 3's window classes (Vuetify 4's), so sm: and md: mean what they did.
    breakpoint: { sm: '600px', md: '840px', lg: '1145px', xl: '1545px', xxl: '2138px' },
    // Every theme colour as a UnoCSS one: bg-surface-container, text-on-surface, border-outline-variant …
    colors: Object.fromEntries(themeColors.map(c => [c, `rgb(var(--v-theme-${c}))`])),
    font: {
      heading: 'var(--v-font-heading)',
      body: 'var(--v-font-body)',
      code: 'var(--v-font-code)',
    },
  },
  rules: [
    // i-mdiFolder: an @mdi/js icon as a CSS mask in the text's colour (size it: size-6). For long lists, where a
    // v-icon a row costs the server's render and an SVG a row the page's weight; the path is in the CSS once.
    [/^i-(mdi[A-Z]\w*)$/, ([, name]) => {
      const path = (mdi as Record<string, string>)[name!]
      if (!path)
        return
      const svg = encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='${path}'/></svg>`)
      return { 'display': 'inline-block', 'background-color': 'currentColor', 'mask': `url("data:image/svg+xml,${svg}") center / contain no-repeat` }
    }],
  ],
  // The UI components' own class names, which UnoCSS would also read as utilities (display: table, tab-size).
  blocklist: ['list-item', 'table', 'tab'],
  // Classes the UI components (components/app) make from props (rounded="lg"), which UnoCSS can't see in templates.
  safelist: ['', '-0', '-sm', '-lg', '-xl', '-pill', '-circle'].map(suffix => `rounded${suffix}`),
  shortcuts: {
    'page-container': 'w-full max-w-[var(--page-max)] mx-auto px-4 sm:px-6 lg:px-8',
    'page-narrow': 'w-full max-w-[var(--page-narrow)] mx-auto px-4 sm:px-6 lg:px-8',
    // Material 3's type scale.
    'text-display-large': '  font-heading normal-case text-[3.5625rem] font-[700] leading-[1.08]   tracking-[-.02em]  ',
    'text-display-medium': ' font-heading normal-case text-[2.8125rem] font-[700] leading-[1.1]    tracking-[-.015em] ',
    'text-display-small': '  font-heading normal-case text-[2.25rem]   font-[700] leading-[1.15]   tracking-[-.01em]  ',
    'text-headline-large': ' font-heading normal-case text-[2rem]      font-[700] leading-[1.2]    tracking-[-.01em]  ',
    'text-headline-medium': 'font-heading normal-case text-[1.75rem]   font-[700] leading-[1.25]   tracking-[-.005em] ',
    'text-headline-small': ' font-heading normal-case text-[1.5rem]    font-[600] leading-[1.3333] tracking-[normal]  ',
    'text-title-large': '    font-heading normal-case text-[1.375rem]  font-[600] leading-[1.2727] tracking-[normal]  ',
    'text-title-medium': '   font-body    normal-case text-[1rem]      font-[500] leading-[1.5]    tracking-[.0094em] ',
    'text-title-small': '    font-body    normal-case text-[.875rem]   font-[500] leading-[1.4286] tracking-[.0071em] ',
    'text-body-large': '     font-body    normal-case text-[1rem]      font-[400] leading-[1.5]    tracking-[normal]  ',
    'text-body-medium': '    font-body    normal-case text-[.875rem]   font-[400] leading-[1.4286] tracking-[normal]  ',
    'text-body-small': '     font-body    normal-case text-[.75rem]    font-[400] leading-[1.3333] tracking-[.01em]   ',
    'text-label-large': '    font-body    normal-case text-[.875rem]   font-[500] leading-[1.4286] tracking-[.0071em] ',
    'text-label-medium': '   font-body    normal-case text-[.75rem]    font-[500] leading-[1.3333] tracking-[.0417em] ',
    'text-label-small': '    font-body    normal-case text-[.6875rem]  font-[500] leading-[1.4545] tracking-[.0455em] ',
    'text-high-emphasis': '[color:rgba(var(--v-theme-on-background),var(--v-high-emphasis-opacity))]',
    'text-medium-emphasis': '[color:rgba(var(--v-theme-on-background),var(--v-medium-emphasis-opacity))]',
    'text-disabled': '[color:rgba(var(--v-theme-on-background),var(--v-disabled-opacity))]',
  },
})
