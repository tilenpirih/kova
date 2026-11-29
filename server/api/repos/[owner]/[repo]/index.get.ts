import type { Repo } from '#shared/types/git'

export default defineEventHandler(async (event): Promise<Repo> => {
  const { repo, access, dir } = await openRepo(event)
  const refs = await listRefs(dir)
  return {
    owner: repo.owner,
    name: repo.name,
    description: repo.description,
    private: !!repo.private,
    access,
    defaultBranch: await defaultBranch(dir, refs),
    branches: refs.filter(r => r.kind === 'branch').map(r => r.name),
    tags: refs.filter(r => r.kind === 'tag').map(r => r.name),
  }
})
