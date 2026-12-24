import type { IssueTemplate, Templates } from '#shared/types/issues'
import { parse } from 'yaml'
import { git, memo } from './git.ts'

// Where GitHub, Gitea and Forgejo look, and Kova's own; the first that has any wins.
const FOLDERS = ['.kova', '.forgejo', '.gitea', '.github', 'docs']
const names = (value: unknown) => (Array.isArray(value) ? value : String(value ?? '').split(',')).map(v => String(v).trim()).filter(Boolean)
const templates = memo<Templates>(64)

/** An issue template's front matter (name, about, title, labels, assignees) and its text. */
export function parseTemplate(file: string, source: string): IssueTemplate {
  const [, head = '', body = source] = /^---\r?\n([\s\S]*?)\r?\n---[^\S\n]*(?:\n([\s\S]*))?$/.exec(source.replace(/^\uFEFF/, '')) ?? []
  let front: Record<string, unknown> = {}
  try {
    front = (parse(head) ?? {}) as Record<string, unknown>
  }
  // Front matter that isn't YAML: the text still helps.
  catch {}
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
  return {
    file,
    name: text(front.name) || file.replace(/\.md$/i, '').replace(/[-_]+/g, ' '),
    about: text(front.about) || text(front.description),
    // "[Bug] " keeps its space: the title is typed after it.
    title: typeof front.title === 'string' ? front.title.slice(0, 250) : '',
    labels: names(front.labels),
    assignees: names(front.assignees),
    body: body.trimStart().slice(0, 65_536),
  }
}

/**
 * What a new issue or pull request starts from, as the files at a commit (a full SHA) say: ISSUE_TEMPLATE/*.md or one
 * ISSUE_TEMPLATE.md, and PULL_REQUEST_TEMPLATE.md, in .github and the like or at the top.
 * ponytail: Markdown templates only; GitHub's YAML issue forms would need a form builder.
 */
export function templatesAt(dir: string, sha: string) {
  return templates(`${dir}\0${sha}`, async () => {
    const list = async (...paths: string[]) => (await git(dir, ['ls-tree', '-z', '--name-only', sha, ...paths.length ? ['--', ...paths] : []])).split('\0').filter(n => /\.md$/i.test(n))
    const paths = [...await list(...FOLDERS.flatMap(f => [`${f}/`, `${f}/ISSUE_TEMPLATE/`])), ...await list()]
    const read = async (path: string) => git(dir, ['cat-file', 'blob', `${sha}:${path}`])
    const find = (name: string) => [...FOLDERS.map(f => `${f}/`), ''].flatMap(f => paths.filter(p => p.toLowerCase() === `${f}${name}`))[0]
    const folder = FOLDERS.find(f => paths.some(p => p.startsWith(`${f}/ISSUE_TEMPLATE/`)))
    const files = folder ? paths.filter(p => p.startsWith(`${folder}/ISSUE_TEMPLATE/`)).sort().slice(0, 20) : [find('issue_template.md')].filter(p => p !== undefined)
    const pull = find('pull_request_template.md')
    return {
      issues: await Promise.all(files.map(async p => parseTemplate(p.split('/').at(-1)!, await read(p)))),
      pull: pull ? (await read(pull)).slice(0, 65_536) : '',
    }
  })
}
