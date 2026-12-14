<script setup lang="ts">
import type { Site } from '#shared/types/site'
import { mdiDeleteOutline, mdiRestore, mdiUpload } from '@mdi/js'
import { themeColors } from '~~/vuetify.config'
import { KOVA_BLUE, siteTheme } from '#shared/themes'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

definePageMeta({ middleware: 'admin' })
useHead({ title: t('Site administration') })

const site = useSite()
const theme = useTheme()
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
const mode = ref<'light' | 'dark'>(theme.current.value.dark ? 'dark' : 'light')
const ROLES = ['primary', 'secondary', 'tertiary', 'error', 'success', 'warning', 'info']
const role = (key: string) => key.replace(/^on-/, '').split('-')[0]!
const COLOR_GROUPS = [
  ...ROLES.map(r => ({ title: r[0]!.toUpperCase() + r.slice(1), keys: themeColors.filter(k => role(k) === r) })),
  { title: t('Surfaces, text and lines'), keys: themeColors.filter(k => !ROLES.includes(role(k))) },
]
const colorOf = (key: string) => theme.themes.value[mode.value]!.colors[key] as string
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
    toast.success(tg('Saved'))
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
    <v-tabs v-model="tab" density="compact" color="primary" class="hairline-b">
      <v-tab value="branding" :text="t('Branding')" />
      <v-tab value="users" :text="t('Users')" />
      <v-tab value="repos" :text="tg('Repositories')" />
      <v-tab value="runners" :text="t('Runners')" />
      <v-tab value="audit" :text="t('Audit log')" />
    </v-tabs>

    <v-window v-model="tab">
      <v-window-item value="branding">
        <div class="grid gap-6 md:grid-cols-2">
          <v-card variant="outlined" class="border-outline-variant" :title="t('Name and sign-up')">
            <div class="flex flex-col gap-3 px-4 pb-4">
              <v-text-field v-model="draft.name" :label="t('Site name')" :hint="t('In the header and the browser tab')" />
              <v-switch
                :model-value="draft.registration === 'open'" :label="t('Anyone can create an account')" hide-details
                @update:model-value="open => draft.registration = open ? 'open' : 'closed'"
              />
            </div>
          </v-card>

          <v-card variant="outlined" class="border-outline-variant" :title="t('Logo')" :subtitle="t('Also the favicon. A picture is cropped square; SVG and ICO are used as they are.')">
            <div class="flex items-center gap-4 px-4 pb-4">
              <img :src="`/site/logo?v=${site.version}`" :alt="t('Current logo')" width="64" height="64" class="object-contain rounded-lg p-2 bg-surface-container">
              <v-btn :prepend-icon="mdiUpload" color="primary" variant="tonal" :loading="uploading && !logoFile" :text="t('Upload logo')" @click="logoInput?.click()" />
              <v-btn v-if="site.logo" :prepend-icon="mdiDeleteOutline" variant="text" :text="t('Built-in logo')" @click="removeLogo" />
              <input ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon" hidden @change="pickLogo">
              <lazy-image-cropper v-if="logoFile" :file="logoFile" :title="t('The logo')" logo :loading="uploading" @save="uploadLogo" @cancel="logoFile = undefined" />
            </div>
          </v-card>

          <v-card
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
                <v-color-picker
                  :model-value="draft.color || KOVA_BLUE" mode="hex" :modes="['hex']" show-swatches :swatches="SWATCHES" elevation="0"
                  @update:model-value="(c: string) => draft.color = c.slice(0, 7)"
                />
                <template #fallback>
                  <div class="w-75 h-100" />
                </template>
              </client-only>
              <div class="flex flex-col gap-3 min-w-64 flex-1">
                <v-select v-model="draft.style" :items="STYLE_ITEMS" :label="t('Style')" class="flex-none" />
                <!-- In the mode picked below, whichever the page is in. -->
                <v-theme-provider :theme="mode" with-background class="flex flex-col gap-3 p-3 rounded-lg hairline">
                  <div class="flex flex-wrap gap-2">
                    <v-btn color="primary" variant="flat" :text="t('Primary')" />
                    <v-btn color="primary" variant="tonal" :text="t('Tonal')" />
                    <v-btn color="primary" variant="outlined" :text="t('Outlined')" />
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <v-chip color="secondary" variant="flat" :text="t('Secondary')" />
                    <v-chip color="tertiary" variant="flat" :text="t('Tertiary')" />
                    <v-chip color="success" variant="tonal" :text="tg('Merged')" />
                    <v-chip color="warning" variant="tonal" :text="t('Conflict')" />
                    <v-chip color="error" variant="tonal" :text="tg('Closed')" />
                  </div>

                  <i18n-t scope="global" keypath="A card on {surface}, {quiet}." tag="div" class="p-3 rounded-lg bg-surface-container text-body-medium">
                    <template #surface>
                      <b>surface-container</b>
                    </template>
                    <template #quiet>
                      <span class="text-medium-emphasis">{{ t('with quieter text') }}</span>
                    </template>
                  </i18n-t>
                </v-theme-provider>
              </div>
            </div>
            <v-divider />
            <div class="flex flex-col gap-3 px-4 py-3">
              <div class="flex flex-wrap items-center gap-2">
                <div class="flex-1 min-w-48">
                  <h3 class="text-title-small">
                    {{ t('Every colour') }}
                  </h3>
                  <p class="text-body-small text-medium-emphasis">
                    {{ t('One set by hand (in bold) stays whatever the colour above.') }}
                  </p>
                </div>
                <v-btn v-if="handSet" :prepend-icon="mdiRestore" variant="text" :text="t('Undo {handSet} set by hand', { handSet })" @click="draft.colors = { light: {}, dark: {} }" />
                <v-btn-toggle v-model="mode" mandatory density="compact" variant="outlined" divided color="primary">
                  <v-btn value="light" :text="t('Light')" />
                  <v-btn value="dark" :text="t('Dark')" />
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
                        <v-btn :prepend-icon="mdiRestore" :text="t('Back to the scheme\'s')" @click="resetColor(key)" />
                      </v-card-actions>
                    </v-card>
                  </v-menu>
                </div>
              </section>
            </div>
          </v-card>
        </div>
        <div class="flex justify-end mt-4">
          <v-btn color="primary" size="large" :loading="saving" :text="t('Save branding')" @click="save" />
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
      <v-window-item value="audit">
        <audit-log v-if="tab === 'audit'" url="/api/admin/audit" filters />
      </v-window-item>
    </v-window>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Also the favicon. A picture is cropped square; SVG and ICO are used as they are.": "Also the favicon. A picture is cropped square; SVG and ICO are used as they are.",
    "Anyone can create an account": "Anyone can create an account",
    "Audit log": "Audit log",
    "Back to the scheme's": "Back to the scheme's",
    "Branding": "Branding",
    "Built-in logo": "Built-in logo",
    "Conflict": "Conflict",
    "Current logo": "Current logo",
    "Dark": "Dark",
    "Every colour": "Every colour",
    "Everyone's, unless they pick their own in Settings. Each has a light and a dark side; the page shows it as you pick.": "Everyone's, unless they pick their own in Settings. Each has a light and a dark side; the page shows it as you pick.",
    "Expressive": "Expressive",
    "Fidelity (close to the colour)": "Fidelity (close to the colour)",
    "In the header and the browser tab": "In the header and the browser tab",
    "Light": "Light",
    "Logo": "Logo",
    "Logo saved": "Logo saved",
    "Monochrome": "Monochrome",
    "Name and sign-up": "Name and sign-up",
    "Neutral": "Neutral",
    "One set by hand (in bold) stays whatever the colour above.": "One set by hand (in bold) stays whatever the colour above.",
    "Outlined": "Outlined",
    "Primary": "Primary",
    "Runners": "Runners",
    "Save branding": "Save branding",
    "Secondary": "Secondary",
    "Site administration": "Site administration",
    "Site name": "Site name",
    "Style": "Style",
    "Surfaces, text and lines": "Surfaces, text and lines",
    "Tertiary": "Tertiary",
    "The logo": "The logo",
    "Theme": "Theme",
    "Tonal": "Tonal",
    "Tonal spot (calm, Material default)": "Tonal spot (calm, Material default)",
    "Undo {handSet} set by hand": "Undo {handSet} set by hand",
    "Upload logo": "Upload logo",
    "Users": "Users",
    "Vibrant": "Vibrant",
    "with quieter text": "with quieter text"
  },
  "sl": {
    "Also the favicon. A picture is cropped square; SVG and ICO are used as they are.": "Tudi ikona strani. Slika se obreže v kvadrat; SVG in ICO se uporabita takšna, kot sta.",
    "Anyone can create an account": "Račun lahko ustvari vsak",
    "Audit log": "Revizijski dnevnik",
    "Back to the scheme's": "Povrni na barvo sheme",
    "Branding": "Celostna podoba",
    "Built-in logo": "Vgrajeni logotip",
    "Conflict": "Konflikt",
    "Current logo": "Trenutni logotip",
    "Dark": "Temna",
    "Every colour": "Vse barve",
    "Everyone's, unless they pick their own in Settings. Each has a light and a dark side; the page shows it as you pick.": "Za vse, razen če si v Nastavitvah izberejo svojo. Vsaka ima svetlo in temno različico; stran jo prikaže, ko jo izberete.",
    "Expressive": "Izrazna",
    "Fidelity (close to the colour)": "Zvestoba (blizu barvi)",
    "In the header and the browser tab": "V glavi in zavihku brskalnika",
    "Light": "Svetla",
    "Logo": "Logotip",
    "Logo saved": "Logotip shranjen",
    "Monochrome": "Enobarvna",
    "Name and sign-up": "Ime in registracija",
    "Neutral": "Nevtralna",
    "One set by hand (in bold) stays whatever the colour above.": "Ročno nastavljena (krepko) ostane ne glede na barvo zgoraj.",
    "Outlined": "Obrobljena",
    "Primary": "Primarna",
    "Runners": "Izvajalci",
    "Save branding": "Shrani celostno podobo",
    "Secondary": "Sekundarna",
    "Site administration": "Skrbništvo strani",
    "Site name": "Ime strani",
    "Style": "Slog",
    "Surfaces, text and lines": "Površine, besedilo in črte",
    "Tertiary": "Terciarna",
    "The logo": "Logotip",
    "Theme": "Tema",
    "Tonal": "Tonska",
    "Tonal spot (calm, Material default)": "Tonska točka (umirjena, privzeta za Material)",
    "Undo {handSet} set by hand": "Razveljavi ročno nastavljene: {handSet}",
    "Upload logo": "Naloži logotip",
    "Users": "Uporabniki",
    "Vibrant": "Živahna",
    "with quieter text": "z manj izrazitim besedilom"
  }
}
</i18n>
