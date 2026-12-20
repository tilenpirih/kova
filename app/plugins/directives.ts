import type { Directive } from 'vue'

// The two directives Vuetify gave the app. v-intersect="(seen) => …": called as the element comes into view or leaves
// it (and once at the start), through an IntersectionObserver.
const watching = new WeakMap<HTMLElement, { observer: IntersectionObserver, handler: (seen: boolean) => void }>()
const intersect: Directive<HTMLElement, (seen: boolean) => void> = {
  mounted(el, { value }) {
    const observer = new IntersectionObserver(entries => watching.get(el)?.handler(entries.some(e => e.isIntersecting)))
    watching.set(el, { observer, handler: value })
    observer.observe(el)
  },
  updated(el, { value }) {
    const entry = watching.get(el)
    if (entry)
      entry.handler = value
  },
  beforeUnmount(el) {
    watching.get(el)?.observer.disconnect()
    watching.delete(el)
  },
  getSSRProps: () => ({}),
}

// v-tooltip="text": Vuetify's tooltip, above its element, on mouse hover or keyboard focus (not touch). One popover
// for the page, anchored to the element through CSS anchor positioning; it names it with aria-describedby.
let tip: HTMLElement | undefined
let owner: HTMLElement | undefined
const text = new WeakMap<HTMLElement, string>()

function show(el: HTMLElement) {
  if (!tip) {
    tip = document.createElement('div')
    tip.id = 'tooltip'
    tip.className = 'tooltip'
    tip.role = 'tooltip'
    tip.popover = 'manual'
    document.body.append(tip)
  }
  hide()
  owner = el
  tip.textContent = text.get(el) ?? ''
  el.style.setProperty('anchor-name', '--tooltip')
  el.setAttribute('aria-describedby', 'tooltip')
  tip.showPopover()
}

function hide(el?: HTMLElement) {
  if (!owner || (el && el !== owner))
    return
  owner.style.removeProperty('anchor-name')
  owner.removeAttribute('aria-describedby')
  owner = undefined
  tip?.hidePopover()
}

const tooltip: Directive<HTMLElement, string> = {
  mounted(el, { value }) {
    text.set(el, value)
    el.addEventListener('pointerenter', e => e.pointerType === 'mouse' && show(el))
    el.addEventListener('focusin', () => el.matches(':focus-visible') && show(el))
    for (const type of ['pointerleave', 'focusout', 'click'])
      el.addEventListener(type, () => hide(el))
  },
  updated(el, { value }) {
    text.set(el, value)
    if (owner === el && tip)
      tip.textContent = value
  },
  beforeUnmount: el => hide(el),
  getSSRProps: () => ({}),
}

export default defineNuxtPlugin({
  name: 'directives',
  setup(nuxtApp) {
    nuxtApp.vueApp.directive('tooltip', tooltip)
    nuxtApp.vueApp.directive('intersect', intersect)
  },
})
