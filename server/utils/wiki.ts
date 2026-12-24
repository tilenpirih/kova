import type { H3Event } from 'h3'
import type { FileChange } from './git'
import type { RepoRow } from './repo'

// A repo's wiki, as GitHub's: a second bare repo beside it (<name>.wiki.git) whose pages are markdown files on main.
// `Getting-Started.md` is the page "Getting Started" at /owner/repo/wiki/Getting-Started. It clones and pushes like
// any repo (same access as the code), and a rename, transfer, delete or backup takes it along.

export const WIKI_REF = 'refs/heads/main'

export const wikiDir = (repo: Pick<RepoRow, 'owner' | 'name'>) => repoDir(useRuntimeConfig().dataDir, repo.owner, `${repo.name}.wiki`)!

/** "Guides/Getting Started" → "Guides/Getting-Started", the page's file (without .md) in its folder. */
export const pageSlug = (title: string) => title.split('/').map(part => part.trim().replace(/[\s\\]+/g, '-')).filter(Boolean).join('/')
/** "docs/Getting-Started.md" → "Getting Started". */
export const pageTitle = (path: string) => path.split('/').pop()!.replace(/\.md$/i, '').replace(/-/g, ' ')

/** The wiki's newest commit, or null while it has no pages (or no folder yet). */
export async function wikiHead(dir: string) {
  return (await git(dir, ['rev-parse', '--verify', '--quiet', WIKI_REF]).catch(() => '')).trim() || null
}

/** Every page (a .md file; `_Sidebar.md` and the like are parts, not pages), as its path and title. */
export async function wikiPages(dir: string, head: string) {
  return (await git(dir, ['ls-tree', '-r', '-z', '--name-only', head]))
    .split('\0')
    .filter(p => /\.md$/i.test(p) && !p.split('/').pop()!.startsWith('_'))
    .map(path => ({ path, slug: path.replace(/\.md$/i, ''), title: pageTitle(path), folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '' }))
    // Home, the pages at the top, then each folder's.
    .sort((a, b) => Number(/^home$/i.test(b.slug)) - Number(/^home$/i.test(a.slug)) || Number(!!a.folder) - Number(!!b.folder) || a.folder.localeCompare(b.folder) || a.title.localeCompare(b.title))
}

/** Pages whose title or text has these words (git grep, case aside), with a few matching lines each. */
export async function searchWiki(dir: string, head: string, query: string) {
  const words = query.toLowerCase()
  const pages = await wikiPages(dir, head)
  const { files } = await grep(dir, head, query, { perFile: 3 })
  const lines = new Map(files.map(f => [f.path, f.matches]))
  return pages
    .filter(p => lines.has(p.path) || p.title.toLowerCase().includes(words))
    .map(p => ({ slug: p.slug, title: p.title, folder: p.folder, matches: lines.get(p.path) ?? [] }))
}

/**
 * The repo a git URL names: itself, or its wiki (`acme/site.wiki`). Repo names can't end in .wiki (create, transfer),
 * so the two never meet.
 */
export function findGitRepo(owner: string, name: string) {
  const code = name.toLowerCase().endsWith('.wiki') ? findRepoOrMoved(owner, name.slice(0, -5)) : undefined
  const repo = code ?? findRepoOrMoved(owner, name)
  return repo && { repo, wiki: !!code, dir: code ? wikiDir(repo) : repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)! }
}

/** A page's address from `[[Page]]` or `[[Page#Part]]`: `.md` marks it a page, whatever dots its name has (Node.js). */
function pageLink(page: string) {
  const [name = '', ...part] = page.split('#')
  return `${name.trim() ? `${encodeURI(pageSlug(name))}.md` : ''}${part.length ? `#${encodeURIComponent(headingSlug(part.join('#')))}` : ''}`
}

/**
 * A page as HTML. `[[Page]]` and `[[Link text|Page]]` (GitHub's) and relative links open pages; pictures and other
 * files come from the wiki's own files.
 */
export function renderWiki(source: string, repo: { owner: string, name: string }) {
  const text = outsideCode(source, prose => prose.replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_, label: string, page?: string) => `[${label.trim()}](${pageLink(page ?? label)})`))
  const base = `/${repo.owner}/${repo.name}`
  return renderMarkdown(text, {
    repo: `${repo.owner}/${repo.name}`,
    ref: 'main',
    dir: '',
    anchors: true,
    link: (kind, path, hash) => kind === 'raw' || /\.(?!md$)\w+$/i.test(path) ? `${base}/wiki-files${path}` : `${base}/wiki${path.replace(/\.md$/i, '')}${hash}`,
  })
}

/** One commit on the wiki's main by the signed-in user, moving main only if it's still at `head`. */
export async function saveWiki(event: H3Event, dir: string, head: string | null, changes: FileChange[], message: string) {
  const user = requireUser(event)
  const sha = await commitFiles(dir, head, changes, message, { name: user.fullName || user.name, email: user.email }).catch((error: Error) => {
    throw createError({ statusCode: 400, message: error.message })
  })
  await updateRef(dir, WIKI_REF, sha, head ?? '').catch(() => {
    throw createError({ statusCode: 409, message: t('The wiki changed meanwhile: reload and try again') })
  })
}
