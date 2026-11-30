/** For a container's health check and uptime monitors: the database answers and git runs. */
export default defineEventHandler(async () => {
  one('SELECT 1')
  await git('.', ['--version'])
  return { ok: true, version: useRuntimeConfig().public.version }
})
