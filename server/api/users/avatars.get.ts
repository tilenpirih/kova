/**
 * Who has a profile picture: name → its version. The pages load this once and draw everyone else as initials, so no
 * list has to carry pictures and no picture is asked for that isn't there.
 */
export default defineEventHandler(() => {
  const rows = all<{ name: string, avatar: string }>(`SELECT name, avatar FROM users WHERE kind = 'user' AND avatar IS NOT NULL`)
  return Object.fromEntries(rows.map(r => [r.name, r.avatar.split(':')[1] ?? '']))
})
