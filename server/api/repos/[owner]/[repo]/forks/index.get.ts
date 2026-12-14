defineRouteMeta({ openAPI: { tags: ['Repositories'], summary: 'The forks of a repository you can see, with their branches' } })

/** The forks the user can see, oldest first, with their branches: the compare page offers them as heads. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const dataDir = useRuntimeConfig().dataDir
  return Promise.all(listForks(repo, event.context.user).map(async f => ({
    ...toSummary(f),
    branches: (await listRefs(repoDir(dataDir, f.owner, f.name)!).catch(() => [])).filter(r => r.kind === 'branch').map(r => r.name),
  })))
})
