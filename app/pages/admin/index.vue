<script setup lang="ts">
import type { Site } from '#shared/types/site'
import { mdiDeleteOutline, mdiRestore, mdiUpload } from '@mdi/js'
import { themeColors } from '~~/vuetify.config'
import { KOVA_BLUE, siteTheme } from '#shared/themes'

definePageMeta({ middleware: 'admin' })
useHead({ title: 'Site administration' })

const site = useSite()
const theme = useTheme()
// The tab is in the URL (?tab=repos), so it can be linked to.
const route = useRoute()
const tab = computed({
  get: () => String(route.query.tab ?? 'branding'),
  set: t => navigateTo({ query: { ...route.query, tab: t === 'branding' ? undefined : t } }, { replace: true }),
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
const mode = ref<'light' | 'dark'>(theme.current.value.dark ? 'dark' : 'light')
const ROLES = ['primary', 'secondary', 'tertiary', 'error', 'success', 'warning', 'info']
const role = (key: string) => key.replace(/^on-/, '').split('-')[0]!
const COLOR_GROUPS = [
  ...ROLES.map(r => ({ title: r[0]!.toUpperCase() + r.slice(1), keys: themeColors.filter(k => role(k) === r) })),
  { title: 'Surfaces, text and lines', keys: themeColors.filter(k => !ROLES.includes(role(k))) },
]
const colorOf = (key: string) => theme.themes.value[mode.value]!.colors[key] as string
const setColor = (key: string, hex: string) => draft.colors[mode.value][key] = hex.slice(0, 7)
const resetColor = (key: string) => delete draft.colors[mode.value][key]
const handSet = computed(() => Object.keys(draft.colors.light).length + Object.keys(draft.colors.dark).length)

const STYLE_ITEMS = [
  { title: 'Tonal spot (calm, Material default)', value: 'tonalSpot' },
  { title: 'Vibrant', value: 'vibrant' },
  { title: 'Expressive', value: 'expressive' },
  { title: 'Fidelity (close to the colour)', value: 'fidelity' },
  { title: 'Neutral', value: 'neutral' },
  { title: 'Monochrome', value: 'monochrome' },
]
const SWATCHES = [[KOVA_BLUE, '#1d5f8a', '#0f8b8d'], ['#2f6b3a', '#6750a4', '#c4572a'], ['#b3261e', '#475d74', '#7d5260']]

const saving = ref(false)
async function save() {
  saving.value = true
  try {
    site.value = { ...site.value, ...await $fetch<Site>('/api/admin/site', { method: 'PUT', body: draft }) }
    toast.success('Saved')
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
    toast.success('Logo saved')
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
        Site administration
      </h1>
      <span class="text-body-small text-medium-emphasis">Kova {{ useRuntimeConfig().public.version }}</span>
    </div>
    <v-tabs v-model="tab" density="compact" color="primary" class="hairline-b">
      <v-tab value="branding" text="Branding" />
      <v-tab value="users" text="Users" />
      <v-tab value="repos" text="Repositories" />
      <v-tab value="runners" text="Runners" />
    </v-tabs>

    <v-window v-model="tab">
      <v-window-item value="branding">
        <div class="grid gap-6 md:grid-cols-2">
          <v-card variant="outlined" class="border-outline-variant" title="Name and sign-up">
            <div class="flex flex-col gap-3 px-4 pb-4">
              <v-text-field v-model="draft.name" label="Site name" hint="In the header and the browser tab" />
              <v-switch
                :model-value="draft.registration === 'open'" label="Anyone can create an account" hide-details
                @update:model-value="open => draft.registration = open ? 'open' : 'closed'"
              />
            </div>
          </v-card>

          <v-card variant="outlined" class="border-outline-variant" title="Logo" subtitle="Also the favicon. A picture is cropped square; SVG and ICO are used as they are.">
            <div class="flex items-center gap-4 px-4 pb-4">
              <img :src="`/site/logo?v=${site.version}`" alt="Current logo" width="64" height="64" class="object-contain rounded-lg p-2 bg-surface-container">
              <v-btn :prepend-icon="mdiUpload" color="primary" variant="tonal" :loading="uploading && !logoFile" text="Upload logo" @click="logoInput?.click()" />
              <v-btn v-if="site.logo" :prepend-icon="mdiDeleteOutline" variant="text" text="Built-in logo" @click="removeLogo" />
              <input ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon" hidden @change="pickLogo">
              <lazy-image-cropper v-if="logoFile" :file="logoFile" title="The logo" logo :loading="uploading" @save="uploadLogo" @cancel="logoFile = undefined" />
            </div>
          </v-card>

          <v-card
            variant="outlined" class="border-outline-variant md:col-span-2" title="Theme"
            subtitle="Everyone's, unless they pick their own in Settings. Each has a light and a dark side; the page shows it as you pick."
          >
            <div class="px-4 pb-4">
              <theme-picker :model-value="draft.theme" :custom="{ color: draft.color || KOVA_BLUE, style: draft.style }" @update:model-value="(t: string | null) => draft.theme = t ?? 'kova'" />
            </div>
            <div v-if="draft.theme === 'custom'" class="flex flex-wrap gap-6 px-4 pb-4">
              <!-- In the browser only: its eyedropper button exists only where the browser has one, so the server's HTML
                   can't match. -->
              <client-only>
                <v-color-picker
                  :model-value="draft.color || KOVA_BLUE" mode="hex" :modes="['hex']" show-swatches :swatches="SWATCHES" elevation="0"
                  @update:model-value="(c: string) => draft.color = c.slice(0, 7)"
                />
                <template #fallback>
                  <div class="w-75 h-100" />
                </template>
              </client-only>
              <div class="flex flex-col gap-3 min-w-64 flex-1">
                <v-select v-model="draft.style" :items="STYLE_ITEMS" label="Style" class="flex-none" />
                <!-- In the mode picked below, whichever the page is in. -->
                <v-theme-provider :theme="mode" with-background class="flex flex-col gap-3 p-3 rounded-lg hairline">
                  <div class="flex flex-wrap gap-2">
                    <v-btn color="primary" variant="flat" text="Primary" />
                    <v-btn color="primary" variant="tonal" text="Tonal" />
                    <v-btn color="primary" variant="outlined" text="Outlined" />
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <v-chip color="secondary" variant="flat" text="Secondary" />
                    <v-chip color="tertiary" variant="flat" text="Tertiary" />
                    <v-chip color="success" variant="tonal" text="Merged" />
                    <v-chip color="warning" variant="tonal" text="Conflict" />
                    <v-chip color="error" variant="tonal" text="Closed" />
                  </div>
                  <div class="p-3 rounded-lg bg-surface-container text-body-medium">
                    A card on <b>surface-container</b>, <span class="text-medium-emphasis">with quieter text</span>.
                  </div>
                </v-theme-provider>
              </div>
            </div>
            <v-divider />
            <div class="flex flex-col gap-3 px-4 py-3">
              <div class="flex flex-wrap items-center gap-2">
                <div class="flex-1 min-w-48">
                  <h3 class="text-title-small">
                    Every colour
                  </h3>
                  <p class="text-body-small text-medium-emphasis">
                    One set by hand (in bold) stays whatever the colour above.
                  </p>
                </div>
                <v-btn v-if="handSet" :prepend-icon="mdiRestore" variant="text" :text="`Undo ${handSet} set by hand`" @click="draft.colors = { light: {}, dark: {} }" />
                <v-btn-toggle v-model="mode" mandatory density="compact" variant="outlined" divided color="primary">
                  <v-btn value="light" text="Light" />
                  <v-btn value="dark" text="Dark" />
                </v-btn-toggle>
              </div>
              <section v-for="g in COLOR_GROUPS" :key="g.title">
                <h4 class="text-label-medium text-medium-emphasis mb-1">
                  {{ g.title }}
                </h4>
                <div class="grid gap-1 grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]">
                  <v-menu v-for="key in g.keys" :key="key" :close-on-content-click="false">
                    <template #activator="{ props: menu }">
                      <button v-bind="menu" type="button" class="color-swatch flex items-center gap-2 p-1 rounded-lg text-left text-on-surface min-w-0">
                        <span class="w-8 h-8 rounded-md shrink-0 hairline" :style="{ background: colorOf(key) }" />
                        <span class="min-w-0">
                          <span class="block text-body-small truncate" :class="{ 'font-700': draft.colors[mode][key] }">{{ key }}</span>
                          <span class="block font-code text-label-small text-medium-emphasis">{{ colorOf(key) }}</span>
                        </span>
                      </button>
                    </template>
                    <v-card>
                      <v-color-picker :model-value="colorOf(key)" mode="hex" :modes="['hex']" elevation="0" @update:model-value="(c: string) => setColor(key, c)" />
                      <v-card-actions v-if="draft.colors[mode][key]">
                        <v-btn :prepend-icon="mdiRestore" text="Back to the scheme's" @click="resetColor(key)" />
                      </v-card-actions>
                    </v-card>
                  </v-menu>
                </div>
              </section>
            </div>
          </v-card>
        </div>
        <div class="flex justify-end mt-4">
          <v-btn color="primary" size="large" :loading="saving" text="Save branding" @click="save" />
        </div>
      </v-window-item>

      <v-window-item value="users">
        <admin-users />
      </v-window-item>
      <v-window-item value="runners">
        <admin-runners />
      </v-window-item>
      <v-window-item value="repos">
        <admin-repos />
      </v-window-item>
    </v-window>
  </div>
</template>
