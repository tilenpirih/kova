<script setup lang="ts">
import type { Site } from '#shared/types/site'
import { mdiCheck } from '@mdi/js'
import { siteTheme, THEME_NAMES, THEMES } from '#shared/themes'

// The themes as swatches, each one's light half beside its dark half in its own surface and accent. `inherit` puts
// "the site's" first (null); `custom` adds the site's own colour ('custom'), for the admin.
const props = defineProps<{ inherit?: Pick<Site, 'theme' | 'color' | 'style'>, custom?: Pick<Site, 'color' | 'style'> }>()

const { t } = useI18n({ useScope: 'local' })

const model = defineModel<string | null>({ required: true })

const look = (name: string, site: Pick<Site, 'color' | 'style'>) => ({ light: themeColors(name, site, false), dark: themeColors(name, site, true) })
const items = computed(() => [
  ...(props.inherit ? [{ value: null, title: t('The site\'s ({theme})', { theme: THEMES[siteTheme(props.inherit) as keyof typeof THEMES]?.title ?? t('its own') }), ...look(siteTheme(props.inherit), props.inherit) }] : []),
  ...THEME_NAMES.map(name => ({ value: name as string | null, title: THEMES[name].title, ...look(name, { color: '', style: '' }) })),
  ...(props.custom ? [{ value: 'custom', title: t('Your own colour'), ...look('custom', props.custom) }] : []),
])
</script>

<template>
  <div class="grid gap-2 grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]" role="radiogroup">
    <button
      v-for="i in items" :key="String(i.value)" type="button" role="radio" :aria-checked="model === i.value"
      class="swatch flex flex-col gap-1 p-1 rounded-xl text-left text-on-surface" :class="{ picked: model === i.value }" @click="model = i.value"
    >
      <span class="flex h-14 rounded-lg overflow-hidden hairline">
        <span v-for="half in [i.light, i.dark]" :key="half?.surface" class="flex-1 flex flex-col justify-between p-2" :style="{ background: half?.surface ?? '#888' }">
          <span class="h-1.5 w-3/4 rounded-full opacity-60" :style="{ background: half?.['on-surface'] }" />
          <span class="flex gap-1">
            <span class="h-3 w-6 rounded-full" :style="{ background: half?.primary }" />
            <span class="h-3 w-3 rounded-full" :style="{ background: half?.tertiary }" />
          </span>
        </span>
      </span>
      <span class="flex items-center gap-1 px-1 text-body-small truncate">
        <v-icon v-if="model === i.value" :icon="mdiCheck" size="14" color="primary" />{{ i.title }}
      </span>
    </button>
  </div>
</template>

<style scoped>
.swatch {
  background: none;
  border: 2px solid transparent;
  cursor: pointer;
}
.swatch:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}
.swatch.picked {
  border-color: rgb(var(--v-theme-primary));
}
</style>

<i18n lang="json">
{
  "en": {
    "The site's ({theme})": "The site's ({theme})",
    "Your own colour": "Your own colour",
    "its own": "its own"
  },
  "sl": {
    "The site's ({theme})": "Tema strani ({theme})",
    "Your own colour": "Vaša lastna barva",
    "its own": "lastna"
  }
}
</i18n>
