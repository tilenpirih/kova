<script setup lang="ts">
import type { PullDetail } from '#shared/types/issues'
import { mdiAlertCircle, mdiCheckCircle, mdiClockOutline, mdiClose, mdiCogOutline, mdiRefresh } from '@mdi/js'

// A pull request's reviewers beside it: what each said, or that they were asked. Its author and people with write
// access ask, ask again after changes, or take it back. A review of someone who's away counts no more once it's dismissed.
const props = defineProps<{ pull: PullDetail, author: string | null, owner: string, name: string, number: number, canEdit: boolean }>()
const emit = defineEmits<{ changed: [] }>()

const api = computed(() => `/api/repos/${encodeURIComponent(props.owner)}/${props.name}/pulls`)
const editable = computed(() => props.canEdit && !['merged', 'closed'].includes(props.pull.state))
// Who can be asked, looked up when the menu opens.
const { data: people, execute, status } = useFetch<string[]>(() => `${api.value}/reviewers`, { immediate: false, watch: false, default: () => [] })
const options = computed(() => people.value.filter(p => p !== props.author).map(p => ({ value: p, title: p })))

const LOOK = {
  waiting: { icon: mdiClockOutline, color: 'warning', text: t('Asked for a review') },
  approved: { icon: mdiCheckCircle, color: 'success', text: t('Approved') },
  changes_requested: { icon: mdiAlertCircle, color: 'error', text: t('Asked for changes') },
}
const asked = computed(() => props.pull.reviewers.filter(r => r.state === 'waiting').map(r => r.name))
const user = useUser()
const busy = ref(false)
const ask = (reviewers: string[]) => send(() => $fetch(`${api.value}/${props.number}`, { method: 'PATCH', body: { reviewers } }))
async function dismiss(name: string) {
  if (await confirmed({ title: t('Dismiss the review of {name}?', { name }), text: t('It stays in the conversation but doesn\'t count any more. They can review again.'), action: t('Dismiss') }))
    await send(() => $fetch(`${api.value}/${props.number}/dismiss`, { method: 'POST', body: { name } }))
}
async function send(request: () => Promise<unknown>) {
  if (busy.value)
    return
  busy.value = true
  try {
    await request()
    emit('changed')
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-1">
    <div class="flex items-center min-h-7">
      <span class="text-label-large text-medium-emphasis flex-1">{{ t('Reviewers') }}</span>
      <filter-menu v-if="editable" :label="t('Ask for a review')" people multiple :options="options" :model-value="asked" @open="status === 'idle' && execute()" @update:model-value="ask">
        <template #activator="{ props: activator }">
          <v-btn v-bind="activator" :icon="mdiCogOutline" variant="text" size="x-small" :loading="busy" :aria-label="t('Ask for a review')" :title="t('Ask for a review')" />
        </template>
      </filter-menu>
    </div>
    <div v-for="r in pull.reviewers" :key="r.name" class="flex items-center gap-2 min-h-7 text-body-medium">
      <user-avatar :name="r.name" :size="22" :tooltip="false" />
      <nuxt-link :to="`/${r.name}`" class="text-on-surface no-underline hover:underline truncate">{{ r.name }}</nuxt-link>
      <v-icon :icon="LOOK[r.state].icon" :color="LOOK[r.state].color" size="16" :aria-label="LOOK[r.state].text" :title="LOOK[r.state].text" />
      <v-spacer />
      <template v-if="editable">
        <v-btn
          v-if="r.state === 'waiting'" :icon="mdiClose" variant="text" size="x-small" :disabled="busy" :aria-label="t('No longer ask {name}', { name: r.name })"
          :title="t('No longer ask {name}', { name: r.name })" @click="ask(asked.filter(a => a !== r.name))"
        />
        <v-btn
          v-else :icon="mdiRefresh" variant="text" size="x-small" :disabled="busy" :aria-label="t('Ask {name} again', { name: r.name })" :title="t('Ask {name} again', { name: r.name })"
          @click="ask([...asked, r.name])"
        />
      </template>
      <v-btn
        v-if="r.state !== 'waiting' && (pull.canDismiss || r.name === user?.name) && !['merged', 'closed'].includes(pull.state)" :icon="mdiClose" variant="text" size="x-small" :disabled="busy"
        :aria-label="t('Dismiss the review of {name}', { name: r.name })" :title="t('Dismiss the review of {name}', { name: r.name })" @click="dismiss(r.name)"
      />
    </div>
    <span v-if="!pull.reviewers.length" class="text-body-medium">{{ t('No one yet') }}</span>
  </div>
</template>
