import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { mdiSourceBranch } from '@mdi/js'

/** The site's logo, also its favicon: the uploaded one, or the branch icon in the theme's colour. */
export default defineEventHandler(event => {
  const { logo, color, version } = event.context.site
  // The pages ask for ?v=<version>, which changes on every save.
  setHeader(event, 'Cache-Control', getQuery(event).v === version ? 'public, max-age=31536000, immutable' : 'no-cache')
  // An SVG opened on its own runs no scripts here.
  setHeader(event, 'Content-Security-Policy', 'sandbox')
  if (logo && LOGO_TYPES[logo]) {
    setHeader(event, 'Content-Type', LOGO_TYPES[logo])
    return sendStream(event, createReadStream(join(useRuntimeConfig(event).dataDir, 'uploads', `logo.${logo}`)))
  }
  setHeader(event, 'Content-Type', 'image/svg+xml')
  // The colour is checked as #rrggbb when saved.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${color || '#4355b9'}" d="${mdiSourceBranch}"/></svg>`
})
