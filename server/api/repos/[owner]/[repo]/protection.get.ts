/** The repo's protected branches. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  return protectionRules(repo.id)
})
