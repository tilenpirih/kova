import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { argbFromHex, Hct, hexFromArgb } from '@material/material-color-utilities'
import { brandColor, KOVA_BLUE, KOVA_SPARK } from '#shared/themes'

/**
 * Kova's mark: a K whose arms are two branches meeting in a commit, the spark. In the site theme's colour, the spark
 * in its opposite (orange on Kova's blue).
 */
function kovaLogo(color: string) {
  const hct = Hct.fromInt(argbFromHex(color))
  const spark = color.toLowerCase() === KOVA_BLUE ? KOVA_SPARK : hexFromArgb(Hct.from((hct.hue + 180) % 360, 70, 72).toInt())
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="${color}"/>`
    + `<g fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 14v36"/><path d="M44 15 28 32l16 17"/></g>`
    + `<circle cx="28" cy="32" r="6" fill="${spark}" stroke="${color}" stroke-width="2.5"/></svg>`
}

/** The site's logo, also its favicon: the uploaded one, or Kova's. */
export default defineEventHandler(event => {
  const { logo, version } = event.context.site
  // The pages ask for ?v=<version>, which changes on every save.
  setHeader(event, 'Cache-Control', getQuery(event).v === version ? 'public, max-age=31536000, immutable' : 'no-cache')
  // An SVG opened on its own runs no scripts here.
  setHeader(event, 'Content-Security-Policy', 'sandbox')
  if (logo && LOGO_TYPES[logo]) {
    setHeader(event, 'Content-Type', LOGO_TYPES[logo])
    return sendStreamed(event, createReadStream(join(useRuntimeConfig(event).dataDir, 'uploads', `logo.${logo}`)))
  }
  setHeader(event, 'Content-Type', 'image/svg+xml')
  // Colours are checked as #rrggbb when saved.
  return kovaLogo(brandColor(event.context.site))
})
