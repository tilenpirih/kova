<script setup lang="ts">
import type { IssueDetail } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiCheckCircleOutline, mdiClose, mdiPlus, mdiSourceMerge, mdiSourcePull } from '@mdi/js'

// What an issue waits for, and what waits for it, in its sidebar once there is something; most wait for nothing. The "⋯"
// menu opens the dialog that adds one (v-model).
const props = defineProps<{ issue: IssueDetail, owner: string, name: string }>()
const emit = defineEmits<{ changed: [] }>()
const adding = defineModel<boolean>({ default: false })
const api = computed(() => `/api/repos/${props.owner}/${props.name}/issues`)
const here = computed(() => `${props.owner}/${props.name}`)
type Linked = IssueDetail['blockedBy'][number]
const label = (i: Pick<Linked, 'repo' | 'number'>) => `${i.repo === here.value ? '' : i.repo}#${i.number}`
const look = (i: Linked) => i.state === 'merged' ? { icon: mdiSourceMerge, color: 'tertiary' } : i.state === 'closed' ? { icon: mdiCheckCircleOutline, color: 'tertiary' } : { icon: i.isPull ? mdiSourcePull : mdiAlertCircleOutline, color: 'success' }
const link = (i: Linked) => `/${i.repo}/${i.isPull ? 'pull' : 'issues'}/${i.number}`

const search = ref('')
const { data: found } = useFetch<{ number: number, title: string, closed: number }[]>(() => `${api.value}/suggest`, { query: { q: refDebounced(search, 200) }, server: false, enabled: () => adding.value, default: () => [] })
// By its title or number here, those still open; owner/name#12 or an address for one elsewhere.
const items = computed(() => {
  const listed = found.value.filter(i => !i.closed && i.number !== props.issue.number && !props.issue.blockedBy.some(b => b.repo === here.value && b.number === i.number)).map(i => ({ title: i.title, value: `#${i.number}` }))
  return /\/.*(?:#|\/)\d+$/.test(search.value) ? [{ title: search.value, value: search.value }, ...listed] : listed
})
const picked = ref<string | null>(null)
async function add(issue: string | null) {
  if (!issue)
    return
  try {
    await $fetch(`${api.value}/${props.issue.number}/blockers`, { method: 'POST', body: { issue } })
    adding.value = false
    emit('changed')
  }
  catch (e) {
    toast.error(e)
  }
  picked.value = null
  search.value = ''
}
async function remove(i: Linked) {
  await $fetch(`${api.value}/${props.issue.number}/blockers/${i.id}`, { method: 'DELETE' }).catch(toast.error)
  emit('changed')
}
const groups = computed(() => [
  { key: 'by', title: t('Blocked by'), issues: props.issue.blockedBy },
  { key: 'blocks', title: t('Blocks'), issues: props.issue.blocks },
].filter(g => g.issues.length))
</script>

<template>
  <div v-for="g in groups" :key="g.key" class="flex flex-col gap-1">
    <div class="flex items-center gap-1 text-label-large text-medium-emphasis">
      <span class="flex-1">{{ g.title }}</span>
      <v-btn v-if="g.key === 'by' && issue.canWrite" :icon="mdiPlus" size="x-small" variant="text" :aria-label="t('Add an issue it waits for')" :title="t('Add an issue it waits for')" @click="adding = true" />
    </div>
    <div v-for="i in g.issues" :key="i.id" class="flex items-start gap-2 text-body-medium">
      <v-icon :icon="look(i).icon" :color="look(i).color" size="18" class="mt-0.5" />
      <nuxt-link :to="link(i)" class="flex-1 min-w-0 break-words text-on-surface no-underline hover:text-primary" :class="{ 'line-through text-medium-emphasis': i.state !== 'open' }">
        {{ i.title }} <span class="text-medium-emphasis">{{ label(i) }}</span>
      </nuxt-link>
      <v-btn v-if="g.key === 'by' && issue.canWrite" :icon="mdiClose" size="x-small" variant="text" :aria-label="t('It doesn\'t wait for {issue}', { issue: label(i) })" @click="remove(i)" />
    </div>
  </div>
  <v-dialog v-model="adding" max-width="520">
    <v-card :title="t('Blocked by')" :subtitle="t('An issue it waits for, here or in another repository. Lists and boards mark it until that one is closed.')">
      <v-card-text>
        <v-autocomplete
          v-model="picked" v-model:search="search" :items="items" no-filter autofocus hide-details :label="t('Title, number or owner/name#12')" menu-icon=""
          @update:model-value="add"
        >
          <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :subtitle="item.value" />
          </template>
        </v-autocomplete>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('Cancel')" @click="adding = false" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
