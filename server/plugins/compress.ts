import { Buffer } from 'node:buffer'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

const br = promisify(brotliCompress)
const gz = promisify(gzip)
const TEXT = /^(?:text\/|application\/(?:json|javascript|xml|manifest\+json))/

/**
 * Pages and JSON compressed for browsers that take it: a big folder's page or a repo's file list is text that shrinks
 * five to ten times, and a proxy in front that would do it isn't a given. Brotli at quality 4 costs about what gzip
 * does. Built assets are compressed once at build time instead (nitro.compressPublicAssets); streams (git, archives,
 * raw files) and binary bodies pass as they are.
 */
export default defineNitroPlugin(nitro => {
  nitro.hooks.hook('beforeResponse', async (event, response) => {
    const body = response.body
    const json = body !== null && typeof body === 'object' && (Array.isArray(body) || Object.getPrototypeOf(body) === Object.prototype)
    // Nuxt hands its pages over already encoded to bytes.
    const bytes = body instanceof Uint8Array && TEXT.test(String(getResponseHeader(event, 'content-type') ?? ''))
    if ((typeof body !== 'string' && !json && !bytes) || event.handled || getResponseHeader(event, 'content-encoding'))
      return
    // Nuxt's error handler fetches the error page inside the server with the browser's headers, reads it as text and
    // sends that on with its headers: compressed here, every 404 and 500 page reached the browser as mangled bytes.
    if (event.path.startsWith('/__nuxt_error'))
      return
    const accept = getRequestHeader(event, 'accept-encoding') ?? ''
    const encoding = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : undefined
    const data = json ? JSON.stringify(body) : body as string | Uint8Array
    const size = typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength
    if (!encoding || size < 1024)
      return
    if (!getResponseHeader(event, 'content-type'))
      setResponseHeader(event, 'content-type', json ? 'application/json' : 'text/html')
    response.body = encoding === 'br'
      ? await br(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 4, [constants.BROTLI_PARAM_SIZE_HINT]: size } })
      : await gz(data)
    setResponseHeader(event, 'content-encoding', encoding)
    removeResponseHeader(event, 'content-length')
    appendResponseHeader(event, 'vary', 'accept-encoding')
  })
})
