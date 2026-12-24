// From TIM. System: the theme follows the device, now and when it switches. A choice of light or dark is rendered by
// the server already (useColorScheme). Only once the page has hydrated: touching the theme earlier breaks hydration.
export default defineNuxtPlugin(nuxtApp => {
  onNuxtReady(() => nuxtApp.runWithContext(() => {
    const { choice, apply } = useColorScheme()
    apply()
    // What the server sent for the device's scheme (site.ts) has done its work.
    nextTick(() => document.getElementById('device-scheme')?.remove())
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => choice.value === 'system' && nuxtApp.runWithContext(apply))
  }))
})
