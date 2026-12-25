// Files a browser shows by itself, by their ending: what raw files are served as, and what a file's page shows of them.
const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  pdf: 'application/pdf',
}

export const mediaType = (path: string): string | undefined => TYPES[path.split('.').pop()!.toLowerCase()]

/** What to show a file with, if a browser can. */
export function mediaKind(path: string) {
  const [kind, name] = mediaType(path)?.split('/') ?? []
  return name === 'pdf' ? 'pdf' : kind as 'image' | 'video' | 'audio' | undefined
}
