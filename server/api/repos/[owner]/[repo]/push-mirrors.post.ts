import { z } from 'zod'

const body = z.object({
  url: z.url({ protocol: /^https?$/ }).max(500).refine(url => !new URL(url).username, { error: () => t('Put the username and token in their own fields') }),
  username: z.string().trim().max(200).default(''),
  password: z.string().max(1000).default(''),
})

/** A new push mirror, pushed to at once so the settings show whether it works. Only admins reach this network. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const input = await readValidatedBody(event, body.parse)
  const { isAdmin } = event.context.user!
  if (!isAdmin && !await isPublicHost(new URL(input.url).hostname))
    throw createError({ statusCode: 400, message: t('Only servers on the internet') })
  const id = insert('INSERT INTO push_mirrors (repo_id, url, username, password, internal) VALUES (?, ?, ?, ?, ?)', repo.id, input.url, input.username, input.password, Number(isAdmin))
  audit(event, 'repo.push_mirror_added', repoTarget(repo), { url: input.url })
  return { id, done: await pushMirrorNow(repo, id) }
})
