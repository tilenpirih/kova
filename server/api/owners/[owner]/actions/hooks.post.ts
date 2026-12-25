/** A new webhook for every repo in the organization, greeted with a ping. */
export default defineEventHandler(event => addHook(event, orgHooks(event)))
