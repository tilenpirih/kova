<script setup lang="ts">
import type { IssueDetail, Repeat } from '#shared/types/issues'
import { mdiBellOffOutline, mdiBellOutline, mdiCalendarOutline, mdiCommentOffOutline, mdiCommentOutline, mdiDeleteOutline, mdiDotsVertical, mdiLockOpenVariantOutline, mdiLockOutline, mdiMinusCircleOutline, mdiPinOffOutline, mdiPinOutline, mdiRepeat, mdiSourceBranch, mdiSourceBranchPlus, mdiSourcePull, mdiTruckDeliveryOutline } from '@mdi/js'

// The issue's less used actions, out of the way: notifications, a branch for it, what it waits for, confidential,
// repeating, moving it, pinning, locking and deleting it; a pull request's: back to draft, another base branch.
const props = defineProps<{ issue: IssueDetail, owner: string, name: string }>()
const emit = defineEmits<{ changed: [], block: [], due: [] }>()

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
const pin = () => call('', 'PATCH', { pinned: !props.issue.pinned }, props.issue.pinned ? t('Not on top of the list any more') : t('On top of the repository\'s issues now'))
const lock = () => call('', 'PATCH', { locked: !props.issue.locked }, props.issue.locked ? t('Everyone can comment again') : t('Only people with write access can comment now'))
async function remove() {
  if (!await confirmed({ title: t('Delete #{number}?', { number: props.issue.number }), text: t('Its comments and tracked time go with it, for good. To be done with it, close it instead.'), action: t('Delete') }))
    return
  try {
    await $fetch(api.value, { method: 'DELETE' })
    toast.success(t('Deleted'))
    await navigateTo(repoPath(props.owner, props.name, 'issues'))
  }
  catch (e) {
    toast.error(e)
  }
}

// A pull request: not ready after all, or meant for another branch.
const openPull = computed(() => props.issue.canEdit && props.issue.state === 'open' && props.issue.pullDetail)
async function patchPull(body: object, done: string) {
  try {
    await $fetch(`/api/repos/${props.owner}/${props.name}/pulls/${props.issue.number}`, { method: 'PATCH', body })
    toast.success(done)
    emit('changed')
    return true
  }
  catch (e) {
    toast.error(e)
  }
}
const rebasing = ref(false)
const base = ref('')
const bases = computed(() => props.issue.repoBranches.filter(b => props.issue.pullDetail?.headOwner || b !== props.issue.pullDetail?.head))
function startBase() {
  base.value = props.issue.pullDetail!.base
  rebasing.value = true
}
async function saveBase() {
  if (await patchPull({ base: base.value }, t('It goes into {name} now', { name: base.value })))
    rebasing.value = false
}

