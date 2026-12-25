<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiContentCopy, mdiPlay, mdiPlayCircleOutline, mdiRunFast } from '@mdi/js'

// /owner/repo/actions: CI runs, newest first (server/utils/actions.ts), ?workflow=<file> for one workflow's; its
// workflows beside them, those with workflow_dispatch runnable from here. Refreshes while something is unfinished.
const props = defineProps<{ repo: Repo }>()

const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}/actions`
const route = useRoute()
const dates = useDates()
const canWrite = props.repo.access !== 'read' && !props.repo.archived
useHead({ title: () => `${t('Actions')} · ${owner}/${name}` })

interface Run { id: number, number: number, workflow: string, name: string, event: string, ref: string, sha: string, title: string, actor: string | null, status: string, held: number, queued: number, createdAt: string, startedAt: string | null, stoppedAt: string | null }
interface WorkflowFile { path: string, name: string, error: string | null, dispatch: boolean, inputs: Record<string, { description?: string, default?: string }> }
const query = computed(() => ({ workflow: route.query.workflow, page: route.query.page }))
const { data, refresh } = await useLiveFetch<{ runs: Run[], more: boolean, branch: string | null, workflows: WorkflowFile[], runners: boolean }>(`${api}/runs`, { query })
const busy = computed(() => data.value?.runs.some(r => r.status === 'waiting' || r.status === 'running'))
useRefreshWhile(refresh, () => !!busy.value, 5)
useRefreshOnReturn(refresh)

const page = computed(() => Math.max(1, Number(route.query.page) || 1))
const at = (q: Record<string, string | undefined>) => ({ path: route.path, query: { ...route.query, ...q } })
const refName = (ref: string) => ref.replace(/^refs\/(?:heads|tags)\//, '').replace(/^refs\/pull\/(\d+)\/head$/, '#$1')
const took = (r: Run) => r.startedAt && r.stoppedAt ? runDuration((Date.parse(r.stoppedAt) - Date.parse(r.startedAt)) / 1000) : ''

// One workflow's badge, for a README: as it looks now, and the markdown for it.
const chosen = computed(() => data.value?.workflows.find(w => w.path === route.query.workflow))
const badge = computed(() => chosen.value && `/${owner}/${name}/actions/workflows/${encodeURIComponent(chosen.value.path.split('/').at(-1)!)}/badge.svg`)
const { origin } = useRequestURL()
const { copy } = useClipboard({ legacy: true })
async function copyBadge() {
  const { name: title, path } = chosen.value!
  await copy(`[![${title.replace(/[[\]\\]/g, '\\$&')}](${origin}${badge.value})](${origin}/${owner}/${name}/actions?workflow=${encodeURIComponent(path)})`)
  toast.success(t('Copied: paste it into a README'))
}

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
    <div v-if="data" class="page-container py-6 grid gap-6 md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside class="flex flex-col gap-1">
        <v-list density="compact" nav class="py-0" role="group">
          <v-list-item :to="at({ workflow: undefined, page: undefined })" :active="!route.query.workflow" :title="t('All workflows')" exact />
          <v-list-item
            v-for="w in data.workflows" :key="w.path" :to="at({ workflow: w.path, page: undefined })" :active="route.query.workflow === w.path"
            :title="w.name" :subtitle="w.error ? t('Doesn\'t run: {error}', { error: w.error }) : undefined" class="[&_.v-list-item-subtitle]:line-clamp-none [&_.v-list-item-subtitle]:break-words"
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
        <div v-if="chosen && !chosen.error" class="flex items-center justify-end gap-1">
          <img :src="badge" :alt="t('Badge')" height="20">
          <v-btn :icon="mdiContentCopy" size="small" variant="text" :title="t('Copy the badge\'s markdown')" :aria-label="t('Copy the badge\'s markdown')" @click="copyBadge" />
        </div>
        <v-empty-state
          v-if="!data.runs.length" :icon="data.workflows.length ? mdiRunFast : mdiPlayCircleOutline"
          :headline="data.workflows.length ? t('No runs yet') : t('No workflows')"
          :text="data.workflows.length ? t('They start when someone pushes or opens a pull request, as each workflow\'s on: says.') : t('Add GitHub Actions workflows (YAML) to .forgejo/workflows, .gitea/workflows or .github/workflows.')"
        />
        <v-card v-else variant="outlined" class="border-outline-variant">
          <v-list class="py-0" role="group">
            <v-list-item v-for="r in data.runs" :key="r.id" :to="`/${owner}/${name}/actions/runs/${r.number}`" lines="two" class="hairline-b">
              <template #prepend>
                <run-status :status="r.held ? 'held' : r.queued ? 'queued' : r.status" class="mr-3" />
              </template>
              <v-list-item-title class="font-medium">
                {{ r.title || r.name }}
              </v-list-item-title>
              <v-list-item-subtitle>
                {{ r.name }} #{{ r.number }} ·

                <i18n-t tag="span" keypath="{event} on {ref}">
                  <template #event>
                    {{ r.event.replace('_', ' ') }}
                  </template>
                  <template #ref>
                    <code>{{ refName(r.ref) }}</code>
                  </template>
                </i18n-t><span v-if="r.actor" class="ml-1">{{ t('by {actor}', { actor: r.actor }) }}</span>
                <!-- Phones: when it ran under it, not beside it. -->
                <span class="sm:hidden"> · {{ dates.ago(r.createdAt) }}</span>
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
            <pick-list v-model="form.branch" :items="repo.branches" :label="t('Branch')" />
            <v-text-field v-for="(input, key) in dispatching.inputs" :key="key" v-model="form.inputs[key]" :label="String(key)" :hint="input?.description" persistent-hint />
            <button type="submit" hidden />
          </v-form>
          <v-card-actions>
            <v-spacer />
            <v-btn :text="t('Cancel')" @click="dispatching = undefined" />
            <v-btn color="primary" variant="flat" :loading="sending" :prepend-icon="mdiPlay" :text="t('Run')" @click="dispatch" />
          </v-card-actions>
        </v-card>
      </v-dialog>
    </div>
  </div>
</template>
