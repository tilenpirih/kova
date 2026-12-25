<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiAccountClockOutline, mdiCancel, mdiChevronDown, mdiChevronRight, mdiDeleteOutline, mdiDownload, mdiPackageVariantClosed, mdiRefresh, mdiSourceCommit, mdiSourcePull } from '@mdi/js'

// /owner/repo/actions/runs/<n>: a CI run's jobs, and the one picked (?job=<id>) with its steps, each opening to its
// part of the log. While anything runs, the run is asked for every two seconds and the log's new lines are added.
const props = defineProps<{ repo: Repo }>()
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}/actions`
const route = useRoute()
const dates = useDates()
const canWrite = props.repo.access !== 'read' && !props.repo.archived
const DONE = ['success', 'failure', 'cancelled', 'skipped']

interface Step { name: string, result: string | null, startedAt: string | null, stoppedAt: string | null, logIndex: number, logLength: number }
interface Job { id: number, key: string, name: string, needs: string[], runsOn: string[], runners: 'none' | 'offline' | 'busy' | null, status: string, runner: string | null, steps: Step[], logLines: number, startedAt: string | null, stoppedAt: string | null, concurrency: string | null, queued: number, waitsFor: number | null, replacedBy: number | null }
interface Artifact { id: number, name: string, size: number, expiresAt: string }
interface Run { number: number, workflow: string, name: string, event: string, ref: string, sha: string, title: string, actor: string | null, status: string, createdAt: string, startedAt: string | null, stoppedAt: string | null, pull: number | null, held: number, untrusted: number, concurrency: string | null, queued: number, waitsFor: number | null, replacedBy: number | null, jobs: Job[], artifacts: Artifact[] }
const { data: run, error, refresh } = await useLiveFetch<Run>(() => `${api}/runs/${route.params.number}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
useHead({ title: () => `${run.value?.title || run.value?.name} #${route.params.number} · Actions · ${owner}/${name}` })
useRefreshWhile(refresh, () => !!run.value && !DONE.includes(run.value.status), 2)

// The one picked; else what a failed run failed by, or the first.
const job = computed(() => run.value?.jobs.find(j => j.id === Number(route.query.job)) ?? run.value?.jobs.find(j => run.value!.status === 'failure' && j.status === 'failure') ?? run.value?.jobs[0])
// The clock what runs is timed by: the server's as the page comes from it, so the browser takes it over as it is.
const clock = useState('run-clock', () => Date.now())
if (import.meta.client && !useNuxtApp().isHydrating)
  clock.value = Date.now()
useIntervalFn(() => {
  if (!DONE.includes(run.value?.status ?? ''))
    clock.value = Date.now()
}, 1000)
const took = (from: string | null, to: string | null) => from ? runDuration(Math.max(0, (to ? Date.parse(to) : clock.value) - Date.parse(from)) / 1000) : ''

// The job's log, line by line, kept and added to as the job writes more.
const lines = shallowRef<{ time: string, text: string }[]>([])
const page = useTemplateRef<HTMLElement>('page')
let logOf = 0
// Where in the log what comes next begins, as the last answer said.
let logAt: number | undefined
async function loadLog() {
  const j = job.value
  if (!j)
    return
  if (logOf !== j.id) {
    lines.value = []
    logOf = j.id
    logAt = undefined
  }
  // A long one comes in pieces.
  while (lines.value.length < j.logLines) {
    const got = await $fetch<{ from: number, at: number, lines: { time: string, text: string }[] }>(`${api}/jobs/${j.id}/log`, { query: { from: lines.value.length, at: logAt } }).catch(() => undefined)
    if (!got?.lines.length || logOf !== j.id || got.from !== lines.value.length)
      return
    // Someone at the bottom of a running job's log stays there as it grows.
    const el = page.value
    const follow = !!el && el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 60
    lines.value = [...lines.value, ...got.lines]
    logAt = got.at
    if (follow) {
      await nextTick()
      el.scrollTop = el.scrollHeight
    }
  }
}
onMounted(() => watch(() => [job.value?.id, job.value?.logLines], loadLog, { immediate: true }))

