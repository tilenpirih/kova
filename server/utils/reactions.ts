import type { Reaction } from '#shared/types/issues'
import type { SessionUser } from '#shared/types/site'

/** An issue's reactions by what they're on: a comment's id, or 0 for the issue's own text. */
export function reactionsOf(issueId: number, user?: SessionUser | null) {
  const map = new Map<number, Reaction[]>()
  const rows = all<{ on: number, emoji: string, name: string, userId: number }>(
    `SELECT coalesce(x.comment_id, 0) AS "on", x.emoji, u.name, u.id AS userId FROM reactions x JOIN users u ON u.id = x.user_id WHERE x.issue_id = ? ORDER BY x.id`,
    issueId,
  )
  for (const { on, emoji, name, userId } of rows) {
    const list = map.get(on) ?? []
    let reaction = list.find(r => r.emoji === emoji)
    if (!reaction)
      list.push(reaction = { emoji, people: [], mine: false })
    reaction.people.push(name)
    reaction.mine ||= userId === user?.id
    map.set(on, list)
  }
  return map
}
