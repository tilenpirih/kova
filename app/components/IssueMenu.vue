<script setup lang="ts">
import type { IssueDetail, Repeat } from '#shared/types/issues'
import { mdiBellOffOutline, mdiBellOutline, mdiDotsVertical, mdiLockOpenVariantOutline, mdiLockOutline, mdiRepeat, mdiSourceBranchPlus, mdiTruckDeliveryOutline } from '@mdi/js'

// The issue's less used actions, out of the way: notifications, a branch for it, confidential, repeating, moving it.
const props = defineProps<{ issue: IssueDetail, owner: string, name: string }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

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
  <v-menu v-if="user" location="bottom end">
    <template #activator="{ props: menu }">
      <v-btn v-bind="menu" :icon="mdiDotsVertical" variant="text" size="small" :aria-label="t('More')" />
    </template>
    <v-list density="compact">
      <v-list-item
        :prepend-icon="issue.subscribed ? mdiBellOffOutline : mdiBellOutline" :title="issue.subscribed ? t('Unsubscribe') : t('Subscribe')"
        :subtitle="issue.subscribed ? t('Only mentions and assignments') : t('Hear of everything on it')" @click="subscribe"
      />
      <template v-if="isIssue && issue.canWrite && issue.state === 'open'">
        <v-list-item :prepend-icon="mdiSourceBranchPlus" :title="t('Create a branch')" @click="startBranch" />
        <v-list-item :prepend-icon="mdiTruckDeliveryOutline" :title="t('Move to another repository')" @click="moving = true; loadRepos()" />
      </template>
      <v-list-item v-if="isIssue && issue.canWrite" :prepend-icon="mdiRepeat" :title="issue.repeat ? t('Change how it repeats') : t('Repeat…')" @click="startRepeat" />
      <v-list-item
        v-if="isIssue && issue.canEdit" :prepend-icon="issue.confidential ? mdiLockOpenVariantOutline : mdiLockOutline"
        :title="issue.confidential ? t('Make it visible') : t('Make it confidential')" @click="confidential"
      />
    </v-list>
  </v-menu>

  <v-dialog v-model="branching" max-width="520">
    <v-card :title="t('Create a branch')" :subtitle="t('For working on this issue; it shows on the issue.')">
      <v-card-text class="flex flex-col gap-3">
        <v-text-field v-model="branch.name" :label="tg('Name')" hide-details autofocus />
        <v-select v-model="branch.from" :items="issue.repoBranches" :label="tg('From')" hide-details />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :text="tg('Cancel')" @click="branching = false" />
        <v-btn color="primary" variant="flat" :disabled="!branch.name" :text="t('Create branch')" @click="makeBranch" />
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="moving" max-width="520">
    <v-card :title="t('Move to another repository')" :subtitle="t('A copy opens there with its comments, labels and people; this one closes and links to it.')">
      <v-card-text>
        <v-autocomplete
          v-model="target" :items="repos.map(r => `${r.owner}/${r.name}`).filter(r => r !== `${owner}/${name}`)" :label="tg('Repository')" hide-details autofocus
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :text="tg('Cancel')" @click="moving = false" />
        <v-btn color="primary" variant="flat" :disabled="!target" :text="tg('Move')" @click="move" />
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
        <v-btn :text="tg('Cancel')" @click="repeating = false" />
        <v-btn color="primary" variant="flat" :disabled="!repeat.day" :text="tg('Save')" @click="saveRepeat()" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<i18n lang="json">
{
  "en": {
    "A copy of it opens then (same text, labels and people), and again after each period.": "A copy of it opens then (same text, labels and people), and again after each period.",
    "A copy opens there with its comments, labels and people; this one closes and links to it.": "A copy opens there with its comments, labels and people; this one closes and links to it.",
    "At": "At",
    "Branch {name} made: push to it, then open a pull request": "Branch {name} made: push to it, then open a pull request",
    "Change how it repeats": "Change how it repeats",
    "Create a branch": "Create a branch",
    "Create branch": "Create branch",
    "Every day": "Every day",
    "Every month": "Every month",
    "Every week": "Every week",
    "Everyone who sees the repository sees it now": "Everyone who sees the repository sees it now",
    "First on": "First on",
    "For working on this issue; it shows on the issue.": "For working on this issue; it shows on the issue.",
    "Hear of everything on it": "Hear of everything on it",
    "How often": "How often",
    "It comes back then": "It comes back then",
    "It won't come back": "It won't come back",
    "Make it confidential": "Make it confidential",
    "Make it visible": "Make it visible",
    "More": "More",
    "Move to another repository": "Move to another repository",
    "Only mentions and assignments": "Only mentions and assignments",
    "Only you, the people on it and those who can write see it now": "Only you, the people on it and those who can write see it now",
    "Repeat": "Repeat",
    "Repeat…": "Repeat…",
    "Stop repeating": "Stop repeating",
    "Subscribe": "Subscribe",
    "Subscribed: everything on it reaches you": "Subscribed: everything on it reaches you",
    "Unsubscribe": "Unsubscribe",
    "Unsubscribed: only mentions and assignments reach you": "Unsubscribed: only mentions and assignments reach you"
  },
  "sl": {
    "A copy of it opens then (same text, labels and people), and again after each period.": "Takrat se odpre njena kopija (isto besedilo, oznake in ljudje) in nato znova po vsakem obdobju.",
    "A copy opens there with its comments, labels and people; this one closes and links to it.": "Tam se odpre kopija s komentarji, oznakami in ljudmi; ta se zapre in poveže nanjo.",
    "At": "Ob",
    "Branch {name} made: push to it, then open a pull request": "Veja {name} ustvarjena: potisnite vanjo, nato odprite zahtevo za združitev",
    "Change how it repeats": "Spremeni ponavljanje",
    "Create a branch": "Ustvari vejo",
    "Create branch": "Ustvari vejo",
    "Every day": "Vsak dan",
    "Every month": "Vsak mesec",
    "Every week": "Vsak teden",
    "Everyone who sees the repository sees it now": "Zdaj jo vidi vsak, ki vidi repozitorij",
    "First on": "Prvič",
    "For working on this issue; it shows on the issue.": "Za delo na tej zadevi; prikaže se na zadevi.",
    "Hear of everything on it": "Obveščaj me o vsem v njem",
    "How often": "Kako pogosto",
    "It comes back then": "Takrat se vrne",
    "It won't come back": "Ne vrne se več",
    "Make it confidential": "Naredi zaupno",
    "Make it visible": "Naredi vidno",
    "More": "Več",
    "Move to another repository": "Premakni v drug repozitorij",
    "Only mentions and assignments": "Samo omembe in dodelitve",
    "Only you, the people on it and those who can write see it now": "Zdaj jo vidite samo vi, ljudje na njej in tisti, ki lahko pišejo",
    "Repeat": "Ponavljaj",
    "Repeat…": "Ponavljaj …",
    "Stop repeating": "Prenehaj ponavljati",
    "Subscribe": "Naroči se",
    "Subscribed: everything on it reaches you": "Naročeno: prejemate vse v zvezi s tem",
    "Unsubscribe": "Odjavi naročnino",
    "Unsubscribed: only mentions and assignments reach you": "Naročnina odjavljena: prejemate samo omembe in dodelitve"
  }
}
</i18n>
