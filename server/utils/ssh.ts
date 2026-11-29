import type { Buffer } from 'node:buffer'
import type { ParsedKey } from 'ssh2'
import { createHash } from 'node:crypto'
import ssh2 from 'ssh2'

/** SHA256:<base64>, as ssh-keygen -l prints a key's fingerprint. */
export const fingerprint = (blob: Buffer) => `SHA256:${createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}`

/** A public key as pasted ("ssh-ed25519 AAAA… you@laptop"): its stored form and fingerprint; undefined if it isn't one. */
export function parsePublicKey(text: string) {
  const parsed = ssh2.utils.parseKey(text.trim())
  const key = Array.isArray(parsed) ? parsed[0] : parsed
  // DSA is broken and OpenSSH dropped it; a private key pasted by mistake is refused, not stored.
  if (!key || key instanceof Error || key.isPrivateKey() || key.type === 'ssh-dss')
    return
  const blob = key.getPublicSSH()
  return { type: key.type, publicKey: `${key.type} ${blob.toString('base64')}`, fingerprint: fingerprint(blob) }
}

export const parseStoredKey = (publicKey: string) => ssh2.utils.parseKey(publicKey) as ParsedKey
