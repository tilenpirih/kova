import { z } from 'zod'

const label = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1).max(50),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  /** It comes off the issue when the issue closes. */
  removeOnClose: z.boolean().default(false),
  description: z.string().trim().max(200).default(''),
})
const body = z.union([label, z.object({ defaults: z.literal(true) })])

// A starting set, as Gitea offers one.
const DEFAULTS = [
  { name: 'bug', color: '#d73a4a', description: 'Something isn\'t working' },
  { name: 'feature', color: '#0e8a16', description: 'Something new' },
  { name: 'enhancement', color: '#a2eeef', description: 'Better at what it does' },
  { name: 'documentation', color: '#0075ca', description: 'Docs and comments' },
  { name: 'question', color: '#d876e3', description: 'Needs an answer' },
  { name: 'priority', color: '#e99695', description: 'Do it first' },
  { name: 'wontfix', color: '#cfd3d7', description: 'Not going to happen' },
]

/** Creates a label, renames or recolours one (`id`), or adds the starting set (`defaults: true`). */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  requireWrite(access)
  const input = await readValidatedBody(event, body.parse)
  const save = (l: { name: string, color: string, description: string, removeOnClose?: boolean }) =>
    run('INSERT INTO labels (repo_id, name, color, description, remove_on_close) VALUES (?, ?, ?, ?, ?) ON CONFLICT (repo_id, name) DO NOTHING', repo.id, l.name, l.color, l.description, Number(!!l.removeOnClose))
  if ('defaults' in input)
    transaction(() => DEFAULTS.forEach(save))
  else if (input.id)
    run('UPDATE labels SET name = ?, color = ?, description = ?, remove_on_close = ? WHERE id = ? AND repo_id = ?', input.name, input.color, input.description, Number(input.removeOnClose), input.id, repo.id)
  else
    save(input)
  return { ok: true }
})
