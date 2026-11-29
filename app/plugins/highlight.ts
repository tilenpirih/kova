// v-highlight next to a v-html of rendered markdown: its code blocks get highlighted once in the browser
// (app/utils/highlight.ts). Nothing on the server.
export default defineNuxtPlugin(nuxtApp => {
  nuxtApp.vueApp.directive<HTMLElement>('highlight', {
    getSSRProps: () => ({}),
    mounted: el => void highlightCode(el),
    updated: el => void highlightCode(el),
  })
})
