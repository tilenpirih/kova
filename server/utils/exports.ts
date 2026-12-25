import type { SQLInputValue } from 'node:sqlite'
import type { SessionUser } from '#shared/types/site'
import type { ForgeUser, RemoteColumn, RemoteComment, RemoteIssue, RemoteLabel, RemoteMilestone, RemoteRelease, RemoteTime } from './forges'

// What a repo has besides its git: a line of JSON for each label, milestone, issue …, in the shapes a migration reads
// (forges.ts). So a file of it says everything, and another Kova brings the repo over from the same address.

/** What an export has, in this order: a label before the issue it's on. */
export const EXPORTED = ['label', 'milestone', 'column', 'issue', 'comment', 'time', 'release'] as const
export type Exported = typeof EXPORTED[number]

interface Reader { repoId: number, user: SessionUser, writer: boolean }
type Line = Record<string, unknown>

// A page at a time, each after the last one's id: a tracker of any size in little memory.
const PAGE = 500
function* rows<T extends { id: number }>(sql: (after: string) => string, id: string, params: SQLInputValue[]) {
  for (let last = 0; ;) {
    const page = all<T>(`${sql(`${id} > ?`)} ORDER BY ${id} LIMIT ${PAGE}`, ...params, last)
    if (page.length)
      yield page
    if (page.length < PAGE)
      return
    last = page.at(-1)!.id
  }
}

/** Someone as another server keeps them: by id, a name isn't proof. No email address: it's no one else's. */
const person = (id: number | null, login: string | null): Omit<ForgeUser, 'url'> | null => id && login ? { id: String(id), login } : null

