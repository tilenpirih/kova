import { join } from 'node:path'

// Pictures and videos pasted or dropped into issue and comment text. No SVG: nothing that could run as a page here.
export const UPLOAD_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
}

/** The most one may be, in MB: it's held in memory while it comes in. */
export const uploadMax = (type: string) => type.startsWith('video/') ? 25 : 10
export const uploadTooBig = (type: string) => type.startsWith('video/') ? t('A video can be {max} MB at most', { max: uploadMax(type) }) : t('A picture can be {max} MB at most', { max: uploadMax(type) })

/** DATA_DIR/uploads/repos/<id>: by id, so the files stay with the repo whatever it's called. */
export const uploadsDir = (repoId: number) => join(useRuntimeConfig().dataDir, 'uploads', 'repos', String(repoId))

/** A release's file, by the asset's id: its name can be anything. */
export const assetPath = (repoId: number, assetId: number) => join(uploadsDir(repoId), 'releases', String(assetId))

// ponytail: one fixed cap for a release's file; a setting if someone ships bigger builds.
export const MAX_ASSET_BYTES = 2 * 1024 ** 3
// A release file's name, nothing that walks out of a folder or breaks a header (control characters are the point here).
// eslint-disable-next-line no-control-regex
export const ASSET_NAME = /^(?!\.{1,2}$)[^/\\\0-\x1F"]{1,200}$/

/** A picture's or video's address in text written here: /owner/repo/uploads/<its name>. */
export const PICTURE = /(?<![\w/.-])\/([\w./-]+\/uploads\/([\w-]{16}\.\w+))/g
