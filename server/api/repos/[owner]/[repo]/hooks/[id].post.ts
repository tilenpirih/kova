/** Pings a webhook, sends a delivery again, changes, pauses or resumes it. */
export default defineEventHandler(async event => changeHook(event, await repoHooks(event)))
