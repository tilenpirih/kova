/** Removes a webhook and its delivery log. */
export default defineEventHandler(event => removeHook(event, orgHooks(event)))
