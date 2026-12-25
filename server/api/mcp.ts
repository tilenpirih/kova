import type { FetchError } from 'ofetch'
import type { ApiRequest } from '../utils/mcp'

defineRouteMeta({
  openAPI: {
    tags: [
      'Site',
    ],
    summary: 'Model Context Protocol for AI assistants (JSON-RPC over streamable HTTP)',
    description: '`claude mcp add --transport http kova <site>/api/mcp --header "Authorization: Bearer <token>"`',
  },
})

/**
 * Model Context Protocol for AI assistants: `<site>/api/mcp` with a personal access token as `Authorization: Bearer …`.
 * Plain JSON answers to POSTs; no event stream, so a GET is refused as the protocol expects.
 */
export default defineEventHandler(async event => {
  if (event.method !== 'POST') {
    setResponseHeader(event, 'Allow', 'POST')
    throw createError({ statusCode: 405, statusMessage: 'POST JSON-RPC messages here' })
  }
  const authorization = getHeader(event, 'authorization')
  if (!authorization || !event.context.user) {
    setResponseHeader(event, 'WWW-Authenticate', 'Bearer realm="kova"')
    throw createError({ statusCode: 401, statusMessage: 'Send a personal access token: Authorization: Bearer <token>' })
  }
  // Each tool goes through the API in-process, as this token, with its checks and events.
  const call = ({ path, method, query, body }: ApiRequest) => ($fetch as (path: string, options: object) => Promise<unknown>)(path, { method, query, body, headers: { authorization } })
    .catch((error: FetchError) => {
      throw new Error(error.data?.message || error.data?.statusMessage || error.message)
    })
  const reply = await mcpReply(await readBody(event), call, { readOnly: event.context.user.readOnly })
  return reply ?? sendNoContent(event, 202)
})
