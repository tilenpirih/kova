// CI jobs whose runner stopped reporting (crashed, lost its network) fail after ten minutes: checked every minute, by
// one worker (cluster.ts).
export default defineNitroPlugin(() => {
  if (!isLead)
    return
  setInterval(() => {
    try {
      failLostJobs()
    }
    catch (error) {
      console.warn(`[actions] ${(error as Error).message}`)
    }
  }, 60_000).unref()
})
