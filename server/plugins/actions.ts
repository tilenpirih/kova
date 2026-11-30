// CI jobs whose runner stopped reporting (crashed, lost its network) fail after ten minutes: checked every minute.
export default defineNitroPlugin(() => {
  setInterval(() => {
    try {
      failLostJobs()
    }
    catch (error) {
      console.warn(`[actions] ${(error as Error).message}`)
    }
  }, 60_000).unref()
})
