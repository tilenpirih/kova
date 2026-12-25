/** A new webhook, greeted with a ping. */
export default defineEventHandler(async event => addHook(event, await repoHooks(event)))
