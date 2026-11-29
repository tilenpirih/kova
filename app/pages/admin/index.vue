<script setup lang="ts">
import type { Site } from '#shared/types/site'
import { mdiDeleteOutline, mdiRestore, mdiUpload } from '@mdi/js'

definePageMeta({ middleware: 'admin' })
useHead({ title: 'Site administration' })

const site = useSite()
const theme = useTheme()
const tab = ref('branding')

// Branding: edited on a copy, previewed live on the whole page, and put back if left unsaved.
const draft = reactive({ name: site.value.name, color: site.value.color, style: site.value.style, registration: site.value.registration })
watch(() => [draft.color, draft.style], () => applyBrand(theme, draft))
onBeforeUnmount(() => applyBrand(theme, site.value))

const STYLE_ITEMS = [
  { title: 'Tonal spot (calm, Material default)', value: 'tonalSpot' },
  { title: 'Vibrant', value: 'vibrant' },
  { title: 'Expressive', value: 'expressive' },
  { title: 'Fidelity (close to the colour)', value: 'fidelity' },
  { title: 'Neutral', value: 'neutral' },
  { title: 'Monochrome', value: 'monochrome' },
]
const SWATCHES = [['#3f51b5', '#1d5f8a', '#0f8b8d'], ['#2f6b3a', '#6750a4', '#c4572a'], ['#b3261e', '#475d74', '#7d5260']]

const saving = ref(false)
const message = ref<{ type: 'success' | 'error', text: string }>()
async function save() {
  saving.value = true
  try {
    site.value = await $fetch<Site>('/api/admin/site', { method: 'PUT', body: draft })
    message.value = { type: 'success', text: 'Saved' }
  }
  catch (e) {
    message.value = { type: 'error', text: errorMessage(e) }
  }
  finally {
    saving.value = false
  }
}

const logoFile = ref<File | null>(null)
async function uploadLogo() {
  if (!logoFile.value)
    return
  const form = new FormData()
  form.append('logo', logoFile.value)
  try {
    site.value = await $fetch<Site>('/api/admin/logo', { method: 'POST', body: form })
    logoFile.value = null
    message.value = { type: 'success', text: 'Logo saved' }
  }
  catch (e) {
    message.value = { type: 'error', text: errorMessage(e) }
  }
}
async function removeLogo() {
  site.value = await $fetch<Site>('/api/admin/logo', { method: 'DELETE' })
}
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-4">
    <h1 class="text-headline-small">
      Site administration
    </h1>
    <v-tabs v-model="tab" inset density="compact" color="primary" class="self-start max-w-full">
      <v-tab value="branding" text="Branding" />
      <v-tab value="users" text="Users" />
      <v-tab value="repos" text="Repositories" />
    </v-tabs>

    <v-snackbar :model-value="!!message" :color="message?.type" timeout="3000" @update:model-value="message = undefined">
      {{ message?.text }}
    </v-snackbar>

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

          <v-card variant="outlined" class="border-outline-variant" title="Logo" subtitle="Also the favicon. Square works best: PNG, SVG, WebP, JPEG or ICO, up to 512 KB.">
            <div class="flex items-center gap-4 px-4 pb-4">
              <img :src="`/site/logo?v=${site.version}`" alt="Current logo" width="64" height="64" class="object-contain rounded-lg p-2 bg-surface-container">
              <v-file-input v-model="logoFile" label="New logo" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon" hide-details density="compact" />
              <v-btn :disabled="!logoFile" :icon="mdiUpload" color="primary" variant="tonal" aria-label="Upload logo" @click="uploadLogo" />
              <v-btn v-if="site.logo" :icon="mdiDeleteOutline" variant="text" aria-label="Back to the built-in logo" @click="removeLogo" />
            </div>
          </v-card>

          <v-card variant="outlined" class="border-outline-variant md:col-span-2" title="Theme" subtitle="One colour; Material 3 builds the light and dark schemes from it. The page shows it as you pick.">
            <div class="flex flex-wrap gap-6 px-4 pb-4">
              <v-color-picker
                :model-value="draft.color || '#3f51b5'" mode="hex" :modes="['hex']" show-swatches :swatches="SWATCHES" elevation="0"
                @update:model-value="(c: string) => draft.color = c.slice(0, 7)"
              />
              <div class="flex flex-col gap-3 min-w-64 flex-1">
                <v-select v-model="draft.style" :items="STYLE_ITEMS" label="Style" class="flex-none" />
                <v-btn :prepend-icon="mdiRestore" variant="text" class="self-start" text="Built-in colours" @click="draft.color = ''" />
                <div class="flex flex-wrap gap-2">
                  <v-chip color="primary" variant="flat" text="Primary" />
                  <v-chip color="secondary" variant="flat" text="Secondary" />
                  <v-chip color="tertiary" variant="flat" text="Tertiary" />
                  <v-chip color="primary" variant="tonal" text="Tonal" />
                  <v-chip color="success" variant="tonal" text="Merged" />
                  <v-chip color="error" variant="tonal" text="Closed" />
                </div>
              </div>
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
      <v-window-item value="repos">
        <admin-repos />
      </v-window-item>
    </v-window>
  </div>
</template>
