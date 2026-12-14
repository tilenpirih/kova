<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiCancel, mdiChevronDown, mdiChevronRight, mdiDeleteOutline, mdiPackageVariantClosed, mdiRefresh, mdiSourceCommit, mdiSourcePull } from '@mdi/js'

// /owner/repo/actions/runs/<n>: a CI run's jobs, and the one picked (?job=<id>) with its steps, each opening to its
// part of the log. While anything runs, the run is asked for every two seconds and the log's new lines are added.
const props = defineProps<{ repo: Repo }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}/actions`
const route = useRoute()
const dates = useDates()
const canWrite = props.repo.access !== 'read' && !props.repo.archived
const DONE = ['success', 'failure', 'cancelled', 'skipped']

interface Step { name: string, result: string | null, startedAt: string | null, stoppedAt: string | null, logIndex: number, logLength: number }
interface Job { id: number, key: string, name: string, needs: string[], runsOn: string[], status: string, runner: string | null, steps: Step[], logLines: number, startedAt: string | null, stoppedAt: string | null }
interface Artifact { id: number, name: string, size: number, expiresAt: string }
interface Run { number: number, workflow: string, name: string, event: string, ref: string, sha: string, title: string, actor: string | null, status: string, createdAt: string, startedAt: string | null, stoppedAt: string | null, pull: number | null, jobs: Job[], artifacts: Artifact[] }
const { data: run, error, refresh } = await useFetch<Run>(() => `${api}/runs/${route.params.number}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
useHead({ title: () => `${run.value?.title || run.value?.name} #${route.params.number} · Actions · ${owner}/${name}` })
useIntervalFn(() => run.value && !DONE.includes(run.value.status) && refresh(), 2000)

const job = computed(() => run.value?.jobs.find(j => j.id === Number(route.query.job)) ?? run.value?.jobs[0])
const took = (from: string | null, to: string | null) => from ? runDuration(((to ? Date.parse(to) : Date.now()) - Date.parse(from)) / 1000) : ''

// The job's log, line by line, kept and added to as the job writes more.
const lines = ref<{ time: string, text: string }[]>([])
let logOf = 0
async function loadLog() {
  const j = job.value
  if (!j)
    return
  if (logOf !== j.id) {
    lines.value = []
    logOf = j.id
  }
  if (lines.value.length >= j.logLines)
    return
  const got = await $fetch<{ from: number, lines: { time: string, text: string }[] }>(`${api}/jobs/${j.id}/log`, { query: { from: lines.value.length } }).catch(() => undefined)
  if (got && logOf === j.id && got.from === lines.value.length)
    lines.value.push(...got.lines)
}
onMounted(() => watch(() => [job.value?.id, job.value?.logLines], loadLog, { immediate: true }))

