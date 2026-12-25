/** The organization's webhooks, for every repo in it. (Under actions/: a word of their own could be a repo's name in a subgroup by now.) */
export default defineEventHandler(event => listHooks(orgHooks(event)))
