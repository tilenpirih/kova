import { z } from 'zod'

const body = snippetBody.extend({ owner: z.string().min(1) })

/** A new snippet: yours, or an organization's you're in. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  const owner = findOwner(input.owner)
  if (!owner || !(owner.id === user.id || user.isAdmin || (owner.kind === 'org' && orgRole(owner.id, user.id))))
    throw createError({ statusCode: 403, message: $t('You can\'t make snippets for {owner}', { owner: input.owner }) })
  const id = insert(
    'INSERT INTO snippets (owner_id, author_id, title, description, private, files) VALUES (?, ?, ?, ?, ?, ?)',
    owner.id,
    user.id,
    input.title,
    input.description,
    Number(input.private),
    input.files.map(f => f.name).join('\n'),
  )
  try {
    await saveSnippetFiles(snippetDir(id), input.files, input.title, user)
  }
  catch (error) {
    run('DELETE FROM snippets WHERE id = ?', id)
    throw error
  }
  return { id }
})
