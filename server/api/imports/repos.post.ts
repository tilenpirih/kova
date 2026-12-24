/** The repos a token can see on another server (GitHub, GitLab, Gitea), to pick the ones to migrate. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const source = await readValidatedBody(event, importSource.parse)
  await assertReachable(user, source.url)
  const forge = openForge({ ...source, internal: user.isAdmin })
  const [me, repos] = await Promise.all([forge.me(), forge.repos()]).catch((error: Error) => {
    throw createError({ statusCode: 400, message: error.message })
  })
  return { login: me.login, repos: repos.map(({ fullName, name, description, private: isPrivate }) => ({ fullName, name, description, private: isPrivate })) }
})
