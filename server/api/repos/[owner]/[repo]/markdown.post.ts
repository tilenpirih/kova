import { z } from 'zod'

const body = z.object({ text: z.string().max(1024 * 1024), wiki: z.boolean().default(false), file: z.string().max(4096).optional(), ref: z.string().max(255).optional() })

/** Issue or comment text (or a wiki page, or a `file` of the repo on the branch `ref`) as it will show: the editor's Preview. */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'read', { archived: true })
  const { text, wiki, file, ref: branch } = await readValidatedBody(event, body.parse)
  if (wiki)
    return { html: renderWiki(text, repo) }
  const ref = await defaultBranch(dir, await listRefs(dir)) ?? 'main'
  if (file !== undefined)
    return { html: renderMarkdown(text, { repo: `${repo.owner}/${repo.name}`, ref: branch || ref, dir: file.split('/').slice(0, -1).join('/'), anchors: true }) }
  return { html: renderIssueText(text, { owner: repo.owner, name: repo.name }, ref) }
})
