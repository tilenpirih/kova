import type { CommitPlaces } from '#shared/types/git'

const NAMES = 50

/** The branches and tags that have a commit, and the pull request it came in with: asked after the page is there. */
export default defineEventHandler(async (event): Promise<CommitPlaces> => {
  const { repo, dir } = await openRepo(event)
  const sha = await openCommit(dir, getRouterParam(event, 'sha') ?? '')
  // Milliseconds with the commit graph a gc writes; seconds of a big history without.
  const [out, main, pull] = await Promise.all([
    git(dir, ['for-each-ref', `--contains=${sha}`, '--sort=creatordate', '--format=%(refname)', 'refs/heads', 'refs/tags'], { timeout: 10_000 }),
    listRefs(dir).then(refs => defaultBranch(dir, refs)),
    pullOfCommit(dir, repo.id, sha, event.context.user),
  ])
  const refs = out.split('\n').filter(Boolean)
  const branches = refs.filter(r => r.startsWith('refs/heads/')).map(r => r.slice(11)).toSorted((a, b) => Number(b === main) - Number(a === main))
  const tags = refs.filter(r => r.startsWith('refs/tags/')).map(r => r.slice(10))
  return { branches: branches.slice(0, NAMES), branchCount: branches.length, tags: tags.slice(0, NAMES), tagCount: tags.length, pull }
})
