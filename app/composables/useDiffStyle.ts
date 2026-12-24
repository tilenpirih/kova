/**
 * How diffs are drawn: side by side or one under the other, as this browser last chose. On a phone always one under
 * the other (`narrow`): two columns leave a dozen characters each. `hideSpace` leaves out what only spaces changed, until
 * the page is loaded again: kept for good, it would hide a change of indentation from whoever forgot it's on.
 */
export function useDiffStyle() {
  const chosen = useCookie<'split' | 'unified'>('diff-style', { default: () => 'split', maxAge: 365 * 24 * 60 * 60 })
  const { smAndDown: narrow } = useDisplay()
  const diffStyle = computed(() => narrow.value ? 'unified' : chosen.value)
  const hideSpace = useState('diff-hide-space', () => false)
  return { chosen, narrow, diffStyle, hideSpace }
}
