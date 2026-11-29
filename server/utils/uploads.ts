import type { H3Event } from 'h3'
import { join } from 'node:path'

// Pictures pasted or dropped into issue and comment text. Pictures only, no SVG: nothing that could run as a page here.
export const UPLOAD_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

/** DATA_DIR/uploads/repos/<id>: by id, so the files stay with the repo whatever it's called. */
export const uploadsDir = (event: H3Event, repoId: number) => join(useRuntimeConfig(event).dataDir, 'uploads', 'repos', String(repoId))

/** A release's file, by the asset's id: its name can be anything. */
export const assetPath = (event: H3Event, repoId: number, assetId: number) => join(uploadsDir(event, repoId), 'releases', String(assetId))
