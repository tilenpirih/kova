import { z } from 'zod'

/** One API call a tool makes, as the caller (their token). */
export interface ApiRequest { path: string, method?: 'POST' | 'PATCH', query?: Record<string, unknown>, body?: Record<string, unknown> }

const repoArgs = z.object({ owner: z.string().min(1).describe('User or organization; a subgroup by its path, acme/platform'), repo: z.string().min(1) })
const numberArgs = repoArgs.extend({ number: z.number().int().min(1).describe('Issue or pull request number') })
const page = z.number().int().min(1).max(1_000_000).optional()
const base = ({ owner, repo }: z.infer<typeof repoArgs>) => `/api/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`

function tool<S extends z.ZodObject>(description: string, input: S, request: (args: z.infer<S>) => ApiRequest, result?: (data: any, args: z.infer<S>) => unknown) {
  return { description, input, request, result, changes: false }
}
/** A tool that changes something: a token that only reads isn't offered it. */
function change<S extends z.ZodObject>(description: string, input: S, request: (args: z.infer<S>) => ApiRequest) {
  return { ...tool(description, input, request), changes: true }
}

const ref = z.string().optional().describe('Branch, tag or commit SHA (default: the default branch)')
const codeText = z.string().min(2).describe('The text; path:server/ or path:*.ts in it say which files')
/** A model's context is small: what's longer is cut, saying so and how to get the rest. */
const MAX_LINES = 2000
const MAX_FILES = 1000

/** Lines `from`–`to` (from 1) of a text, numbered as an editor would. */
function lines(text: string, from = 1, to = from + MAX_LINES - 1) {
  const all = text.replace(/\n$/, '').split('\n')
  const shown = all.slice(from - 1, Math.min(to, from + MAX_LINES - 1))
  const last = from + shown.length - 1
  const numbered = shown.map((line, i) => `${from + i}\t${line}`).join('\n')
  return shown.length === all.length ? numbered : `${numbered}\n[lines ${from}–${last} of ${all.length}]`
}

/** The filters of list_issues and list_pulls (listIssues in issues.ts). */
const filters = {
  q: z.string().optional().describe('Words in the title or description, or #12'),
  author: z.string().optional().describe('User name'),
  assignee: z.string().optional().describe('User name, or - for no one'),
  labels: z.string().optional().describe('Label names, comma-separated: those with all of them; - for none'),
  milestone: z.union([z.number().int(), z.literal('-')]).optional().describe('Milestone id (list_milestones), or - for none'),
  sort: z.enum(['newest', 'oldest', 'updated', 'comments']).optional(),
  page,
}

