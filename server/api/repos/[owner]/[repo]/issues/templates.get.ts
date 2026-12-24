defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'The templates for new issues and pull requests, from the repository\'s files',
  },
})

/** ISSUE_TEMPLATE/*.md and *.yml and PULL_REQUEST_TEMPLATE.md on the default branch (server/utils/templates.ts). */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const refs = await listRefs(dir)
  const branch = await defaultBranch(dir, refs)
  const sha = refs.find(r => r.kind === 'branch' && r.name === branch)?.commit
  if (!sha)
    return { issues: [], blank: true, links: [], pull: '' }
  const found = await templatesAt(dir, sha)
  // The texts between a form's questions, and what each asks for, as HTML.
  const issues = found.issues.map(i => i.fields ? { ...i, fields: i.fields.map(f => ({ ...f, html: f.html && renderIssueText(f.html, repo, branch!) })) } : i)
  return { ...found, issues }
})
