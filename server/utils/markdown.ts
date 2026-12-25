import type { Token } from 'markdown-it'
import { createHash } from 'node:crypto'
import MarkdownIt from 'markdown-it'
import { full as emoji } from 'markdown-it-emoji'
import footnotes from 'markdown-it-footnote'
import sanitizeHtml from 'sanitize-html'
import { mediaKind } from '../../shared/utils/media.ts'
import { ISSUE_REFERENCE, MENTION, TEAM, teamOwner } from '../../shared/utils/mentions.ts'

// No Nitro auto-imports in this file: test/markdown.test.ts runs it with plain node.

// HTML in READMEs is common (centred logos, badges, <details>), so it's allowed through and then sanitized: no scripts,
// styles, event handlers or javascript: links.
const md = new MarkdownIt({ html: true, linkify: true })
// :tada: as GitHub names them. Not ":)" and the like: 8) is the end of a list as often.
md.use(emoji, { shortcuts: {} })
// [^1] and its text at the end. Several comments share a page: their notes are told apart by `docId`.
md.use(footnotes)
// Without its <hr>: the section has a line of its own (layers.css).
md.renderer.rules.footnote_block_open = () => '<section class="footnotes">\n<ol>\n'
// Math as GitHub writes it: $x^2$ or $`x^2`$ in a line, $$ … $$ or ```math on its own. Kept from the rest of the
// Markdown (its _ and * are TeX's) as code the browser draws (app/utils/math.ts). Prices and shell variables stay text:
// no space inside the dollars, no letter or digit around them.
const MATH = /(\$\$?)(?![\s$])((?:\\.|[^\\$]){1,2000})(?<![\s\\])\1(?![\w$])/sy
md.inline.ruler.after('escape', 'math', (state, silent) => {
  if (state.src[state.pos] !== '$' || /[\w$]/.test(state.src[state.pos - 1] ?? ''))
    return false
  MATH.lastIndex = state.pos
  const [all = '', dollars, tex = ''] = MATH.exec(state.src) ?? []
  if (!all)
    return false
  if (!silent)
    Object.assign(state.push('math', 'code', 0), { content: tex.replace(/^`(.*)`$/s, '$1'), markup: dollars })
  state.pos += all.length
  return true
})
md.renderer.rules.math = (tokens, i) => `<code class="language-math${tokens[i]!.markup === '$$' ? ' math-display' : ''}">${md.utils.escapeHtml(tokens[i]!.content)}</code>`
md.block.ruler.before('fence', 'math', (state, first, end, silent) => {
  const line = (n: number) => state.src.slice(state.bMarks[n]! + state.tShift[n]!, state.eMarks[n]).trimEnd()
  const start = line(first)
  // "$$x$$ and more" is a line of text.
  if (!start.startsWith('$$') || state.sCount[first]! - state.blkIndent >= 4 || (start.length > 4 && start.slice(2, -2).includes('$$')))
    return false
  let last = first
  while (last === first ? start.length < 4 || !start.endsWith('$$') : !line(last).endsWith('$$')) {
    if (++last >= end)
      return false
  }
  if (!silent) {
    const tex = Array.from({ length: last - first + 1 }, (_, i) => line(first + i)).join('\n').slice(2, -2).trim()
    Object.assign(state.push('fence', 'code', 0), { info: 'math', content: tex, map: [first, last + 1], markup: '$$' })
    state.line = last + 1
  }
  return true
}, { alt: ['paragraph', 'blockquote', 'list'] })
// A task's line in the source on its <li>, from markdown-it's own map (which tells a list from code or a quote), so the
// issue page can tick it by changing that line (toggleTask, shared/utils/tasks.ts).
md.renderer.rules.list_item_open = (tokens, i, options, _env, self) => {
  const item = tokens[i]!
  const inline = tokens[i + 2]
  if (item.map && inline?.type === 'inline' && /^\[[ x]\] /i.test(inline.content))
    item.attrSet('data-line', String(item.map[0]))
  return self.renderToken(tokens, i, options)
}

/** What #12, @name, @acme/team and commit SHAs in the text link to (issues and comments; a file's text has none). */
export interface References {
  /** owner/name: whose issues and commits they are. */
  repo: string
  /** The people (and the teams' organizations) named who are here, by their name in lower case: anyone else's stays text. */
  people: Map<string, string>
}

// Not `references`: markdown-it keeps the text's own [name]: links under that name.
interface Env { refs?: References, anchors?: boolean, docId?: string }

// @name, @acme/team, acme/site#12 or #12, a full SHA.
const REFERENCE = new RegExp(`${MENTION.source}|${TEAM.source}|${ISSUE_REFERENCE.source}|(?<![\\w/.#-])([0-9a-f]{40})(?![\\w-])`, 'g')

