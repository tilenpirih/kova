/** Whether you may commit straight to `?branch=` (its protection rule allows it), for the editor to offer it. */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  return { push: !repo.archivedAt && canPushTo(repo.id, access, String(getQuery(event).branch ?? '')) }
})
