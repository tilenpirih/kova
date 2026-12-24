import type { RepoRow } from './repo'

type Asked = Pick<SessionUser, 'id'>

/** Who was asked to review a pull request and hasn't yet. */
export function askedReviewers(issueId: number) {
  return all<{ name: string }>('SELECT u.name FROM review_requests q JOIN users u ON u.id = q.user_id WHERE q.issue_id = ? ORDER BY q.created_at, u.name', issueId).map(u => u.name)
}

/**
 * Asks these people (user names) for a review, and no one else: those left out are no longer asked. Someone who has
 * reviewed already is asked again. The newly asked hear of it.
 */
export function askReviewers(repo: RepoRow, issue: { id: number, authorId: number | null }, names: string[], actorId: number) {
  const people = [...new Set(names)].map(name => userById(userId(name))!)
  for (const person of people) {
    if (person.id === issue.authorId)
      throw createError({ statusCode: 400, message: t('Not on your own pull request') })
    if (!hasAccess(accessTo(repo, person), 'write'))
      throw createError({ statusCode: 400, message: t('{name} can\'t review here: it takes write access to the repository', { name: person.name }) })
  }
  for (const { id } of all<{ id: number }>('SELECT user_id AS id FROM review_requests WHERE issue_id = ?', issue.id)) {
    if (!people.some(p => p.id === id))
      run('DELETE FROM review_requests WHERE issue_id = ? AND user_id = ?', issue.id, id)
  }
  ask(repo, issue.id, people, actorId)
}

/** Asks those not asked yet, who hear of it; they follow the pull request from now on, unless they muted it. */
function ask(repo: RepoRow, issueId: number, people: Asked[], actorId: number | null) {
  const added = transaction(() => people.map(p => p.id).filter(id => {
    const { changes } = run('INSERT OR IGNORE INTO review_requests (issue_id, user_id, asked_by) VALUES (?, ?, ?)', issueId, id, actorId)
    if (changes)
      run('INSERT OR IGNORE INTO issue_subscriptions (user_id, issue_id, subscribed) VALUES (?, ?, 1)', id, issueId)
    return changes
  }))
  reviewRequestedEvent(repo, issueId, added, actorId)
}

// From a team, at most this many: those with the fewest reviews waiting.
const PER_TEAM = 5

/** The people a CODEOWNERS entry names: @someone, @org/team ("Front end" is front-end), or an account's email address. */
function ownerPeople(owner: string) {
  const name = owner.replace(/^@/, '')
  const at = name.lastIndexOf('/')
  const rows = !owner.startsWith('@')
    ? all<{ id: number }>(`SELECT u.id FROM users u WHERE u.kind = 'user' AND u.email = ?`, owner)
    : at < 0
      ? all<{ id: number }>(`SELECT u.id FROM users u WHERE u.kind = 'user' AND u.name = ?`, name)
      : all<{ id: number }>(
          `SELECT m.user_id AS id FROM teams t JOIN users o ON o.id = t.org_id JOIN team_members m ON m.team_id = t.id
           WHERE o.name = ? AND replace(t.name, ' ', '-') = replace(?, ' ', '-') COLLATE NOCASE ORDER BY (SELECT count(*) FROM review_requests q WHERE q.user_id = m.user_id), m.user_id`,
          name.slice(0, at),
          name.slice(at + 1),
        )
  return { team: at >= 0, people: rows.map(r => userById(r.id)).filter(u => !!u) }
}

/**
 * Asks the owners of the files a pull request changes for a review (CODEOWNERS on its base branch), those who may give
 * one: when it opens, when a draft is ready, and when a push (`moved`) reaches files of others than before. Never
 * throws: a file no one can read is no reason not to open it.
 */
