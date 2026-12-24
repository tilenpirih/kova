/**
 * A text being written, kept in this tab under `key` until it's sent (emptied): a reload, a crash or a look at another
 * page doesn't lose it. Per person, as a tab may see several.
 */
export function useTextDraft(key: () => string) {
  const user = useUser()
  const text = ref('')
  const at = () => `draft:${user.value?.name ?? ''}:${key()}`
  // After mounting: the server's page has it empty.
  onMounted(() => {
    watch(key, () => {
      text.value = sessionStorage.getItem(at()) ?? ''
    }, { immediate: true })
    watchDebounced(text, value => {
      // A full or blocked storage only means no draft.
      try {
        value ? sessionStorage.setItem(at(), value) : sessionStorage.removeItem(at())
      }
      catch {}
    }, { debounce: 300, maxWait: 2000 })
  })
  return text
}
