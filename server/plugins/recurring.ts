// Every five minutes, the first round soon after start: repeating issues open (openRepeats), and people are told of an
// issue that's due tomorrow (remindDue) and an access token that ends soon (warnOfTokens). One worker does it
// (cluster.ts), or each would.
export default defineNitroPlugin(() => {
  if (!isLead)
    return
  const tick = () => {
    for (const round of [openRepeats, remindDue, warnOfTokens]) {
      try {
        round()
      }
      catch (error) {
        console.warn(`[recurring] ${(error as Error).message}`)
      }
    }
  }
  setTimeout(() => {
    tick()
    setInterval(tick, 5 * 60_000).unref()
  }, 30_000).unref()
})
