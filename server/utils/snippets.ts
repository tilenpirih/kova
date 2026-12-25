import type { H3Event } from 'h3'
import type { SessionUser } from '#shared/types/site'
import { join } from 'node:path'
import { z } from 'zod'

// Snippets (migration 38): a title, a few files and their history in a small bare repo of their own, cloned like a
// repo at /snippets/<id>.git. A user's own, or an organization's: public, or private (its members see it).

export interface SnippetRow { id: number, ownerId: number, owner: string, ownerKind: 'user' | 'org', authorId: number | null, author: string | null, title: string, description: string, private: number, files: string, createdAt: string, updatedAt: string }

export const SNIPPET_COLUMNS = `
  s.id, s.owner_id AS ownerId, o.name AS owner, o.kind AS ownerKind, s.author_id AS authorId, a.name AS author,
  s.title, s.description, s.private, s.files, s.created_at AS createdAt, s.updated_at AS updatedAt`
export const SNIPPET_JOINS = 'FROM snippets s JOIN users o ON o.id = s.owner_id LEFT JOIN users a ON a.id = s.author_id'

export const snippetDir = (id: number) => join(useRuntimeConfig().dataDir, 'snippets', `${id}.git`)

/** SQL: the snippets `s` the user may see: public ones, theirs, and their organizations' (and subgroups'). */
export function visibleSnippets(user?: SessionUser) {
  if (user?.isAdmin)
    return { where: '1', params: [] as number[] }
  if (!user)
    return { where: 's.private = 0', params: [] as number[] }
  return {
    where: `(s.private = 0 OR s.owner_id = ? OR s.owner_id IN (SELECT t.org_id FROM org_tree t JOIN org_members m ON m.org_id = t.ancestor_id WHERE m.user_id = ?))`,
    params: [user.id, user.id],
  }
}

/** May change or delete it: its author, its owner, an owner of its organization, or an admin. */
export function canEditSnippet(s: SnippetRow, user?: SessionUser) {
  return !!user && (user.isAdmin || s.ownerId === user.id || s.authorId === user.id || (s.ownerKind === 'org' && orgRole(s.ownerId, user.id) === 'owner'))
}

export function findSnippet(id: number, user?: SessionUser) {
  const see = visibleSnippets(user)
  return one<SnippetRow>(`SELECT ${SNIPPET_COLUMNS} ${SNIPPET_JOINS} WHERE s.id = ? AND ${see.where}`, id, ...see.params)
}

/** The snippet named by the route's :id if the user may see it (`edit`: change it), else a 404 (or 403). */
export function openSnippet(event: H3Event, { edit = false } = {}) {
  const snippet = findSnippet(Number(getRouterParam(event, 'id')), event.context.user)
  if (!snippet)
    throw createError({ statusCode: 404, message: t('No such snippet') })
  if (edit && !canEditSnippet(snippet, event.context.user))
    throw createError({ statusCode: 403, message: t('Only its author and owners change it') })
  return { snippet, dir: snippetDir(snippet.id) }
}

// A file's text: this many UTF-16 units at most, each up to three bytes of UTF-8 (the most `snippetFiles` reads, or
// editing would find a file it can't show, and save it empty).
const MAX_TEXT = 1024 * 1024

/** Its files at the newest commit: name, text (null for a binary) and size. */
export async function snippetFiles(dir: string) {
  const head = (await git(dir, ['rev-parse', '--verify', '--quiet', 'refs/heads/main']).catch(() => '')).trim()
  if (!head)
    return []
  const out = await git(dir, ['ls-tree', '-l', '-z', head])
  return Promise.all(out.split('\0').filter(Boolean).map(async line => {
    const [meta = '', name = ''] = line.split('\t')
    const [, , sha = '', size = '0'] = meta.split(/ +/)
    const raw = Number(size) <= MAX_TEXT * 3 ? await gitRaw(dir, ['cat-file', 'blob', sha]) : null
    return { name, size: Number(size), content: raw && !raw.includes(0) ? raw.toString('utf8') : null }
  }))
}

// A file's name: no folders, nothing hidden or git's own, no control characters, 100 characters at most.
function fileName(name: string) {
  return !!name && name.length <= 100 && !name.startsWith('.') && !/[/\\]/.test(name)
    && ![...name].some(c => c.charCodeAt(0) < 32) && !name.toLowerCase().endsWith('.git')
}

/** The body of a new or changed snippet: what, whose, who sees it, and its files (the whole set). */
export const snippetBody = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).default(''),
  private: z.boolean().default(false),
  files: z.array(z.object({ name: z.string().trim().refine(fileName, { error: () => t('File names: no folders, not starting with a dot') }), content: z.string().max(MAX_TEXT).refine(c => !c.includes('\0'), { error: () => t('Text only: there\'s a null character in it') }) }))
    .min(1)
    .max(20)
    .refine(files => new Set(files.map(f => f.name.toLowerCase())).size === files.length, { error: () => t('Two files can\'t have the same name') }),
})

/** Commits the files as they should be now (others removed), on main, as the user. */
export async function saveSnippetFiles(dir: string, files: { name: string, content: string }[], message: string, user: SessionUser) {
  if (!await isRepo(dir))
    await gitInit(dir)
  const head = (await git(dir, ['rev-parse', '--verify', '--quiet', 'refs/heads/main']).catch(() => '')).trim() || null
  const gone = (await snippetFiles(dir)).filter(f => !files.some(n => n.name === f.name)).map(f => ({ path: f.name, content: null }))
  const sha = await commitFiles(dir, head, [...files.map(f => ({ path: f.name, content: f.content })), ...gone], message, { name: user.fullName || user.name, email: user.email })
  await updateRef(dir, 'refs/heads/main', sha, head ?? '').catch(() => {
    throw createError({ statusCode: 409, message: t('It changed meanwhile: reload and try again') })
  })
}
