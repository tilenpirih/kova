import type { H3Event } from 'h3'
import { join } from 'node:path'

// Pictures pasted or dropped into issue and comment text. Pictures only, no SVG: nothing that could run as a page here.
export const UPLOAD_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

/** DATA_DIR/uploads/repos/<id>: by id, so the files stay with the repo whatever it's called. */
export const uploadsDir = (event: H3Event | undefined, repoId: number) => join(useRuntimeConfig(event).dataDir, 'uploads', 'repos', String(repoId))

/** A release's file, by the asset's id: its name can be anything. */
export const assetPath = (event: H3Event | undefined, repoId: number, assetId: number) => join(uploadsDir(event, repoId), 'releases', String(assetId))

// ponytail: one fixed cap for a release's file; a setting if someone ships bigger builds.
export const MAX_ASSET_BYTES = 2 * 1024 ** 3
// A release file's name, nothing that walks out of a folder or breaks a header (control characters are the point here).
// eslint-disable-next-line no-control-regex
export const ASSET_NAME = /^(?!\.{1,2}$)[^/\\\0-\x1F"]{1,200}$/
