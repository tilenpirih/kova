// Migrations run in this process with their token in memory only (server/utils/imports.ts): the ones a restart cut
// off can't go on.
export default defineNitroPlugin(() => {
  run(
    `UPDATE imports SET status = 'failed', error = 'The server restarted: delete what it left, if anything, and start again', finished_at = ?
     WHERE status IN ('queued', 'running')`,
    now(),
  )
})