// The log in parts: what the runner did before the first step, each step's lines, what it did after the last.
// Colour codes and the runner's ::group:: markers out.
// eslint-disable-next-line no-control-regex -- the escape character starts the colour codes being taken out
const clean = (text: string) => text.replace(/\x1B\[[\d;]*[A-Z]/gi, '').replace(/^::group::/, '')
const sections = computed(() => {
  const j = job.value
  if (!j)
    return []
  const steps = j.steps.map((s, i) => ({ key: `s${i}`, name: s.name, status: s.result ?? (s.startedAt ? 'running' : 'blocked'), from: s.logIndex, to: s.logIndex + s.logLength, took: took(s.startedAt, s.stoppedAt) }))
  const first = steps[0]?.from ?? j.logLines
  const last = steps.at(-1)?.to ?? j.logLines
  return [
    ...(first > 0 ? [{ key: 'setup', name: t('Set up job'), status: j.steps.length ? 'success' : j.status, from: 0, to: first, took: '' }] : []),
    ...steps,
    ...(j.logLines > last ? [{ key: 'complete', name: t('Complete job'), status: DONE.includes(j.status) ? j.status : 'running', from: last, to: j.logLines, took: '' }] : []),
  ]
})
const open = ref(new Set<string>())
// A failed or running step opens by itself.
watch(sections, list => list.filter(s => s.status === 'failure' || s.status === 'running').forEach(s => open.value.add(s.key)), { immediate: true })
const toggle = (key: string) => open.value.has(key) ? open.value.delete(key) : open.value.add(key)
const textOf = (from: number, to: number) => lines.value.slice(from, to).map((l, i) => ({ ...l, n: from + i + 1 })).filter(l => l.text !== '::endgroup::')

// What the jobs kept (upload-artifact): a zip each, until their days are up.
async function deleteArtifact(a: Artifact) {
  await $fetch(`${api}/artifacts/${a.id}`, { method: 'DELETE' }).catch(toast.error)
  await refresh()
}

async function act(action: 'cancel' | 'rerun') {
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
  <div class="overflow-auto">
    <div v-if="run" class="page-container py-6 flex flex-col gap-4">
      <div class="flex flex-wrap items-start gap-3">
        <run-status :status="run.status" size="28" class="mt-1" />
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
          <v-btn v-if="!DONE.includes(run.status)" :prepend-icon="mdiCancel" variant="tonal" :text="tg('Cancel')" @click="act('cancel')" />
          <v-btn v-else :prepend-icon="mdiRefresh" variant="tonal" :text="t('Run again')" @click="act('rerun')" />
        </template>
      </div>

      <div class="grid gap-4 md:grid-cols-[16rem_1fr]">
        <div class="flex flex-col gap-4 self-start min-w-0">
          <v-card variant="outlined" class="border-outline-variant">
            <v-list density="compact" nav>
              <v-list-item
                v-for="j in run.jobs" :key="j.id" :to="{ path: route.path, query: { job: j.id } }" :active="j.id === job?.id"
                :title="j.name" :subtitle="took(j.startedAt, j.stoppedAt)" replace
              >
                <template #prepend>
                  <run-status :status="j.status" class="mr-2" />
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
                <v-btn v-if="canWrite" :icon="mdiDeleteOutline" variant="text" size="small" density="comfortable" :aria-label="tg('Delete {name}', { name: a.name })" @click="deleteArtifact(a)" />
              </div>
            </div>
          </v-card>
        </div>

        <v-card v-if="job" variant="outlined" class="border-outline-variant min-w-0">
          <v-card-item>
            <v-card-title class="flex items-center gap-2">
              <run-status :status="job.status" />{{ job.name }}
            </v-card-title>
            <v-card-subtitle>
              <template v-if="job.status === 'blocked'">
                {{ t('Waits for {jobs}', { jobs: job.needs.join(', ') }) }}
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
          </v-card-item>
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
                <pre v-if="open.has(s.key)" class="font-code text-body-small bg-surface-container mx-4 mb-2 rounded p-2 overflow-x-auto"><span
                  v-for="l in textOf(s.from, s.to)" :key="l.n" class="block whitespace-pre-wrap break-all" :class="{ 'font-bold': l.text.startsWith('::group::') }"
                ><span class="inline-block w-12 select-none text-right pr-3 text-medium-emphasis">{{ l.n }}</span>{{ clean(l.text) }}</span><span
                  v-if="lines.length < s.to" class="text-medium-emphasis"
                >…</span></pre>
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

<i18n lang="json">
{
  "en": {
    "Artifacts": "Artifacts",
    "Cancelled before it started.": "Cancelled before it started.",
    "Complete job": "Complete job",
    "Download {name}.zip": "Download {name}.zip",
    "No log yet.": "No log yet.",
    "On {runner}": "On {runner}",
    "Run again": "Run again",
    "Set up job": "Set up job",
    "Skipped: a job it needs didn't succeed.": "Skipped: a job it needs didn't succeed.",
    "Waiting for a runner with {labels}": "Waiting for a runner with {labels}",
    "Waits for {jobs}": "Waits for {jobs}",
    "any label": "any label",
    "until {date}": "until {date}"
  },
  "sl": {
    "Artifacts": "Artefakti",
    "Cancelled before it started.": "Preklicano pred začetkom.",
    "Complete job": "Dokončaj opravilo",
    "Download {name}.zip": "Prenesi {name}.zip",
    "No log yet.": "Še ni dnevnika.",
    "On {runner}": "Na {runner}",
    "Run again": "Zaženi znova",
    "Set up job": "Priprava opravila",
    "Skipped: a job it needs didn't succeed.": "Preskočeno: opravilo, ki ga potrebuje, ni uspelo.",
    "Waiting for a runner with {labels}": "Čaka na izvajalca z {labels}",
    "Waits for {jobs}": "Čaka na {jobs}",
    "any label": "katera koli oznaka",
    "until {date}": "do {date}"
  }
}
</i18n>
