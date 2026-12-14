import { mkdir, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'Create or import a repository',
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              owner: {
                type: 'string',
                description: 'You, or an organization you\'re in',
              },
              name: {
                type: 'string',
              },
              description: {
                type: 'string',
              },
              private: {
                type: 'boolean',
              },
              readme: {
                type: 'boolean',
                description: 'A first commit with a README (default true)',
              },
              importUrl: {
                type: 'string',
                description: 'Import a copy from this http(s) URL instead',
              },
              importAuth: {
                type: 'object',
                properties: {
                  username: {
                    type: 'string',
                  },
                  password: {
                    type: 'string',
                  },
                },
              },
              mirror: {
                type: 'boolean',
                description: 'Keep the import a pull mirror',
              },
            },
            required: [
              'owner',
              'name',
            ],
          },
        },
      },
    },
  },
})

const body = z.object({
  owner: z.string().min(1),
  name: repoName,
  description: z.string().trim().max(500).default(''),
  private: z.boolean().default(false),
  readme: z.boolean().default(true),
  /** Import: a copy of this repository's branches and tags instead of an empty one. */
  importUrl: z.url({ protocol: /^https?$/ }).optional(),
  /** For a private one: a username and a password or token, used once and not kept. */
  importAuth: z.object({ username: z.string().min(1).max(200), password: z.string().min(1).max(1000) }).optional(),
  /** Keep the import a pull mirror: fetched from the URL every hour, read-only here. Public sources only. */
  mirror: z.boolean().default(false),
})

/**
 * A new repository under the user or one of their organizations: empty, with a first commit (a README), or imported
 * from a URL. Only admins import from this machine or its network.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  const owner = creatableOwner(user, input.owner)
  if (findRepo(owner.name, input.name))
    throw createError({ statusCode: 409, message: $t('{name}/{name2} exists', { name: owner.name, name2: input.name }) })
  assertRepoName(owner, input.name)

  const dir = repoDir(useRuntimeConfig().dataDir, owner.name, input.name)!
  await mkdir(dirname(dir), { recursive: true })
  if (input.importUrl) {
    const url = new URL(input.importUrl)
    if (url.username || url.password)
      throw createError({ statusCode: 400, message: $t('Give the username and password in their own fields, not in the URL') })
    // ponytail: credentials aren't kept, so a mirror's source has to be public; store them encrypted if private ones matter.
    if (input.mirror && input.importAuth)
      throw createError({ statusCode: 400, message: $t('A mirror fetches without a password: its source has to be public') })
    if (!user.isAdmin && !await isPublicHost(url.hostname))
      throw createError({ statusCode: 400, message: $t('{hostname} isn\'t on the internet: only admins import from this network', { hostname: url.hostname }) })
    await cloneBare(url.href, dir, input.importAuth).catch(async (error: Error) => {
      await rm(dir, { recursive: true, force: true })
      throw createError({ statusCode: 400, message: $t('Import failed: {message}', { message: error.message }) })
    })
  }
  else {
    await gitInit(dir)
  }
  const id = addRepo(user, owner, input.name, input.description, input.private)
  audit(event, 'repo.created', { type: 'repo', id, name: `${owner.name}/${input.name}` }, { private: input.private, ...input.importUrl && { import: input.importUrl, mirror: input.mirror } })
  if (input.importUrl) {
    run('UPDATE repos SET pushed_at = ?, mirror_url = ?, mirror_synced_at = ? WHERE id = ?', now(), input.mirror ? input.importUrl : null, input.mirror ? now() : null, id)
    await refreshSchedules(id, dir).catch(() => {})
    housekeepSoon(dir)
  }
  else if (input.readme) {
    const readme = `# ${input.name}\n${input.description ? `\n${input.description}\n` : ''}`
    await commitFirstFile(dir, 'README.md', readme, { name: user.fullName || user.name, email: user.email })
    run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), id)
  }
  return { owner: owner.name, name: input.name }
})
