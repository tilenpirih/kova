import type { SignatureState } from '#shared/types/git'

/**
 * What to say of the signed ones among these commits (full SHAs). Verified: signed with an SSH key in the settings of
 * the account the committer's address belongs to. Kova's own commits (web edits, merges) aren't signed.
 */
export async function commitSignatures(dir: string, shas: string[]) {
  const signatures = await signaturesOf(dir, shas).catch(() => new Map<string, CommitSignature>())
  // Asked every time: a key can be removed, an account turned off.
  const owners = new Map([...new Set([...signatures.values()].filter(s => s.valid).map(s => s.fingerprint!))].map(fingerprint => [
    fingerprint,
    one<{ name: string, email: string | null }>(`SELECT u.name, u.email FROM ssh_keys k JOIN users u ON u.id = k.user_id WHERE k.fingerprint = ? AND u.disabled_at IS NULL`, fingerprint),
  ]))
  return Object.fromEntries([...signatures].map(([sha, { valid, fingerprint, committerEmail }]): [string, SignatureState] => {
    const owner = valid ? owners.get(fingerprint!) : undefined
    const verified = !!owner && owner.email?.toLowerCase() === committerEmail.toLowerCase()
    return [sha, { verified, by: owner?.name ?? null, fingerprint }]
  }))
}