/** A text token split at its references, each a link. */
function linkReferences(token: Token, { repo, people }: References, Make: typeof Token): Token[] {
  const out: Token[] = []
  const text = (content: string, type = 'text') => {
    if (content)
      out.push(Object.assign(new Make(type, type === 'text' ? '' : 'code', 0), { content, level: token.level }))
  }
  let from = 0
  for (const m of token.content.matchAll(REFERENCE)) {
    const [all, name, team, inRepo, number, sha] = m
    // Whether there is such a team isn't said here: the link is to its organization's, for those who may see them.
    const person = (name || team) && people.get((name ?? teamOwner(team!)).toLowerCase())
    if ((name || team) && !person)
      continue
    text(token.content.slice(from, m.index))
    from = m.index + all.length
    const open = new Make('link_open', 'a', 1)
    open.attrSet('href', person ? `/${person}${team ? '?tab=teams' : ''}` : sha ? `/${repo}/commit/${sha}` : `/${inRepo ?? repo}/issues/${number}`)
    out.push(open)
    if (sha)
      text(sha.slice(0, 7), 'code_inline')
    else
      text(all)
    out.push(new Make('link_close', 'a', -1))
  }
  if (!from)
    return [token]
  text(token.content.slice(from))
  return out
}

// On markdown-it's tokens, so code, links' own text and URLs stay as written.
md.core.ruler.after('linkify', 'references', state => {
  const { refs } = state.env as Env
  if (!refs)
    return
  for (const block of state.tokens) {
    let inLink = 0
    block.children = block.children?.flatMap(token => {
      const html = token.type === 'html_inline' ? token.content : ''
      if (token.type === 'link_open' || /^<a[\s>]/i.test(html))
        inLink++
      else if (token.type === 'link_close' || /^<\/a/i.test(html))
        inLink = Math.max(0, inLink - 1)
      return token.type === 'text' && !inLink ? linkReferences(token, refs, state.Token) : [token]
    }) ?? null
  }
})

/** A heading's anchor, as GitHub makes it: "What's new?" → "whats-new". */
export const headingSlug = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-')

// The author's ids and the headings' own can't be one the page itself uses (or a global a script looks for).
const ID = 'user-content-'

md.core.ruler.push('anchors', state => {
  if (!(state.env as Env).anchors)
    return
  const seen = new Map<string, number>()
  state.tokens.forEach((token, i) => {
    if (token.type !== 'heading_open')
      return
    const slug = headingSlug((state.tokens[i + 1]?.children ?? []).filter(t => t.type === 'text' || t.type === 'code_inline').map(t => t.content).join(''))
    const n = seen.get(slug) ?? 0
    seen.set(slug, n + 1)
    if (slug)
      token.attrSet('id', n ? `${slug}-${n}` : slug)
  })
})

// GitHub's alerts: a quote whose first line is [!NOTE]. Their titles are part of the notation, English as there.
const ALERTS: Record<string, string> = { note: 'Note', tip: 'Tip', important: 'Important', warning: 'Warning', caution: 'Caution' } // i18n: GitHub's notation
md.core.ruler.after('inline', 'alerts', state => {
  for (let i = 0; i < state.tokens.length - 2; i++) {
    const [quote, paragraph, inline] = state.tokens.slice(i, i + 3) as [Token, Token, Token]
    const kind = quote.type === 'blockquote_open' && paragraph.type === 'paragraph_open' && /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\n|$)/i.exec(inline.content)?.[1]?.toLowerCase()
    if (!kind)
      continue
    quote.attrSet('class', `alert alert-${kind}`)
    // The marker's own line goes: its text, up to the line break.
    const children = inline.children ?? []
    const lineEnd = children.findIndex(t => t.type === 'softbreak' || t.type === 'hardbreak')
    inline.children = lineEnd < 0 ? [] : children.slice(lineEnd + 1)
    const title = new state.Token('inline', '', 0)
    title.children = [Object.assign(new state.Token('text', '', 0), { content: ALERTS[kind] })]
    const open = new state.Token('paragraph_open', 'p', 1)
    open.attrSet('class', 'alert-title')
    // Nothing after the marker in its paragraph: the title takes its place.
    state.tokens.splice(i + 1, inline.children.length ? 0 : 3, open, title, new state.Token('paragraph_close', 'p', -1))
  }
})

