/** The repo's webhooks, each with its last delivery's status. */
export default defineEventHandler(async event => listHooks(await repoHooks(event)))
