import { git, memo } from './git.ts'

// CODEOWNERS, as GitHub, GitLab and Gitea read it: which people and teams answer for which files. They are asked to
// review a pull request that changes them (askCodeOwners, reviewers.ts). Plain node: test/codeOwners.test.ts.

export interface OwnerRule { pattern: RegExp, owners: string[] }

/** A gitignore-like pattern: `*.js` anywhere, `/docs/` from the top, `docs/*` only right in it, `**` any depth. */
function matcher(pattern: string) {
  const anchored = pattern.replace(/\/$/, '').includes('/')
  const body = pattern.replace(/^\//, '').replace(/\/$/, '').split(/(\*\*\/|\*+|\?)/).map(part => part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : part.startsWith('*') ? '[^/]*' : part === '?' ? '[^/]' : part.replace(/[.+^${}()|[\]\\]/g, '\\$&')).join('')
  // A folder's name means what's in it; docs/* means its own files alone.
  const end = pattern.endsWith('/') ? '/.*' : /[^*]\/\*$|^\/\*$/.test(pattern) ? '' : '(?:/.*)?'
  return new RegExp(`^${anchored ? '' : '(?:.*/)?'}${body}${end}$`)
}

/** The file's rules, in its order. Comments, GitLab's [section] lines and patterns past belief are left out. */
export function parseCodeOwners(text: string): OwnerRule[] {
  return text.slice(0, 256 * 1024).split(/\r?\n/).flatMap(line => {
    // A space in a path is written "\ ".
    const [pattern, ...owners] = line.replace(/(?:^|\s)#.*$/, '').trim().split(/(?<!\\)\s+/).map(w => w.replace(/\\([ #])/g, '$1'))
    if (!pattern || /^\^?\[/.test(pattern) || pattern.startsWith('!') || pattern.length > 200 || (pattern.match(/\*+/g)?.length ?? 0) > 6)
      return []
    return [{ pattern: matcher(pattern), owners }]
  })
}

/** Who owns these files: for each the last rule that matches it, as git's own ignore files work; each once. */
export function ownersOf(rules: OwnerRule[], paths: string[]) {
  return [...new Set(paths.flatMap(path => rules.findLast(r => r.pattern.test(path))?.owners ?? []))]
}

const files = memo<OwnerRule[]>(64)

/** The rules at a commit (a full SHA): .github/CODEOWNERS and the like, the first there is. */
export function codeOwnersAt(dir: string, sha: string) {
  return files(`${dir}\0${sha}`, async () => {
    const places = ['.kova', '.forgejo', '.gitea', '.github', '.gitlab'].map(f => `${f}/CODEOWNERS`)
    const all = [...places, 'CODEOWNERS', 'docs/CODEOWNERS']
    const there = new Set((await git(dir, ['ls-tree', '-z', '--name-only', sha, '--', ...all])).split('\0'))
    const path = all.find(p => there.has(p))
    return path ? parseCodeOwners(await git(dir, ['cat-file', 'blob', `${sha}:${path}`])) : []
  })
}
