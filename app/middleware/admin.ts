export default defineNuxtRouteMiddleware(to => {
  const user = useUser().value
  if (!user)
    return navigateTo({ path: '/login', query: { next: to.fullPath } })
  if (!user.isAdmin)
    throw createError({ statusCode: 403, statusMessage: 'Only site admins can open this page', fatal: true })
})
