// v-highlight next to a v-html of rendered markdown: its code blocks get highlighted once in the browser
// (app/utils/highlight.ts), its Mermaid diagrams drawn (app/utils/diagrams.ts). Nothing on the server.
export default defineNuxtPlugin(nuxtApp => {
  const finish = (el: HTMLElement) => {
    void highlightCode(el)
    drawDiagrams(el, nuxtApp.$vuetify.theme)
  }
  nuxtApp.vueApp.directive<HTMLElement>('highlight', {
    getSSRProps: () => ({}),
    mounted: finish,
    updated: finish,
  })
})
