// A subgroup's paths (/api/repos/acme/platform/api/issues, /acme/platform/api/raw/…) get its name as one segment,
// acme%2Fplatform, so the [owner] routes match them (shared/utils/groups.ts). Here, around the app's handler: h3 reads
// the path once, before any middleware runs.
export default defineNitroPlugin(nitro => {
  const handler = nitro.h3App.handler
  nitro.h3App.handler = event => {
    const url = event.node.req.url
    const to = url && groupRoute(url, longestGroup)
    if (to) {
      event.node.req.originalUrl ??= url
      event.node.req.url = to
    }
    return handler(event)
  }
})
