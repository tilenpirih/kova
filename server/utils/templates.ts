import type { IssueField, IssueTemplate, Templates } from '#shared/types/issues'
import { parse } from 'yaml'
import { git, memo } from './git.ts'

// Where GitHub, Gitea and Forgejo look, and Kova's own; the first that has any wins.
const FOLDERS = ['.kova', '.forgejo', '.gitea', '.github', 'docs']
const MAX = 65_536
const names = (value: unknown) => (Array.isArray(value) ? value : String(value ?? '').split(',')).map(v => String(v).trim()).filter(Boolean)
const text = (value: unknown) => typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''
const templates = memo<Templates>(64)

type Yaml = Record<string, unknown>
/** YAML that should be a mapping; an empty one if it's broken or something else. */
function mapping(source: string): Yaml {
  try {
    const value = parse(source.slice(0, MAX))
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Yaml : {}
  }
  catch {
    return {}
  }
}
function about(file: string, front: Yaml) {
  return {
    file,
    name: text(front.name) || file.replace(/\.(?:md|ya?ml)$/i, '').replace(/[-_]+/g, ' '),
    about: text(front.about) || text(front.description),
    // "[Bug] " keeps its space: the title is typed after it.
    title: typeof front.title === 'string' ? front.title.slice(0, 250) : '',
    labels: names(front.labels),
    assignees: names(front.assignees),
  }
}

/** An issue template's front matter (name, about, title, labels, assignees) and its text. */
export function parseTemplate(file: string, source: string): IssueTemplate {
  const [, head = '', body = source] = /^---\r?\n([\s\S]*?)\r?\n---[^\S\n]*(?:\n([\s\S]*))?$/.exec(source.replace(/^\uFEFF/, '')) ?? []
  // Front matter that isn't YAML: the text still helps.
  return { ...about(file, mapping(head)), body: body.trimStart().slice(0, MAX) }
}

const TYPES = ['markdown', 'input', 'textarea', 'dropdown', 'checkboxes'] as const

/** GitHub's issue form (ISSUE_TEMPLATE/*.yml): questions instead of a text; undefined for a file that has none. */
export function parseForm(file: string, source: string): IssueTemplate | undefined {
  const front = mapping(source)
  const seen = new Set<string>()
  const fields = (Array.isArray(front.body) ? front.body as Yaml[] : []).slice(0, 50).flatMap((item, i): IssueField[] => {
    const attributes = (item?.attributes ?? {}) as Yaml
    const required = ((item?.validations ?? {}) as Yaml).required === true
    // A type of tomorrow's asks its question as a text.
    const type = TYPES.find(x => x === item?.type) ?? 'textarea'
    const options = (Array.isArray(attributes.options) ? attributes.options : []).slice(0, 200).map(o => typeof o === 'object' && o
      ? { label: text((o as Yaml).label), required: (o as Yaml).required === true }
      : { label: text(typeof o === 'boolean' ? String(o) : o), required: false }).filter(o => o.label)
    const label = text(attributes.label)
    if (type === 'markdown' ? !text(attributes.value) : !label || (!options.length && (type === 'dropdown' || type === 'checkboxes')))
      return []
    let id = text(item.id) || `field-${i}`
    while (seen.has(id))
      id += '-'
    seen.add(id)
    return [{
      type,
      id,
      label,
      html: text(type === 'markdown' ? attributes.value : attributes.description),
      placeholder: text(attributes.placeholder),
      value: type === 'dropdown' ? options[typeof attributes.default === 'number' ? attributes.default : -1]?.label ?? '' : text(attributes.value),
      options,
      multiple: attributes.multiple === true,
      required,
      render: /^[\w+#.-]{1,30}$/.exec(text(attributes.render))?.[0] ?? '',
    }]
  })
  return fields.some(f => f.type !== 'markdown') ? { ...about(file, front), body: '', fields } : undefined
}

/** ISSUE_TEMPLATE/config.yml: whether an issue may start from nothing, and places to go instead of opening one. */
function parseConfig(source: string): Pick<Templates, 'blank' | 'links'> {
  const config = mapping(source)
  const all = Array.isArray(config.contact_links) ? config.contact_links as Yaml[] : []
  const links = all.slice(0, 10).map(l => ({ name: text(l?.name), url: text(l?.url), about: text(l?.about) })).filter(l => l.name && /^(?:https?:\/\/|mailto:)/i.test(l.url))
  return { blank: config.blank_issues_enabled !== false, links }
}

/**
 * What a new issue or pull request starts from, as the files at a commit (a full SHA) say: the .md and .yml files
 * (forms) of ISSUE_TEMPLATE/ or one ISSUE_TEMPLATE.md, and PULL_REQUEST_TEMPLATE.md, in .github and the like or at the top.
 */
export function templatesAt(dir: string, sha: string) {
  return templates(`${dir}\0${sha}`, async () => {
    const list = async (...paths: string[]) => (await git(dir, ['ls-tree', '-z', '--name-only', sha, ...paths.length ? ['--', ...paths] : []])).split('\0').filter(n => /\.(?:md|ya?ml)$/i.test(n))
    const paths = [...await list(...FOLDERS.flatMap(f => [`${f}/`, `${f}/ISSUE_TEMPLATE/`])), ...await list()]
    // One that's no form anyone fills in (megabytes) is as if it was empty.
    const read = async (path: string) => git(dir, ['cat-file', 'blob', `${sha}:${path}`], { maxBuffer: 256 * 1024 }).catch(() => '')
    const find = (name: string) => [...FOLDERS.map(f => `${f}/`), ''].flatMap(f => paths.filter(p => p.toLowerCase() === `${f}${name}`))[0]
    const isConfig = (path: string) => /\/config\.ya?ml$/i.test(path)
    const folder = FOLDERS.find(f => paths.some(p => p.startsWith(`${f}/ISSUE_TEMPLATE/`)))
    const inside = folder ? paths.filter(p => p.startsWith(`${folder}/ISSUE_TEMPLATE/`)).sort() : []
    const files = folder ? inside.filter(p => !isConfig(p)).slice(0, 20) : [find('issue_template.md')].filter(p => p !== undefined)
    const config = inside.find(isConfig)
    const pull = find('pull_request_template.md')
    const issues = await Promise.all(files.map(async p => (/\.md$/i.test(p) ? parseTemplate : parseForm)(p.split('/').at(-1)!, await read(p))))
    const some = issues.filter(i => i !== undefined)
    const { blank, links } = parseConfig(config ? await read(config) : '')
    // With nothing else to start from, a blank one it is.
    return { issues: some, blank: blank || !some.length, links, pull: pull ? (await read(pull)).slice(0, MAX) : '' }
  })
}
