/**
 * An @name in prose: not part of an address (me@acme.com), a path or package (@types/node), or a link's text
 * (`[@ann](…)`, how migrated text names people on another server). A full stop or dash after it isn't in it.
 */
export const MENTION = /(?<![\w@/.[-])@([\w-](?:[\w.-]*[\w-])?)(?![\w/@]|[.-]\w)/g

/** The names @mentioned in prose, each once. */
export const mentionsIn = (prose: string) => [...new Set([...prose.matchAll(MENTION)].map(m => m[1]!))]

/** @acme/backend in prose, a team of an organization (a subgroup's: @acme/platform/api). A package's name reads the same: whether there is such a team is the caller's to ask. */
export const TEAM = /(?<![\w@/.[-])@((?:[\w-](?:[\w.-]*[\w-])?\/)+[\w-](?:[\w.-]*[\w-])?)(?![\w/@]|[.-]\w)/g
export const teamsIn = (prose: string) => [...new Set([...prose.matchAll(TEAM)].map(m => m[1]!))]
/** A team's organization: acme/platform of acme/platform/api. */
export const teamOwner = (team: string) => team.slice(0, team.lastIndexOf('/'))

/** acme/site#12, or #12 in the repo it's written in; not part of a word, a path or an address. */
export const ISSUE_REFERENCE = /(?<![\w@/.#&-])((?:[\w-][\w.-]*\/)+[\w-][\w.-]*)?#(\d+)\b/g

/** The issues and pull requests named in prose, or linked to on this site: each once, `repo` when it says which. */
export function issuesIn(prose: string, site = '') {
  const found = new Map<string, { repo?: string, number: number }>()
  const add = (repo: string | undefined, number: string) => found.set(`${repo ?? ''}#${number}`, { repo, number: Number(number) })
  for (const [, repo, number] of prose.matchAll(ISSUE_REFERENCE))
    add(repo, number!)
  if (site) {
    for (const part of prose.split(`${site}/`).slice(1)) {
      const link = /^((?:[\w-][\w.-]*\/)+[\w-][\w.-]*)\/(?:issues|pull)\/(\d+)\b/.exec(part)
      if (link)
        add(link[1], link[2]!)
    }
  }
  return [...found.values()]
}