export async function askCodeOwners(dir: string, repo: RepoRow, issueId: number, actorId: number | null, moved?: { old: string, sha: string }) {
  try {
    const pull = findPull(issueId)
    const { authorId, number } = one<{ authorId: number | null, number: number }>('SELECT author_id AS authorId, number FROM issues WHERE id = ?', issueId)!
    if (moved && pull?.draft)
      return
    const base = pull && (await listRefs(dir)).find(r => r.kind === 'branch' && r.name === pull.base)?.commit
    const rules = base ? await codeOwnersAt(dir, base) : []
    if (!rules.length)
      return
    const owners = async (head: string) => ownersOf(rules, await changedPaths(dir, base!, head))
    // Those it asked before have answered, or been left out by someone: not again at every push.
    const before = moved ? await owners(moved.old) : []
    const people = (await owners(moved?.sha ?? (await refSha(dir, `refs/pull/${number}/head`))!)).filter(o => !before.includes(o)).slice(0, 50).flatMap(owner => {
      const { team, people } = ownerPeople(owner)
      const able = people.filter(p => p.id !== authorId && hasAccess(accessTo(repo, p), 'write'))
      return team ? able.slice(0, PER_TEAM) : able
    })
    ask(repo, issueId, people.slice(0, 20), actorId)
  }
  catch (error) {
    console.warn(`[code owners] ${repo.owner}/${repo.name}: ${(error as Error).message}`)
  }
}

const changed = memo<string[]>(256)

/** The files changed since `head` left `base` (full SHAs both). */
function changedPaths(dir: string, base: string, head: string) {
  return changed(`${dir}\0${base}\0${head}`, async () => (await git(dir, ['diff', '--name-only', '--no-renames', '-z', `${base}...${head}`])).split('\0').filter(Boolean))
}

/**
 * Whose approval a pull request still needs where its base branch asks for the code owners': for the files each entry
 * of CODEOWNERS covers, one of its owners. Files whose owners can't review (no one by that name here, no write access,
 * or only its author) need no one: it could never go in.
 */
export async function ownersMissing(dir: string, repo: RepoRow, authorId: number | null, approvals: string[], base: string, head: string) {
  const rules = await codeOwnersAt(dir, base)
  if (!rules.length)
    return []
  const groups = new Map<string, string[]>()
  for (const path of await changedPaths(dir, base, head)) {
    const owners = ownersOf(rules, [path])
    if (owners.length)
      groups.set(owners.join(' '), owners)
  }
  return [...groups.values()].filter(owners => {
    const able = owners.flatMap(o => ownerPeople(o).people).filter(p => p.id !== authorId && hasAccess(accessTo(repo, p), 'write'))
    return able.length && !able.some(p => approvals.includes(p.name))
  })
}

/**
 * New commits came to a pull request: where its base branch says so, the approvals given before them don't count any
 * more, and those who gave them are asked again. Unless it changes the same lines as before: a rebase, or its base
 * merged in.
 */
export async function dropApprovals(dir: string, repo: RepoRow, pull: { issueId: number, base: string }, moved: { old: string, sha: string }, actorId: number | null) {
  if (!ruleFor(protectionRules(repo.id), pull.base)?.dropApprovals)
    return
  const approved = all<{ id: number }>('SELECT DISTINCT author_id AS id FROM comments WHERE issue_id = ? AND kind = \'approved\' AND stale = 0 AND author_id IS NOT NULL', pull.issueId)
  if (!approved.length)
    return
  const patch = async (head: string) => {
    const from = (await git(dir, ['merge-base', `refs/heads/${pull.base}`, head])).trim()
    return rangePatch(dir, from, head)
  }
  const [before, after] = await Promise.all([patch(moved.old), patch(moved.sha)]).catch(() => [null, null])
  if (before && after && samePatch(before, after))
    return
  run('UPDATE comments SET stale = 1 WHERE issue_id = ? AND kind = \'approved\'', pull.issueId)
  ask(repo, pull.issueId, approved.map(p => userById(p.id)).filter(p => !!p && hasAccess(accessTo(repo, p), 'write')) as Asked[], actorId)
}
