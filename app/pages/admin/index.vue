<script setup lang="ts">
import type { Site } from '#shared/types/site'
import { mdiDeleteOutline, mdiRestore, mdiUpload } from '@mdi/js'
import { themeColors } from '~~/theme'
import { KOVA_BLUE, siteTheme } from '#shared/themes'

definePageMeta({ middleware: 'admin' })
useHead({ title: t('Site administration') })

const site = useSite()
const theme = useNuxtApp().$theme
// The tab is in the URL (?tab=repos), so it can be linked to.
const route = useRoute()
const tab = computed({
  get: () => String(route.query.tab ?? 'branding'),
  // Another tab starts without this one's filters and page.
  set: t => navigateTo({ query: { tab: t === 'branding' ? undefined : t } }, { replace: true }),
})

// Branding: edited on a copy, previewed live on the whole page, and put back if left unsaved.
const user = useUser()
const draft = reactive({
  name: site.value.name,
  theme: siteTheme(site.value) as string,
  color: site.value.color,
  style: site.value.style,
  colors: structuredClone(toRaw(site.value.colors)),
  registration: site.value.registration,
})
watch(draft, () => applyBrand(theme, draft), { deep: true })
// Your own colour starts from Kova's.
watch(() => draft.theme, t => t === 'custom' && !draft.color && (draft.color = KOVA_BLUE))
onBeforeUnmount(() => applyBrand(theme, site.value, user.value?.theme))

// Every colour, by hand: the scheme's until set, then the admin's whatever the seed. Grouped by role (on-primary is
// primary's); the rest are surfaces, text and lines.
const mode = ref<'light' | 'dark'>(theme.isDark.value ? 'dark' : 'light')
const ROLES = ['primary', 'secondary', 'tertiary', 'error', 'success', 'warning', 'info']
const role = (key: string) => key.replace(/^on-/, '').split('-')[0]!
const COLOR_GROUPS = [
  ...ROLES.map(r => ({ title: r[0]!.toUpperCase() + r.slice(1), keys: themeColors.filter(k => role(k) === r) })),
  { title: t('Surfaces, text and lines'), keys: themeColors.filter(k => !ROLES.includes(role(k))) },
]
const colorOf = (key: string) => theme.colors.value[mode.value]![key]!
const setColor = (key: string, hex: string) => draft.colors[mode.value][key] = hex.slice(0, 7)
const resetColor = (key: string) => delete draft.colors[mode.value][key]
const handSet = computed(() => Object.keys(draft.colors.light).length + Object.keys(draft.colors.dark).length)

const STYLE_ITEMS = [
  { title: t('Tonal spot (calm, Material default)'), value: 'tonalSpot' },
  { title: t('Vibrant'), value: 'vibrant' },
  { title: t('Expressive'), value: 'expressive' },
  { title: t('Fidelity (close to the colour)'), value: 'fidelity' },
  { title: t('Neutral'), value: 'neutral' },
  { title: t('Monochrome'), value: 'monochrome' },
]
const SWATCHES = [[KOVA_BLUE, '#1d5f8a', '#0f8b8d'], ['#2f6b3a', '#6750a4', '#c4572a'], ['#b3261e', '#475d74', '#7d5260']]

const saving = ref(false)
async function save() {
  saving.value = true
  try {
    site.value = { ...site.value, ...await $fetch<Site>('/api/admin/site', { method: 'PUT', body: draft }) }
    toast.success(t('Saved'))
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    saving.value = false
  }
}

