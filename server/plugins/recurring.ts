// Repeating issues (server/utils/issues.ts openRepeats): due ones open every five minutes, the first round soon after
// start.
export default defineNitroPlugin(() => {
  const tick = () => {
    try {
      openRepeats()
    }
    catch (error) {
      console.warn(`[recurring] ${(error as Error).message}`)
    }
  }
  setTimeout(() => {
    tick()
    setInterval(tick, 5 * 60_000).unref()
  }, 30_000).unref()
})
