import type { CheckState, CommitCheck } from './git'

/** How often a repeating issue comes back. */
export type Repeat = 'daily' | 'weekly' | 'monthly'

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
  /** The tasks in its text (`- [ ]`), where it has any. */
  tasks: { done: number, total: number } | null
  /** Time tracked on it, all of it, in seconds. */
  spentSeconds: number
  estimateMinutes: number | null
  /** The day it's to be done by, 'YYYY-MM-DD'. */
  dueOn: string | null
  columnId: number | null
  position: number
  createdAt: string
  updatedAt: string
  closedAt: string | null
  /** Seen only by its author, the people on it, and those who can write to the repo. */
  confidential: boolean
  /** It's open and waits for another issue that is too. */
  blocked: boolean
  /** Set on a pull request. */
  pull: PullSummary | null
  /** In a repo's list of pull requests: what its commit's checks say, and where its reviews stand. */
  check?: CheckState
  review?: 'approved' | 'changes_requested' | 'waiting'
}

/** A question of an issue form, or text between them (markdown: `html` is all it has). */
export interface IssueField {
  type: 'markdown' | 'input' | 'textarea' | 'dropdown' | 'checkboxes'
  id: string
  label: string
  /** The description, and a markdown field's text; as HTML once it's through the API. */
  html: string
  placeholder: string
  /** What it starts with; a dropdown's option. */
  value: string
  options: { label: string, required: boolean }[]
  multiple: boolean
  required: boolean
  /** A textarea for code or a log: the language its answer is set in. */
  render: string
}

/** A file of ISSUE_TEMPLATE/: its front matter (labels by name) and its text, or its questions if it's a form. */
export interface IssueTemplate { file: string, name: string, about: string, title: string, labels: string[], assignees: string[], body: string, fields?: IssueField[] }

/** What a new issue or pull request starts from (server/utils/templates.ts). */
export interface Templates {
  issues: IssueTemplate[]
  /** An issue may also start from nothing. */
  blank: boolean
  /** Places to go instead, such as a forum. */
  links: { name: string, url: string, about: string }[]
  pull: string
}

/** A pull request's branches and whether it's in, as lists show it. */
export interface PullSummary {
  head: string
  /** A fork's pull request: whose fork (head reads owner:branch), and the fork's owner/name while it's there. */
  headOwner: string | null
  headRepo: string | null
  base: string
  draft: boolean
  mergedAt: string | null
}

/** A protected branch (or pattern of them), as GitLab's: who pushes, who merges, approvals, force-push, deletion. */
export interface ProtectionRule {
  id: number
  pattern: string
  /** none: only through pull requests. */
  pushLevel: 'none' | 'write' | 'maintain' | 'admin'
  mergeLevel: 'write' | 'maintain' | 'admin'
  requiredApprovals: number
  /** Status contexts that must be 'success' on a pull request's head before it merges. */
  requiredChecks: string[]
  /** New changes take back the approvals given before them. */
  dropApprovals: boolean
  /** Each file with owners (CODEOWNERS) needs one of them to approve. */
  ownersApprove: boolean
  /** Every review thread is resolved. */
  threadsResolved: boolean
  /** It has all of the base's commits, so what was checked is what goes in. */
  upToDate: boolean
  allowForcePush: boolean
  allowDeletion: boolean
}

/** Protected tags: only these people make, move or delete them. */
export interface TagRule {
  id: number
  pattern: string
  level: 'none' | 'maintain' | 'admin'
}

/** Where a pull request stands, and what the viewer may do with it. */
/** A merge commit, one commit with all the changes, or its commits on top of the base. */
export type MergeMethod = 'merge' | 'squash' | 'rebase'

