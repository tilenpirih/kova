/** Snippets you can see, the last changed first (100): `?owner=` one user's or organization's, `?mine` yours and your organizations'. */
export default defineEventHandler(event => {
  const user = event.context.user
  const query = getQuery(event)
  const see = visibleSnippets(user)
  const where = [see.where]
  const params: (string | number)[] = [...see.params]
  if (query.owner) {
    where.push('o.name = ?')
    params.push(String(query.owner))
  }
  if (query.mine !== undefined && user) {
    where.push('(s.owner_id = ? OR s.author_id = ? OR s.owner_id IN (SELECT t.org_id FROM org_tree t JOIN org_members m ON m.org_id = t.ancestor_id WHERE m.user_id = ?))')
    params.push(user.id, user.id, user.id)
  }
  return all<SnippetRow>(`SELECT ${SNIPPET_COLUMNS} ${SNIPPET_JOINS} WHERE ${where.join(' AND ')} ORDER BY s.updated_at DESC, s.id DESC LIMIT 100`, ...params)
    .map(s => ({ id: s.id, owner: s.owner, author: s.author, title: s.title, description: s.description, private: !!s.private, files: s.files.split('\n').filter(Boolean), updatedAt: s.updatedAt }))
})
