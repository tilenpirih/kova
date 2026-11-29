import { mdiAlertOutline, mdiCheckCircleOutline, mdiCloseCircleOutline, mdiInformationOutline } from '@mdi/js'

interface Toast { text: string, color: string, class: string, timerColor: string, prependIcon: string, timeout?: number }

/** Waiting to be shown by the <v-snackbar-queue> in app.vue, which takes them off as it shows them. */
export const toasts = ref<Toast[]>([])

const ICONS = { success: mdiCheckCircleOutline, info: mdiInformationOutline, warning: mdiAlertOutline, error: mdiCloseCircleOutline }

function show(color: keyof typeof ICONS) {
  return (message: unknown, options: { timeout?: number } = {}) => {
    // Module state: on the server it would pile up across requests.
    if (import.meta.client) {
      toasts.value.push({
        text: typeof message === 'string' ? message : errorMessage(message),
        // Material 3's container colours, the border and icon in the strong one (layers.css .toast), as TIM's toasts.
        color: `${color}-container`,
        class: `toast toast--${color}`,
        timerColor: color,
        prependIcon: ICONS[color],
        timeout: color === 'error' ? 8000 : 4000,
        ...options,
      })
    }
  }
}

/**
 * Stacked notifications (Vuetify's snackbar queue: collapsed, open on hover, paused while hovered):
 *   toast.success('Saved')
 *   $fetch(…).catch(toast.error)   // an error shows its API message (errorMessage)
 */
export const toast = { success: show('success'), info: show('info'), warning: show('warning'), error: show('error') }
