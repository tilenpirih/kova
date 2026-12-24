defineRouteMeta({
  openAPI: {
    tags: [
      'Pull requests',
    ],
    summary: 'Stop a pull request from merging by itself',
  },
})

/** Takes it off again: whoever set it, or anyone with write access. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, pull, access } = await openPull(event)
  if (pull.autoMergeBy !== user.id)
    requireWrite(access)
  setAutoMerge(issue.id, null)
  return { ok: true }
})
