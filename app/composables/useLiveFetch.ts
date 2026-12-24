/**
 * A refresh that fails because the server can't be reached or is restarting keeps what the page shows. Nuxt puts the
 * default back instead: a page with a half-written comment went blank when a laptop woke up before its network did.
 * An answer (404, 403) still empties it.
 */
const keepWhenDown = defineUseFetchAddon({
  setup(options) {
    const live = options as { default?: () => unknown }
    const fallback = live.default
    let shown: { data: Ref<unknown>, error: Ref<{ statusCode?: number } | undefined> } | undefined
    // Called once at the start, and again when a request fails, its error already set.
    live.default = () => {
      const code = shown?.error.value?.statusCode
      return shown?.data.value != null && !(code && code >= 400 && code < 500) ? shown.data.value : fallback?.()
    }
    return result => {
      shown = result as unknown as typeof shown
    }
  },
})

/** useFetch for what is refreshed while it's on screen (an issue, a repo's header, a CI run): see keepWhenDown. */
export const useLiveFetch = createUseFetch({ addons: [keepWhenDown] })
