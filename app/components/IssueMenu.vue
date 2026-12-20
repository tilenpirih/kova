<script setup lang="ts">
import type { IssueDetail, Repeat } from '#shared/types/issues'
import { mdiBellOffOutline, mdiBellOutline, mdiDotsVertical, mdiLockOpenVariantOutline, mdiLockOutline, mdiRepeat, mdiSourceBranchPlus, mdiTruckDeliveryOutline } from '@mdi/js'

// The issue's less used actions, out of the way: notifications, a branch for it, confidential, repeating, moving it.
const props = defineProps<{ issue: IssueDetail, owner: string, name: string }>()
const emit = defineEmits<{ changed: [] }>()

const user = useUser()
const dates = useDates()
const api = computed(() => `/api/repos/${props.owner}/${props.name}/issues/${props.issue.number}`)
const isIssue = computed(() => !props.issue.pull)

async function call(path: string, method: 'POST' | 'PUT' | 'PATCH', body: object, done?: string) {
  try {
    const result = await $fetch(`${api.value}${path}`, { method, body })
    if (done)
      toast.success(done)
    emit('changed')
    return result
  }
  catch (e) {
    toast.error(e)
  }
}
const subscribe = () => call('/subscription', 'PUT', { subscribed: !props.issue.subscribed }, props.issue.subscribed ? t('Unsubscribed: only mentions and assignments reach you') : t('Subscribed: everything on it reaches you'))
const confidential = () => call('', 'PATCH', { confidential: !props.issue.confidential }, props.issue.confidential ? t('Everyone who sees the repository sees it now') : t('Only you, the people on it and those who can write see it now'))

// A branch named after it, from the default branch.
const branching = ref(false)
const slug = (title: string) => title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '')
const branch = reactive({ name: '', from: '' })
function startBranch() {
  Object.assign(branch, { name: `${props.issue.number}-${slug(props.issue.title)}`, from: props.issue.defaultBranch })
  branching.value = true
}
async function makeBranch() {
  const made = await call('/branch', 'POST', branch)
  if (made) {
    branching.value = false
    toast.success(t('Branch {name} made: push to it, then open a pull request', { name: branch.name }))
  }
}

// Moving it: to a repo they can write to (the server checks).
const moving = ref(false)
const target = ref<string>()
const { data: repos, execute: loadRepos } = useFetch('/api/repos', { query: { writable: '' }, immediate: false, default: () => [] })
async function move() {
  const at = target.value!.lastIndexOf('/')
  const moved = await call('/move', 'POST', { owner: target.value!.slice(0, at), repo: target.value!.slice(at + 1) }) as { owner: string, repo: string, number: number } | undefined
  if (moved) {
    moving.value = false
    await navigateTo(repoPath(moved.owner, moved.repo, 'issues', String(moved.number)))
  }
}

// Repeating: a copy opens at the first time, then every day, week or month.
const repeating = ref(false)
const EVERY: { title: string, value: Repeat }[] = [{ title: t('Every day'), value: 'daily' }, { title: t('Every week'), value: 'weekly' }, { title: t('Every month'), value: 'monthly' }]
const repeat = reactive({ every: 'weekly' as Repeat, day: '', time: '09:00' })
function startRepeat() {
  const at = props.issue.repeat?.at
  Object.assign(repeat, {
    every: props.issue.repeat?.every ?? 'weekly',
    day: at ? dates.day(at) : dates.local().add(7, 'day').format('YYYY-MM-DD'),
    time: at ? dates.local(at).format('HH:mm') : '09:00',
  })
  repeating.value = true
}
async function saveRepeat(stop = false) {
  if (await call('', 'PATCH', { repeat: stop ? null : { every: repeat.every, at: dates.toUtc(repeat.day, repeat.time) } }, stop ? t('It won\'t come back') : t('It comes back then')))
    repeating.value = false
}
</script>

