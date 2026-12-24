defineRouteMeta({
  openAPI: {
    tags: [
      'Releases',
    ],
    summary: 'Notes for a release, from the pull requests merged since the one before',
  },
})

/**
 * Notes to start a release from: ?tag= (or, while it doesn't exist, ?target=, the branch it will point at), since
 * ?since= (a tag) or the newest release before it. The pull requests merged in between, else the commits.
 */
export default defineEventHandler(async event => {
  const { repo, access, dir } = await openRepo(event)
  requireWrite(access)
  const query = getQuery(event)
  const refs = await listRefs(dir)
  const tags = new Map(refs.filter(r => r.kind === 'tag').map(r => [r.name, r.commit]))
  const tag = String(query.tag ?? '')
  const to = tags.get(tag) ?? (await openSpec(dir, String(query.target || await defaultBranch(dir, refs)))).commit
  // The newest release this one's history has; none yet: everything.
  let since = tags.has(String(query.since)) ? String(query.since) : undefined
  if (!since) {
    const before = all<{ tag: string }>('SELECT tag FROM releases WHERE repo_id = ? AND draft = 0 AND tag != ? ORDER BY created_at DESC, id DESC LIMIT 20', repo.id, tag)
    for (const r of before) {
      if (tags.has(r.tag) && tags.get(r.tag) !== to && await git(dir, ['merge-base', '--is-ancestor', tags.get(r.tag)!, to]).then(() => true, () => false)) {
        since = r.tag
        break
      }
    }
  }
  const range = [to, ...since ? [`^${tags.get(since)}`] : []]
  const shas = new Set((await git(dir, ['rev-list', '-n20000', '--end-of-options', ...range])).split('\n'))
  const pulls = all<{ number: number, title: string, author: string | null, sha: string }>(
    `SELECT i.number, i.title, u.name AS author, p.merge_sha AS sha FROM pull_requests p JOIN issues i ON i.id = p.issue_id LEFT JOIN users u ON u.id = i.author_id
     WHERE i.repo_id = ? AND p.merged_at IS NOT NULL AND i.confidential = 0 ORDER BY p.merged_at`,
    repo.id,
  ).filter(p => shas.has(p.sha))
  const commits = pulls.length ? [] : (await log(dir, to, { count: 50, range: since ? tags.get(since)! : '' })).filter(c => !c.subject.startsWith('Merge '))
  const lines = pulls.length
    ? pulls.map(p => `- ${p.title} (#${p.number})${p.author ? ` @${p.author}` : ''}`)
    : commits.map(c => `- ${c.subject} (${c.sha.slice(0, 7)})`)
  return { since: since ?? null, body: lines.length ? `## ${t('What\'s new')}\n\n${lines.join('\n')}\n` : '' }
})
