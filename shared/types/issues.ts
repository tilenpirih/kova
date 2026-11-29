export interface Label {
  id: number
  name: string
  /** '#rrggbb'. */
  color: string
  description: string
}

export interface Milestone {
  id: number
  title: string
  description: string
  dueOn: string | null
  closedAt: string | null
  open: number
  closed: number
}

export interface IssueSummary {
  /** Its repo. */
  owner: string
  repo: string
  number: number
  title: string
  state: 'open' | 'closed'
  author: string | null
  /** The people on it, by name. */
  assignees: string[]
  labels: Label[]
  milestone: { id: number, title: string } | null
  comments: number
  /** Time tracked on it, all of it, in seconds. */
  spentSeconds: number
  estimateMinutes: number | null
  columnId: number | null
  position: number
  createdAt: string
  updatedAt: string
  closedAt: string | null
}

export interface IssueComment {
  id: number
  author: string | null
  /** Markdown as written, and as sanitized HTML. */
  source: string
  html: string
  /** 'comment', or an event: 'closed', 'reopened'. */
  kind: string
  createdAt: string
  canEdit: boolean
}

export interface TimeEntry {
  id: number
  user: string
  startedAt: string
  /** null while the stopwatch runs. */
  seconds: number | null
  note: string
  issue?: { owner: string, repo: string, number: number, title: string }
}

export interface IssueDetail extends IssueSummary {
  source: string
  html: string
  thread: IssueComment[]
  time: TimeEntry[]
  /** May change labels, assignee, state, board column, and track time. */
  canWrite: boolean
  /** May edit the title and text: the author too. */
  canEdit: boolean
}

export interface BoardColumn {
  id: number
  name: string
  position: number
}
