// v-highlight next to a v-html of rendered markdown: its code blocks get highlighted once in the browser
// (app/utils/highlight.ts), its Mermaid diagrams (app/utils/diagrams.ts) and its math (app/utils/math.ts) drawn. Nothing on the server.
export default defineNuxtPlugin(nuxtApp => {
  const finish = (el: HTMLElement) => {
    void highlightCode(el)
    drawDiagrams(el, nuxtApp.$vuetify.theme)
    void drawMath(el)
  }
  nuxtApp.vueApp.directive<HTMLElement>('highlight', {
    getSSRProps: () => ({}),
    mounted: finish,
    updated: finish,
  })
})
