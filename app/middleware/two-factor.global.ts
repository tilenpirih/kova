// The site asks for two-factor sign-in, and this account hasn't set it up: nothing else opens until it has.
export default defineNuxtRouteMiddleware(to => {
  if (useUser().value?.setUpTwoFactor && !(to.path === '/settings' && to.query.tab === 'security'))
    return navigateTo({ path: '/settings', query: { tab: 'security' } })
})
