import type { MergeMethod } from './issues'

export interface RepoSummary {
  owner: string
  name: string
  description: string
  private: boolean
  /** The last push (or creation). */
  updatedAt: string
  topics: string[]
  stars: number
  archived: boolean
}

/** What a user may do in a repo. */
/** maintain: GitLab's Maintainer, write plus protected branches, webhooks, mirrors and CI; admin: who has access, and the repo itself. */
export type Access = 'read' | 'write' | 'maintain' | 'admin'

export interface Repo {
  owner: string
  name: string
  description: string
  private: boolean
  /** The signed-in user's (or a visitor's) access. */
  access: Access
  /** HEAD's branch; null for an empty repo. */
  defaultBranch: string | null
  branches: string[]
  tags: string[]
  topics: string[]
  stars: number
  /** The signed-in user starred it. */
  starred: boolean
  /** The signed-in user watches it: notifications from its issues and pull requests, its activity in their feed. */
  watching: boolean
  /** Read-only for everyone; admins can still open its settings. */
  archived: boolean
  /** New repos can start from its files ("Use this template"). */
  template: boolean
  /** How pull requests merge here, the preferred way first, and whether their branches go then. */
  mergeMethods: MergeMethod[]
  deleteMerged: boolean
  /** A pull mirror: where its branches come from, when they last did, what went wrong last. */
  mirror: { url: string, syncedAt: string | null, error: string | null } | null
  /** The repo it's a fork of, if the viewer can see it. */
  fork: { owner: string, name: string, defaultBranch: string | null } | null
  /** How many forks of it the viewer can see. */
  forks: number
  /** Open ones the viewer can see. */
  openIssues: number
  openPulls: number
}

export interface Commit {
  sha: string
  subject: string
  author: string
  email: string
  date: string
}

export interface TreeEntry {
  name: string
  /** commit: a submodule. */
  type: 'tree' | 'blob' | 'commit'
}

/** A path at a ref: a directory's entries and README, or a file. */
export interface RepoView {
  ref: string
  commit: string
  path: string
  type: 'tree' | 'blob'
  last: Commit | null
  entries?: TreeEntry[]
  readme?: { path: string, html: string } | null
  /**
   * content: null when binary or too big to show. html: a markdown file rendered, or a CSV one's table (its first `cut`
   * rows). foreign: text in an encoding that isn't UTF-8, which an editor here would write back as another.
   * awaited: Git LFS keeps it, and this server doesn't have it (an import may still be bringing it).
   */
  blob?: { sha: string, size: number, binary: boolean, content: string | null, foreign?: boolean, awaited?: boolean, html?: string, cut?: number }
}

export interface CommitDetail extends Commit {
  parents: string[]
  body: string
  /** Signed, and what that says; null: it isn't. */
  signature: SignatureState | null
}

/** Where a commit is: branches (the default one first) and tags (the first release first), some names and how many. */
export interface CommitPlaces {
  branches: string[]
  branchCount: number
  tags: string[]
  tagCount: number
  /** The merged pull request it came in with. */
  pull: { number: number, title: string } | null
}

/** A commit's signature: with a key of the account the committer's address belongs to (verified), or not. */
export interface SignatureState {
  verified: boolean
  /** The key's; null: one that isn't read here (X.509). */
  kind: 'ssh' | 'gpg' | null
  /** Whose key it is; null: no one's here. */
  by: string | null
  /** The key's; of a GPG key no one here has, only the id the signature names. */
  fingerprint: string | null
}

/** A branch or tag on the branches page: its commit, and for a branch how far it is from the default one. */
export interface RefDetail {
  name: string
  kind: 'branch' | 'tag'
  commit: Commit
  /** Commits the default branch doesn't have, and that it has and this one doesn't. */
  ahead: number
  behind: number
  /** An open pull request from this branch. */
  pull: number | null
  /** The merged pull request that brought in all it has: it can go. */
  merged: number | null
}

/** Who last changed each line: runs of lines from one commit, in order. */
export interface Blame {
  commits: Record<string, Commit>
  hunks: { sha: string, lines: string[] }[]
  /** Where the file was before each of them, by its SHA: the commit before it, and the path there. None where it began. */
  before: Record<string, { sha: string, path: string }>
  /** Without the commits .git-blame-ignore-revs lists. */
  ignoring?: boolean
}

/** Code search: lines with the text, grouped by file. truncated: there were more than were sent. */
export interface CodeSearch {
  ref: string
  files: { path: string, matches: { line: number, text: string }[] }[]
  truncated: boolean
}

/** One text looked for in many repositories, those with it: some at a time, `next` where to go on from. */
export interface CodeSearchAll {
  repos: (CodeSearch & { owner: string, name: string, private: boolean })[]
  /** Repositories looked through so far, and all there are to look through. */
  searched: number
  total: number
  next?: number
}

/** A webhook, as its repo's settings list it. */
export interface Webhook {
  id: number
  url: string
  /** github: GitHub's JSON; slack, discord: a chat message. */
  format: string
  /** Whether it has a secret to sign with (the secret itself isn't shown again). */
  signed: boolean
  events: string[]
  active: boolean
  /** The last delivery's HTTP status; null: no answer; undefined: none yet. */
  lastStatus?: number | null
}

/** One POST of a webhook, logged. */
export interface WebhookDelivery {
  id: number
  guid: string
  event: string
  payload: string
  status: number | null
  response: string
  durationMs: number
  createdAt: string
}

export type CheckState = 'pending' | 'success' | 'failure' | 'error'

/** A commit status from an outside CI: the latest for one context ("ci/build"). */
export interface CommitCheck {
  context: string
  state: CheckState
  description: string
  targetUrl: string
  creator: string | null
  updatedAt: string
}

/** What a repo's Insights page shows. */
export interface Insights {
  branch: string | null
  /** The first week's Monday, in UTC. */
  start: string
  /** Commits on the default branch without merges: all, and in each of the last weeks. */
  commits: number
  weeks: number[]
  /** How many people made them, and the hundred with the most. */
  count: number
  people: { name: string, commits: number, weeks: number[] }[]
  recent: { issuesOpened: number, issuesClosed: number, pullsOpened: number, pullsMerged: number }
}
