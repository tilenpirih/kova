import type { H3Event } from 'h3'

export interface FeedEntry { id: string, title: string, url: string, updated: string, author: string | null, html?: string }

// XML 1.0 has no place for control characters, escaped or not.
// eslint-disable-next-line no-control-regex
export const xml = (text: string) => text.replace(/[\0-\x08\v\f\x0E-\x1F\uFFFE\uFFFF]/g, '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

/**
 * An Atom feed (RFC 4287), newest entry first. Addresses are given as paths on this site. A private repo's needs what
 * its pages need: signed in, or a personal access token as the password (feed readers keep one).
 */
export function sendFeed(event: H3Event, feed: { title: string, url: string, entries: FeedEntry[] }) {
  const site = siteUrl()
  const self = `${site}${event.path}`
  setHeader(event, 'Content-Type', 'application/atom+xml; charset=utf-8')
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${xml(self)}</id>
  <title>${xml(feed.title)}</title>
  <link rel="self" type="application/atom+xml" href="${xml(self)}"/>
  <link rel="alternate" type="text/html" href="${xml(site + feed.url)}"/>
  <updated>${xml(feed.entries[0]?.updated ?? '1970-01-01T00:00:00Z')}</updated>
${feed.entries.map(e => `  <entry>
    <id>${xml(site + e.id)}</id>
    <title>${xml(e.title)}</title>
    <link rel="alternate" type="text/html" href="${xml(site + e.url)}"/>
    <updated>${xml(e.updated)}</updated>
    <author><name>${xml(e.author ?? 'ghost')}</name></author>${e.html
      ? `
    <content type="html" xml:base="${xml(`${site}/`)}">${xml(e.html)}</content>`
      : ''}
  </entry>
`).join('')}</feed>
`
}
