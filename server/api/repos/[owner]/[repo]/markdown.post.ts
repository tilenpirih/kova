import { z } from 'zod'

const body = z.object({ text: z.string().max(65_536) })

/** Issue or comment text as it will show (the editor's Preview). */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'read', { archived: true })
  const { text } = await readValidatedBody(event, body.parse)
  const ref = await defaultBranch(dir, await listRefs(dir)) ?? 'main'
  return { html: renderIssueText(text, { owner: repo.owner, name: repo.name }, ref) }
})
