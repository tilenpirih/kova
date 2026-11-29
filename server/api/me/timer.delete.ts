/** Stops the running stopwatch, wherever it runs (the header's stop button). */
export default defineEventHandler(event => {
  stopTimer(requireUser(event).id)
  return { ok: true }
})
