/** One keyboard shortcut: its keys pressed after one another ("g i"), what it does, and where it's listed. */
export interface Shortcut { keys: string, title: string, run: () => unknown }

// Typing goes to the page's fields first: anything that takes text, inside the editors' shadow roots too.
const takesText = (el: EventTarget | undefined) => el instanceof HTMLElement && (el.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

/**
 * Listens for these keys anywhere on the page, while `on`: not while something is typed, nor with a dialog or menu
 * open. Letters by what they type, not where they are, so it works on any layout.
 */
export function useShortcuts(shortcuts: () => Shortcut[], on: () => boolean) {
  let first = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  useEventListener('keydown', (e: KeyboardEvent) => {
    if (!on() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || takesText(e.composedPath()[0]) || document.querySelector('.v-overlay--active:not(.v-snackbar, .v-tooltip)'))
      return
    const all = shortcuts()
    const typed = first ? `${first} ${e.key}` : e.key
    clearTimeout(timer)
    first = ''
    // After a "g" that led nowhere, the key counts on its own.
    const hit = all.find(s => s.keys === typed) ?? all.find(s => s.keys === e.key)
    if (hit) {
      e.preventDefault()
      hit.run()
    }
    else if (all.some(s => s.keys.startsWith(`${e.key} `))) {
      first = e.key
      timer = setTimeout(() => first = '', 1500)
    }
  })
}
