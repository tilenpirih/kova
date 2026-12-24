/**
 * A search field whose text is the URL's ?q=, so a search can be linked: it follows the typing a moment behind, starting
 * again at the first page, and the field follows the URL when that changes some other way (back, a cleared filter).
 */
export function useQuerySearch(delay = 300) {
  const route = useRoute()
  const router = useRouter()
  const text = ref(String(route.query.q ?? ''))
  // The field's ✕ makes it null.
  watchDebounced(text, q => {
    if ((q || '') !== String(route.query.q ?? ''))
      router.replace({ path: route.path, query: { ...route.query, q: q || undefined, page: undefined } })
  }, { debounce: delay })
  watch(() => route.query.q, q => text.value = String(q ?? ''))
  return text
}
