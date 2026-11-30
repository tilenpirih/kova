// The database opens (and its schema upgrades) at start, not on the first request: if that fails (a newer Kova's
// database, a migration error), the process stops with the reason in its log instead of answering 500s.
export default defineNitroPlugin(() => {
  try {
    one('SELECT 1')
  }
  catch (error) {
    console.error(`[database] ${(error as Error).message}`)
    process.exit(1)
  }
})
