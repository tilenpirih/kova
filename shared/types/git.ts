export interface RepoSummary {
  owner: string
  name: string
  description: string
  private: boolean
  /** The last push (or creation). */
  updatedAt: string
}

/** What a user may do in a repo. */
export type Access = 'read' | 'write' | 'admin'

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
  /** content: null when binary or too big to show. */
  blob?: { sha: string, size: number, binary: boolean, content: string | null }
}

export interface CommitDetail extends Commit {
  parents: string[]
  body: string
}
