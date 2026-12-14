<script setup lang="ts">
import { mdiSwapHorizontal } from '@mdi/js'

// An organization's or subgroup's name and place: rename it, move it into another organization you own (its
// subgroups and repos come along), or delete it once it's empty. For its owners.
const props = defineProps<{ org: string, inside: string | null, empty: boolean }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const api = `/api/owners/${encodeURIComponent(props.org)}`
const own = props.org.split('/').at(-1)!

const { data: orgs } = await useFetch('/api/me/orgs', { default: () => [] })
// Not itself nor anything inside it. A top-level organization may stay at the top (null).
const parents = computed(() => [
  ...props.inside ? [] : [{ title: t('None: a top-level organization'), value: null }],
  ...orgs.value.filter(o => o.role === 'owner' && o.name !== props.org && !o.name.startsWith(`${props.org}/`)).map(o => ({ title: o.name, value: o.name as string | null })),
])
const move = reactive({ name: own, parent: props.inside })
async function transfer() {
  try {
    const to = await $fetch<{ name: string }>(`${api}/transfer`, { method: 'POST', body: move })
    toast.success(t('Now {name}', { name: to.name }))
    await navigateTo({ path: `/${to.name}`, query: { tab: 'settings' } })
    // Names of the organizations it holds changed too: the lists fetched before have the old ones.
    await refreshNuxtData()
  }
  catch (e) {
    toast.error(e)
  }
}

const confirmName = ref('')
async function remove() {
  try {
    await $fetch(api, { method: 'DELETE' })
    await navigateTo(`/${props.inside ?? ''}`)
  }
  catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <scoped-tokens :api="api" :subtitle="t('For a script or a CI elsewhere: a role in every repository here and in its subgroups, no one\'s account.')" />
    <v-card variant="outlined" class="border-outline-variant" :title="t('Rename or move')" :subtitle="t('Its subgroups and repositories come along. URLs and clone URLs change with it; the old ones stop working.')">
      <v-form class="flex flex-wrap gap-2 px-4 pb-4" @submit.prevent="transfer">
        <v-select v-model="move.parent" :items="parents" :label="t('Inside')" density="compact" hide-details class="min-w-48 flex-1" />
        <v-text-field v-model="move.name" :label="tg('Name')" density="compact" hide-details class="min-w-48 flex-1" />
        <v-btn type="submit" :prepend-icon="mdiSwapHorizontal" :disabled="move.name === own && move.parent === inside" :text="tg('Move')" />
      </v-form>
    </v-card>
    <v-card
      variant="outlined" class="border-error" :title="t('Delete {org}', { org })"
      :subtitle="empty ? t('Its members and teams go with it.') : t('Move or delete its repositories and subgroups first.')"
    >
      <div class="flex flex-wrap gap-2 px-4 pb-4">
        <v-text-field v-model="confirmName" :label="t('Type {own} to confirm', { own })" :disabled="!empty" hide-details density="compact" class="min-w-64" />
        <v-btn color="error" :disabled="!empty || confirmName !== own" :text="tg('Delete')" @click="remove" />
      </div>
    </v-card>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Delete {org}": "Delete {org}",
    "For a script or a CI elsewhere: a role in every repository here and in its subgroups, no one's account.": "For a script or a CI elsewhere: a role in every repository here and in its subgroups, no one's account.",
    "Inside": "Inside",
    "Its members and teams go with it.": "Its members and teams go with it.",
    "Its subgroups and repositories come along. URLs and clone URLs change with it; the old ones stop working.": "Its subgroups and repositories come along. URLs and clone URLs change with it; the old ones stop working.",
    "Move or delete its repositories and subgroups first.": "Move or delete its repositories and subgroups first.",
    "None: a top-level organization": "None: a top-level organization",
    "Now {name}": "Now {name}",
    "Rename or move": "Rename or move",
    "Type {own} to confirm": "Type {own} to confirm"
  },
  "sl": {
    "Delete {org}": "Izbriši {org}",
    "For a script or a CI elsewhere: a role in every repository here and in its subgroups, no one's account.": "Za skripto ali CI drugje: vloga v vseh repozitorijih tukaj in v podskupinah, brez osebnega računa.",
    "Inside": "Znotraj",
    "Its members and teams go with it.": "Njeni člani in ekipe gredo z njo.",
    "Its subgroups and repositories come along. URLs and clone URLs change with it; the old ones stop working.": "Njene podskupine in repozitoriji gredo z njo. URL-ji in URL-ji za kloniranje se spremenijo; stari prenehajo delovati.",
    "Move or delete its repositories and subgroups first.": "Najprej premaknite ali izbrišite njene repozitorije in podskupine.",
    "None: a top-level organization": "Nič: organizacija na najvišji ravni",
    "Now {name}": "Zdaj {name}",
    "Rename or move": "Preimenuj ali premakni",
    "Type {own} to confirm": "Za potrditev vnesite {own}"
  }
}
</i18n>
