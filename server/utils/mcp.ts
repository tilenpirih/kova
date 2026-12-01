import { z } from 'zod'

/** One API call a tool makes, as the caller (their token). */
export interface ApiRequest { path: string, method?: 'POST' | 'PATCH', query?: Record<string, unknown>, body?: Record<string, unknown> }

const repoArgs = z.object({ owner: z.string().min(1).describe('User or organization; a subgroup by its path, acme/platform'), repo: z.string().min(1) })
const numberArgs = repoArgs.extend({ number: z.number().int().min(1).describe('Issue or pull request number') })
const page = z.number().int().min(1).optional()
const base = ({ owner, repo }: z.infer<typeof repoArgs>) => `/api/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`

function tool<S extends z.ZodObject>(description: string, input: S, request: (args: z.infer<S>) => ApiRequest, result?: (data: any) => unknown) {
  return { description, input, request, result }
}

/**
 * Each tool is a call to the JSON API, which checks access, validates and fires events (notifications, webhooks) as it
 * does for the web UI.
 * ponytail: issues, pull requests and their metadata only; files and code search wait until someone asks, as an agent
 * with a shell can clone.
 */
export const MCP_TOOLS = {
  list_repos: tool('Repositories you can see, last pushed first', z.object({ owner: z.string().optional() }), a => ({ path: '/api/repos', query: a })),
  list_my_issues: tool(
    'Your issues across all repositories: assigned to you (default) or created by you',
    z.object({ filter: z.enum(['assigned', 'created']).optional(), state: z.enum(['open', 'closed']).optional(), page }),
    a => ({ path: '/api/me/issues', query: a }),
  ),
  list_issues: tool(
    'Issues of a repository, newest first, a page at a time (not pull requests)',
    repoArgs.extend({
      state: z.enum(['open', 'closed', 'all']).optional(),
      q: z.string().optional().describe('Words in the title'),
      assignee: z.string().optional().describe('User name'),
      label: z.number().int().optional().describe('Label id (list_labels)'),
      milestone: z.number().int().optional().describe('Milestone id (list_milestones)'),
      page,
    }),
    ({ owner, repo, ...query }) => ({ path: `${base({ owner, repo })}/issues`, query }),
  ),
  get_issue: tool(
    'An issue or pull request with its description, comments and reviews (and branches, checks, mergeability for a pull request)',
    numberArgs,
    a => ({ path: `${base(a)}/issues/${a.number}` }),
  ),
  create_issue: tool(
    'Opens an issue. Labels, assignees and milestone need write access',
    repoArgs.extend({
      title: z.string(),
      body: z.string().optional().describe('Markdown'),
      labels: z.array(z.number().int()).optional().describe('Label ids'),
      assignees: z.array(z.string()).optional().describe('User names'),
      milestone: z.number().int().optional(),
    }),
    ({ owner, repo, ...body }) => ({ path: `${base({ owner, repo })}/issues`, method: 'POST', body }),
  ),
  update_issue: tool(
    'Changes an issue or pull request: title, description, open/closed; labels, assignees and milestone (with write access) replace the current ones',
    numberArgs.extend({
      title: z.string().optional(),
      body: z.string().optional(),
      state: z.enum(['open', 'closed']).optional(),
      labels: z.array(z.number().int()).optional(),
      assignees: z.array(z.string()).optional(),
      milestone: z.number().int().nullable().optional().describe('null removes it'),
    }),
    ({ owner, repo, number, ...body }) => ({ path: `${base({ owner, repo })}/issues/${number}`, method: 'PATCH', body }),
  ),
  add_comment: tool(
    'Comments on an issue or pull request; with path, line and side, on a line of a pull request\'s diff',
    numberArgs.extend({
      body: z.string().describe('Markdown'),
      path: z.string().optional(),
      line: z.number().int().min(1).optional(),
      side: z.enum(['additions', 'deletions']).optional().describe('additions: the new file\'s line numbers; deletions: the old one\'s'),
    }),
    ({ owner, repo, number, ...body }) => ({ path: `${base({ owner, repo })}/issues/${number}/comments`, method: 'POST', body }),
  ),
  list_pulls: tool(
    'Pull requests of a repository, newest first, a page at a time',
    repoArgs.extend({ state: z.enum(['open', 'closed', 'merged']).optional(), page }),
    ({ owner, repo, ...query }) => ({ path: `${base({ owner, repo })}/pulls`, query }),
  ),
  get_pull_diff: tool(
    'A pull request\'s changes as a unified diff, from where it left its base branch',
    numberArgs,
    a => ({ path: `${base(a)}/pulls/${a.number}/patch` }),
    (data: { patch: string }) => data.patch || 'No changes',
  ),
  create_pull: tool(
    'Opens a pull request from one branch into another of the same repository (push the branch with git first)',
    repoArgs.extend({ title: z.string(), body: z.string().optional(), head: z.string().describe('Branch with the changes'), base: z.string().describe('Branch to merge into'), draft: z.boolean().optional() }),
    ({ owner, repo, ...body }) => ({ path: `${base({ owner, repo })}/pulls`, method: 'POST', body }),
  ),
  review_pull: tool(
    'Reviews a pull request: approve, ask for changes or comment',
    numberArgs.extend({ state: z.enum(['comment', 'approved', 'changes_requested']), body: z.string().optional() }),
    ({ owner, repo, number, ...body }) => ({ path: `${base({ owner, repo })}/pulls/${number}/review`, method: 'POST', body }),
  ),
  list_labels: tool('Labels of a repository, with their ids', repoArgs, a => ({ path: `${base(a)}/labels` })),
  list_milestones: tool(
    'Milestones of a repository, with their ids',
    repoArgs.extend({ state: z.enum(['open', 'closed', 'all']).optional() }),
    ({ owner, repo, ...query }) => ({ path: `${base({ owner, repo })}/milestones`, query }),
  ),
}

