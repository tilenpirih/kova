/** Where a dragged item would land: a list (its `data-list`) and the index among the list's other items. */
export interface DragTarget {
  list: string
  index: number
}

/**
 * Drag to sort, with pointer events (mouse, pen, touch), the way Sortable.js and vue-draggable do it but driven by
 * the model: while an item moves, `dragging` says where it would land, and the page renders the item there (as a
 * placeholder gap) so TransitionGroup slides the others aside. A lifted copy of the item follows the pointer and, on
 * drop, glides into the gap. Mouse drags start after a few pixels; touch after a long press, so a swipe still
 * scrolls. Near a scrolling container's edge the container scrolls. Escape puts the item back.
 *
 * The DOM says the rest: items carry `data-drag="<group>"` and `data-key`, lists `data-drop="<group>"` and
 * `data-list`; a list that renders only some of its items (BoardCards) says in `data-offset` how many of the others
 * come before the first. Call `start(event, key)` on pointerdown on the item, or on its handle.
 */
export function useDragSort(options: {
  group: string
  axis: 'x' | 'y'
  /** Not called when the item lands where it started. */
  onDrop: (key: string, to: DragTarget) => void
}) {
  const dragging = shallowRef<DragTarget & { key: string }>()
  const { group, axis } = options

  function start(down: PointerEvent, key: string | number) {
    // One at a time: a drag (or a drop still gliding into place) owns `dragging` until it ends.
    if (dragging.value || down.button !== 0 || (down.target as Element).closest('button, input, textarea, [role=menu]'))
      return
    const item = (down.currentTarget as Element).closest<HTMLElement>(`[data-drag="${group}"]`)
    const home = item?.closest<HTMLElement>(`[data-drop="${group}"]`)
    if (!item || !home)
      return
    const from: DragTarget = { list: home.dataset.list!, index: offset(home) + [...home.querySelectorAll(`[data-drag="${group}"]`)].indexOf(item) }
    const touch = down.pointerType === 'touch'
    let x = down.clientX
    let y = down.clientY
    let ghost: HTMLElement | undefined
    let grab = { x: 0, y: 0 }
    let frame = 0
    const timer = touch ? setTimeout(lift, 220) : undefined

    function lift() {
      // Another finger lifted something first.
      if (dragging.value)
        return stop()
      const rect = item!.getBoundingClientRect()
      grab = { x: x - rect.left, y: y - rect.top }
      ghost = item!.cloneNode(true) as HTMLElement
      ghost.classList.add('drag-ghost')
      for (const el of [ghost, ...ghost.querySelectorAll<HTMLElement>('[data-drag], [data-drop]')]) {
        delete el.dataset.drag
        delete el.dataset.drop
      }
      Object.assign(ghost.style, { width: `${rect.width}px`, height: `${rect.height}px`, translate: `${rect.left}px ${rect.top}px` })
      // Inside the app, where the theme's colours are defined.
      ;(item!.closest('.v-application') ?? document.body).append(ghost)
      requestAnimationFrame(() => ghost?.classList.add('lifted'))
      dragging.value = { key: String(key), ...from }
      document.documentElement.classList.add('drag-sorting')
      navigator.vibrate?.(10)
      // The click that ends a drag would follow the card's link.
      addEventListener('click', swallow, { capture: true })
      frame = requestAnimationFrame(tick)
    }

    function tick() {
      frame = requestAnimationFrame(tick)
      if (!ghost)
        return
      ghost.style.translate = `${x - grab.x}px ${y - grab.y}px`
      autoScroll(x, y)
      const target = targetAt(x, y)
      const now = dragging.value!
      if (target && (target.list !== now.list || target.index !== now.index))
        dragging.value = { key: now.key, ...target }
    }

    /** The list under the pointer (else the nearest), and the place in it: after the items whose middle is passed. */
    function targetAt(px: number, py: number): DragTarget | undefined {
      const lists = [...document.querySelectorAll<HTMLElement>(`[data-drop="${group}"]`)]
      const list = lists
        .map(el => ({ el, d: distance(el.getBoundingClientRect(), px, py) }))
        .sort((a, b) => a.d - b.d)[0]
        ?.el
      if (!list)
        return
      const point = axis === 'y' ? py : px
      // Layout positions, not where the sliding animation has them now; else the gap would chase the cards.
      const index = offset(list) + items(list, String(key)).filter(el => {
        const r = layoutRect(el)
        return axis === 'y' ? r.top + r.height / 2 < point : r.left + r.width / 2 < point
      }).length
      return { list: list.dataset.list!, index }
    }

    function move(e: PointerEvent) {
      if (e.pointerId !== down.pointerId)
        return
      if (!ghost && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > (touch ? 8 : 4)) {
        // A touch that moves before the long press is a scroll.
        if (touch)
          return stop()
        lift()
      }
      x = e.clientX
      y = e.clientY
    }

    async function end(e: Event) {
      if (e instanceof PointerEvent && e.pointerId !== down.pointerId)
        return
      const cancel = e.type === 'pointercancel' || (e instanceof KeyboardEvent && e.key === 'Escape')
      if (e instanceof KeyboardEvent && !cancel)
        return
      const target = dragging.value
      stop()
      if (!ghost || !target)
        return
      // A quick flick may end before a frame has looked where it is.
      const last = cancel ? from : (e instanceof PointerEvent && targetAt(e.clientX, e.clientY)) || target
      dragging.value = { key: target.key, ...last }
      // Glide into the gap, which is in its place once Vue has rendered.
      await nextTick()
      const at = dragging.value!
      const gap = document.querySelector<HTMLElement>(`[data-drop="${group}"][data-list="${CSS.escape(at.list)}"] [data-drag="${group}"][data-key="${CSS.escape(at.key)}"]`)
      const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200
      if (gap && ms) {
        const r = layoutRect(gap)
        ghost.classList.add('dropping')
        ghost.classList.remove('lifted')
        ghost.style.translate = `${r.left}px ${r.top}px`
        await new Promise(resolve => setTimeout(resolve, ms))
      }
      const landed = dragging.value!
      dragging.value = undefined
      if (!cancel && (landed.list !== from.list || landed.index !== from.index))
        options.onDrop(landed.key, { list: landed.list, index: landed.index })
      await nextTick()
      ghost.remove()
      document.documentElement.classList.remove('drag-sorting')
      setTimeout(() => removeEventListener('click', swallow, { capture: true }))
    }

    // Touch: once lifted, the finger drags instead of scrolling the page.
    function holdScroll(e: TouchEvent) {
      if (ghost)
        e.preventDefault()
    }
    // Phones open a link menu on a long press.
    const noMenu = (e: Event) => e.preventDefault()

    function stop() {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
      removeEventListener('keydown', end)
      removeEventListener('touchmove', holdScroll)
      removeEventListener('contextmenu', noMenu)
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    addEventListener('keydown', end)
    addEventListener('touchmove', holdScroll, { passive: false })
    addEventListener('contextmenu', noMenu)
  }

  return { dragging, start }
}

function swallow(e: Event) {
  e.preventDefault()
  e.stopPropagation()
}

/** How many of a windowed list's items come before the ones rendered. */
function offset(list: HTMLElement) {
  return Number(list.dataset.offset) || 0
}

/** A list's items, but not the one being dragged. */
function items(list: HTMLElement, key: string) {
  return [...list.querySelectorAll<HTMLElement>(`[data-drag="${list.dataset.drop}"]`)].filter(el => el.dataset.key !== key)
}

/** Where the element is laid out, in viewport pixels, ignoring the transform a move animation gives it. */
function layoutRect(el: HTMLElement) {
  const parent = el.offsetParent as HTMLElement | null
  const p = parent?.getBoundingClientRect() ?? { left: 0, top: 0 }
  return {
    left: p.left + (parent ? parent.clientLeft - parent.scrollLeft : 0) + el.offsetLeft,
    top: p.top + (parent ? parent.clientTop - parent.scrollTop : 0) + el.offsetTop,
    width: el.offsetWidth,
    height: el.offsetHeight,
  }
}

function distance(r: DOMRect, x: number, y: number) {
  return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))
}

/** Scrolls every scrolling ancestor of the point whose edge the point is near, faster the closer it gets. */
function autoScroll(x: number, y: number) {
  const ZONE = 56
  const speed = (p: number, lo: number, hi: number) => {
    const zone = Math.min(ZONE, (hi - lo) / 4)
    return p < lo + zone ? -Math.ceil(((lo + zone - p) / zone) ** 2 * 18) : p > hi - zone ? Math.ceil(((p - hi + zone) / zone) ** 2 * 18) : 0
  }
  for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
    const root = el === document.documentElement
    const r = root ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : el.getBoundingClientRect()
    const style = getComputedStyle(el)
    if (el.scrollWidth > el.clientWidth && (root || /auto|scroll/.test(style.overflowX)))
      el.scrollLeft += speed(x, r.left, r.right)
    if (el.scrollHeight > el.clientHeight && (root || /auto|scroll/.test(style.overflowY)))
      el.scrollTop += speed(y, r.top, r.bottom)
  }
}
