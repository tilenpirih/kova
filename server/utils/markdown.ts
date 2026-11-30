import MarkdownIt from 'markdown-it'
import sanitizeHtml from 'sanitize-html'

// HTML in READMEs is common (centred logos, badges, <details>), so it's allowed through and then sanitized: no scripts,
// styles, event handlers or javascript: links.
const md = new MarkdownIt({ html: true, linkify: true })

const ABSOLUTE = /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i

/**
 * A README as HTML. Its relative links and images point into the repo at `ref`: `docs/a.md` from `dir` opens
 * /owner/repo/blob/<ref>/<dir>/docs/a.md, an image loads from …/raw/…. A leading slash means the repo's root, as on GitHub
 * (`rootIsRepo`); in issues it means this site's root, where their #12 and @name links go.
 */
export function renderMarkdown(source: string, { repo, ref, dir, rootIsRepo = true, link }: {
  repo: string
  ref: string
  dir: string
  rootIsRepo?: boolean
  /** Where a relative link (`blob`) or picture (`raw`) goes instead, from its path in the repo (the wiki's pages). */
  link?: (kind: 'blob' | 'raw', path: string, hash: string) => string
}) {
  const inRepo = (kind: 'blob' | 'raw', url: string) => {
    if (ABSOLUTE.test(url) || (!rootIsRepo && url.startsWith('/')))
      return url
    const resolved = new URL(url, `http://x/${dir ? `${dir}/` : ''}`)
    if (link)
      return link(kind, resolved.pathname, resolved.hash)
    return `/${repo}/${kind}/${ref.split('/').map(encodeURIComponent).join('/')}${resolved.pathname}${resolved.hash}`
  }
  const html = sanitizeHtml(md.render(source), {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'del', 'details', 'summary', 'picture', 'source'],
    allowedAttributes: {
      'a': ['href', 'name', 'id', 'title'],
      'img': ['src', 'alt', 'title', 'width', 'height', 'align'],
      'source': ['srcset', 'media', 'type'],
      'code': ['class'],
      '*': ['align'],
    },
    transformTags: {
      a: (tag, attribs) => ({ tagName: tag, attribs: attribs.href ? { ...attribs, href: inRepo('blob', attribs.href) } : attribs }),
      img: (tag, attribs) => ({ tagName: tag, attribs: attribs.src ? { ...attribs, src: inRepo('raw', attribs.src) } : attribs }),
    },
  })
  // Task lists (`- [ ]`, `- [x]`), added after sanitizing: the checkbox is our markup, never the author's.
  return html.replace(/<li>(<p>)?\[([ x])\] /gi, (_, p = '', mark) => `<li class="task">${p}<input type="checkbox" disabled${mark === ' ' ? '' : ' checked'}> `)
}