const SOURCES: Record<Exported, (reader: Reader) => Generator<Line[]>> = {
  * label({ repoId }) {
    yield all<Omit<RemoteLabel, 'removeOnClose'> & { removeOnClose: number }>('SELECT name, color, description, remove_on_close AS removeOnClose FROM labels WHERE repo_id = ? ORDER BY id', repoId)
      .map(l => ({ ...l, removeOnClose: !!l.removeOnClose }))
  },

  * milestone({ repoId }) {
    yield all<RemoteMilestone>('SELECT title, description, due_on AS dueOn, closed_at AS closedAt FROM milestones WHERE repo_id = ? ORDER BY id', repoId).map(m => ({ ...m }))
  },

  * column({ repoId }) {
    yield all<RemoteColumn>('SELECT name FROM board_columns WHERE repo_id = ? ORDER BY position, id', repoId).map(c => ({ ...c }))
  },

  * issue({ repoId, user }) {
    const see = seeConfidential(user)
    interface Row extends Omit<RemoteIssue, 'ref' | 'author' | 'labels' | 'assignees' | 'confidential' | 'pull' | 'pinned' | 'locked'> {
      id: number
      authorId: number | null
      authorName: string | null
      labels: string
      assignees: string
      confidential: number
      pinned: number
      locked: number
      head: string | null
      headOwner: string | null
      base: string
      baseSha: string | null
      mergeSha: string | null
      mergedAt: string | null
      mergerId: number | null
      mergerName: string | null
      draft: number
    }
    const pages = rows<Row>(after => `
      SELECT i.id, i.number, i.title, i.body, i.author_id AS authorId, u.name AS authorName, i.created_at AS createdAt, i.updated_at AS updatedAt,
        i.closed_at AS closedAt, i.confidential, i.pinned_at IS NOT NULL AS pinned, i.locked_at IS NOT NULL AS locked, i.estimate_minutes AS estimateMinutes, i.due_on AS dueOn, i.position, b.name AS "column", m.title AS milestone,
        (SELECT json_group_array(l.name) FROM issue_labels il JOIN labels l ON l.id = il.label_id WHERE il.issue_id = i.id) AS labels,
        (SELECT json_group_array(json_object('id', CAST(a.id AS TEXT), 'login', a.name)) FROM issue_assignees ia JOIN users a ON a.id = ia.user_id WHERE ia.issue_id = i.id) AS assignees,
        p.head, p.head_owner AS headOwner, p.base, coalesce(p.merge_base, p.base_sha) AS baseSha, p.merge_sha AS mergeSha, p.merged_at AS mergedAt,
        p.merged_by AS mergerId, mu.name AS mergerName, p.draft
      FROM issues i LEFT JOIN users u ON u.id = i.author_id LEFT JOIN milestones m ON m.id = i.milestone_id LEFT JOIN board_columns b ON b.id = i.column_id
        LEFT JOIN pull_requests p ON p.issue_id = i.id LEFT JOIN users mu ON mu.id = p.merged_by
      WHERE i.repo_id = ? AND ${see.where} AND ${after}`, 'i.id', [repoId, ...see.params])
    for (const page of pages) {
      yield page.map(({ id, authorId, authorName, labels, assignees, confidential, pinned, locked, head, headOwner, base, baseSha, mergeSha, mergedAt, mergerId, mergerName, draft, ...i }) => ({
        ...i,
        author: person(authorId, authorName),
        labels: JSON.parse(labels),
        assignees: JSON.parse(assignees),
        confidential: !!confidential,
        pinned: !!pinned,
        locked: !!locked,
        pull: head === null ? null : { head: headLabel({ head, headOwner }), base, baseSha, mergeSha, mergedAt, mergedBy: person(mergerId, mergerName), draft: !!draft },
      }))
    }
  },

  * comment({ repoId, user }) {
    const see = seeConfidential(user)
    interface Row extends Omit<RemoteComment, 'author' | 'line' | 'resolved'> {
      id: number
      authorId: number | null
      authorName: string | null
      path: string | null
      line: number | null
      startLine: number | null
      side: 'additions' | 'deletions'
      commitSha: string | null
      resolved: number
    }
    // Comments of a review that isn't sent yet are their author's alone.
    const pages = rows<Row>(after => `
      SELECT c.id, i.number, c.kind, c.author_id AS authorId, u.name AS authorName, c.body, c.created_at AS createdAt, c.updated_at AS updatedAt,
        c.path, c.line, c.start_line AS startLine, c.side, c.commit_sha AS commitSha, t.issue_id IS NOT NULL AS resolved
      FROM comments c JOIN issues i ON i.id = c.issue_id LEFT JOIN users u ON u.id = c.author_id
        LEFT JOIN resolved_threads t ON t.issue_id = c.issue_id AND t.path = c.path AND t.side = c.side AND t.line = c.line AND t.commit_sha = coalesce(c.commit_sha, '')
      WHERE i.repo_id = ? AND c.pending = 0 AND ${see.where} AND ${after}`, 'c.id', [repoId, ...see.params])
    for (const page of pages) {
      yield page.map(({ id, authorId, authorName, path, line, startLine, side, commitSha, resolved, ...c }) => ({
        ...c,
        author: person(authorId, authorName),
        ...path && line ? { line: { path, line, startLine, side, commitSha }, resolved: !!resolved } : {},
      }))
    }
  },

  // The team's business (the issue's page has it so too): everyone's to those who can write, else your own.
  * time({ repoId, user, writer }) {
    const see = seeConfidential(user)
    const pages = rows<Omit<RemoteTime, 'user'> & { id: number, userId: number, login: string }>(after => `
      SELECT t.id, i.number, t.user_id AS userId, u.name AS login, t.started_at AS startedAt, t.seconds, t.note
      FROM time_entries t JOIN issues i ON i.id = t.issue_id JOIN users u ON u.id = t.user_id
      WHERE i.repo_id = ? AND t.seconds IS NOT NULL ${writer ? '' : 'AND t.user_id = ?'} AND ${see.where} AND ${after}`, 't.id', [repoId, ...writer ? [] : [user.id], ...see.params])
    for (const page of pages)
      yield page.map(({ id, userId, login, ...entry }) => ({ ...entry, user: person(userId, login) }))
  },

  * release({ repoId, writer }) {
    const pages = rows<Omit<RemoteRelease, 'author' | 'assets' | 'draft' | 'prerelease'> & { id: number, authorId: number | null, authorName: string | null, draft: number, prerelease: number, assets: string }>(after => `
      SELECT r.id, r.tag, r.title, r.body, r.draft, r.prerelease, r.created_at AS createdAt, r.author_id AS authorId, u.name AS authorName,
        (SELECT json_group_array(json_object('name', a.name, 'size', a.size)) FROM release_assets a WHERE a.release_id = r.id) AS assets
      FROM releases r LEFT JOIN users u ON u.id = r.author_id
      WHERE r.repo_id = ? ${writer ? '' : 'AND r.draft = 0'} AND ${after}`, 'r.id', [repoId])
    for (const page of pages)
      yield page.map(({ id, authorId, authorName, assets, ...r }) => ({ ...r, author: person(authorId, authorName), draft: !!r.draft, prerelease: !!r.prerelease, assets: JSON.parse(assets) }))
  },
}

/** The lines of an export, a page of them at a time. `about`: its first line, what repo this is. */
export function* exportLines(reader: Reader, about: Line, types: readonly Exported[]) {
  yield `${JSON.stringify({ type: 'repository', ...about })}\n`
  for (const type of types) {
    for (const page of SOURCES[type](reader)) {
      if (page.length)
        yield page.map(line => `${JSON.stringify({ type, ...line })}\n`).join('')
    }
  }
}
