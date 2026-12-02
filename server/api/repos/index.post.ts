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
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, 'Letters, digits, - _ and . only').max(100).refine(n => !n.toLowerCase().endsWith('.git'), 'Leave out .git').refine(n => !n.toLowerCase().endsWith('.wiki'), 'Names ending in .wiki are the wikis\' own'),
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
  const owner = one<{ id: number, name: string, kind: 'user' | 'org' }>('SELECT id, name, kind FROM users WHERE name = ?', input.owner)
  const allowed = owner && (owner.id === user.id || user.isAdmin || (owner.kind === 'org' && orgRole(owner.id, user.id)))
  if (!allowed)
    throw createError({ statusCode: 403, statusMessage: `You can't create repositories for ${input.owner}` })
  if (findRepo(owner.name, input.name))
    throw createError({ statusCode: 409, statusMessage: `${owner.name}/${input.name} exists` })
  assertRepoName(owner, input.name)

  const dir = repoDir(useRuntimeConfig(event).dataDir, owner.name, input.name)!
  await mkdir(dirname(dir), { recursive: true })
  if (input.importUrl) {
    const url = new URL(input.importUrl)
    if (url.username || url.password)
      throw createError({ statusCode: 400, statusMessage: 'Give the username and password in their own fields, not in the URL' })
    // ponytail: credentials aren't kept, so a mirror's source has to be public; store them encrypted if private ones matter.
    if (input.mirror && input.importAuth)
      throw createError({ statusCode: 400, statusMessage: 'A mirror fetches without a password: its source has to be public' })
    if (!user.isAdmin && !await isPublicHost(url.hostname))
      throw createError({ statusCode: 400, statusMessage: `${url.hostname} isn't on the internet: only admins import from this network` })
    await cloneBare(url.href, dir, input.importAuth).catch(async (error: Error) => {
      await rm(dir, { recursive: true, force: true })
      throw createError({ statusCode: 400, statusMessage: `Import failed: ${error.message}` })
    })
  }
  else {
    await gitInit(dir)
  }
  const id = insert('INSERT INTO repos (owner_id, name, description, private) VALUES (?, ?, ?, ?)', owner.id, input.name, input.description, input.private ? 1 : 0)
  run('INSERT INTO watches (user_id, repo_id) VALUES (?, ?)', user.id, id)
  // In an organization whose members don't all write (its base role), the one who made it still runs it, as on GitHub.
  if (owner.kind === 'org' && !user.isAdmin && orgRole(owner.id, user.id) !== 'owner')
    run('INSERT INTO collaborators (repo_id, user_id, role) VALUES (?, ?, \'admin\')', id, user.id)
  if (input.importUrl) {
    run('UPDATE repos SET pushed_at = ?, mirror_url = ?, mirror_synced_at = ? WHERE id = ?', now(), input.mirror ? input.importUrl : null, input.mirror ? now() : null, id)
    housekeepSoon(dir)
  }
  else if (input.readme) {
    const readme = `# ${input.name}\n${input.description ? `\n${input.description}\n` : ''}`
    await commitFirstFile(dir, 'README.md', readme, { name: user.fullName || user.name, email: user.email })
    run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), id)
  }
  return { owner: owner.name, name: input.name }
})
