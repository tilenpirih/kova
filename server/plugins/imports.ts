// Migrations run in this process with their token in memory only (server/utils/imports.ts): the ones a restart cut
// off can't go on. Once per start (cluster.ts): a worker started again after a crash would fail the others' imports.
// ponytail: so a crashed worker's own imports read "running" until the next full restart; an owner pid per row if
// that bites.
export default defineNitroPlugin(() => {
  if (!isLead || isRestart)
    return
  run(
    `UPDATE imports SET status = 'failed', error = 'The server restarted: delete what it left, if anything, and start again', finished_at = ?
     WHERE status IN ('queued', 'running')`,
    now(),
  )
})
