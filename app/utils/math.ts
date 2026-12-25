/**
 * Math in rendered markdown ($x^2$, $$ … $$, ```math), as GitHub shows it: TeX that KaTeX turns into MathML, which
 * browsers draw themselves, so there are no fonts or styles to load. KaTeX comes only to a page that has some. What it
 * can't read stays as its TeX, saying why when it's pointed at.
 */
export async function drawMath(root: HTMLElement) {
  // Nothing of it in the server's build.
  if (import.meta.server)
    return
  const found = [...root.querySelectorAll<HTMLElement>('code.language-math:not([data-math])')]
  if (!found.length)
    return
  found.forEach(code => code.dataset.math = '')
  const { default: katex } = await import('katex')
  for (const code of found) {
    const block = code.parentElement?.tagName === 'PRE'
    try {
      const html = katex.renderToString(code.textContent ?? '', { displayMode: block || code.classList.contains('math-display'), output: 'mathml', maxExpand: 200, maxSize: 20 })
      const math = new DOMParser().parseFromString(html, 'text/html').querySelector('math')
      if (math)
        (block ? code.parentElement! : code).replaceWith(math)
    }
    catch (error) {
      code.title = (error as Error).message
    }
  }
}
