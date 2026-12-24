// The components with the heavy libraries in them (the diff viewer 125 KB of scripts, the tree 70, brotli'd):
// `<lazy-…>` in a page that may not show them, so that it, and every link to it (Nuxt fetches a visible link's page
// ahead), stays light.
const VIEWERS = {
  CodeView: () => import('~/components/CodeView.client.vue'),
  CommitDiff: () => import('~/components/CommitDiff.client.vue'),
  RepoTree: () => import('~/components/RepoTree.client.vue'),
}

/**
 * Has such a component there in time. `now`: the page opens with it, so its HTML asks for its scripts with the page's
 * own (a lazy one's would start only once those ran). Else once the page is idle, for the click that may follow.
 */
export function useViewer(name: keyof typeof VIEWERS, now: boolean) {
  if (import.meta.server) {
    // Its name in the build's manifest (nuxt.config.ts).
    if (now)
      useNuxtApp().ssrContext?.modules?.add(`components/${name}.client.vue`)
    return
  }
  onNuxtReady(() => {
    if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData)
      VIEWERS[name]()
  })
}
