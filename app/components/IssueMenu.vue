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
const subscribe = () => call('/subscription', 'PUT', { subscribed: !props.issue.subscribed }, props.issue.subscribed ? 'Unsubscribed: only mentions and assignments reach you' : 'Subscribed: everything on it reaches you')
const confidential = () => call('', 'PATCH', { confidential: !props.issue.confidential }, props.issue.confidential ? 'Everyone who sees the repository sees it now' : 'Only you, the people on it and those who can write see it now')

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
    toast.success(`Branch ${branch.name} made: push to it, then open a pull request`)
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
const EVERY: { title: string, value: Repeat }[] = [{ title: 'Every day', value: 'daily' }, { title: 'Every week', value: 'weekly' }, { title: 'Every month', value: 'monthly' }]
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
  if (await call('', 'PATCH', { repeat: stop ? null : { every: repeat.every, at: dates.toUtc(repeat.day, repeat.time) } }, stop ? 'It won\'t come back' : 'It comes back then'))
    repeating.value = false
}
</script>

<template>
  <v-menu v-if="user" location="bottom end">
    <template #activator="{ props: menu }">
      <v-btn v-bind="menu" :icon="mdiDotsVertical" variant="text" size="small" aria-label="More" />
    </template>
    <v-list density="compact">
      <v-list-item
        :prepend-icon="issue.subscribed ? mdiBellOffOutline : mdiBellOutline" :title="issue.subscribed ? 'Unsubscribe' : 'Subscribe'"
        :subtitle="issue.subscribed ? 'Only mentions and assignments' : 'Hear of everything on it'" @click="subscribe"
      />
      <template v-if="isIssue && issue.canWrite && issue.state === 'open'">
        <v-list-item :prepend-icon="mdiSourceBranchPlus" title="Create a branch" @click="startBranch" />
        <v-list-item :prepend-icon="mdiTruckDeliveryOutline" title="Move to another repository" @click="moving = true; loadRepos()" />
      </template>
      <v-list-item v-if="isIssue && issue.canWrite" :prepend-icon="mdiRepeat" :title="issue.repeat ? 'Change how it repeats' : 'Repeat…'" @click="startRepeat" />
      <v-list-item
        v-if="isIssue && issue.canEdit" :prepend-icon="issue.confidential ? mdiLockOpenVariantOutline : mdiLockOutline"
        :title="issue.confidential ? 'Make it visible' : 'Make it confidential'" @click="confidential"
      />
    </v-list>
  </v-menu>

  <v-dialog v-model="branching" max-width="520">
    <v-card title="Create a branch" subtitle="For working on this issue; it shows on the issue.">
      <v-card-text class="flex flex-col gap-3">
        <v-text-field v-model="branch.name" label="Name" hide-details autofocus />
        <v-select v-model="branch.from" :items="issue.repoBranches" label="From" hide-details />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn text="Cancel" @click="branching = false" />
        <v-btn color="primary" variant="flat" :disabled="!branch.name" text="Create branch" @click="makeBranch" />
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="moving" max-width="520">
    <v-card title="Move to another repository" subtitle="A copy opens there with its comments, labels and people; this one closes and links to it.">
      <v-card-text>
        <v-autocomplete
          v-model="target" :items="repos.map(r => `${r.owner}/${r.name}`).filter(r => r !== `${owner}/${name}`)" label="Repository" hide-details autofocus
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn text="Cancel" @click="moving = false" />
        <v-btn color="primary" variant="flat" :disabled="!target" text="Move" @click="move" />
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="repeating" max-width="520">
    <v-card title="Repeat" subtitle="A copy of it opens then (same text, labels and people), and again after each period.">
      <v-card-text class="flex flex-col gap-3">
        <v-select v-model="repeat.every" :items="EVERY" label="How often" hide-details />
        <div class="flex gap-2">
          <date-field v-model="repeat.day" label="First on" hide-details class="flex-1" />
          <time-field v-model="repeat.time" label="At" hide-details class="w-32" />
        </div>
      </v-card-text>
      <v-card-actions>
        <v-btn v-if="issue.repeat" color="error" text="Stop repeating" @click="saveRepeat(true)" />
        <v-spacer />
        <v-btn text="Cancel" @click="repeating = false" />
        <v-btn color="primary" variant="flat" :disabled="!repeat.day" text="Save" @click="saveRepeat()" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
