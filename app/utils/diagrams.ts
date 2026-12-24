import type { ThemeInstance } from 'vuetify'

const themes = new WeakMap<Element, ThemeInstance>()
let observer: IntersectionObserver | undefined
// One after another: Mermaid's settings (the colours) are its module's.
let queue = Promise.resolve()

/**
 * Mermaid's diagrams (```mermaid) in rendered markdown, as GitHub and GitLab draw them. Mermaid is a megabyte of script,
 * so it's loaded only for a page that has one, once it's near. Each becomes two pictures, in the light and the dark
 * theme's colours: nothing in a picture runs, loads anything or restyles the page, and a click opens it large
 * (PictureViewer). One that doesn't parse stays as its code, with what's wrong with it.
 */
export function drawDiagrams(root: HTMLElement, theme: ThemeInstance) {
  // Nothing of it in the server's build.
  if (import.meta.server)
    return
  for (const code of root.querySelectorAll<HTMLElement>('pre > code.language-mermaid:not([data-diagram])')) {
    code.dataset.diagram = ''
    themes.set(code.parentElement!, theme)
    near().observe(code.parentElement!)
  }
}

function near() {
  return observer ??= new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting)
        continue
      observer!.unobserve(target)
      queue = queue.then(() => draw(target as HTMLElement, themes.get(target)!))
    }
  }, { rootMargin: '600px' })
}

let count = 0
// Past this it's more likely a mistake than a diagram, and laying it out would hold the page up.
const LONGEST = 20_000

async function draw(pre: HTMLElement, theme: ThemeInstance) {
  const source = pre.textContent ?? ''
  if (!pre.isConnected || !source.trim() || source.length > LONGEST)
    return
  try {
    const { default: mermaid } = await import('mermaid')
    const width = pre.clientWidth
    const figure = document.createElement('figure')
    for (const name of ['light', 'dark'] as const) {
      const palette = theme.themes.value[name]!.colors as Record<string, string>
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        suppressErrorRendering: true,
        // HTML inside an SVG doesn't show in an <img>.
        htmlLabels: false,
        // Its 200 px or less breaks a path or a branch's name in two.
        flowchart: { htmlLabels: false, wrappingWidth: 240 },
        // As wide as its place (a phone scrolls nothing): otherwise it fills the window's width and its text shrinks.
        gantt: { useWidth: Math.max(480, width) },
        theme: 'base',
        fontFamily: 'system-ui, sans-serif',
        themeVariables: colours(palette, name === 'dark'),
      })
      const { svg } = await mermaid.render(`diagram-${++count}`, source)
      figure.append(picture(svg, palette.surface!, name))
    }
    pre.replaceWith(figure)
  }
  catch (error) {
    const why = document.createElement('p')
    why.className = 'diagram-error'
    why.textContent = t('This diagram can\'t be drawn: {reason}', { reason: (error as Error).message.split('\n').slice(0, 4).join('\n') })
    pre.after(why)
  }
}

/** An <img> of the drawing at its own size, on the page's own ground so it's as readable opened alone. */
function picture(svg: string, ground: string, name: 'light' | 'dark') {
  const drawing = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg')!
  const [, , width = 0, height = 0] = (drawing.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  const img = document.createElement('img')
  if (width && height) {
    for (const [side, px] of [['width', width], ['height', height]] as const) {
      drawing.setAttribute(side, String(Math.ceil(px)))
      img.setAttribute(side, String(Math.ceil(px)))
    }
  }
  drawing.style.maxWidth = ''
  drawing.style.background = ground
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(drawing))}`
  img.alt = drawing.querySelector('title')?.textContent || t('Diagram')
  img.className = `diagram-${name}`
  return img
}

/** Mermaid's "base" theme from the site's own colours. */
function colours(c: Record<string, string>, dark: boolean) {
  // A pie's slices, a mind map's branches, git's lanes: told apart, each with the text colour that reads on it.
  const series = ['primary', 'warning', 'success', 'tertiary', 'error', 'info', 'secondary', 'outline']
  const each = (name: string, of: (key: string) => string | undefined, from = 0) =>
    Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${name}${i + from}`, of(series[i % series.length]!)]))
  const text = (key: string) => c[`on-${key}`] ?? c.surface
  return {
    darkMode: dark,
    background: c.surface,
    primaryColor: c['primary-container'],
    primaryTextColor: c['on-primary-container'],
    primaryBorderColor: c.primary,
    secondaryColor: c['secondary-container'],
    secondaryTextColor: c['on-secondary-container'],
    tertiaryColor: c['surface-container'],
    tertiaryTextColor: c['on-surface'],
    tertiaryBorderColor: c['outline-variant'],
    lineColor: c.outline,
    textColor: c['on-surface'],
    titleColor: c['on-surface'],
    noteBkgColor: c['surface-container-high'],
    noteTextColor: c['on-surface'],
    noteBorderColor: c.outline,
    edgeLabelBackground: c.surface,
    ...each('pie', key => c[key], 1),
    pieSectionTextColor: c['on-primary'],
    pieTitleTextColor: c['on-surface'],
    pieLegendTextColor: c['on-surface'],
    pieStrokeColor: c.surface,
    pieOuterStrokeWidth: '0px',
    pieOpacity: '1',
    ...each('cScale', key => c[key]),
    ...each('cScaleLabel', text),
    ...each('git', key => c[key]),
    ...each('gitBranchLabel', text),
    commitLabelColor: c['on-surface'],
    commitLabelBackground: c['surface-container'],
    taskBkgColor: c['primary-container'],
    taskBorderColor: c.primary,
    taskTextColor: c['on-primary-container'],
    taskTextDarkColor: c['on-surface'],
    taskTextOutsideColor: c['on-surface'],
    activeTaskBkgColor: c['tertiary-container'],
    activeTaskBorderColor: c.tertiary,
    doneTaskBkgColor: c['surface-container-highest'],
    doneTaskBorderColor: c.outline,
    critBkgColor: c['error-container'],
    critBorderColor: c.error,
    sectionBkgColor: c['surface-container'],
    altSectionBkgColor: c.surface,
    sectionBkgColor2: c['surface-container'],
    gridColor: c['outline-variant'],
    todayLineColor: c.error,
  }
}