/**
 * Each tool is a call to the JSON API, which checks access, validates and fires events (notifications, webhooks) as it
 * does for the web UI. `result` turns its answer into what a model needs of it.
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
    repoArgs.extend({ state: z.enum(['open', 'closed', 'all']).optional(), label: z.number().int().optional().describe('Label id (list_labels)'), ...filters }),
    ({ owner, repo, ...query }) => ({ path: `${base({ owner, repo })}/issues`, query }),
  ),
  get_issue: tool(
    'An issue or pull request with its description, comments and reviews (and branches, checks, mergeability for a pull request)',
    numberArgs,
    a => ({ path: `${base(a)}/issues/${a.number}` }),
  ),
  create_issue: change(
    'Opens an issue. Labels, assignees and milestone need write access',
    repoArgs.extend({
      title: z.string(),
      body: z.string().optional().describe('Markdown'),
      labels: z.array(z.number().int()).optional().describe('Label ids'),
      assignees: z.array(z.string()).optional().describe('User names'),
      milestone: z.number().int().optional(),
      dueOn: z.iso.date().optional().describe('The day it\'s to be done by, YYYY-MM-DD'),
    }),
    ({ owner, repo, ...body }) => ({ path: `${base({ owner, repo })}/issues`, method: 'POST', body }),
  ),
  update_issue: change(
    'Changes an issue or pull request: title, description, open/closed; labels, assignees and milestone (with write access) replace the current ones',
    numberArgs.extend({
      title: z.string().optional(),
      body: z.string().optional(),
      state: z.enum(['open', 'closed']).optional(),
      labels: z.array(z.number().int()).optional(),
      assignees: z.array(z.string()).optional(),
      milestone: z.number().int().nullable().optional().describe('null removes it'),
      dueOn: z.iso.date().nullable().optional().describe('An issue\'s: YYYY-MM-DD; null removes it'),
    }),
    ({ owner, repo, number, ...body }) => ({ path: `${base({ owner, repo })}/issues/${number}`, method: 'PATCH', body }),
  ),
  add_comment: change(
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
    repoArgs.extend({ state: z.enum(['open', 'closed', 'merged', 'all']).optional(), ...filters }),
    ({ owner, repo, ...query }) => ({ path: `${base({ owner, repo })}/pulls`, query }),
  ),
  get_pull_diff: tool(
    'A pull request\'s changes as a unified diff, from where it left its base branch',
    numberArgs,
    a => ({ path: `${base(a)}/pulls/${a.number}/patch` }),
    (data: { patch: string }) => data.patch || 'No changes',
  ),
  create_pull: change(
    'Opens a pull request from one branch into another (push the branch with git, or make it with commit_files, first); head as owner:branch for one on a fork',
    repoArgs.extend({ title: z.string(), body: z.string().optional(), head: z.string().describe('Branch with the changes'), base: z.string().describe('Branch to merge into'), draft: z.boolean().optional() }),
    ({ owner, repo, ...body }) => ({ path: `${base({ owner, repo })}/pulls`, method: 'POST', body }),
  ),
  review_pull: change(
    'Reviews a pull request: approve, ask for changes or comment',
    numberArgs.extend({ state: z.enum(['comment', 'approved', 'changes_requested']), body: z.string().optional() }),
    ({ owner, repo, number, ...body }) => ({ path: `${base({ owner, repo })}/pulls/${number}/review`, method: 'POST', body }),
  ),
  merge_pull: change(
    'Merges a pull request, if it\'s ready and the branch\'s rules allow it (get_issue says)',
    numberArgs.extend({ method: z.enum(['merge', 'squash', 'rebase']).optional().describe('Default: the way the repository prefers') }),
    ({ owner, repo, number, ...body }) => ({ path: `${base({ owner, repo })}/pulls/${number}/merge`, method: 'POST', body }),
  ),
  list_files: tool(
    'Paths of the files in a repository, or in one of its folders',
    repoArgs.extend({ path: z.string().optional().describe('A folder; without it, everything'), ref }),
    a => ({ path: `${base(a)}/files`, query: { ref: a.ref ?? '' } }),
    (files: string[], { path = '' }) => {
      const folder = path.replace(/^\/+|\/+$/g, '')
      const inside = folder ? files.filter(f => f.startsWith(`${folder}/`)) : files
      const rest = inside.length - MAX_FILES
      return inside.length ? inside.slice(0, MAX_FILES).join('\n') + (rest > 0 ? `\n[and ${rest} more: give a folder as path]` : '') : 'No files there'
    },
  ),
  read_file: tool(
    `A text file with its line numbers, at most ${MAX_LINES} lines at a time`,
    repoArgs.extend({ path: z.string().min(1), ref, from: z.number().int().min(1).optional().describe('First line'), to: z.number().int().min(1).optional().describe('Last line') }),
    a => ({ path: `${base(a)}/view`, query: { ref: a.ref ?? '', path: a.path.replace(/^\/+/, '') } }),
    (view: { type: string, blob?: { content: string | null, binary: boolean, size: number }, entries?: { name: string, type: string }[] }, { from, to }) => {
      if (!view.blob)
        return `That's a folder: ${view.entries?.map(e => e.type === 'tree' ? `${e.name}/` : e.name).join(', ')}`
      return view.blob.content === null ? `Not shown: ${view.blob.binary ? 'a binary file' : 'too big'} (${view.blob.size} bytes)` : lines(view.blob.content, from, to)
    },
  ),
  search_code: tool(
    'Lines of a repository\'s files containing a text (any case, at most five a file)',
    repoArgs.extend({ q: codeText, ref }),
    ({ owner, repo, q, ref = '' }) => ({ path: `${base({ owner, repo })}/search`, query: { q, ref } }),
  ),
  search_all_code: tool(
    'The same in every repository you can see, or in one owner\'s, on their default branches (forks left out)',
    z.object({ q: codeText, owner: z.string().optional().describe('User or organization, its subgroups too'), from: z.number().int().optional().describe('The last answer\'s next, to look through the rest') }),
    query => ({ path: '/api/explore/code', query }),
  ),
  list_commits: tool(
    'Commits of a branch, or of one file or folder on it, newest first, 30 a page',
    repoArgs.extend({ ref, path: z.string().optional(), q: z.string().optional().describe('Words in the message, or a SHA'), author: z.string().optional().describe('In their name or email'), page }),
    ({ owner, repo, ...query }) => ({ path: `${base({ owner, repo })}/commits`, query }),
  ),
  get_commit: tool(
    'A commit\'s changes as a unified diff',
    repoArgs.extend({ sha: z.string().regex(/^[0-9a-f]{40,64}$/).describe('Full SHA (list_commits)') }),
    a => ({ path: `${base(a)}/commit/${a.sha}/patch` }),
    (data: { patch: string }) => data.patch || 'No changes',
  ),
  list_branches: tool(
    'Branches and tags with their last commits; a branch with its open pull request and how far it is from the default one',
    repoArgs,
    a => ({ path: `${base(a)}/refs` }),
  ),
  commit_files: change(
    'Commits files to a branch without a clone: written whole (content), deleted (content null) or moved (from). With newBranch, onto a new branch made at parent, to open a pull request from',
    repoArgs.extend({
      branch: z.string().describe('Branch it goes to, or with newBranch the one that starts from'),
      parent: z.string().describe('Full SHA the changes were made on (list_branches): refused if the branch has moved since'),
      message: z.string(),
      newBranch: z.string().optional(),
      changes: z.array(z.union([z.object({ path: z.string(), content: z.string().nullable() }), z.object({ path: z.string(), from: z.string() })])).min(1).max(100),
    }),
    ({ owner, repo, ...body }) => ({ path: `${base({ owner, repo })}/contents`, method: 'POST', body }),
  ),
  list_ci_runs: tool(
    'CI: a repository\'s workflows and their runs, newest first, 50 a page',
    repoArgs.extend({ workflow: z.string().optional().describe('A workflow file'), page }),
    ({ owner, repo, ...query }) => ({ path: `${base({ owner, repo })}/actions/runs`, query }),
  ),
  get_ci_run: tool('A CI run with its jobs and their steps', repoArgs.extend({ number: z.number().int().min(1).describe('Run number (list_ci_runs)') }), a => ({ path: `${base(a)}/actions/runs/${a.number}` })),
  get_ci_log: tool(
    'The end of a CI job\'s log (why it failed), or its lines from a given one on',
    repoArgs.extend({ job: z.number().int().describe('Job id (get_ci_run)'), from: z.number().int().min(1).optional(), count: z.number().int().min(1).max(MAX_LINES).optional().describe('Default 200') }),
    a => ({ path: `${base(a)}/actions/jobs/${a.job}/log` }),
    (log: { lines: { text: string }[] }, { from, count = 200 }) => {
      const start = from ?? Math.max(1, log.lines.length - count + 1)
      return log.lines.length ? lines(log.lines.map(l => l.text).join('\n'), start, start + count - 1) : 'Nothing logged'
    },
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
 * `readOnly`: with a token that changes nothing, only the tools that don't either.
 */
export async function mcpReply(message: { id?: string | number, method?: string, params?: any }, call: (request: ApiRequest) => Promise<unknown>, { readOnly = false } = {}) {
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
        instructions: 'Kova is a self-hosted git forge. Issues and pull requests share one number sequence per repository, so get_issue, update_issue and add_comment work for both. Labels and milestones are given by id: list_labels, list_milestones. To change code: commit_files onto a new branch, then create_pull.',
      })
    }
    case 'ping':
      return reply({})
    case 'tools/list':
      return reply({
        tools: Object.entries(MCP_TOOLS).filter(([, t]) => !readOnly || !t.changes).map(([name, t]) => ({ name, description: t.description, inputSchema: z.toJSONSchema(t.input), annotations: { readOnlyHint: !t.changes } })),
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
        return reply(text(t.result ? t.result(data, args.data as never) : data))
      }
      catch (error) {
        return reply(text((error as Error).message, true))
      }
    }
    default:
      return { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `Method not found: ${message.method}` } }
  }
}
