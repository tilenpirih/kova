<script setup lang="ts">
import type { IssueSummary, Label, Milestone } from '#shared/types/issues'
import { mdiClose } from '@mdi/js'

// The header of a repo's list while some of it is picked: what to change on all of those at once. What every one of
// them has is ticked in the menus; picking it again takes it off them all.
const props = defineProps<{ api: string, kind: 'issues' | 'pulls', shown: IssueSummary[], labels: Label[], milestones: Milestone[] }>()
const emit = defineEmits<{ changed: [], close: [] }>()
const picked = defineModel<number[]>({ required: true })

const { data: people, execute: loadPeople, status } = useFetch<string[]>(`${props.api}/pulls/reviewers`, { immediate: false, default: () => [] })
const wantPeople = () => status.value === 'idle' && loadPeople()

const issues = computed(() => props.shown.filter(i => picked.value.includes(i.number)))
const all = computed(() => !!props.shown.length && picked.value.length === props.shown.length)
/** What each of the picked ones has. */
const shared = (of: (issue: IssueSummary) => string[]) => issues.value.length ? issues.value.map(of).reduce((a, b) => a.filter(x => b.includes(x))) : []
const labelsOn = computed(() => shared(i => i.labels.map(l => String(l.id))))
const peopleOn = computed(() => shared(i => i.assignees))
const milestoneOn = computed(() => shared(i => [i.milestone ? String(i.milestone.id) : '-']))
const names = computed(() => [...new Set([...people.value, ...peopleOn.value])])

const busy = ref(false)
async function change(body: Record<string, unknown>) {
  if (busy.value || !picked.value.length)
    return
  busy.value = true
  try {
    const { changed } = await $fetch<{ changed: number }>(`${props.api}/issues/bulk`, { method: 'POST', body: { numbers: picked.value, ...body } })
    toast.success(props.kind === 'issues' ? t('{count} issue changed | {count} issues changed', changed) : t('{count} pull request changed | {count} pull requests changed', changed))
    emit('changed')
  }
  catch (e) {
    toast.error(e)
  }
  busy.value = false
}
/** The one value a menu's pick added or took off, out of all it has now. */
function toggle(now: string[], next: string[], add: string, remove: string, value: (v: string) => unknown = v => v) {
  const [on, off] = [next.filter(v => !now.includes(v)), now.filter(v => !next.includes(v))]
  return change({ [add]: on.map(value), [remove]: off.map(value) })
}
async function setState(state: 'open' | 'closed') {
  const count = picked.value.length
  const title = props.kind === 'issues' ? t('Close {count} issue? | Close {count} issues?', count) : t('Close {count} pull request? | Close {count} pull requests?', count)
  if (state === 'open' || count === 1 || await confirmed({ title, text: t('Whoever follows them is told.'), action: t('Close') }))
    await change({ state })
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-1 pl-2 pr-1 py-1 bg-primary-container text-on-primary-container hairline-b" role="toolbar" :aria-label="t('Change what\'s picked')">
    <v-checkbox-btn
      :model-value="all" :indeterminate="!all && !!picked.length" density="compact" class="flex-none" :aria-label="t('Pick all on this page')"
      @update:model-value="picked = all ? [] : shown.map(i => i.number)"
    />
    <span class="text-label-large mr-2">{{ t('{count} selected', { count: picked.length }) }}</span>
    <v-btn v-if="issues.some(i => i.state === 'open')" variant="text" size="small" :disabled="busy" :text="t('Close')" @click="setState('closed')" />
    <v-btn v-if="issues.some(i => i.state === 'closed' && !i.pull?.mergedAt)" variant="text" size="small" :disabled="busy" :text="t('Reopen')" @click="setState('open')" />
    <template v-if="picked.length">
      <filter-menu
        v-if="labels.length" :label="t('Label')" multiple plain :options="labels.map(l => ({ value: String(l.id), title: l.name, color: l.color }))" :model-value="labelsOn"
        @update:model-value="v => toggle(labelsOn, v, 'addLabels', 'removeLabels', Number)"
      />
      <filter-menu
        v-if="milestones.length" :label="t('Milestone')" plain :none="t('No milestone')" :options="milestones.map(m => ({ value: String(m.id), title: m.title }))" :model-value="milestoneOn"
        @update:model-value="v => change({ milestone: v[0] && v[0] !== '-' ? Number(v[0]) : null })"
      />
      <filter-menu
        :label="t('Assignee')" multiple plain people :options="names.map(n => ({ value: n, title: n }))" :model-value="peopleOn" @open="wantPeople"
        @update:model-value="v => toggle(peopleOn, v, 'addAssignees', 'removeAssignees')"
      />
    </template>
    <v-btn :icon="mdiClose" variant="text" size="small" class="ml-auto" :aria-label="t('Done')" @click="emit('close')" />
  </div>
</template>
