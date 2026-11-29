import type { RefDetail } from '#shared/types/git'

// An annotated tag's own fields are the tag's (its message, a tagger instead of an author); the `*` ones are its
// commit's, empty for anything else. ahead-behind counts against HEAD, the default branch.
const FIELDS = ['refname', 'objectname', '*objectname', 'subject', '*subject', 'authorname', '*authorname', 'authoremail:trim', '*authoremail:trim', 'authordate:iso-strict', '*authordate:iso-strict', 'ahead-behind:HEAD']

/** Branches and tags with their commits, newest first. */
export default defineEventHandler(async (event): Promise<RefDetail[]> => {
  const { repo, dir } = await openRepo(event)
  const pulls = new Map(all<{ head: string, number: number }>(
    'SELECT p.head, i.number FROM pull_requests p JOIN issues i ON i.id = p.issue_id WHERE i.repo_id = ? AND i.closed_at IS NULL',
    repo.id,
  ).map(p => [p.head, p.number]))
  const out = await git(dir, ['for-each-ref', '--sort=-creatordate', `--format=${FIELDS.map(f => `%(${f})`).join('%1f')}%1e`, 'refs/heads', 'refs/tags'])
  return out.split('\x1E').map(s => s.trim()).filter(Boolean).map(record => {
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
    }
  })
})
