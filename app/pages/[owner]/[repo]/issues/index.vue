<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { IssueSummary, Label } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiCheckCircleOutline, mdiCommentOutline, mdiDeleteOutline, mdiMagnify, mdiPlus, mdiTagOutline, mdiTimerOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
const route = useRoute()
const router = useRouter()
const user = useUser()
useHead({ title: () => `Issues · ${owner}/${name}` })

// Filters live in the URL, so a filtered list can be linked and survives a reload.
const filter = computed(() => ({ state: String(route.query.state ?? 'open'), label: route.query.label ? String(route.query.label) : undefined, q: route.query.q ? String(route.query.q) : undefined }))
const setFilter = (change: Record<string, string | undefined>) => router.replace({ query: { ...route.query, ...change } })
const { data } = await useFetch<{ counts: { open: number, closed: number }, issues: IssueSummary[] }>(`${api}/issues`, { query: filter })
const { data: labels, refresh: refreshLabels } = await useFetch<(Label & { issues: number })[]>(`${api}/labels`)
const search = ref(filter.value.q ?? '')
const canWrite = computed(() => props.repo.access !== 'read')

// Labels, managed in a dialog by people with write access.
const labelDialog = ref(false)
const labelForm = reactive({ id: undefined as number | undefined, name: '', color: '#3f51b5', description: '' })
const labelError = ref('')
async function saveLabel(body: object) {
  labelError.value = ''
  try {
    await $fetch(`${api}/labels`, { method: 'POST', body })
    Object.assign(labelForm, { id: undefined, name: '', color: '#3f51b5', description: '' })
    await refreshLabels()
  }
  catch (e) {
    labelError.value = errorMessage(e)
  }
}
async function deleteLabel(id: number) {
  await $fetch(`${api}/labels/${id}`, { method: 'DELETE' })
  await refreshLabels()
}
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-4 flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <v-btn-toggle :model-value="filter.state" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="(state: string) => setFilter({ state })">
          <v-btn value="open" :prepend-icon="mdiAlertCircleOutline" :text="`${data?.counts.open ?? 0} Open`" />
          <v-btn value="closed" :prepend-icon="mdiCheckCircleOutline" :text="`${data?.counts.closed ?? 0} Closed`" />
        </v-btn-toggle>
        <v-text-field
          v-model="search" :prepend-inner-icon="mdiMagnify" placeholder="Search titles" density="compact" hide-details clearable class="w-full sm:w-auto sm:min-w-56 sm:max-w-96"
          @keyup.enter="setFilter({ q: search || undefined })" @click:clear="setFilter({ q: undefined })"
        />
        <v-select
          :model-value="filter.label ? Number(filter.label) : null" :items="labels ?? []" item-title="name" item-value="id" placeholder="Label"
          :prepend-inner-icon="mdiTagOutline" density="compact" hide-details clearable class="max-w-56"
          @update:model-value="(label: number | null) => setFilter({ label: label ? String(label) : undefined })"
        >
          <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :title="undefined">
              <issue-label :name="item.name" :color="item.color" />
            </v-list-item>
          </template>
        </v-select>
        <v-spacer />
        <v-btn v-if="canWrite" :prepend-icon="mdiTagOutline" variant="outlined" text="Labels" @click="labelDialog = true" />
        <v-btn v-if="user" :to="repoPath(owner, name, 'issues', 'new')" :prepend-icon="mdiPlus" color="primary" text="New issue" />
      </div>

      <v-card v-if="data?.issues.length" variant="outlined" class="border-outline-variant">
        <v-list class="py-0">
          <v-list-item v-for="i in data.issues" :key="i.number" :to="repoPath(owner, name, 'issues', String(i.number))" class="hairline-b py-2">
            <template #prepend>
              <v-icon :icon="i.state === 'open' ? mdiAlertCircleOutline : mdiCheckCircleOutline" :color="i.state === 'open' ? 'success' : 'tertiary'" />
            </template>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-title-small">{{ i.title }}</span>
              <issue-label v-for="l in i.labels" :key="l.id" :name="l.name" :color="l.color" size="small" />
            </div>
            <div class="text-body-small text-medium-emphasis mt-1">
              #{{ i.number }} opened {{ timeAgo(i.createdAt) }} by {{ i.author ?? 'someone' }}
              <template v-if="i.milestone">
                · {{ i.milestone.title }}
              </template>
            </div>
            <template #append>
              <div class="flex items-center gap-3 text-body-small text-medium-emphasis">
                <span v-if="i.spentSeconds" class="hidden sm:flex items-center gap-1" title="Time tracked"><v-icon :icon="mdiTimerOutline" size="16" />{{ formatDuration(i.spentSeconds) }}</span>
                <v-avatar v-if="i.assignee" color="primary" size="24" class="text-label-small" :title="`Assigned to ${i.assignee}`">
                  {{ i.assignee[0]!.toUpperCase() }}
                </v-avatar>
                <span v-if="i.comments" class="hidden sm:flex items-center gap-1"><v-icon :icon="mdiCommentOutline" size="16" />{{ i.comments }}</span>
              </div>
            </template>
          </v-list-item>
        </v-list>
      </v-card>
      <v-empty-state v-else :icon="mdiCheckCircleOutline" :headline="filter.state === 'open' ? 'No open issues' : 'Nothing here'" />
    </div>

    <v-dialog v-model="labelDialog" max-width="640">
      <v-card title="Labels">
        <div class="flex flex-col gap-3 px-4 pb-4">
          <v-alert v-if="labelError" type="error" variant="tonal" density="compact" :text="labelError" />
          <v-list density="compact" class="py-0">
            <v-list-item v-for="l in labels" :key="l.id" @click="Object.assign(labelForm, { id: l.id, name: l.name, color: l.color, description: l.description })">
              <div class="flex items-center gap-3">
                <issue-label :name="l.name" :color="l.color" />
                <span class="text-body-small text-medium-emphasis">{{ l.description }}</span>
              </div>
              <template #append>
                <span class="text-body-small text-medium-emphasis mr-2">{{ l.issues }} open</span>
                <v-btn :icon="mdiDeleteOutline" size="small" variant="text" :aria-label="`Delete ${l.name}`" @click.stop="deleteLabel(l.id)" />
              </template>
            </v-list-item>
          </v-list>
          <v-btn v-if="!labels?.length" variant="tonal" text="Add the starting set (bug, feature, …)" @click="saveLabel({ defaults: true })" />
          <v-form class="flex flex-wrap items-center gap-2" @submit.prevent="saveLabel(labelForm)">
            <input v-model="labelForm.color" type="color" aria-label="Colour" class="w-10 h-10 rounded cursor-pointer border-0 bg-transparent">
            <v-text-field v-model="labelForm.name" label="Name" density="compact" hide-details class="min-w-36" />
            <v-text-field v-model="labelForm.description" label="Description" density="compact" hide-details class="min-w-48" />
            <v-btn type="submit" color="primary" :disabled="!labelForm.name" :text="labelForm.id ? 'Save' : 'Add'" />
          </v-form>
        </div>
      </v-card>
    </v-dialog>
  </div>
</template>
