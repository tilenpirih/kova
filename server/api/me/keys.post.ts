import { z } from 'zod'

const body = z.object({ key: z.string().trim().min(1).max(16_384), name: z.string().trim().max(100).optional() })

/** Adds an SSH key; its name is the key's comment (you@laptop) unless one is given. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  const key = parsePublicKey(input.key)
  if (!key)
    throw createError({ statusCode: 400, message: $t('That isn\'t a public key: paste the line from a .pub file (ssh-ed25519 AAAA…)') })
  if (one('SELECT 1 FROM ssh_keys WHERE fingerprint = ?', key.fingerprint))
    throw createError({ statusCode: 409, message: $t('This key is already in use') })
  const name = input.name || input.key.split(/\s+/).slice(2).join(' ') || key.type
  const id = insert('INSERT INTO ssh_keys (user_id, name, public_key, fingerprint) VALUES (?, ?, ?, ?)', user.id, name.slice(0, 100), key.publicKey, key.fingerprint)
  audit(event, 'auth.ssh_key_added', userTarget(user), { name: name.slice(0, 100), fingerprint: key.fingerprint })
  return { id, fingerprint: key.fingerprint }
})