export interface PullDetail extends PullSummary {
  /** Its commits now, or when it was merged. null: the branch is gone. */
  headSha: string | null
  baseSha: string | null
  mergeBase: string | null
  /** Commits it brings, and commits the base has that it doesn't. */
  ahead: number
  behind: number
  state: 'clean' | 'conflicts' | 'merged' | 'closed' | 'gone' | 'empty'
  conflicts: string[]
  mergeSha: string | null
  mergedBy: string | null
  /** People whose last review approves, or asks for changes. */
  approvals: string[]
  changesRequested: string[]
  /** Those who reviewed it, by their last word, and those asked to who haven't yet. */
  reviewers: { name: string, state: 'waiting' | 'approved' | 'changes_requested' }[]
  requiredApprovals: number
  /** Where the base branch asks for them: code owners who haven't approved, one of each needed (@ana or @org/team). */
  missingOwners: string[][]
  /** Where the base branch wants them resolved: how many review threads aren't. */
  openThreads: number
  /** The base branch takes only what has all its commits, and this doesn't. */
  outdated: boolean
  /** The viewer may bring the base's new commits in, by a merge or a rebase; null: they can't, or there are none. */
  canUpdate: { rebase: boolean } | null
  /** What an outside CI says about its head, and which of them the base branch needs. */
  checks: CommitCheck[]
  requiredChecks: string[]
  /** CI runs of a fork's pull request that wait for someone who can write to let them run. */
  heldRuns: { number: number, name: string }[]
  /** Why the viewer can't merge it now; null: they can. */
  blocked: string | null
  /** Set to merge by itself once its checks and approvals are in: how, and whose decision it was. */
  autoMerge: { method: MergeMethod, by: string | null } | null
  /** The viewer may set that: it only waits for approvals, checks and the like. */
  canAutoMerge: boolean
  canReview: boolean
  /** The viewer may have someone's review count no more (their own they always may). */
  canDismiss: boolean
  canDeleteBranch: boolean
  /** How the repository merges, the one it prefers first; and that its branch goes with that. */
  mergeMethods: MergeMethod[]
  deletesBranch: boolean
  /** The head the viewer last reviewed, when commits came since: they can look at only those (patch's ?since=review). */
  reviewedSha: string | null
}

/** Another issue or pull request, as an issue's page names it. */
export interface LinkedIssue {
  id: number
  /** owner/name */
  repo: string
  number: number
  title: string
  state: 'open' | 'closed' | 'merged'
  isPull: boolean
}

/** An emoji on a text, and the people who put it there, first one first. */
export interface Reaction {
  emoji: string
  people: string[]
  /** The viewer is one of them. */
  mine: boolean
}

export interface IssueComment {
  id: number
  author: string | null
  /** Markdown as written, and as sanitized HTML. */
  source: string
  html: string
  /**
   * 'comment'; a review: 'approved', 'changes_requested'; or an event: 'closed' (body: the pull request that fixed it),
   * 'reopened', 'merged' (body: how), 'dismissed' (a review; body: whose), 'base' (a pull request's base branch changed; body: "from to"), 'due' (body:
   * the day it's due, or nothing), 'mentioned' (in
   * another issue or pull request, `from`).
   */
  kind: string
  createdAt: string
  canEdit: boolean
  /** On a line of a pull request's diff; commitSha: its head then. */
  path: string | null
  line: number | null
  /** A comment on several lines: the first of them (line is the last). */
  startLine: number | null
  side: 'additions' | 'deletions' | null
  commitSha: string | null
  /** A line comment's thread was marked resolved, by them. */
  resolvedBy?: string | null
  /** An approval of what it was before the last changes, or a review that was `dismissed`: it doesn't count any more. */
  stale?: boolean
  dismissed?: boolean
  /** A line comment waiting in its author's review, which only they see. */
  pending?: boolean
  /** Changed since it was written; written by the viewer, who may edit it. */
  edited?: boolean
  mine?: boolean
  reactions?: Reaction[]
  /** Where it was mentioned. */
  from?: Omit<LinkedIssue, 'id'>
}

/** As many as `GET /api/time` answers at a time. */
export const TIME_PAGE = 2000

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
  /** A pull request's state; null for an issue. */
  pullDetail: PullDetail | null
  source: string
  html: string
  /** On its own text; a comment's are on the comment. */
  reactions: Reaction[]
  thread: IssueComment[]
  time: TimeEntry[]
  /** May change labels, assignee, state, board column, and track time. */
  canWrite: boolean
  /** May edit the title and text: the author too. */
  canEdit: boolean
  /** An issue, to the repo's admins. */
  canDelete: boolean
  /** The signed-in user hears of what happens on it. */
  subscribed: boolean
  /** On top of the repo's list. */
  pinned: boolean
  /** Only people with write access comment, react and edit. */
  locked: boolean
  /** It comes back: a copy opens at `at`, then again every day, week or month. */
  repeat: { every: Repeat, at: string } | null
  /** The issues it waits for, and those that wait for it, as far as the viewer can see them. */
  blockedBy: LinkedIssue[]
  blocks: LinkedIssue[]
  /** Branches made for it (named <number>-…). */
  branches: string[]
  /** The repo's default branch and all its branches, for making one. */
  defaultBranch: string
  repoBranches: string[]
}

export interface BoardColumn {
  id: number
  name: string
  position: number
}

/** A release: a tag with notes (as HTML) and files. */
export interface Release {
  id: number
  tag: string
  title: string
  body: string
  html: string
  draft: boolean
  prerelease: boolean
  author: string | null
  createdAt: string
  assets: { id: number, name: string, size: number, downloads: number }[]
}
