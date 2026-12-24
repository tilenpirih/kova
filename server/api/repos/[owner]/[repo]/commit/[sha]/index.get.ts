import type { CommitDetail } from '#shared/types/git'

/** A commit's message and metadata; its diff is ./patch, which the page loads in the browser. */
export default defineEventHandler(async (event): Promise<CommitDetail> => {
  const { dir } = await openRepo(event)
  const sha = await openCommit(dir, getRouterParam(event, 'sha') ?? '')
  const meta = await git(dir, ['show', '-s', '--format=%P%x1f%an%x1f%ae%x1f%aI%x1f%B', sha])
  const [parents = '', author = '', email = '', date = '', message = ''] = meta.split('\x1F')
  const [subject = '', ...body] = message.trim().split('\n')
  return { sha, parents: parents.split(' ').filter(Boolean), author, email, date, subject, body: body.join('\n').trim(), signature: (await commitSignatures(dir, [sha]))[sha] ?? null }
})
