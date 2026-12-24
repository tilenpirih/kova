defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'The templates for new issues and pull requests, from the repository\'s files',
  },
})

/** ISSUE_TEMPLATE/*.md and PULL_REQUEST_TEMPLATE.md on the default branch (server/utils/templates.ts). */
export default defineEventHandler(async event => {
  const { dir } = await openRepo(event)
  const refs = await listRefs(dir)
  const branch = await defaultBranch(dir, refs)
  const sha = refs.find(r => r.kind === 'branch' && r.name === branch)?.commit
  return sha ? templatesAt(dir, sha) : { issues: [], pull: '' }
})
