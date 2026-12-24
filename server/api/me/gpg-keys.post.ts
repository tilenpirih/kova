import { z } from 'zod'

// A key with a photo and other people's signatures on it is long; without them (--export-options export-minimal) a few KB.
const body = z.object({ key: z.string().trim().min(1).max(500_000) })

/** Adds a GPG key, for signed commits. The same one again takes its place: with a later expiry, or a new subkey. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { key: armored } = await readValidatedBody(event, body.parse)
  const refuse = (message: string) => createError({ statusCode: 400, message })
  if (armored.includes('PRIVATE KEY BLOCK'))
    throw refuse(t('That\'s your private key: it belongs on your computer alone. Paste the public one (gpg --armor --export).'))
  const key = readPgpKey(armored)
  if (!key)
    throw refuse(t('That isn\'t a GPG public key: paste everything gpg --armor --export prints.'))
  if (key.revoked)
    throw refuse(t('This key has been revoked.'))
  if (!key.signing.length)
    throw refuse(t('Nothing in this key can sign commits: that takes an RSA key of 2048 bits or more, ECDSA on a NIST curve, or Ed25519.'))
  const name = (key.names[0] ?? key.fingerprint.slice(-16)).slice(0, 200)
  const id = transaction(() => {
    run('DELETE FROM gpg_keys WHERE user_id = ? AND fingerprint = ?', user.id, key.fingerprint)
    const id = insert('INSERT INTO gpg_keys (user_id, name, fingerprint) VALUES (?, ?, ?)', user.id, name, key.fingerprint)
    for (const s of key.signing)
      run('INSERT OR IGNORE INTO gpg_signing_keys (key_id, gpg_key, fingerprint, jwk, valid_from, valid_until) VALUES (?, ?, ?, ?, ?, ?)', s.keyId, id, s.fingerprint, JSON.stringify(s.jwk), s.from, s.until)
    return id
  })
  audit(event, 'auth.gpg_key_added', userTarget(user), { name, fingerprint: key.fingerprint })
  return { id, fingerprint: key.fingerprint }
})