// Same tools and plain JSON answers in each: newest first, the client's own if it is one of these.
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']

function text(value: unknown, isError?: boolean) {
  return {
  // Rendered HTML repeats the markdown source beside it: dropped, it's only tokens.
    content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, (k, v) => k === 'html' ? undefined : v) }],
    ...(isError && { isError }),
  }
}

/**
 * The answer to one JSON-RPC message of the Model Context Protocol (streamable HTTP, without sessions or an event
 * stream); undefined for a notification. `call` makes the API request as the caller and throws an error with a message.
 */
export async function mcpReply(message: { id?: string | number, method?: string, params?: any }, call: (request: ApiRequest) => Promise<unknown>) {
  if (message.id === undefined)
    return
  const reply = (result: object) => ({ jsonrpc: '2.0', id: message.id, result })
  switch (message.method) {
    case 'initialize': {
      const asked = message.params?.protocolVersion
      return reply({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'kova', version: '1.0.0' },
        instructions: 'Kova is a self-hosted git forge. Issues and pull requests share one number sequence per repository, so get_issue, update_issue and add_comment work for both. Labels and milestones are given by id: list_labels, list_milestones.',
      })
    }
    case 'ping':
      return reply({})
    case 'tools/list':
      return reply({
        tools: Object.entries(MCP_TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: z.toJSONSchema(t.input) })),
      })
    case 'tools/call': {
      const t = MCP_TOOLS[message.params?.name as keyof typeof MCP_TOOLS]
      if (!t)
        return { jsonrpc: '2.0', id: message.id, error: { code: -32602, message: `Unknown tool: ${message.params?.name}` } }
      // Bad arguments are the model's to fix, so a tool error it reads rather than a protocol one.
      const args = t.input.safeParse(message.params.arguments ?? {})
      if (!args.success)
        return reply(text(z.prettifyError(args.error), true))
      try {
        const data = await call(t.request(args.data as never))
        return reply(text(t.result ? t.result(data) : data))
      }
      catch (error) {
        return reply(text((error as Error).message, true))
      }
    }
    default:
      return { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `Method not found: ${message.method}` } }
  }
}
