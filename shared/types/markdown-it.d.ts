// The plugins have no types of their own, and DefinitelyTyped's are for a markdown-it before 15 (which has its own).
declare module 'markdown-it-emoji' {
  import type MarkdownIt from 'markdown-it'

  export const full: (md: MarkdownIt, options: { shortcuts?: Record<string, string | string[]> }) => void
}

declare module 'markdown-it-emoji/lib/data/full.mjs' {
  /** Every emoji by its names on GitHub. */
  const emoji: Record<string, string>
  export default emoji
}

declare module 'markdown-it-footnote' {
  import type MarkdownIt from 'markdown-it'

  const footnotes: (md: MarkdownIt) => void
  export default footnotes
}
