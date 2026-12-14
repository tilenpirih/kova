<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { IssueSummary, Label, Milestone } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiArrowRight, mdiCheckCircleOutline, mdiDeleteOutline, mdiFlagOutline, mdiMagnify, mdiPlus, mdiTagOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
const route = useRoute()
const router = useRouter()
const user = useUser()
useHead({ title: () => `Issues · ${owner}/${name}` })

// Filters live in the URL, so a filtered list can be linked and survives a reload.
const filter = computed(() => ({
  state: String(route.query.state ?? 'open'),
  label: route.query.label ? String(route.query.label) : undefined,
  milestone: route.query.milestone ? String(route.query.milestone) : undefined,
  q: route.query.q ? String(route.query.q) : undefined,
  page: route.query.page ? String(route.query.page) : undefined,
}))
// Another filter starts again at the first page.
const setFilter = (change: Record<string, string | undefined>) => router.replace({ query: { ...route.query, page: undefined, ...change } })
// The label by its name in the URL (?label=bug), so a filtered list's link says what it shows.
const { data } = await useFetch<{ counts: { open: number, closed: number }, pages: number, issues: IssueSummary[] }>(`${api}/issues`, { query: computed(() => ({ ...filter.value, label: undefined, labels: filter.value.label })) })
const { data: labels, refresh: refreshLabels } = await useFetch<(Label & { issues: number, removeOnClose: boolean })[]>(`${api}/labels`)
const { data: milestones } = await useFetch<Milestone[]>(`${api}/milestones`, { query: { state: 'all' } })
const search = ref(filter.value.q ?? '')
const filtered = computed(() => !!(filter.value.label || filter.value.milestone || filter.value.q))
const canWrite = computed(() => props.repo.access !== 'read')

