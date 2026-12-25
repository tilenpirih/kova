/** Pings a webhook, sends a delivery again, changes, pauses or resumes it. */
export default defineEventHandler(event => changeHook(event, orgHooks(event)))