// The log in parts: what the runner did before the first step, each step's lines, what it did after the last. While it
// runs, whatever is written belongs to what runs now: a step's own count comes a moment after its lines.
const sections = computed(() => {
  const j = job.value
  if (!j)
    return []
  const live = !DONE.includes(j.status)
  // The runner says a step started before it knows where its lines begin: until then they are the set-up's.
  const begun = j.steps.filter(s => s.startedAt && (s.logIndex || s.result))
  const end = (s: Step) => live && begun.includes(s) && !s.result ? j.logLines : s.logIndex + s.logLength
  const first = begun[0]?.logIndex ?? j.logLines
  const last = live && j.steps.some(s => !s.result) ? j.logLines : begun.length ? end(begun.at(-1)!) : j.logLines
  return [
    ...(first > 0 ? [{ key: 'setup', name: t('Set up job'), status: begun.length ? 'success' : j.status, from: 0, to: first, took: '' }] : []),
    ...j.steps.map((s, i) => ({ key: `s${i}`, name: s.name, status: s.result ?? (begun.includes(s) ? 'running' : 'blocked'), from: s.logIndex, to: end(s), took: took(s.startedAt, s.stoppedAt) })),
    ...(j.logLines > last ? [{ key: 'complete', name: t('Complete job'), status: live ? 'running' : j.status, from: last, to: j.logLines, took: '' }] : []),
  ]
})
const open = ref(new Set<string>())
// A running step opens by itself and folds again once it succeeded, so what runs now is in view; a failed one opens and
// stays. Once each: what someone opened or closed themselves stays as they left it.
let opened = new Set<string>()
let ours = new Set<string>()
watch(() => job.value?.id, () => {
  open.value = new Set()
  opened = new Set()
  ours = new Set()
}, { flush: 'sync' })
watch(sections, list => list.forEach(({ key, status }) => {
  if ((status === 'failure' || status === 'running') && !opened.has(key)) {
    opened.add(key)
    ours.add(key)
    open.value.add(key)
  }
  else if (status === 'success' && ours.delete(key)) {
    open.value.delete(key)
  }
}), { immediate: true })
function toggle(key: string) {
  ours.delete(key)
  if (!open.value.delete(key))
    open.value.add(key)
}

// What the jobs kept (upload-artifact): a zip each, until their days are up.
async function deleteArtifact(a: Artifact) {
  if (!await confirmed({ title: t('Delete {name}?', { name: a.name }), action: t('Delete') }))
    return
  await $fetch(`${api}/artifacts/${a.id}`, { method: 'DELETE' }).catch(toast.error)
  await refresh()
}

