/** How many unread notifications you have, for the bell. */
export default defineEventHandler(event => {
  const user = event.context.user
  return { unread: user ? one<{ n: number }>('SELECT count(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', user.id)!.n : 0 }
})
