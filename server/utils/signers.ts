import type { SignatureState } from '#shared/types/git'

interface Owner { name: string, email: string | null }
interface GpgSigner extends Owner { keyId: string, fingerprint: string, jwk: string, from: number, until: number | null }

/**
 * What to say of the signed ones among these commits (full SHAs). Verified: signed with an SSH or a GPG key in the
 * settings of the account the committer's address belongs to. Kova's own commits (web edits, merges) aren't signed.
 */
export async function commitSignatures(dir: string, shas: string[]) {
  const signatures = await signaturesOf(dir, shas).catch(() => new Map<string, CommitSignature>())
  const signed = [...signatures.values()]
  // Asked every time: a key can be removed, an account turned off.
  const owners = new Map([...new Set(signed.filter(s => s.valid).map(s => s.fingerprint!))].map(fingerprint => [
    fingerprint,
    one<Owner>('SELECT u.name, u.email FROM ssh_keys k JOIN users u ON u.id = k.user_id WHERE k.fingerprint = ? AND u.disabled_at IS NULL', fingerprint),
  ]))
  const signers = new Map([...new Set(signed.flatMap(s => s.pgp?.keyId ?? []))].map(keyId => [
    keyId,
    all<GpgSigner>(
      `SELECT s.fingerprint, s.jwk, s.valid_from AS "from", s.valid_until AS until, u.name, u.email
       FROM gpg_signing_keys s JOIN gpg_keys k ON k.id = s.gpg_key JOIN users u ON u.id = k.user_id
       WHERE s.key_id = ? AND u.disabled_at IS NULL`,
      keyId,
    ),
  ]))
  return Object.fromEntries([...signatures].map(([sha, { valid, fingerprint, pgp, committerEmail }]): [string, SignatureState] => {
    const theirs = (owner: Owner) => owner.email?.toLowerCase() === committerEmail.toLowerCase()
    if (pgp) {
      const made = signers.get(pgp.keyId ?? '')?.filter(k => checkPgpSignature(pgp, { ...k, jwk: JSON.parse(k.jwk) })) ?? []
      const owner = made.find(theirs) ?? made[0]
      return [sha, { verified: !!owner && theirs(owner), kind: 'gpg', by: owner?.name ?? null, fingerprint: owner?.fingerprint ?? pgp.keyId }]
    }
    const owner = valid ? owners.get(fingerprint!) : undefined
    return [sha, { verified: !!owner && theirs(owner), kind: fingerprint ? 'ssh' : null, by: owner?.name ?? null, fingerprint }]
  }))
}
