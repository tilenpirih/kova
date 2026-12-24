import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** What a folder's files take, in bytes; 0 for one that isn't there. */
export async function folderSize(dir: string) {
  return (await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []))
    .filter(e => e.isFile())
    .reduce(async (sum, e) => (await sum) + ((await stat(join(e.parentPath, e.name)).catch(() => undefined))?.size ?? 0), Promise.resolve(0))
}

// What repositories take on disk, as last measured, by repo folder: a git process each, so with thousands of repositories the page would wait for
// many seconds. It shows what is known after a second and asks again for the rest (`measuring`).
const FRESH = 5 * 60_000
const sizes = new Map<string, { bytes: number, at: number }>()
let measuring: Promise<void> | undefined
async function measure(repos: { dir: string, wiki: string }[]) {
  const due = repos.filter(r => !(Date.now() - (sizes.get(r.dir)?.at ?? 0) < FRESH))
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let r = due.pop(); r; r = due.pop()) {
      // Its Git LFS files and its wiki too (its uploads are in the uploads' total).
      const bytes = await repoSize(r.dir) + await folderSize(join(r.dir, 'lfs')) + (await isRepo(r.wiki) ? await repoSize(r.wiki) : 0)
      sizes.set(r.dir, { bytes, at: Date.now() })
    }
  }))
}

/** A repo's size as last measured; undefined before that. */
export const knownSize = (dir: string) => sizes.get(dir)?.bytes

/** Measured again the next time sizes are asked for: it was just packed. */
export const forgetSize = (dir: string) => sizes.delete(dir)

/** Measures those not measured lately, for up to `wait` ms; whether some are still being measured after that. */
export async function measureRepos(repos: { dir: string, wiki: string }[], wait: number) {
  measuring ??= measure(repos).finally(() => measuring = undefined)
  await Promise.race([measuring, new Promise(done => setTimeout(done, wait))])
  return !!measuring
}
