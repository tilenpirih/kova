/** Removes one of your passkeys: it signs in no more (the device may keep it; remove it there too). Not the last way in. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const passkey = one<{ id: number, name: string }>('SELECT id, name FROM passkeys WHERE id = ? AND user_id = ?', Number(getRouterParam(event, 'id')), user.id)
  if (!passkey)
    throw createError({ statusCode: 404, message: $t('No such passkey') })
  const others = one('SELECT 1 FROM passkeys WHERE user_id = ? AND id != ?', user.id, passkey.id)
    || one('SELECT 1 FROM users WHERE id = ? AND password_hash IS NOT NULL', user.id)
    || one('SELECT 1 FROM user_identities WHERE user_id = ?', user.id)
  if (!others)
    throw createError({ statusCode: 400, message: $t('Set a password first: it would be your last way to sign in') })
  run('DELETE FROM passkeys WHERE id = ?', passkey.id)
  audit(event, 'auth.passkey_removed', userTarget(user), { name: passkey.name })
  return { ok: true }
})
