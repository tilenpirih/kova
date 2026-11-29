import { z } from 'zod'

const body = z.object({
  id: z.number().int().optional(),
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(2000).default(''),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  closed: z.boolean().default(false),
})

/** Creates a milestone, or changes one (`id`): its title, text, due date, open or closed. */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  requireWrite(access)
  const input = await readValidatedBody(event, body.parse)
  if (!input.id)
    return { id: insert('INSERT INTO milestones (repo_id, title, description, due_on) VALUES (?, ?, ?, ?)', repo.id, input.title, input.description, input.dueOn ?? null) }
  run(
    `UPDATE milestones SET title = ?, description = ?, due_on = ?,
       closed_at = CASE WHEN ? THEN coalesce(closed_at, ?) END WHERE id = ? AND repo_id = ?`,
    input.title,
    input.description,
    input.dueOn ?? null,
    Number(input.closed),
    now(),
    input.id,
    repo.id,
  )
  return { id: input.id }
})
