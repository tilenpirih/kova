/** The key browsers subscribe to this server's pushes with. */
export default defineEventHandler(() => ({ publicKey: vapid().publicKey }))
