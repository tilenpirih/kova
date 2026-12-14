export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'write')
  const dir = wikiDir(repo)
  const head = await wikiHead(dir)
  const path = `${getRouterParam(event, 'page', { decode: true })}.md`
  if (!head || !await treeEntry(dir, head, path))
    throw createError({ statusCode: 404, message: $t('No such page') })
  await saveWiki(event, dir, head, [{ path, content: null }], `Delete ${pageTitle(path)}`) // i18n: a commit message, in the repository's words, not the reader's
  return { ok: true }
})