// Labels, managed in a dialog by people with write access.
const labelDialog = ref(false)
const labelForm = reactive({ id: undefined as number | undefined, name: '', color: '#3f51b5', description: '', removeOnClose: false })
const labelError = ref('')
async function saveLabel(body: object) {
  labelError.value = ''
  try {
    await $fetch(`${api}/labels`, { method: 'POST', body })
    Object.assign(labelForm, { id: undefined, name: '', color: '#3f51b5', description: '', removeOnClose: false })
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
    <div class="page-container py-6 flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <v-btn-toggle :model-value="filter.state" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="(state: string) => setFilter({ state })">
          <v-btn value="open" :prepend-icon="mdiAlertCircleOutline" :text="tg('{count} Open', { count: data?.counts.open ?? 0 })" />
          <v-btn value="closed" :prepend-icon="mdiCheckCircleOutline" :text="tg('{count} Closed', { count: data?.counts.closed ?? 0 })" />
        </v-btn-toggle>
        <v-text-field
          v-model="search" :prepend-inner-icon="mdiMagnify" :placeholder="t('Search titles')" density="compact" hide-details clearable class="w-full sm:basis-56 sm:max-w-96"
          @keyup.enter="setFilter({ q: search || undefined })" @click:clear="setFilter({ q: undefined })"
        />
        <v-select
          :model-value="filter.label ?? null" :items="labels ?? []" item-title="name" item-value="name" :placeholder="t('Label')"
          :prepend-inner-icon="mdiTagOutline" density="compact" hide-details clearable class="min-w-36 flex-1 sm:flex-none sm:w-48"
          @update:model-value="(label: string | null) => setFilter({ label: label || undefined })"
        >
          <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :title="undefined">
              <issue-label :name="item.name" :color="item.color" />
            </v-list-item>
          </template>
        </v-select>
        <v-select
          v-if="milestones?.length" :model-value="filter.milestone ? Number(filter.milestone) : null" :items="milestones" item-title="title" item-value="id"
          :placeholder="t('Milestone')" :prepend-inner-icon="mdiFlagOutline" density="compact" hide-details clearable class="min-w-36 flex-1 sm:flex-none sm:w-48"
          @update:model-value="(milestone: number | null) => setFilter({ milestone: milestone ? String(milestone) : undefined })"
        >
          <!-- The way to the milestones page once this filter has taken the button's place. -->
          <template #append-item>
            <v-divider />
            <v-list-item :to="repoPath(owner, name, 'milestones')" :append-icon="mdiArrowRight" :title="t('All milestones')" />
          </template>
        </v-select>
        <!-- Together, at the end of the row or as one under it. -->
        <div class="flex items-center gap-2 ml-auto">
          <v-btn v-if="!milestones?.length" :to="repoPath(owner, name, 'milestones')" :prepend-icon="mdiFlagOutline" variant="outlined" class="icon-on-phone" :text="t('Milestones')" :aria-label="t('Milestones')" />
          <v-btn v-if="canWrite" :prepend-icon="mdiTagOutline" variant="outlined" class="icon-on-phone" :text="tg('Labels')" :aria-label="tg('Labels')" @click="labelDialog = true" />
          <v-btn v-if="user" :to="repoPath(owner, name, 'issues', 'new')" :prepend-icon="mdiPlus" color="primary" :text="t('New issue')" />
        </div>
      </div>

      <template v-if="data?.issues.length">
        <v-card variant="outlined" class="border-outline-variant">
          <v-list class="py-0">
            <issue-row v-for="i in data.issues" :key="i.number" :issue="i" />
          </v-list>
        </v-card>
        <list-pages :pages="data.pages" />
      </template>
      <v-empty-state
        v-else-if="data" :icon="filtered ? mdiMagnify : mdiCheckCircleOutline"
        :headline="filtered ? (filter.state === 'open' ? t('No open issues match') : t('No closed issues match')) : filter.state === 'open' ? t('No open issues') : t('No closed issues')"
        :text="filtered ? undefined : filter.state === 'open' && user ? t('Report a bug, or write down something to do.') : undefined"
      >
        <template v-if="filtered" #actions>
          <v-btn variant="outlined" :text="t('Clear filters')" @click="search = ''; setFilter({ label: undefined, milestone: undefined, q: undefined })" />
        </template>
      </v-empty-state>
    </div>

    <v-dialog v-model="labelDialog" max-width="640">
      <v-card :title="tg('Labels')">
        <div class="flex flex-col gap-3 px-4 pb-4">
          <v-alert v-if="labelError" type="error" variant="tonal" density="compact" :text="labelError" />
          <v-list density="compact" class="py-0">
            <v-list-item v-for="l in labels" :key="l.id" @click="Object.assign(labelForm, { id: l.id, name: l.name, color: l.color, description: l.description, removeOnClose: l.removeOnClose })">
              <!-- The description under the label on phones, beside it where there's room. -->
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <issue-label :name="l.name" :color="l.color" />
                <span class="text-body-small text-medium-emphasis min-w-40 flex-1">
                  {{ l.description }}<template v-if="l.removeOnClose">{{ l.description ? ' · ' : '' }}{{ t('comes off when closed') }}</template>
                </span>
              </div>
              <template #append>
                <span class="text-body-small text-medium-emphasis mr-2 whitespace-nowrap">{{ t('{issues} open', { issues: l.issues }) }}</span>
                <v-btn :icon="mdiDeleteOutline" size="small" variant="text" :aria-label="tg('Delete {name}', { name: l.name })" @click.stop="deleteLabel(l.id)" />
              </template>
            </v-list-item>
          </v-list>
          <v-btn v-if="!labels?.length" variant="tonal" :text="t('Add the starting set (bug, feature, …)')" @click="saveLabel({ defaults: true })" />
          <v-form class="flex flex-wrap items-center gap-2" @submit.prevent="saveLabel(labelForm)">
            <input v-model="labelForm.color" type="color" :aria-label="t('Colour')" class="w-10 h-10 rounded cursor-pointer border-0 bg-transparent">
            <v-text-field v-model="labelForm.name" :label="tg('Name')" density="compact" hide-details class="min-w-36" />
            <v-text-field v-model="labelForm.description" :label="tg('Description')" density="compact" hide-details class="min-w-48" />
            <v-checkbox
              v-model="labelForm.removeOnClose" :label="t('Comes off when closed')" density="compact" hide-details
              :title="t('For labels such as “in progress”: closing the issue takes it off')"
            />
            <v-btn type="submit" color="primary" :disabled="!labelForm.name" :text="labelForm.id ? tg('Save') : tg('Add')" />
          </v-form>
        </div>
      </v-card>
    </v-dialog>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Add the starting set (bug, feature, …)": "Add the starting set (bug, feature, …)",
    "All milestones": "All milestones",
    "Clear filters": "Clear filters",
    "Colour": "Colour",
    "Comes off when closed": "Comes off when closed",
    "For labels such as “in progress”: closing the issue takes it off": "For labels such as “in progress”: closing the issue takes it off",
    "Label": "Label",
    "Milestone": "Milestone",
    "Milestones": "Milestones",
    "New issue": "New issue",
    "No closed issues": "No closed issues",
    "No closed issues match": "No closed issues match",
    "No open issues": "No open issues",
    "No open issues match": "No open issues match",
    "Report a bug, or write down something to do.": "Report a bug, or write down something to do.",
    "Search titles": "Search titles",
    "comes off when closed": "comes off when closed",
    "{issues} open": "{issues} open"
  },
  "sl": {
    "Add the starting set (bug, feature, …)": "Dodaj začetni nabor (bug, feature, …)",
    "All milestones": "Vsi mejniki",
    "Clear filters": "Počisti filtre",
    "Colour": "Barva",
    "Comes off when closed": "Odstrani se ob zaprtju",
    "For labels such as “in progress”: closing the issue takes it off": "Za oznake, kot je »v delu«: ob zaprtju zadeve se odstrani",
    "Label": "Oznaka",
    "Milestone": "Mejnik",
    "Milestones": "Mejniki",
    "New issue": "Nova zadeva",
    "No closed issues": "Ni zaprtih zadev",
    "No closed issues match": "Nobena zaprta zadeva se ne ujema",
    "No open issues": "Ni odprtih zadev",
    "No open issues match": "Nobena odprta zadeva se ne ujema",
    "Report a bug, or write down something to do.": "Prijavite napako ali zapišite, kaj je treba narediti.",
    "Search titles": "Išči po naslovih",
    "comes off when closed": "se odstrani ob zaprtju",
    "{issues} open": "odprtih: {issues}"
  }
}
</i18n>
