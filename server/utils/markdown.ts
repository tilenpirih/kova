import MarkdownIt from 'markdown-it'
import sanitizeHtml from 'sanitize-html'

// HTML in READMEs is common (centred logos, badges, <details>), so it's allowed through and then sanitized: no scripts,
// styles, event handlers or javascript: links.
const md = new MarkdownIt({ html: true, linkify: true })
// A task's line in the source on its <li>, from markdown-it's own map (which tells a list from code or a quote), so the
// issue page can tick it by changing that line (toggleTask, shared/utils/tasks.ts).
md.renderer.rules.list_item_open = (tokens, i, options, _env, self) => {
  const item = tokens[i]!
  const inline = tokens[i + 2]
  if (item.map && inline?.type === 'inline' && /^\[[ x]\] /i.test(inline.content))
    item.attrSet('data-line', String(item.map[0]))
  return self.renderToken(tokens, i, options)
}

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
      'li': ['data-line'],
      '*': ['align'],
    },
    transformTags: {
      a: (tag, attribs) => ({ tagName: tag, attribs: attribs.href ? { ...attribs, href: inRepo('blob', attribs.href) } : attribs }),
      img: (tag, attribs) => ({ tagName: tag, attribs: attribs.src ? { ...attribs, src: inRepo('raw', attribs.src) } : attribs }),
      // <picture>'s light/dark variants: each candidate's URL ("a.png 2x, b.png 3x"), as GitHub does.
      source: (tag, attribs) => ({ tagName: tag, attribs: attribs.srcset
        ? { ...attribs, srcset: attribs.srcset.split(',').map(c => {
            const [url = '', ...descriptor] = c.trim().split(/\s+/)
            return [inRepo('raw', url), ...descriptor].join(' ')
          }).join(', ') }
        : attribs }),
    },
  })
  // Task lists (`- [ ]`, `- [x]`), added after sanitizing: the checkbox is our markup, never the author's.
  return html.replace(/<li(?: data-line="(\d+)")?>(<p>)?\[([ x])\] /gi, (_, line, p = '', mark) =>
    `<li class="task">${p}<input type="checkbox"${line ? ` data-line="${line}"` : ''} disabled${mark === ' ' ? '' : ' checked'}> `)
}
