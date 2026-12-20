import type { InjectionKey } from 'vue'

// What the UI components (components/app) share: a colour prop as CSS custom properties, and the defaults a group
// hands its items (Vuetify did this through its defaults provider; here each group provides only what it needs).

/** A theme colour (`primary`, `error-container`) as --c and --on-c, which the components' CSS paints with. */
export function colorVars(color?: string | null) {
  if (!color)
    return undefined
  // --c-overlay: how strongly hover and focus show on this colour (plugins/theme.ts), for the variants filled with it.
  return { '--c': `var(--v-theme-${color})`, '--on-c': `var(--v-theme-on-${color}, var(--v-theme-on-surface))`, '--c-overlay': `var(--v-theme-${color}-overlay-multiplier, 1)` }
}

/** A size prop as CSS: a number (or a string of digits) in pixels, anything else as given. */
export function unit(value?: string | number) {
  return typeof value === 'number' || /^\d+$/.test(String(value)) ? `${value}px` : value
}

export type Density = 'default' | 'comfortable' | 'compact'

/** <app-btn-group>'s buttons: its look; in <app-btn-toggle>, selection through vuetify0's ButtonGroup around them. */
export interface BtnGroupDefaults {
  variant: () => string | undefined
  color: () => string | undefined
  density: () => Density
  toggle: boolean
}
export const BTN_GROUP: InjectionKey<BtnGroupDefaults> = Symbol('btn-group')

/**
 * Vuetify's ripple, on pointerdown: a wave from the pointer (the centre for an icon button) that fades once the pointer
 * lets go, and not before it has grown for 250 ms. Its element needs `position: relative` (layers.css .ripple).
 * ponytail: pointer only; Vuetify also ripples from the centre on Enter and Space.
 */
export function ripple(e: PointerEvent, centered = false) {
  if (e.button !== 0)
    return
  const el = e.currentTarget as HTMLElement
  const box = el.getBoundingClientRect()
  const radius = Math.hypot(el.clientWidth, el.clientHeight) / 2
  const [x, y] = centered ? [el.clientWidth / 2, el.clientHeight / 2] : [e.clientX - box.left, e.clientY - box.top]
  const container = document.createElement('span')
  container.className = 'ripple'
  const wave = document.createElement('span')
  wave.className = 'ripple__wave'
  Object.assign(wave.style, { width: `${radius * 2}px`, height: `${radius * 2}px`, translate: `${x - radius}px ${y - radius}px`, scale: '0.3' })
  container.append(wave)
  el.append(container)
  requestAnimationFrame(() => requestAnimationFrame(() => {
    wave.classList.add('ripple__wave--in')
    Object.assign(wave.style, { translate: `${el.clientWidth / 2 - radius}px ${el.clientHeight / 2 - radius}px`, scale: '1' })
  }))
  const start = performance.now()
  const release = new AbortController()
  const fade = () => {
    release.abort()
    setTimeout(() => {
      wave.classList.add('ripple__wave--out')
      setTimeout(() => container.remove(), 300)
    }, Math.max(250 - (performance.now() - start), 0))
  }
  for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'dragstart'])
    el.addEventListener(type, fade, { signal: release.signal })
}

/** What <app-list> hands its items. */
export interface ListContext {
  density: () => Density
  lines: () => 'one' | 'two' | 'three'
  nav: () => boolean
  slim: () => boolean
  color: () => string | undefined
  /** With v-model:selected: whether an item's value is picked, and picking it. */
  selected?: (value: unknown) => boolean
  select?: (value: unknown) => void
}
export const LIST: InjectionKey<ListContext> = Symbol('list')

/** What <app-chip-group> hands its chips: whether a value is picked, and toggling it. */
export interface ChipGroupContext {
  selected: (value: unknown) => boolean
  toggle: (value: unknown) => void
  selectedClass: () => string | undefined
}
export const CHIP_GROUP: InjectionKey<ChipGroupContext> = Symbol('chip-group')

/** What <app-radio-group> hands its radios. */
export interface RadioGroupContext {
  name: string
  density: () => Density
  selected: (value: unknown) => boolean
  select: (value: unknown) => void
}
export const RADIO_GROUP: InjectionKey<RadioGroupContext> = Symbol('radio-group')

/** What <app-tabs> hands its tabs: the picked tab's colour. */
export const TABS_COLOR: InjectionKey<() => string | undefined> = Symbol('tabs-color')