async function act(action: 'cancel' | 'rerun' | 'approve') {
  try {
    const { number } = await $fetch<{ number: number }>(`${api}/runs/${route.params.number}`, { method: 'POST', body: { action } })
    if (action === 'rerun')
      return navigateTo(`/${owner}/${name}/actions/runs/${number}`)
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <div ref="page" class="overflow-auto">
    <div v-if="run" class="page-container py-6 flex flex-col gap-4">
      <div class="flex flex-wrap items-start gap-3">
        <run-status :status="run.held ? 'held' : run.queued ? 'queued' : run.status" size="28" class="mt-1" />
        <div class="flex-1 min-w-48">
          <h1 class="text-headline-small">
            {{ run.title || run.name }} <span class="text-medium-emphasis">#{{ run.number }}</span>
          </h1>
          <p class="text-body-medium text-medium-emphasis flex flex-wrap items-center gap-x-2">
            <nuxt-link :to="{ path: `/${owner}/${name}/actions`, query: { workflow: run.workflow } }" class="text-primary no-underline hover:underline">
              {{ run.name }}
            </nuxt-link>
            · {{ run.event.replace('_', ' ') }}
            <nuxt-link v-if="run.pull" :to="`/${owner}/${name}/pull/${run.pull}`" class="text-primary no-underline hover:underline inline-flex items-center gap-1">
              <v-icon :icon="mdiSourcePull" size="14" />#{{ run.pull }}
            </nuxt-link>
            <code v-else>{{ run.ref.replace(/^refs\/(?:heads|tags)\//, '') }}</code>
            <nuxt-link :to="`/${owner}/${name}/commit/${run.sha}`" class="font-code text-primary no-underline hover:underline inline-flex items-center gap-1">
              <v-icon :icon="mdiSourceCommit" size="14" />{{ run.sha.slice(0, 7) }}
            </nuxt-link>
            <span v-if="run.actor">· {{ run.actor }}</span>
            <span :title="dates.datetime(run.createdAt)">· {{ dates.ago(run.createdAt) }}</span>
            <span v-if="run.startedAt">· {{ took(run.startedAt, run.stoppedAt) }}</span>
          </p>
        </div>
        <template v-if="canWrite">
          <v-btn v-if="!DONE.includes(run.status)" :prepend-icon="mdiCancel" variant="tonal" :text="t('Cancel')" @click="act('cancel')" />
          <v-btn v-else :prepend-icon="mdiRefresh" variant="tonal" :text="t('Run again')" @click="act('rerun')" />
        </template>
      </div>

      <v-alert v-if="run.held" type="warning" variant="tonal" :icon="mdiAccountClockOutline">
        <div class="flex flex-wrap items-center gap-3">
          <span class="flex-1 min-w-60">
            {{ t('It comes from a fork, so it waits until someone who can write here lets it run.') }}
            {{ canWrite ? t('Look at the changes first: they run on this site\'s runners, without its secrets.') : '' }}
          </span>
          <v-btn v-if="canWrite" color="warning" variant="flat" :text="t('Approve and run')" @click="act('approve')" />
        </div>
      </v-alert>
      <p v-else-if="run.untrusted" class="text-body-small text-medium-emphasis">
        {{ t('From a fork: it gets no secrets or variables, and its token only reads.') }}
      </p>

      <run-group :of="run" :runs="`/${owner}/${name}/actions/runs`" />

      <div class="grid gap-4 md:grid-cols-[16rem_minmax(0,1fr)]">
        <div class="flex flex-col gap-4 self-start min-w-0">
          <v-card variant="outlined" class="border-outline-variant">
            <!-- In a box of its own: a matrix's hundred jobs would push the log away. -->
            <v-list density="compact" nav class="max-h-72 md:max-h-[70dvh] overflow-y-auto">
              <v-list-item
                v-for="j in run.jobs" :key="j.id" :to="{ path: route.path, query: { job: j.id } }" :active="j.id === job?.id"
                :title="j.name" :subtitle="took(j.startedAt, j.stoppedAt)" replace
              >
                <template #prepend>
                  <run-status :status="j.queued ? 'queued' : j.status" class="mr-2" />
                </template>
              </v-list-item>
            </v-list>
          </v-card>
          <v-card v-if="run.artifacts?.length" variant="outlined" class="border-outline-variant" :title="t('Artifacts')">
            <div class="flex flex-col pb-2">
              <div v-for="a in run.artifacts" :key="a.id" class="flex items-center gap-2 pl-4 pr-1 py-1 min-w-0">
                <v-icon :icon="mdiPackageVariantClosed" size="18" class="text-medium-emphasis" />
                <div class="flex-1 min-w-0">
                  <a :href="`${api}/artifacts/${a.id}`" download class="block truncate text-primary no-underline hover:underline text-body-medium" :title="t('Download {name}.zip', { name: a.name })">{{ a.name }}</a>
                  <span class="text-body-small text-medium-emphasis">{{ formatBytes(a.size) }} · {{ t('until {date}', { date: dates.date(a.expiresAt) }) }}</span>
                </div>
                <v-btn v-if="canWrite" :icon="mdiDeleteOutline" variant="text" size="small" density="comfortable" :aria-label="t('Delete {name}', { name: a.name })" @click="deleteArtifact(a)" />
              </div>
            </div>
          </v-card>
        </div>

        <v-card v-if="job" variant="outlined" class="border-outline-variant min-w-0">
          <v-card-item>
            <v-card-title class="flex items-center gap-2">
              <run-status :status="job.queued ? 'queued' : job.status" />{{ job.name }}
            </v-card-title>
            <v-card-subtitle class="whitespace-normal">
              <template v-if="run.held">
                {{ t('Waiting for approval to run') }}
              </template>
              <template v-else-if="(run.queued || job.queued) && job.status === 'blocked'">
                {{ t('Waiting for another run') }}
              </template>
              <template v-else-if="job.status === 'blocked'">
                {{ t('Waits for {jobs}', { jobs: job.needs.join(', ') }) }}
              </template>
              <!-- The usual first stumble: a label no runner has, and nothing would ever happen. -->
              <template v-else-if="job.runners === 'none'">
                {{ t('Waits for a runner with {labels}, and there is none', { labels: job.runsOn.join(', ') || t('any label') }) }}
              </template>
              <template v-else-if="job.runners === 'offline'">
                {{ t('Waits for a runner with {labels}, and none is online', { labels: job.runsOn.join(', ') || t('any label') }) }}
              </template>
              <template v-else-if="job.status === 'waiting'">
                {{ t('Waiting for a runner with {labels}', { labels: job.runsOn.join(', ') || t('any label') }) }}
              </template>
              <template v-else-if="job.runner">
                {{ t('On {runner}', { runner: job.runner }) }}<template v-if="job.startedAt">
                  · {{ took(job.startedAt, job.stoppedAt) }}
                </template>
              </template>
            </v-card-subtitle>
            <template v-if="job.logLines" #append>
              <v-btn :href="`${api}/jobs/${job.id}/log?raw`" download :icon="mdiDownload" variant="text" size="small" :aria-label="t('Download the log')" :title="t('Download the log')" />
            </template>
          </v-card-item>
          <run-group :of="job" :runs="`/${owner}/${name}/actions/runs`" class="px-4 pb-2" />
          <div class="pb-2">
            <v-list density="compact" class="py-0">
              <template v-for="s in sections" :key="s.key">
                <v-list-item :title="s.name" @click="toggle(s.key)">
                  <template #prepend>
                    <v-icon :icon="open.has(s.key) ? mdiChevronDown : mdiChevronRight" size="18" class="mr-1" />
                    <run-status :status="s.status" size="16" class="mr-3" />
                  </template>
                  <template #append>
                    <span class="text-body-small text-medium-emphasis">{{ s.took }}</span>
                  </template>
                </v-list-item>
                <run-log v-if="open.has(s.key)" :lines="lines" :from="s.from" :to="s.to" />
              </template>
            </v-list>
            <p v-if="!sections.length" class="px-4 pb-2 text-body-medium text-medium-emphasis">
              {{ job.status === 'skipped' ? t('Skipped: a job it needs didn\'t succeed.') : job.status === 'cancelled' ? t('Cancelled before it started.') : t('No log yet.') }}
            </p>
          </div>
        </v-card>
      </div>
    </div>
  </div>
</template>
