<script setup lang="ts">
import { mdiCheckCircle, mdiSourceMerge } from '@mdi/js'
import { UnresolvedFile } from '@pierre/diffs'

// A pull request's conflicts, resolved in the browser: each conflicting file in @pierre/diffs' UnresolvedFile, where
// every conflict is settled by keeping the head's side, the base's, or both. Once no markers are left, one merge
// commit (the base into the head) goes onto the head branch. Hand edits and binary files: locally.
const props = defineProps<{ owner: string, name: string, number: number }>()

const emit = defineEmits<{ done: [] }>()

const { t } = useI18n({ useScope: 'local' })

interface Conflicts { head: string, base: string, headSha: string | null, baseSha: string | null, files: { path: string, contents: string }[], others: string[], canResolve: boolean }
const api = `/api/repos/${props.owner}/${props.name}/pulls/${props.number}/conflicts`
const { data, status } = useFetch<Conflicts>(api, { server: false })

const theme = useTheme()
// Each file's text as resolved so far.
const now = reactive<Record<string, string>>({})
const left = (path: string) => (now[path] ?? data.value?.files.find(f => f.path === path)?.contents ?? '').split('\n').filter(l => /^<{7}(?: |$)/.test(l)).length
const conflictsLeft = (n: number) => t('{count} conflict left | {count} conflicts left', n)
const allDone = computed(() => !!data.value?.files.length && data.value.files.every(f => !left(f.path)))
const views = new Map<string, UnresolvedFile>()

function options() {
  return {
    theme: { light: 'pierre-light', dark: 'pierre-dark' },
    themeType: theme.current.value.dark ? 'dark' as const : 'light' as const,
    unsafeCSS: ':host { --diffs-light-bg: rgb(var(--v-theme-surface)); --diffs-dark-bg: rgb(var(--v-theme-surface)); }',
    mergeConflictActionsType: 'default' as const,
  }
}
// In a function ref, not onMounted (CLAUDE.md).
function bind(file: { path: string, contents: string }) {
  return (el: unknown) => {
    if (!(el instanceof HTMLElement) || views.has(file.path))
      return
    const view = new UnresolvedFile({ ...options(), onMergeConflictResolve: resolved => now[file.path] = resolved.contents })
    view.render({ file: { name: file.path, contents: file.contents }, containerWrapper: el })
    views.set(file.path, view)
  }
}
watch(() => theme.current.value.dark, () => views.forEach(v => v.setOptions({ ...v.options, ...options() })))
onBeforeUnmount(() => views.forEach(v => v.cleanUp()))

const saving = ref(false)
async function commit() {
  saving.value = true
  try {
    await $fetch(api, { method: 'POST', body: { headSha: data.value!.headSha, baseSha: data.value!.baseSha, files: data.value!.files.map(f => ({ path: f.path, contents: now[f.path] })) } })
    toast.success(t('Merged {base} into {head}', { base: data.value!.base, head: data.value!.head }))
    emit('done')
  }
  catch (e) {
    toast.error(e)
  }
  saving.value = false
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <v-progress-linear v-if="status === 'pending'" indeterminate />
    <template v-else-if="data">
      <v-alert v-if="!data.files.length && !data.others.length" type="success" variant="tonal" :text="t('No conflicts any more.')" />
      <template v-else>
        <div class="flex flex-wrap items-center gap-3 px-4 sm:px-0">
          <i18n-t scope="global" keypath="{base} and {head} both changed these lines. For each conflict, keep one side or both; then a merge of {base} into {head} is committed." tag="p" class="flex-1 min-w-64 text-body-medium">
            <template #base>
              <code class="font-code">{{ data.base }}</code>
            </template>
            <template #head>
              <code class="font-code">{{ data.head }}</code>
            </template>
          </i18n-t>
          <v-btn
            v-if="data.canResolve && !data.others.length" :prepend-icon="mdiSourceMerge" color="primary" :disabled="!allDone" :loading="saving"
            :text="allDone ? t('Commit the merge') : conflictsLeft(data.files.reduce((n, f) => n + left(f.path), 0))" @click="commit"
          />
        </div>
        <v-alert
          v-if="data.others.length" type="warning" variant="tonal" density="compact" class="mx-4 sm:mx-0"
          :text="t('{files}: not text conflicts (binary, or deleted on one side). Merge {base} into {head} locally, then push.', { files: data.others.join(', '), base: data.base, head: data.head })"
        />
        <v-alert v-else-if="!data.canResolve" type="info" variant="tonal" density="compact" class="mx-4 sm:mx-0" :text="t('You can\'t push to {head}: resolve them locally.', { head: data.head })" />
        <v-card v-for="f in data.files" :key="f.path" variant="outlined" class="border-outline-variant overflow-hidden">
          <div class="flex items-center gap-2 px-4 py-2 hairline-b">
            <span class="font-code text-body-medium truncate">{{ f.path }}</span>
            <v-spacer />
            <v-chip v-if="!left(f.path)" :prepend-icon="mdiCheckCircle" color="success" size="small" variant="tonal" :text="t('Resolved')" />
            <v-chip v-else size="small" variant="tonal" color="warning" :text="t('{count} left', { count: left(f.path) })" />
          </div>
          <div :ref="bind(f)" class="code-view" />
        </v-card>
      </template>
    </template>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Commit the merge": "Commit the merge",
    "Merged {base} into {head}": "Merged {base} into {head}",
    "No conflicts any more.": "No conflicts any more.",
    "Resolved": "Resolved",
    "You can't push to {head}: resolve them locally.": "You can't push to {head}: resolve them locally.",
    "{count} conflict left | {count} conflicts left": "{count} conflict left | {count} conflicts left",
    "{count} left": "{count} left",
    "{files}: not text conflicts (binary, or deleted on one side). Merge {base} into {head} locally, then push.": "{files}: not text conflicts (binary, or deleted on one side). Merge {base} into {head} locally, then push."
  },
  "sl": {
    "Commit the merge": "Shrani združitev",
    "Merged {base} into {head}": "Združeno {base} v {head}",
    "No conflicts any more.": "Ni več konfliktov.",
    "Resolved": "Razrešeno",
    "You can't push to {head}: resolve them locally.": "V {head} ne morete potiskati: razrešite jih lokalno.",
    "{count} conflict left | {count} conflicts left": "Ostaja {count} konflikt | Ostajata {count} konflikta | Ostajajo {count} konflikti | Ostaja {count} konfliktov",
    "{count} left": "še {count}",
    "{files}: not text conflicts (binary, or deleted on one side). Merge {base} into {head} locally, then push.": "{files}: konflikti, ki niso besedilni (binarno ali izbrisano na eni strani). Lokalno združite {base} v {head}, nato potisnite."
  }
}
</i18n>
