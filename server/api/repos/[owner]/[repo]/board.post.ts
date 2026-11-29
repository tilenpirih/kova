import { z } from 'zod'

const body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('add'), name: z.string().trim().min(1).max(50) }),
  z.object({ action: z.literal('rename'), id: z.number().int(), name: z.string().trim().min(1).max(50) }),
  z.object({ action: z.literal('delete'), id: z.number().int() }),
  z.object({ action: z.literal('move'), id: z.number().int(), position: z.number().int().min(0) }),
])

/** Board columns: add (before "done"), rename, delete (its issues go back to the first), move. */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  requireWrite(access)
  const input = await readValidatedBody(event, body.parse)
  transaction(() => {
    const ids = all<{ id: number }>('SELECT id FROM board_columns WHERE repo_id = ? ORDER BY position', repo.id).map(c => c.id)
    const order = (list: number[]) => list.forEach((id, i) => run('UPDATE board_columns SET position = ? WHERE id = ?', i, id))
    if (input.action === 'add') {
      const id = insert('INSERT INTO board_columns (repo_id, name, position) VALUES (?, ?, ?)', repo.id, input.name, ids.length)
      // Before the last ("done") column, which stays last.
      order(ids.length ? [...ids.slice(0, -1), id, ids.at(-1)!] : [id])
      return
    }
    if (!ids.includes(input.id))
      throw createError({ statusCode: 404, statusMessage: 'No such column' })
    if (input.action === 'rename')
      run('UPDATE board_columns SET name = ? WHERE id = ?', input.name, input.id)
    if (input.action === 'delete') {
      if (ids.length <= 2)
        throw createError({ statusCode: 400, statusMessage: 'A board needs at least two columns' })
      run('DELETE FROM board_columns WHERE id = ?', input.id)
    }
    if (input.action === 'move') {
      // "Done" is the last column and stays last.
      if (input.id === ids.at(-1) || input.position >= ids.length - 1)
        throw createError({ statusCode: 400, statusMessage: 'The last column stays last' })
      const rest = ids.filter(id => id !== input.id)
      order([...rest.slice(0, input.position), input.id, ...rest.slice(input.position)])
    }
  })
  return { ok: true }
})
