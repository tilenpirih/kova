/** Removes a webhook and its delivery log. */
export default defineEventHandler(async event => removeHook(event, await repoHooks(event)))
