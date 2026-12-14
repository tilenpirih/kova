<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiPlay, mdiPlayCircleOutline, mdiRunFast } from '@mdi/js'

// /owner/repo/actions: CI runs, newest first (server/utils/actions.ts), ?workflow=<file> for one workflow's; its
// workflows beside them, those with workflow_dispatch runnable from here. Refreshes while something is unfinished.
const props = defineProps<{ repo: Repo }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}/actions`
const route = useRoute()
const dates = useDates()
const canWrite = props.repo.access !== 'read' && !props.repo.archived
useHead({ title: () => `Actions · ${owner}/${name}` })

interface Run { id: number, number: number, workflow: string, name: string, event: string, ref: string, sha: string, title: string, actor: string | null, status: string, createdAt: string, startedAt: string | null, stoppedAt: string | null }
interface WorkflowFile { path: string, name: string, error: string | null, dispatch: boolean, inputs: Record<string, { description?: string, default?: string }> }
const query = computed(() => ({ workflow: route.query.workflow, page: route.query.page }))
const { data, refresh } = await useFetch<{ runs: Run[], more: boolean, branch: string | null, workflows: WorkflowFile[], runners: boolean }>(`${api}/runs`, { query })
const busy = computed(() => data.value?.runs.some(r => r.status === 'waiting' || r.status === 'running'))
useIntervalFn(() => busy.value && refresh(), 5000)

const page = computed(() => Math.max(1, Number(route.query.page) || 1))
const at = (q: Record<string, string | undefined>) => ({ path: route.path, query: { ...route.query, ...q } })
const refName = (ref: string) => ref.replace(/^refs\/(?:heads|tags)\//, '').replace(/^refs\/pull\/(\d+)\/head$/, '#$1')
const took = (r: Run) => r.startedAt && r.stoppedAt ? runDuration((Date.parse(r.stoppedAt) - Date.parse(r.startedAt)) / 1000) : ''

// Run workflow: a branch, and the workflow's inputs.
const dispatching = ref<WorkflowFile>()
const form = reactive({ branch: '', inputs: {} as Record<string, string> })
const sending = ref(false)
function openDispatch(w: WorkflowFile) {
  dispatching.value = w
  form.branch = data.value?.branch ?? props.repo.branches[0] ?? ''
  form.inputs = Object.fromEntries(Object.entries(w.inputs).map(([k, v]) => [k, String(v?.default ?? '')]))
}
async function dispatch() {
  sending.value = true
  try {
    const { number } = await $fetch<{ number: number }>(`${api}/dispatch`, { method: 'POST', body: { workflow: dispatching.value!.path, ...form } })
    dispatching.value = undefined
    await navigateTo(`/${owner}/${name}/actions/runs/${number}`)
  }
  catch (e) {
    toast.error(e)
  }
  sending.value = false
}
</script>

<template>
  <div class="overflow-auto">
    <div v-if="data" class="page-container py-6 grid gap-6 md:grid-cols-[15rem_1fr]">
      <aside class="flex flex-col gap-1">
        <v-list density="compact" nav class="py-0">
          <v-list-item :to="at({ workflow: undefined, page: undefined })" :active="!route.query.workflow" :title="t('All workflows')" exact />
          <v-list-item
            v-for="w in data.workflows" :key="w.path" :to="at({ workflow: w.path, page: undefined })" :active="route.query.workflow === w.path"
            :title="w.name" :subtitle="w.error ? t('Can\'t be read: {error}', { error: w.error }) : undefined"
          >
            <template v-if="w.dispatch && canWrite && data.runners" #append>
              <v-btn :icon="mdiPlay" size="x-small" variant="text" :aria-label="t('Run {name}', { name: w.name })" :title="t('Run workflow')" @click.prevent.stop="openDispatch(w)" />
            </template>
          </v-list-item>
        </v-list>
      </aside>

      <div class="flex flex-col gap-3 min-w-0">
        <v-alert v-if="!data.runners" type="info" variant="tonal" density="compact" class="flex-none">
          {{ t('No runner has registered with this site yet, so workflows don\'t start. A site admin adds one in Site administration → Runners.') }}
        </v-alert>
        <v-empty-state
          v-if="!data.runs.length" :icon="data.workflows.length ? mdiRunFast : mdiPlayCircleOutline"
          :headline="data.workflows.length ? t('No runs yet') : t('No workflows')"
          :text="data.workflows.length ? t('They start when someone pushes or opens a pull request, as each workflow\'s on: says.') : t('Add GitHub Actions workflows (YAML) to .forgejo/workflows, .gitea/workflows or .github/workflows.')"
        />
        <v-card v-else variant="outlined" class="border-outline-variant">
          <v-list class="py-0">
            <v-list-item v-for="r in data.runs" :key="r.id" :to="`/${owner}/${name}/actions/runs/${r.number}`" lines="two" class="hairline-b">
              <template #prepend>
                <run-status :status="r.status" class="mr-3" />
              </template>
              <v-list-item-title class="font-medium">
                {{ r.title || r.name }}
              </v-list-item-title>
              <v-list-item-subtitle>
                {{ r.name }} #{{ r.number }} ·

                <i18n-t tag="span" scope="global" keypath="{event} on {ref}">
                  <template #event>
                    {{ r.event.replace('_', ' ') }}
                  </template>
                  <template #ref>
                    <code>{{ refName(r.ref) }}</code>
                  </template>
                </i18n-t><template v-if="r.actor">
                  {{ t('by {actor}', { actor: r.actor }) }}
                </template>
              </v-list-item-subtitle>
              <template #append>
                <div class="text-right text-body-small text-medium-emphasis hidden sm:block">
                  <div :title="dates.datetime(r.createdAt)">
                    {{ dates.ago(r.createdAt) }}
                  </div>
                  <div>{{ took(r) }}</div>
                </div>
              </template>
            </v-list-item>
          </v-list>
        </v-card>
        <div v-if="page > 1 || data.more" class="flex justify-between">
          <v-btn v-if="page > 1" variant="text" :text="t('Newer')" :to="at({ page: page > 2 ? String(page - 1) : undefined })" />
          <v-spacer />
          <v-btn v-if="data.more" variant="text" :text="t('Older')" :to="at({ page: String(page + 1) })" />
        </div>
      </div>

      <v-dialog :model-value="!!dispatching" max-width="480" @update:model-value="open => !open && (dispatching = undefined)">
        <v-card v-if="dispatching" :title="t('Run {name}', { name: dispatching.name })">
          <v-form class="flex flex-col gap-3 px-6" @submit.prevent="dispatch">
            <v-select v-model="form.branch" :items="repo.branches" :label="t('Branch')" />
            <v-text-field v-for="(input, key) in dispatching.inputs" :key="key" v-model="form.inputs[key]" :label="String(key)" :hint="input?.description" persistent-hint />
            <button type="submit" hidden />
          </v-form>
          <v-card-actions>
            <v-spacer />
            <v-btn :text="tg('Cancel')" @click="dispatching = undefined" />
            <v-btn color="primary" variant="flat" :loading="sending" :prepend-icon="mdiPlay" :text="t('Run')" @click="dispatch" />
          </v-card-actions>
        </v-card>
      </v-dialog>
    </div>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Add GitHub Actions workflows (YAML) to .forgejo/workflows, .gitea/workflows or .github/workflows.": "Add GitHub Actions workflows (YAML) to .forgejo/workflows, .gitea/workflows or .github/workflows.",
    "All workflows": "All workflows",
    "Branch": "Branch",
    "Can't be read: {error}": "Can't be read: {error}",
    "Newer": "Newer",
    "No runner has registered with this site yet, so workflows don't start. A site admin adds one in Site administration → Runners.": "No runner has registered with this site yet, so workflows don't start. A site admin adds one in Site administration → Runners.",
    "No runs yet": "No runs yet",
    "No workflows": "No workflows",
    "Older": "Older",
    "Run": "Run",
    "Run workflow": "Run workflow",
    "Run {name}": "Run {name}",
    "They start when someone pushes or opens a pull request, as each workflow's on: says.": "They start when someone pushes or opens a pull request, as each workflow's on: says.",
    "by {actor}": "by {actor}"
  },
  "sl": {
    "Add GitHub Actions workflows (YAML) to .forgejo/workflows, .gitea/workflows or .github/workflows.": "Dodajte delovne tokove GitHub Actions (YAML) v .forgejo/workflows, .gitea/workflows ali .github/workflows.",
    "All workflows": "Vsi delovni tokovi",
    "Branch": "Veja",
    "Can't be read: {error}": "Ni mogoče prebrati: {error}",
    "Newer": "Novejše",
    "No runner has registered with this site yet, so workflows don't start. A site admin adds one in Site administration → Runners.": "Pri tej strani se še ni registriral noben izvajalec, zato se delovni tokovi ne začnejo. Skrbnik strani ga doda v Skrbništvo strani → Izvajalci.",
    "No runs yet": "Še ni zagonov",
    "No workflows": "Ni delovnih tokov",
    "Older": "Starejše",
    "Run": "Zaženi",
    "Run workflow": "Zaženi delovni tok",
    "Run {name}": "Zaženi {name}",
    "They start when someone pushes or opens a pull request, as each workflow's on: says.": "Začnejo se, ko nekdo potisne ali odpre zahtevo za združitev, kot pove on: vsakega delovnega toka.",
    "by {actor}": "zagnal/-a {actor}"
  }
}
</i18n>
