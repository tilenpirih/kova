declare global {
  interface Window {
    /** nuxt.config's script in the head: the form someone sent before the page's scripts were there. */
    early?: { form?: HTMLFormElement, stop: () => void }
  }
}

type Field = HTMLInputElement | HTMLTextAreaElement
function isField(el: EventTarget | null): el is Field {
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'file', 'hidden'].includes(el.type))
}

/**
 * On a slow connection a page is there seconds before its scripts are, and what someone types meanwhile (or a password
 * manager fills in) was gone: hydrating sets every field back to what the server rendered. Kept here and typed again
 * once the page has hydrated; a form sent with Enter before that is sent then.
 */
export default defineNuxtPlugin(() => {
  const typed = new Map<Field, string>()
  const keep = (field: EventTarget | null) => isField(field) && typed.set(field, field.value)
  for (const field of document.querySelectorAll<Field>('input, textarea')) {
    if (field.value !== field.defaultValue)
      keep(field)
  }
  const onInput = (event: Event) => keep(event.target)
  document.addEventListener('input', onInput, true)
  // Not at app:suspense:resolve: a draft kept in the tab (useTextDraft) comes back just after it, and stays.
  onNuxtReady(async () => {
    document.removeEventListener('input', onInput, true)
    window.early?.stop()
    for (const [field, value] of typed) {
      if (field.value !== value && field.value !== field.defaultValue)
        continue
      field.value = value
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    await nextTick()
    if (window.early?.form?.isConnected)
      window.early.form.requestSubmit()
  })
})
