import type { Commit, RepoView, TreeEntry } from '#shared/types/git'
import { isUtf8 } from 'node:buffer'
import { readFile } from 'node:fs/promises'

// ponytail: bigger files get a "view raw" link; diffs' VirtualizedFile can show them if that's ever needed.
const MAX_BLOB = 1024 * 1024
const README = /^readme(?:\.(?:md|markdown|mdown|txt|rst))?$/i
const MARKDOWN = /\.(?:md|markdown|mdown)$/i
const TABLE = /\.[ct]sv$/i
const NOTEBOOK = /\.ipynb$/i

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
// A folder at a commit never changes: its entries, README and last commit kept, by the ref it was asked by too (the
// README's links use it). ~5–300 KB each, a big folder or README the most.
const folders = memo<RepoView>(48)
// A markdown file or a notebook as a page, by the same.
const documents = memo<string | undefined>(24)

/** A path at `?spec=<ref>/<path>` (or `?ref=` and `?path=`): a directory's entries and README, or a file's contents. */
export default defineEventHandler(async (event): Promise<RepoView> => {
  const { owner, name, dir } = await openRepo(event)
  const at = await openQuerySpec(event, dir)
  const { commit, path } = at
  const entry = path ? await treeEntry(dir, commit, path) : { type: 'tree' as const, sha: '', size: 0 }
  if (!entry || entry.type === 'commit')
    throw createError({ statusCode: 404, message: t('No such file or directory') })
  const last = (await log(dir, commit, { path, count: 1 }))[0] ?? null

  if (entry.type === 'blob') {
    let content = entry.size <= MAX_BLOB ? await gitRaw(dir, ['cat-file', 'blob', entry.sha]) : null
    // A Git LFS pointer: the file it stands for, when this server has it (raw serves that too).
    const lfs = content && await lfsObjectFor(dir, content)
    const awaited = !lfs && content ? parseLfsPointer(content) : undefined
    if (awaited)
      return { ref: at.ref, commit, path, last, type: 'blob', blob: { sha: entry.sha, size: awaited.size, binary: false, content: null, awaited: true } }
    if (lfs)
      content = lfs.size <= MAX_BLOB ? await readFile(lfs.file) : null
    // Git's own test, a NUL byte in the first 8000, which a PDF may pass as text.
    const binary = !!content && (['video', 'audio', 'pdf'].includes(mediaKind(path)!) || content.subarray(0, 8000).includes(0))
    const text = content && !binary ? content.toString() : null
    const place = { repo: `${owner}/${name}`, ref: at.ref, dir: path.split('/').slice(0, -1).join('/') }
    const html = text && (MARKDOWN.test(path) || NOTEBOOK.test(path))
      ? await documents([dir, commit, path, at.ref].join('\0'), async () => MARKDOWN.test(path) ? renderMarkdown(text, { ...place, anchors: true }) : renderNotebook(text, place))
      : undefined
    const table = text && TABLE.test(path) ? csvTable(text, escapeHtml) : undefined
    return { ref: at.ref, commit, path, last, type: 'blob', blob: { sha: entry.sha, size: lfs?.size ?? entry.size, binary, content: text, foreign: (text !== null && !isUtf8(content!)) || undefined, html, ...table } }
  }

  return folders([dir, commit, path, at.ref].join('\0'), () => folder(dir, owner, name, at.ref, commit, path, last))
})

async function folder(dir: string, owner: string, name: string, ref: string, commit: string, path: string, last: Commit | null): Promise<RepoView> {
  // <mode> SP <type> SP <object> TAB <name> NUL. The commit leads the argument, so it can't be read as an option.
  const entries = (await git(dir, ['ls-tree', '-z', path ? `${commit}:${path}` : commit]))
    .split('\0')
    .filter(Boolean)
    .map((line): TreeEntry => ({ name: line.slice(line.indexOf('\t') + 1), type: line.split(' ')[1] as TreeEntry['type'] }))
    .sort((a, b) => Number(b.type === 'tree') - Number(a.type === 'tree') || a.name.localeCompare(b.name))

  const readmeName = entries.filter(e => e.type === 'blob' && README.test(e.name)).sort((a, b) => Number(MARKDOWN.test(b.name)) - Number(MARKDOWN.test(a.name)))[0]?.name
  let readme = null
  if (readmeName) {
    const file = path ? `${path}/${readmeName}` : readmeName
    const text = await git(dir, ['cat-file', 'blob', `${commit}:${file}`], { maxBuffer: MAX_BLOB }).catch(() => null)
    if (text != null) {
      const html = MARKDOWN.test(readmeName)
        ? renderMarkdown(text, { repo: `${owner}/${name}`, ref, dir: path, anchors: true })
        : `<pre>${escapeHtml(text)}</pre>`
      readme = { path: file, html }
    }
  }
  return { ref, commit, path, last, type: 'tree', entries, readme }
}
