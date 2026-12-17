// Migrations run in this process with their token in memory only (server/utils/imports.ts): the ones a restart cut
// off can't go on. Once per start (cluster.ts): a worker started again after a crash would fail the others' imports.
// ponytail: so a crashed worker's own imports read "running" until the next full restart; an owner pid per row if
// that bites.
export default defineNitroPlugin(() => {
  if (!isLead || isRestart)
    return
  const cut = all<{ id: number, locale: string | null }>(
    `SELECT i.id, u.locale FROM imports i LEFT JOIN users u ON u.id = i.user_id WHERE i.status IN ('queued', 'running')`,
  )
  for (const job of cut)
    run('UPDATE imports SET status = \'failed\', error = ?, finished_at = ? WHERE id = ?', withLocale(job.locale, () => t('The server restarted: delete what it left, if anything, and start again')), now(), job.id)
})
