import type { RefDetail } from '#shared/types/git'
import { createHash } from 'node:crypto'

// An annotated tag's own fields are the tag's (its message, a tagger instead of an author); the `*` ones are its
// commit's, empty for anything else. ahead-behind counts against HEAD, the default branch.
const FIELDS = ['refname', 'objectname', '*objectname', 'subject', '*subject', 'authorname', '*authorname', 'authoremail:trim', '*authoremail:trim', 'authordate:iso-strict', '*authordate:iso-strict', 'ahead-behind:HEAD']

// ahead-behind walks history for every branch: on git/git's thousand refs, over a second of git each time the
// Branches page opened (scripts/bench). The same refs and default branch give the same list, so it's kept until one
// moves. ponytail: an annotated tag rewritten onto the same commit shows its old message until then.
const lists = memo<string>(16)

/** Branches and tags with their commits, newest first; `?kind=` only one of the two. */
export default defineEventHandler(async (event): Promise<RefDetail[]> => {
  const { repo, dir } = await openRepo(event)
  const pulls = new Map(all<{ head: string, number: number }>(
    'SELECT p.head, i.number FROM pull_requests p JOIN issues i ON i.id = p.issue_id WHERE i.repo_id = ? AND p.head_owner IS NULL AND i.closed_at IS NULL',
    repo.id,
  ).map(p => [p.head, p.number]))
  const merged = new Map(all<{ head: string, sha: string, number: number }>(
    'SELECT p.head, p.head_sha AS sha, i.number FROM pull_requests p JOIN issues i ON i.id = p.issue_id WHERE i.repo_id = ? AND p.head_owner IS NULL AND p.merged_at IS NOT NULL',
    repo.id,
  ).map(p => [`${p.head} ${p.sha}`, p.number]))
  const refs = await listRefs(dir)
  const key = createHash('sha256').update([dir, await defaultBranch(dir, refs), ...refs.map(r => `${r.full} ${r.commit}`)].join('\n')).digest('hex')
  const out = await lists(key, () => git(dir, ['for-each-ref', '--sort=-creatordate', `--format=${FIELDS.map(f => `%(${f})`).join('%1f')}%1e`, 'refs/heads', 'refs/tags']))
  const { kind: only } = getQuery(event)
  const under = only === 'tag' ? 'refs/tags/' : only === 'branch' ? 'refs/heads/' : 'refs/'
  return out.split('\x1E').map(s => s.trim()).filter(s => s.startsWith(under)).map(record => {
    const [ref = '', sha = '', tagSha, subject = '', tagSubject, author = '', tagAuthor, email = '', tagEmail, date = '', tagDate, counts = ''] = record.split('\x1F')
    const kind = ref.startsWith('refs/heads/') ? 'branch' : 'tag'
    const [ahead = 0, behind = 0] = kind === 'branch' ? counts.split(' ').map(Number) : []
    return {
      name: ref.replace(/^refs\/(?:heads|tags)\//, ''),
      kind,
      commit: { sha: tagSha || sha, subject: tagSubject || subject, author: tagAuthor || author, email: tagEmail || email, date: tagDate || date },
      ahead,
      behind,
      pull: kind === 'branch' ? pulls.get(ref.slice(11)) ?? null : null,
      merged: kind === 'branch' ? merged.get(`${ref.slice(11)} ${sha}`) ?? null : null,
    }
  })
})
