const THEMES = { light: 'pierre-light', dark: 'pierre-dark' }

/**
 * Highlights the fenced code blocks (```ts …) in rendered markdown, in the browser, with the Shiki that @pierre/diffs
 * already loads for file views: imported only when a page has code blocks. Both themes' colours go in CSS variables,
 * so light/dark switches without redoing it (layers.css).
 */
export async function highlightCode(root: HTMLElement) {
  // Gone from the server's build, and with it @pierre/diffs and every Shiki grammar (14 MB) from its node_modules.
  if (import.meta.server)
    return
  const blocks = [...root.querySelectorAll<HTMLElement>('pre > code[class*="language-"]:not([data-highlighted], .language-mermaid, .language-math)')]
  if (!blocks.length)
    return
  const { getSharedHighlighter } = await import('@pierre/diffs')
  for (const code of blocks) {
    code.dataset.highlighted = ''
    const lang = /language-([\w+#.-]+)/.exec(code.className)?.[1]?.toLowerCase()
    if (!lang)
      continue
    try {
      const highlighter = await getSharedHighlighter({ themes: Object.values(THEMES), langs: [lang as never] })
      const html = highlighter.codeToHtml(code.textContent ?? '', { lang, themes: THEMES, defaultColor: false })
      // Shiki escapes the code: only its own spans come back.
      const parsed = new DOMParser().parseFromString(html, 'text/html').querySelector('code')
      if (parsed) {
        code.innerHTML = parsed.innerHTML
        code.parentElement!.classList.add('highlighted')
      }
    }
    catch {
      // A language Shiki doesn't know stays plain.
    }
  }
}

/**
 * A whole file highlighted, one HTML string per line (Shiki's own escaped spans), for views that lay out lines
 * themselves (blame). The file at once, not line by line, so a comment or string over several lines stays one.
 * undefined: a language Shiki doesn't know, or a file too long to do on the main thread.
 */
export async function highlightLines(lines: string[], fileName: string) {
  // ponytail: past 5,000 lines it stays plain; @pierre/diffs/worker could take bigger ones off the main thread.
  if (import.meta.server || lines.length > 5000)
    return
  const { getFiletypeFromFileName, getSharedHighlighter } = await import('@pierre/diffs')
  const lang = getFiletypeFromFileName(fileName)
  if (!lang || lang === 'text')
    return
  try {
    const highlighter = await getSharedHighlighter({ themes: Object.values(THEMES), langs: [lang] })
    const html = highlighter.codeToHtml(lines.join('\n'), { lang, themes: THEMES, defaultColor: false })
    const spans = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('code > .line')]
    return spans.length === lines.length ? spans.map(s => s.innerHTML) : undefined
  }
  catch {
    // Its grammar didn't load: plain text.
  }
}
