/** The user's running stopwatch, shared by the header and issue pages; refresh it after starting or stopping one. */
export function useTimer() {
  return useFetch('/api/me/timer', { key: 'timer', default: () => null })
}

/** Seconds since `startedAt`, ticking once a second in the browser (0 until mounted, so server and browser render the same). */
export function useElapsed(startedAt: () => string | undefined) {
  const mounted = useMounted()
  const now = useNow({ scheduler: tick => useIntervalFn(tick, 1000) })
  return computed(() => mounted.value && startedAt() ? (now.value.getTime() - Date.parse(startedAt()!)) / 1000 : 0)
}