<template>
  <app-menu v-if="user" location="bottom end">
    <template #activator="{ props: menu }">
      <app-btn v-bind="menu" :icon="mdiDotsVertical" variant="text" size="small" :aria-label="t('More')" />
    </template>
    <app-list density="compact">
      <app-list-item
        :prepend-icon="issue.subscribed ? mdiBellOffOutline : mdiBellOutline" :title="issue.subscribed ? t('Unsubscribe') : t('Subscribe')"
        :subtitle="issue.subscribed ? t('Only mentions and assignments') : t('Hear of everything on it')" @click="subscribe"
      />
      <template v-if="isIssue && issue.canWrite && issue.state === 'open'">
        <app-list-item :prepend-icon="mdiSourceBranchPlus" :title="t('Create a branch')" @click="startBranch" />
        <app-list-item :prepend-icon="mdiTruckDeliveryOutline" :title="t('Move to another repository')" @click="moving = true; loadRepos()" />
      </template>
      <app-list-item v-if="isIssue && issue.canWrite" :prepend-icon="mdiRepeat" :title="issue.repeat ? t('Change how it repeats') : t('Repeat…')" @click="startRepeat" />
      <app-list-item
        v-if="isIssue && issue.canEdit" :prepend-icon="issue.confidential ? mdiLockOpenVariantOutline : mdiLockOutline"
        :title="issue.confidential ? t('Make it visible') : t('Make it confidential')" @click="confidential"
      />
    </app-list>
  </app-menu>

  <app-dialog v-model="branching" max-width="520">
    <app-card :title="t('Create a branch')" :subtitle="t('For working on this issue; it shows on the issue.')">
      <div class="card-text flex flex-col gap-3">
        <app-text-field v-model="branch.name" :label="t('Name')" hide-details autofocus />
        <app-select v-model="branch.from" :items="issue.repoBranches" :label="t('From')" hide-details />
      </div>
      <div class="card-actions">
        <div class="flex-grow-1" />
        <app-btn slim variant="text" :text="t('Cancel')" @click="branching = false" />
        <app-btn slim color="primary" variant="flat" :disabled="!branch.name" :text="t('Create branch')" @click="makeBranch" />
      </div>
    </app-card>
  </app-dialog>

  <app-dialog v-model="moving" max-width="520">
    <app-card :title="t('Move to another repository')" :subtitle="t('A copy opens there with its comments, labels and people; this one closes and links to it.')">
      <div class="card-text">
        <app-select
          v-model="target"
          autocomplete :items="repos.map(r => `${r.owner}/${r.name}`).filter(r => r !== `${owner}/${name}`)" :label="t('Repository')" hide-details autofocus
        />
      </div>
      <div class="card-actions">
        <div class="flex-grow-1" />
        <app-btn slim variant="text" :text="t('Cancel')" @click="moving = false" />
        <app-btn slim color="primary" variant="flat" :disabled="!target" :text="t('Move')" @click="move" />
      </div>
    </app-card>
  </app-dialog>

  <app-dialog v-model="repeating" max-width="520">
    <app-card :title="t('Repeat')" :subtitle="t('A copy of it opens then (same text, labels and people), and again after each period.')">
      <div class="card-text flex flex-col gap-3">
        <app-select v-model="repeat.every" :items="EVERY" :label="t('How often')" hide-details />
        <div class="flex gap-2">
          <date-field v-model="repeat.day" :label="t('First on')" hide-details class="flex-1" />
          <time-field v-model="repeat.time" :label="t('At')" hide-details class="w-32" />
        </div>
      </div>
      <div class="card-actions">
        <app-btn v-if="issue.repeat" slim variant="text" color="error" :text="t('Stop repeating')" @click="saveRepeat(true)" />
        <div class="flex-grow-1" />
        <app-btn slim variant="text" :text="t('Cancel')" @click="repeating = false" />
        <app-btn slim color="primary" variant="flat" :disabled="!repeat.day" :text="t('Save')" @click="saveRepeat()" />
      </div>
    </app-card>
  </app-dialog>
</template>
