/**
 * How diffs are drawn: side by side or one under the other, as this browser last chose. On a phone always one under
 * the other (`narrow`): two columns leave a dozen characters each.
 */
export function useDiffStyle() {
  const chosen = useCookie<'split' | 'unified'>('diff-style', { default: () => 'split', maxAge: 365 * 24 * 60 * 60 })
  const { smAndDown: narrow } = useDisplay()
  const diffStyle = computed(() => narrow.value ? 'unified' : chosen.value)
  return { chosen, narrow, diffStyle }
}
