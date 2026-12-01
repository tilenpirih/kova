/** A snippet with its files' text, and whether you may change it. */
export default defineEventHandler(async event => {
  const { snippet: s, dir } = openSnippet(event)
  return {
    id: s.id,
    owner: s.owner,
    ownerKind: s.ownerKind,
    author: s.author,
    title: s.title,
    description: s.description,
    private: !!s.private,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    files: await snippetFiles(dir),
    canEdit: canEditSnippet(s, event.context.user),
  }
})
