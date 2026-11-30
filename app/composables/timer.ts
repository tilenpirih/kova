/** The user's running stopwatch, shared by the header and issue pages; refresh it after starting or stopping one. */
export function useTimer() {
  // No timer is an empty response (null): kept as null, else the browser would fetch it again after hydrating.
  return useFetch('/api/me/timer', { key: 'timer', default: () => null, transform: t => t ?? null })
}

/** Seconds since `startedAt`, ticking once a second in the browser (0 until mounted, so server and browser render the same). */
export function useElapsed(startedAt: () => string | undefined) {
  const mounted = useMounted()
  const now = useNow({ scheduler: tick => useIntervalFn(tick, 1000) })
  return computed(() => mounted.value && startedAt() ? (now.value.getTime() - Date.parse(startedAt()!)) / 1000 : 0)
}