// A branch named after it, from the default branch.
const branching = ref(false)
const slug = (title: string) => unaccented(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '')
const branch = reactive({ name: '', from: '' })
function startBranch() {
  // A title in another alphabet leaves nothing.
  const words = slug(props.issue.title)
  Object.assign(branch, { name: words ? `${props.issue.number}-${words}` : `issue-${props.issue.number}`, from: props.issue.defaultBranch })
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
  <v-menu v-if="user" location="bottom end">
    <template #activator="{ props: menu }">
      <v-btn v-bind="menu" :icon="mdiDotsVertical" variant="text" size="small" :aria-label="t('More')" />
    </template>
    <v-list density="compact">
      <v-list-item
        :prepend-icon="issue.subscribed ? mdiBellOffOutline : mdiBellOutline" :title="issue.subscribed ? t('Unsubscribe') : t('Subscribe')"
        :subtitle="issue.subscribed ? t('Only mentions and assignments') : t('Hear of everything on it')" @click="subscribe"
      />
      <template v-if="openPull">
        <v-list-item :prepend-icon="mdiSourceBranch" :title="t('Change the base branch')" @click="startBase" />
        <v-list-item v-if="!openPull.draft" :prepend-icon="mdiSourcePull" :title="t('Convert to draft')" @click="patchPull({ draft: true }, t('A draft now: it can\'t be merged'))" />
      </template>
      <template v-if="isIssue && issue.canWrite && issue.state === 'open'">
        <v-list-item :prepend-icon="mdiSourceBranchPlus" :title="t('Create a branch')" @click="startBranch" />
        <v-list-item :prepend-icon="mdiMinusCircleOutline" :title="t('Blocked by…')" :subtitle="t('Issues it waits for')" @click="emit('block')" />
        <v-list-item v-if="!issue.dueOn" :prepend-icon="mdiCalendarOutline" :title="t('Due date…')" :subtitle="t('Its people hear of it the day before')" @click="emit('due')" />
        <v-list-item :prepend-icon="mdiTruckDeliveryOutline" :title="t('Move to another repository')" @click="moving = true; loadRepos()" />
      </template>
      <v-list-item v-if="isIssue && issue.canWrite" :prepend-icon="mdiRepeat" :title="issue.repeat ? t('Change how it repeats') : t('Repeat…')" @click="startRepeat" />
      <v-list-item
        v-if="isIssue && issue.canEdit" :prepend-icon="issue.confidential ? mdiLockOpenVariantOutline : mdiLockOutline"
        :title="issue.confidential ? t('Make it visible') : t('Make it confidential')" @click="confidential"
      />
      <template v-if="issue.canWrite">
        <v-list-item v-if="isIssue" :prepend-icon="issue.pinned ? mdiPinOffOutline : mdiPinOutline" :title="issue.pinned ? t('Unpin') : t('Pin to the list')" @click="pin" />
        <v-list-item
          :prepend-icon="issue.locked ? mdiCommentOutline : mdiCommentOffOutline" :title="issue.locked ? t('Unlock the conversation') : t('Lock the conversation')" @click="lock"
        />
      </template>
      <v-list-item v-if="issue.canDelete" :prepend-icon="mdiDeleteOutline" :title="t('Delete')" base-color="error" @click="remove" />
    </v-list>
  </v-menu>

  <v-dialog v-model="rebasing" max-width="520">
    <v-card :title="t('Change the base branch')" :subtitle="t('The branch it is merged into. Its commits and changes are compared with that one from then on.')">
      <v-card-text>
        <v-autocomplete v-model="base" :items="bases" :label="t('Base branch')" hide-details autofocus />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('Cancel')" @click="rebasing = false" />
        <v-btn color="primary" variant="flat" :disabled="!base || base === issue.pullDetail?.base" :text="t('Change')" @click="saveBase" />
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="branching" max-width="520">
    <v-card :title="t('Create a branch')" :subtitle="t('For working on this issue; it shows on the issue.')">
      <v-card-text class="flex flex-col gap-3">
        <v-text-field v-model="branch.name" :label="t('Name')" hide-details autofocus />
        <v-select v-model="branch.from" :items="issue.repoBranches" :label="t('From')" hide-details />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('Cancel')" @click="branching = false" />
        <v-btn color="primary" variant="flat" :disabled="!branch.name" :text="t('Create branch')" @click="makeBranch" />
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="moving" max-width="520">
    <v-card :title="t('Move to another repository')" :subtitle="t('A copy opens there with its comments, labels and people; this one closes and links to it.')">
      <v-card-text>
        <v-autocomplete
          v-model="target" :items="repos.map(r => `${r.owner}/${r.name}`).filter(r => r !== `${owner}/${name}`)" :label="t('Repository')" hide-details autofocus
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('Cancel')" @click="moving = false" />
        <v-btn color="primary" variant="flat" :disabled="!target" :text="t('Move')" @click="move" />
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="repeating" max-width="520">
    <v-card :title="t('Repeat')" :subtitle="t('A copy of it opens then (same text, labels and people), and again after each period.')">
      <v-card-text class="flex flex-col gap-3">
        <v-select v-model="repeat.every" :items="EVERY" :label="t('How often')" hide-details />
        <div class="flex gap-2">
          <date-field v-model="repeat.day" :label="t('First on')" hide-details class="flex-1" />
          <time-field v-model="repeat.time" :label="t('At')" hide-details class="w-32" />
        </div>
      </v-card-text>
      <v-card-actions>
        <v-btn v-if="issue.repeat" color="error" :text="t('Stop repeating')" @click="saveRepeat(true)" />
        <v-spacer />
        <v-btn :text="t('Cancel')" @click="repeating = false" />
        <v-btn color="primary" variant="flat" :disabled="!repeat.day" :text="t('Save')" @click="saveRepeat()" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
