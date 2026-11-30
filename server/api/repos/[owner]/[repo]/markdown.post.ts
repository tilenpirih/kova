import { z } from 'zod'

const body = z.object({ text: z.string().max(1024 * 1024), wiki: z.boolean().default(false) })

/** Issue or comment text (or a wiki page) as it will show: the editor's Preview. */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'read', { archived: true })
  const { text, wiki } = await readValidatedBody(event, body.parse)
  if (wiki)
    return { html: renderWiki(text, repo) }
  const ref = await defaultBranch(dir, await listRefs(dir)) ?? 'main'
  return { html: renderIssueText(text, { owner: repo.owner, name: repo.name }, ref) }
})
