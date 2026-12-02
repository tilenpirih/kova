import type { Buffer } from 'node:buffer'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { readToken, signToken } from './sign.ts'

// Git LFS: big files live beside the repo instead of in it. A commit holds a small pointer file; the content sits in
// <repo>.git/lfs/objects/ab/cd/<sha256>, the layout git-lfs itself uses, so a rename, transfer, delete or backup of the
// repo takes its objects along. The HTTP side is server/routes/[owner]/[repo]/info/lfs/[...path].ts.
// No Nitro auto-imports in this file: test/lfs.test.ts runs it with plain node.

export const LFS_OID = /^[0-9a-f]{64}$/

export const lfsObjectPath = (repoDir: string, oid: string) => join(repoDir, 'lfs', 'objects', oid.slice(0, 2), oid.slice(2, 4), oid)

// "version https://git-lfs.github.com/spec/v1\noid sha256:<64 hex>\nsize <n>\n", well under 200 bytes.
const POINTER = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:([0-9a-f]{64})\nsize (\d+)\n/
export const LFS_POINTER_MAX = 200

/** A pointer file's object, or undefined for any other content. */
export function parseLfsPointer(content: Buffer | string) {
  if (content.length > LFS_POINTER_MAX)
    return
  const match = POINTER.exec(content.toString())
  return match ? { oid: match[1]!, size: Number(match[2]) } : undefined
}

/** The object a pointer file stands for, when this server has it. */
export async function lfsObjectFor(repoDir: string, content: Buffer) {
  const pointer = parseLfsPointer(content)
  const file = pointer && lfsObjectPath(repoDir, pointer.oid)
  return file && (await stat(file).catch(() => undefined))?.isFile() ? { file, size: pointer.size } : undefined
}

// Transfers carry a short-lived token from the batch call (or from git-lfs-authenticate over SSH), so a push of a
// thousand objects doesn't check a password a thousand times. Signed (sign.ts): any worker takes it, a restart costs
// the client one more batch call.
export const LFS_TOKEN_SECONDS = 3600

export const lfsToken = (userId: number, repoId: number, now = Date.now()) => signToken(`lfs:${userId}:${repoId}`, LFS_TOKEN_SECONDS, now)

/** The user an `Authorization: LFS <token>` header stands for, for this repo only. */
export function lfsTokenUserId(header: string | undefined, repoId: number, now = Date.now()) {
  const [kind, userId, repo] = readToken(/^LFS (\S+)$/.exec(header ?? '')?.[1] ?? '', now)?.split(':') ?? []
  return kind === 'lfs' && Number(repo) === repoId ? Number(userId) : undefined
}