/** A picture, or the player for one that's a video or a sound by its name: `![The bug](crash.mp4)`, as on GitLab. */
function picture(attribs: Record<string, string>, src: string, lazy: boolean) {
  const kind = mediaKind(src.replace(/[?#].*$/, ''))
  if (kind !== 'video' && kind !== 'audio')
    return { tagName: 'img', attribs: { ...attribs, src, ...(lazy && { loading: 'lazy' }) } }
  const { alt, title, width, height } = attribs
  return { tagName: kind, attribs: { src, controls: '', preload: 'metadata', ...(kind === 'video' && { playsinline: '' }), ...(alt && { 'aria-label': alt }), ...(title && { title }), ...(width && { width }), ...(height && { height }) } }
}

const ABSOLUTE = /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i

/**
 * A README as HTML. Its relative links and images point into the repo at `ref`: `docs/a.md` from `dir` opens
 * /owner/repo/blob/<ref>/<dir>/docs/a.md, an image loads from …/raw/…. A leading slash means the repo's root, as on GitHub
 * (`rootIsRepo`); in issues it means this site's root, where their #12 and @name links go.
 */
export function renderMarkdown(source: string, { repo, ref, dir, rootIsRepo = true, link, anchors = false, references }: {
  repo: string
  ref: string
  dir: string
  rootIsRepo?: boolean
  /** Where a relative link (`blob`) or picture (`raw`) goes instead, from its path in the repo (the wiki's pages). */
  link?: (kind: 'blob' | 'raw', path: string, hash: string) => string
  /** Headings get ids to link to (`#install`): for a page of its own (a README), not for one comment of many. */
  anchors?: boolean
  references?: References
}) {
  const inRepo = (kind: 'blob' | 'raw', url: string) => {
    if (ABSOLUTE.test(url) || (!rootIsRepo && url.startsWith('/')))
      return url
    const resolved = new URL(url, `http://x/${dir ? `${dir}/` : ''}`)
    if (link)
      return link(kind, resolved.pathname, resolved.hash)
    return `/${repo}/${kind}/${ref.split('/').map(encodeURIComponent).join('/')}${resolved.pathname}${resolved.hash}`
  }
  // A link to a place on this page: ids carry the prefix, so it does too.
  const href = (url: string) => /^#./.test(url) && !url.startsWith(`#${ID}`) ? `#${ID}${url.slice(1).toLowerCase()}` : inRepo('blob', url)
  const html = sanitizeHtml(md.render(source, { refs: references, anchors, docId: anchors || !source.includes('[^') ? undefined : createHash('sha1').update(source).digest('hex').slice(0, 8) } satisfies Env), {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'del', 'details', 'summary', 'picture', 'source', 'video', 'audio'],
    allowedAttributes: {
      'a': ['href', 'name', 'title'],
      'img': ['src', 'alt', 'title', 'width', 'height', 'align', 'loading'],
      'source': ['srcset', 'src', 'media', 'type'],
      'video': ['src', 'controls', 'preload', 'playsinline', 'poster', 'title', 'width', 'height', 'aria-label'],
      'audio': ['src', 'controls', 'preload', 'title', 'aria-label'],
      'code': ['class'],
      'li': ['data-line'],
      '*': ['align', 'id'],
    },
    allowedSchemesAppliedToAttributes: [...sanitizeHtml.defaults.allowedSchemesAppliedToAttributes, 'poster'],
    allowedClasses: { blockquote: ['alert', 'alert-*'], p: ['alert-title'], section: ['footnotes'] },
    transformTags: {
      'a': (tag, attribs) => ({ tagName: tag, attribs: attribs.href ? { ...attribs, href: href(attribs.href) } : attribs }),
      // A README's pictures wait until they're near: a demo GIF of megabytes held up the page's scripts. Not in comments,
      // where a link leads to one of them and a picture above it would move it.
      'img': (tag, { loading: _, ...attribs }) => attribs.src ? picture(attribs, inRepo('raw', attribs.src), anchors) : { tagName: tag, attribs },
      // Written as HTML: with controls, whatever it says, and never on its own.
      ...Object.fromEntries(['video', 'audio'].map(kind => [kind, (tag: string, { src, poster, ...attribs }: Record<string, string>) => ({
        tagName: tag,
        attribs: { ...attribs, ...(src && { src: inRepo('raw', src) }), ...(poster && { poster: inRepo('raw', poster) }), controls: '', preload: 'metadata' },
      })])),
      // <picture>'s light/dark variants: each candidate's URL ("a.png 2x, b.png 3x"), as GitHub does.
      'source': (tag, { src, ...attribs }) => ({ tagName: tag, attribs: src
        ? { ...attribs, src: inRepo('raw', src) }
        : attribs.srcset
          ? { ...attribs, srcset: attribs.srcset.split(',').map(c => {
              const [url = '', ...descriptor] = c.trim().split(/\s+/)
              return [inRepo('raw', url), ...descriptor].join(' ')
            }).join(', ') }
          : attribs }),
      '*': (tag, { id, name, ...attribs }) => ({ tagName: tag, attribs: { ...attribs, ...(id ?? name) && { id: `${ID}${(id ?? name)!.toLowerCase()}` } } }),
    },
  })
  // Task lists (`- [ ]`, `- [x]`), added after sanitizing: the checkbox is our markup, never the author's.
  // So is a heading's link to itself, shown as it's pointed at.
  return html.replace(/<h[1-6][^>]* id="([^"]+)"[^>]*>/g, (tag, id) => anchors ? `${tag}<a class="anchor" href="#${id}" aria-hidden="true" tabindex="-1"></a>` : tag).replace(/<li(?: data-line="(\d+)")?>(<p>)?\[([ x])\] /gi, (_, line, p = '', mark) =>
    `<li class="task">${p}<input type="checkbox"${line ? ` data-line="${line}"` : ''} disabled${mark === ' ' ? '' : ' checked'}> `)
}
