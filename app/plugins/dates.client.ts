// The browser's time zone, written to a cookie only after hydration (onNuxtReady): changing it earlier would render the
// page differently mid-hydration. Every later request renders in it on both sides (stores/dates.ts).
export default defineNuxtPlugin(() => {
  onNuxtReady(() => useDates().updateBrowserTimezone())
})
