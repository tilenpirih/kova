/** Runs `refresh` when someone comes back to the page after a while (another tab, a phone unlocked): it may be old. */
export function useRefreshOnReturn(refresh: () => unknown, seconds = 60) {
  const visible = useDocumentVisibility()
  let left = 0
  watch(visible, now => {
    if (now === 'hidden')
      left = Date.now()
    else if (left && Date.now() - left > seconds * 1000)
      refresh()
  })
}

/** Runs `refresh` every few seconds while `active` and the page is in view: for what finishes by itself (CI). */
export function useRefreshWhile(refresh: () => unknown, active: () => boolean, seconds = 8) {
  const visible = useDocumentVisibility()
  const { pause, resume } = useIntervalFn(refresh, seconds * 1000, { immediate: false })
  // Started once in the browser: the server has nothing to repeat.
  onMounted(() => watch(() => active() && visible.value === 'visible', on => on ? resume() : pause(), { immediate: true }))
}
