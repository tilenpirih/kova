// Repeating issues (server/utils/issues.ts openRepeats): due ones open every five minutes, the first round soon after
// start. One worker opens them (cluster.ts), or each would.
export default defineNitroPlugin(() => {
  if (!isLead)
    return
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
