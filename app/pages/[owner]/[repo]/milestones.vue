<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { Milestone } from '#shared/types/issues'
import { mdiCalendarOutline, mdiCheckCircleOutline, mdiDeleteOutline, mdiFlagOutline, mdiPencilOutline, mdiPlus } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

// /owner/repo/milestones: each with how much of it is done; its issues one click away.
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
const route = useRoute()
const router = useRouter()
const dates = useDates()
useHead({ title: () => `${t('Milestones')} · ${owner}/${name}` })

const state = computed(() => String(route.query.state ?? 'open'))
const { data: milestones, refresh } = await useFetch<Milestone[]>(`${api}/milestones`, { query: { state } })
const canWrite = props.repo.access !== 'read'
const done = (m: Milestone) => m.open + m.closed ? Math.round(m.closed / (m.open + m.closed) * 100) : 0
const overdue = (m: Milestone) => !m.closedAt && !!m.dueOn && m.dueOn < new Date().toISOString().slice(0, 10)

const dialog = ref(false)
const empty = () => ({ id: undefined as number | undefined, title: '', description: '', dueOn: null as string | null, closed: false })
const form = reactive(empty())
function edit(m?: Milestone) {
  Object.assign(form, m ? { id: m.id, title: m.title, description: m.description, dueOn: m.dueOn, closed: !!m.closedAt } : empty())
  dialog.value = true
}
async function save(body: object = form) {
  try {
    await $fetch(`${api}/milestones`, { method: 'POST', body })
    dialog.value = false
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
async function remove(id: number) {
  await $fetch(`${api}/milestones/${id}`, { method: 'DELETE' }).catch(toast.error)
  dialog.value = false
  await refresh()
}
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <app-btn-toggle :model-value="state" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="(s: string) => router.replace({ query: { state: s } })">
          <app-btn value="open" :prepend-icon="mdiFlagOutline" :text="t('Open')" />
          <app-btn value="closed" :prepend-icon="mdiCheckCircleOutline" :text="t('Closed')" />
        </app-btn-toggle>
        <div class="flex-grow-1" />
        <app-btn v-if="canWrite" :prepend-icon="mdiPlus" color="primary" :text="t('New milestone')" @click="edit()" />
      </div>
      <app-card v-if="milestones?.length" variant="outlined" class="border-outline-variant">
        <div v-for="m in milestones" :key="m.id" class="hairline-b p-4 flex flex-col gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <nuxt-link :to="{ path: repoPath(owner, name, 'issues'), query: { milestone: m.id, state: 'all' } }" class="text-title-medium text-on-surface no-underline hover:underline">
              {{ m.title }}
            </nuxt-link>
            <div class="flex-grow-1" />
            <span v-if="m.dueOn" class="flex items-center gap-1 text-body-small" :class="overdue(m) ? 'text-error' : 'text-medium-emphasis'">
              <app-icon :icon="mdiCalendarOutline" size="16" />{{ overdue(m) ? t('Overdue since') : t('Due') }} {{ dates.formatDay(m.dueOn) }}
            </span>
            <template v-if="canWrite">
              <app-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Edit {title}', { title: m.title })" @click="edit(m)" />
              <app-btn
                variant="text" size="small" :text="m.closedAt ? t('Reopen') : t('Close')"
                @click="save({ id: m.id, title: m.title, description: m.description, dueOn: m.dueOn, closed: !m.closedAt })"
              />
            </template>
          </div>
          <p v-if="m.description" class="text-body-medium text-medium-emphasis whitespace-pre-line">
            {{ m.description }}
          </p>
          <app-progress-linear :model-value="done(m)" color="success" rounded height="8" :aria-label="t('{percent}% done', { percent: done(m) })" />
          <div class="text-body-small text-medium-emphasis">
            {{ t('{percent}% done · {open} open · {closed} closed', { percent: done(m), open: m.open, closed: m.closed }) }}
          </div>
        </div>
      </app-card>
      <app-empty-state
        v-else :icon="mdiFlagOutline" :headline="state === 'open' ? t('No open milestones') : t('No closed milestones')"
        :text="state === 'open' ? t('A milestone gathers issues for a release or a deadline, and shows how far along they are.') : undefined"
      />
    </div>

    <app-dialog v-model="dialog" max-width="560">
      <app-card :title="form.id ? t('Edit milestone') : t('New milestone')">
        <form novalidate class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save()">
          <app-text-field v-model="form.title" :label="t('Title')" autofocus />
          <date-field v-model="form.dueOn" :label="t('Due on (optional)')" clearable />
          <app-textarea v-model="form.description" :label="t('Description')" rows="3" auto-grow />
          <div class="flex gap-2">
            <app-btn v-if="form.id" :prepend-icon="mdiDeleteOutline" color="error" variant="text" :text="t('Delete')" @click="remove(form.id)" />
            <div class="flex-grow-1" />
            <app-btn variant="text" :text="t('Cancel')" @click="dialog = false" />
            <app-btn type="submit" color="primary" :disabled="!form.title.trim()" :text="t('Save')" />
          </div>
        </form>
      </app-card>
    </app-dialog>
  </div>
</template>
