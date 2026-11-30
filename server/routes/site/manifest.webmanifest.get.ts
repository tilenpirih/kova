import { brandColor } from '#shared/themes'

/** The web app manifest, so browsers offer to install the site: its name, logo and colour from the site's settings. */
export default defineEventHandler(event => {
  const { name, logo, version } = event.context.site
  setHeader(event, 'Content-Type', 'application/manifest+json')
  return {
    name,
    short_name: name,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: brandColor(event.context.site),
    icons: [{
      src: `/site/logo?v=${version}`,
      type: LOGO_TYPES[logo] ?? 'image/svg+xml',
      // An uploaded logo is cropped to 256 px; the built-in one is an SVG.
      sizes: logo && logo !== 'svg' ? '256x256' : 'any',
      purpose: 'any',
    }],
  }
})
