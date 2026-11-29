import { z } from 'zod'

const body = z.object({
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, 'Letters, digits, - _ and . only').max(39),
  fullName: z.string().trim().max(100).default(''),
  description: z.string().trim().max(500).default(''),
})

/** A new organization, with its creator as owner. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  assertFreeName(input.name)
  transaction(() => {
    const id = insert(`INSERT INTO users (kind, name, full_name, description) VALUES ('org', ?, ?, ?)`, input.name, input.fullName, input.description)
    run(`INSERT INTO org_members (org_id, user_id, role) VALUES (?, ?, 'owner')`, id, user.id)
  })
  return { name: input.name }
})
