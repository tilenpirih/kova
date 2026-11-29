// Pages with `middleware: 'auth'` send a signed-out visitor to sign in, and back here after.
export default defineNuxtRouteMiddleware(to => {
  if (!useUser().value)
    return navigateTo({ path: '/login', query: { next: to.fullPath } })
})
