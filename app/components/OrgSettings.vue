<script setup lang="ts">
import { mdiSwapHorizontal } from '@mdi/js'

// An organization's or subgroup's name and place: rename it, move it into another organization you own (its
// subgroups and repos come along), or delete it once it's empty. For its owners.
const props = defineProps<{ org: string, inside: string | null, empty: boolean }>()
const api = `/api/owners/${encodeURIComponent(props.org)}`
const own = props.org.split('/').at(-1)!

const { data: orgs } = await useFetch('/api/me/orgs', { default: () => [] })
// Not itself nor anything inside it. A top-level organization may stay at the top (null).
const parents = computed(() => [
  ...props.inside ? [] : [{ title: 'None: a top-level organization', value: null }],
  ...orgs.value.filter(o => o.role === 'owner' && o.name !== props.org && !o.name.startsWith(`${props.org}/`)).map(o => ({ title: o.name, value: o.name as string | null })),
])
const move = reactive({ name: own, parent: props.inside })
async function transfer() {
  try {
    const to = await $fetch<{ name: string }>(`${api}/transfer`, { method: 'POST', body: move })
    toast.success(`Now ${to.name}`)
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
    <scoped-tokens :api="api" subtitle="For a script or a CI elsewhere: a role in every repository here and in its subgroups, no one's account." />
    <v-card variant="outlined" class="border-outline-variant" title="Rename or move" subtitle="Its subgroups and repositories come along. URLs and clone URLs change with it; the old ones stop working.">
      <v-form class="flex flex-wrap gap-2 px-4 pb-4" @submit.prevent="transfer">
        <v-select v-model="move.parent" :items="parents" label="Inside" density="compact" hide-details class="min-w-48 flex-1" />
        <v-text-field v-model="move.name" label="Name" density="compact" hide-details class="min-w-48 flex-1" />
        <v-btn type="submit" :prepend-icon="mdiSwapHorizontal" :disabled="move.name === own && move.parent === inside" text="Move" />
      </v-form>
    </v-card>
    <v-card
      variant="outlined" class="border-error" :title="`Delete ${org}`"
      :subtitle="empty ? 'Its members and teams go with it.' : 'Move or delete its repositories and subgroups first.'"
    >
      <div class="flex flex-wrap gap-2 px-4 pb-4">
        <v-text-field v-model="confirmName" :label="`Type ${own} to confirm`" :disabled="!empty" hide-details density="compact" class="min-w-64" />
        <v-btn color="error" :disabled="!empty || confirmName !== own" text="Delete" @click="remove" />
      </div>
    </v-card>
  </div>
</template>
