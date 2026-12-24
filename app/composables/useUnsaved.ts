/**
 * Asks before a page with something typed but not saved is left, by a link, the back button or closing the tab;
 * `dirty` says whether there is. Returns what to call once it's saved: the next page is gone to without asking.
 */
export function useUnsaved(dirty: () => boolean) {
  let saved = false
  async function leave() {
    if (saved || !dirty())
      return true
    return confirmed({ title: t('Leave without saving?'), text: t('What you changed here is lost.'), action: t('Leave') })
  }
  onBeforeRouteLeave(leave)
  // Editing and reading are one page in places (?edit): leaving that counts too.
  onBeforeRouteUpdate((to, from) => to.path === from.path && JSON.stringify(to.query) === JSON.stringify(from.query) ? true : leave())
  useEventListener('beforeunload', event => {
    if (!saved && dirty())
      event.preventDefault()
  })
  const removeHook = useRouter().afterEach(() => {
    saved = false
  })
  onScopeDispose(removeHook)
  return () => {
    saved = true
  }
}
