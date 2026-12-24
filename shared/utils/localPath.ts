/**
 * Where to go next, from a `?next=`: a path on this site, or `/`. Browsers read `//evil.com` and `/\\evil.com` as other
 * sites, so it's read as they do, and what comes back is what was read.
 */
export function localPath(next: unknown) {
  const here = 'http://here.invalid'
  const text = String(next ?? '')
  if (!text.startsWith('/') || !URL.canParse(text, here))
    return '/'
  const url = new URL(text, here)
  return url.origin === here ? url.pathname + url.search + url.hash : '/'
}
