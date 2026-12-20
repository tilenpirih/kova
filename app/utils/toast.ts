export type ToastKind = 'success' | 'info' | 'warning' | 'error'

interface Toast { id: number, text: string, kind: ToastKind, timeout: number }

/** Shown by <app-toasts> in app.vue, newest last; it takes each off when its timer runs out or it is dismissed. */
export const toasts = ref<Toast[]>([])

let lastId = 0

function show(kind: ToastKind) {
  return (message: unknown, options: { timeout?: number } = {}) => {
    // Module state: on the server it would pile up across requests.
    if (!import.meta.client)
      return
    const text = typeof message === 'string' ? message : errorMessage(message)
    // Four at most: a fifth pushes the oldest out.
    toasts.value = [...toasts.value.slice(-3), { id: ++lastId, text, kind, timeout: kind === 'error' ? 8000 : 4000, ...options }]
  }
}

export function dismissToast(id: number) {
  toasts.value = toasts.value.filter(item => item.id !== id)
}

/**
 * Stacked notifications (collapsed, open on hover, paused while hovered):
 *   toast.success('Saved')
 *   $fetch(…).catch(toast.error)   // an error shows its API message (errorMessage)
 */
export const toast = { success: show('success'), info: show('info'), warning: show('warning'), error: show('error') }