// A picture is cropped square first (<image-cropper>); SVG and ICO go as they are, a crop would turn them into pixels.
const logoInput = ref<HTMLInputElement>()
const logoFile = ref<File>()
const uploading = ref(false)
function pickLogo(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file && /svg|icon/.test(file.type))
    uploadLogo(file)
  else
    logoFile.value = file
}
async function uploadLogo(picture: Blob) {
  uploading.value = true
  const form = new FormData()
  form.append('logo', picture, 'logo')
  try {
    site.value = { ...site.value, ...await $fetch<Site>('/api/admin/logo', { method: 'POST', body: form }) }
    logoFile.value = undefined
    toast.success(t('Logo saved'))
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    uploading.value = false
  }
}
async function removeLogo() {
  site.value = { ...site.value, ...await $fetch<Site>('/api/admin/logo', { method: 'DELETE' }) }
}
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-4">
    <div class="flex items-baseline justify-between gap-2">
      <h1 class="text-headline-small">
        {{ t('Site administration') }}
      </h1>
      <span class="text-body-small text-medium-emphasis">Kova {{ useRuntimeConfig().public.version }}</span>
    </div>
    <app-tabs v-model="tab" density="compact" color="primary" class="hairline-b">
      <app-tab value="branding" :text="t('Branding')" />
      <app-tab value="users" :text="t('Users')" />
      <app-tab value="repos" :text="t('Repositories')" />
      <app-tab value="runners" :text="t('Runners')" />
      <app-tab value="audit" :text="t('Audit log')" />
    </app-tabs>

    <div v-if="tab === 'branding'">
      <div class="grid gap-6 md:grid-cols-2">
        <app-card variant="outlined" class="border-outline-variant" :title="t('Name and sign-up')">
          <div class="flex flex-col gap-3 px-4 pb-4">
            <app-text-field v-model="draft.name" :label="t('Site name')" :hint="t('In the header and the browser tab')" />
            <app-switch
              :model-value="draft.registration === 'open'" :label="t('Anyone can create an account')" hide-details
              @update:model-value="open => draft.registration = open ? 'open' : 'closed'"
            />
          </div>
        </app-card>

        <app-card variant="outlined" class="border-outline-variant" :title="t('Logo')" :subtitle="t('Also the favicon. A picture is cropped square; SVG and ICO are used as they are.')">
          <div class="flex items-center gap-4 px-4 pb-4">
            <img :src="`/site/logo?v=${site.version}`" :alt="t('Current logo')" width="64" height="64" class="object-contain rounded-lg p-2 bg-surface-container">
            <app-btn :prepend-icon="mdiUpload" color="primary" variant="tonal" :loading="uploading && !logoFile" :text="t('Upload logo')" @click="logoInput?.click()" />
            <app-btn v-if="site.logo" :prepend-icon="mdiDeleteOutline" variant="text" :text="t('Built-in logo')" @click="removeLogo" />
            <input ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon" hidden @change="pickLogo">
            <lazy-image-cropper v-if="logoFile" :file="logoFile" :title="t('The logo')" logo :loading="uploading" @save="uploadLogo" @cancel="logoFile = undefined" />
          </div>
        </app-card>

        <app-card
          variant="outlined" class="border-outline-variant md:col-span-2" :title="t('Theme')"
          :subtitle="t('Everyone\'s, unless they pick their own in Settings. Each has a light and a dark side; the page shows it as you pick.')"
        >
          <div class="px-4 pb-4">
            <theme-picker :model-value="draft.theme" :custom="{ color: draft.color || KOVA_BLUE, style: draft.style }" @update:model-value="(t: string | null) => draft.theme = t ?? 'kova'" />
          </div>
          <div v-if="draft.theme === 'custom'" class="flex flex-wrap gap-6 px-4 pb-4">
            <!-- In the browser only: its eyedropper button exists only where the browser has one, so the server's HTML
                   can't match. -->
            <client-only>
              <app-color-picker
                :model-value="draft.color || KOVA_BLUE" :swatches="SWATCHES"
                @update:model-value="(c: string) => draft.color = c.slice(0, 7)"
              />
              <template #fallback>
                <div class="w-75 h-100" />
              </template>
            </client-only>
            <div class="flex flex-col gap-3 min-w-64 flex-1">
              <app-select v-model="draft.style" :items="STYLE_ITEMS" :label="t('Style')" class="flex-none" />
              <!-- In the mode picked below, whichever the page is in. -->
              <div :data-theme="mode" class="bg-background text-on-background flex flex-col gap-3 p-3 rounded-lg hairline">
                <div class="flex flex-wrap gap-2">
                  <app-btn color="primary" variant="flat" :text="t('Primary')" />
                  <app-btn color="primary" variant="tonal" :text="t('Tonal')" />
                  <app-btn color="primary" variant="outlined" :text="t('Outlined')" />
                </div>
                <div class="flex flex-wrap gap-2">
                  <app-chip color="secondary" variant="flat" :text="t('Secondary')" />
                  <app-chip color="tertiary" variant="flat" :text="t('Tertiary')" />
                  <app-chip color="success" variant="tonal" :text="t('Merged')" />
                  <app-chip color="warning" variant="tonal" :text="t('Conflict')" />
                  <app-chip color="error" variant="tonal" :text="t('Closed')" />
                </div>

                <i18n-t keypath="A card on {surface}, {quiet}." tag="div" class="p-3 rounded-lg bg-surface-container text-body-medium">
                  <template #surface>
                    <b>surface-container</b>
                  </template>
                  <template #quiet>
                    <span class="text-medium-emphasis">{{ t('with quieter text') }}</span>
                  </template>
                </i18n-t>
              </div>
            </div>
          </div>
          <hr class="divider">
          <div class="flex flex-col gap-3 px-4 py-3">
            <div class="flex flex-wrap items-center gap-2">
              <div class="flex-1 min-w-48">
                <h2 class="text-title-small">
                  {{ t('Every colour') }}
                </h2>
                <p class="text-body-small text-medium-emphasis">
                  {{ t('One set by hand (in bold) stays whatever the colour above.') }}
                </p>
              </div>
              <app-btn v-if="handSet" :prepend-icon="mdiRestore" variant="text" :text="t('Undo {handSet} set by hand', { handSet })" @click="draft.colors = { light: {}, dark: {} }" />
              <app-btn-toggle v-model="mode" mandatory density="compact" variant="outlined" divided color="primary">
                <app-btn value="light" :text="t('Light')" />
                <app-btn value="dark" :text="t('Dark')" />
              </app-btn-toggle>
            </div>
            <section v-for="g in COLOR_GROUPS" :key="g.title">
              <h3 class="text-label-medium text-medium-emphasis mb-1">
                {{ g.title }}
              </h3>
              <div class="grid gap-1 grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]">
                <app-menu v-for="key in g.keys" :key="key" :close-on-content-click="false">
                  <template #activator="{ props: menu }">
                    <button v-bind="menu" type="button" class="color-swatch flex items-center gap-2 p-1 rounded-lg text-left text-on-surface min-w-0">
                      <span class="w-8 h-8 rounded-md shrink-0 hairline" :style="{ background: colorOf(key) }" />
                      <span class="min-w-0">
                        <span class="block text-body-small truncate" :class="{ 'font-700': draft.colors[mode][key] }">{{ key }}</span>
                        <span class="block font-code text-label-small text-medium-emphasis">{{ colorOf(key) }}</span>
                      </span>
                    </button>
                  </template>
                  <app-card>
                    <app-color-picker :model-value="colorOf(key)" @update:model-value="(c: string) => setColor(key, c)" />
                    <div v-if="draft.colors[mode][key]" class="card-actions">
                      <app-btn slim variant="text" :prepend-icon="mdiRestore" :text="t('Back to the scheme\'s')" @click="resetColor(key)" />
                    </div>
                  </app-card>
                </app-menu>
              </div>
            </section>
          </div>
        </app-card>
      </div>
      <div class="flex justify-end mt-4">
        <app-btn color="primary" size="large" :loading="saving" :text="t('Save branding')" @click="save" />
      </div>
    </div>

    <div v-if="tab === 'users'">
      <admin-users />
    </div>
    <div v-if="tab === 'runners'">
      <admin-runners />
    </div>
    <div v-if="tab === 'repos'">
      <admin-repos />
    </div>
    <div v-if="tab === 'audit'">
      <audit-log url="/api/admin/audit" filters />
    </div>
  </div>
</template>
