// A link to a part of a page (#comment-12, a README's #install). Pages scroll in their own boxes, which the router's
// scrolling (the window's) doesn't reach; and markdown's headings have ids of their own ("user-content-…",
// server/utils/markdown.ts), as on GitHub, so text can't take the page's.
export default defineNuxtPlugin(nuxtApp => {
  const router = useRouter()
  function show() {
    const id = decodeURIComponent(router.currentRoute.value.hash.slice(1))
    if (id)
      (document.getElementById(id) ?? document.getElementById(`user-content-${id}`))?.scrollIntoView()
  }
  // On arriving, once the page is drawn; and within a page, as its URL's end changes.
  nuxtApp.hook('page:finish', () => void requestAnimationFrame(show))
  nuxtApp.hook('app:mounted', () => void requestAnimationFrame(show))
  router.afterEach((to, from) => {
    if (to.path === from.path && to.hash !== from.hash)
      nextTick(show)
  })
})
