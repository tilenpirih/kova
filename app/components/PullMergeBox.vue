<script setup lang="ts">
import type { PullDetail } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiCheckCircle, mdiChevronDown, mdiCloseCircle, mdiPencilCircleOutline, mdiSourceBranchRemove, mdiSourceBranchSync, mdiSourceMerge, mdiUndoVariant } from '@mdi/js'

// The bottom of a pull request's conversation: can it merge, what's missing, and the button (merge commit, squash or
// rebase, the last choice remembered). After it's in: who merged it, and the head branch's delete button.
const props = defineProps<{ pull: PullDetail, owner: string, name: string, number: number, canEdit: boolean, canWrite?: boolean }>()

const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const api = computed(() => `/api/repos/${props.owner}/${props.name}/pulls/${props.number}`)

const METHODS = [
  { value: 'merge', title: t('Create a merge commit'), hint: t('All its commits, and a merge commit on top') },
  { value: 'squash', title: t('Squash and merge'), hint: t('One commit with all its changes') },
  { value: 'rebase', title: t('Rebase and merge'), hint: t('Its commits on top of the base, one by one') },
] as const
const method = useCookie<typeof METHODS[number]['value']>('merge-method', { default: () => 'merge', maxAge: 365 * 86_400 })
const selectedMethod = computed({ get: () => [method.value], set: (picked: typeof method.value[]) => method.value = picked[0] ?? 'merge' })
const busy = ref(false)
async function act(fn: () => Promise<unknown>, done: string) {
  busy.value = true
  try {
    await fn()
    toast.success(done)
    emit('changed')
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    busy.value = false
  }
}
const merge = () => act(() => $fetch(`${api.value}/merge`, { method: 'POST', body: { method: method.value } }), tg('Merged'))
const ready = () => act(() => $fetch(api.value, { method: 'PATCH', body: { draft: false } }), t('Ready for review'))
// A merged one undone: a new pull request with one commit reverting it all.
async function revert() {
  busy.value = true
  try {
    const { number } = await $fetch<{ number: number }>(`${api.value}/revert`, { method: 'POST' })
    await navigateTo(repoPath(props.owner, props.name, 'pull', String(number)))
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    busy.value = false
  }
}
const deleteBranch = () => act(() => $fetch(`/api/repos/${props.owner}/${props.name}/branches/${props.pull.head}`, { method: 'DELETE' }), t('{name} deleted', { name: props.pull.head }))

// One line per thing that matters: conflicts, approvals, draft.
const checks = computed(() => {
  const p = props.pull
  const lines: { ok: boolean | null, text: string }[] = []
  const { base, head } = p
  if (p.state === 'conflicts')
    lines.push({ ok: false, text: t('Conflicts with {base} in {files}: resolve them here, or merge {base} into {head} locally and push.', { base, head, files: p.conflicts.join(', ') }) })
  else if (p.state === 'gone')
    lines.push({ ok: false, text: t('The {branch} branch is gone.', { branch: p.headSha ? base : head }) })
  else if (p.state === 'empty')
    lines.push({ ok: null, text: t('{base} already has these commits.', { base }) })
  else if (p.behind)
    lines.push({ ok: true, text: t('No conflicts with {base}; {count} commit behind it. | No conflicts with {base}; {count} commits behind it.', { base, count: p.behind }, p.behind) })
  else
    lines.push({ ok: true, text: t('No conflicts with {base}.', { base }) })
  if (p.changesRequested.length)
    lines.push({ ok: false, text: t('{people} asked for changes.', { people: p.changesRequested.join(', ') }) })
  if (p.requiredApprovals || p.approvals.length) {
    const have = p.approvals.length
    const people = p.approvals.join(', ')
    const required = p.requiredApprovals
    // "1 of 2 approvals" while short of them; "2 approvals" once there, however many were needed.
    const text = have >= required
      ? t('{count} approval: {people}. | {count} approvals: {people}.', { count: have, people }, have)
      : have
        ? t('{have} of {count} approval: {people}. | {have} of {count} approvals: {people}.', { have, count: required, people }, required)
        : t('{have} of {count} approval. | {have} of {count} approvals.', { have, count: required }, required)
    lines.push({ ok: have >= required, text })
  }
  if (p.draft)
    lines.push({ ok: null, text: t('A draft: not ready to merge yet.') })
  return lines
})
</script>

<template>
  <v-card variant="outlined" :class="pull.state === 'merged' ? 'border-tertiary' : pull.blocked ? 'border-outline-variant' : 'border-success'">
    <div v-if="pull.state === 'merged' || pull.state === 'closed'" class="flex flex-wrap items-center gap-3 p-4">
      <v-icon :icon="pull.state === 'merged' ? mdiSourceMerge : mdiCloseCircle" :color="pull.state === 'merged' ? 'tertiary' : 'error'" />
      <span class="flex-1 min-w-48 text-body-medium">
        <template v-if="pull.state === 'merged'">

          <i18n-t v-if="pull.mergeSha" tag="span" scope="global" keypath="{name} merged it into {base} as {sha}.">
            <template #name>
              <b>{{ pull.mergedBy ?? tg('Someone') }}</b>
            </template>
            <template #base>
              <code class="font-code">{{ pull.base }}</code>
            </template>
            <template #sha>
              <nuxt-link :to="repoPath(owner, name, 'commit', pull.mergeSha)" class="font-code text-primary">{{ pull.mergeSha.slice(0, 7) }}</nuxt-link>
            </template>
          </i18n-t>
          <i18n-t v-else tag="span" scope="global" keypath="{name} merged it into {base}.">
            <template #name>
              <b>{{ pull.mergedBy ?? tg('Someone') }}</b>
            </template>
            <template #base>
              <code class="font-code">{{ pull.base }}</code>
            </template>
          </i18n-t>
        </template>
        <template v-else>{{ t('Closed without merging.') }}</template>
      </span>
      <v-btn v-if="pull.canDeleteBranch" :prepend-icon="mdiSourceBranchRemove" variant="outlined" :loading="busy" :text="t('Delete {head}', { head: pull.head })" @click="deleteBranch" />
      <v-btn
        v-if="pull.state === 'merged' && canWrite" :prepend-icon="mdiUndoVariant" variant="text" :loading="busy" :text="t('Revert')"
        :title="t('A new pull request that undoes this one')" @click="revert"
      />
    </div>
    <template v-else>
      <div class="flex flex-col gap-2 p-4">
        <div v-for="(c, i) in checks" :key="i" class="flex items-start gap-2 text-body-medium">
          <v-icon
            :icon="c.ok === null ? mdiPencilCircleOutline : c.ok ? mdiCheckCircle : mdiAlertCircleOutline"
            :color="c.ok === null ? undefined : c.ok ? 'success' : 'error'" size="20" class="mt-0.5 shrink-0"
          />
          <span class="flex-1">{{ c.text }}</span>
        </div>
        <v-btn
          v-if="pull.state === 'conflicts'" :to="{ path: $route.path, query: { tab: 'conflicts' } }" :prepend-icon="mdiSourceBranchSync" variant="tonal" color="warning"
          size="small" class="self-start ml-7" :text="t('Resolve conflicts')"
        />
      </div>
      <template v-if="pull.checks.length || pull.requiredChecks.length">
        <v-divider />
        <div class="px-4 py-2">
          <commit-checks :checks="pull.checks" :required="pull.requiredChecks" />
        </div>
      </template>
      <v-divider />
      <div class="flex flex-wrap items-center gap-2 p-4">
        <span v-if="pull.blocked" class="flex-1 min-w-48 text-body-small text-medium-emphasis">{{ pull.blocked }}.</span>
        <v-spacer v-else />
        <v-btn v-if="pull.draft && canEdit" variant="outlined" :loading="busy" :text="t('Ready for review')" @click="ready" />
        <v-btn-group v-if="!pull.draft" color="success" variant="flat" divided density="comfortable">
          <v-btn :prepend-icon="mdiSourceMerge" :disabled="!!pull.blocked" :loading="busy" :text="METHODS.find(m => m.value === method)!.title" @click="merge" />
          <v-menu location="bottom end">
            <template #activator="{ props: menu }">
              <v-btn v-bind="menu" :icon="mdiChevronDown" :disabled="!!pull.blocked" size="small" :aria-label="t('How to merge')" />
            </template>
            <v-list v-model:selected="selectedMethod" density="compact" color="primary" mandatory>
              <v-list-item v-for="m in METHODS" :key="m.value" :value="m.value" :title="m.title" :subtitle="m.hint" />
            </v-list>
          </v-menu>
        </v-btn-group>
      </div>
    </template>
  </v-card>
</template>

<i18n lang="json">
{
  "en": {
    "A draft: not ready to merge yet.": "A draft: not ready to merge yet.",
    "A new pull request that undoes this one": "A new pull request that undoes this one",
    "All its commits, and a merge commit on top": "All its commits, and a merge commit on top",
    "Closed without merging.": "Closed without merging.",
    "Conflicts with {base} in {files}: resolve them here, or merge {base} into {head} locally and push.": "Conflicts with {base} in {files}: resolve them here, or merge {base} into {head} locally and push.",
    "Create a merge commit": "Create a merge commit",
    "Delete {head}": "Delete {head}",
    "How to merge": "How to merge",
    "Its commits on top of the base, one by one": "Its commits on top of the base, one by one",
    "No conflicts with {base}.": "No conflicts with {base}.",
    "No conflicts with {base}; {count} commit behind it. | No conflicts with {base}; {count} commits behind it.": "No conflicts with {base}; {count} commit behind it. | No conflicts with {base}; {count} commits behind it.",
    "One commit with all its changes": "One commit with all its changes",
    "Ready for review": "Ready for review",
    "Rebase and merge": "Rebase and merge",
    "Resolve conflicts": "Resolve conflicts",
    "Revert": "Revert",
    "Squash and merge": "Squash and merge",
    "The {branch} branch is gone.": "The {branch} branch is gone.",
    "{base} already has these commits.": "{base} already has these commits.",
    "{count} approval: {people}. | {count} approvals: {people}.": "{count} approval: {people}. | {count} approvals: {people}.",
    "{have} of {count} approval. | {have} of {count} approvals.": "{have} of {count} approval. | {have} of {count} approvals.",
    "{have} of {count} approval: {people}. | {have} of {count} approvals: {people}.": "{have} of {count} approval: {people}. | {have} of {count} approvals: {people}.",
    "{name} deleted": "{name} deleted",
    "{people} asked for changes.": "{people} asked for changes."
  },
  "sl": {
    "A draft: not ready to merge yet.": "Osnutek: še ni pripravljen za združitev.",
    "A new pull request that undoes this one": "Nova zahteva za združitev, ki razveljavi to",
    "All its commits, and a merge commit on top": "Vsi njeni commiti in commit združitve na vrhu",
    "Closed without merging.": "Zaprto brez združitve.",
    "Conflicts with {base} in {files}: resolve them here, or merge {base} into {head} locally and push.": "Konflikti z {base} v {files}: razrešite jih tukaj ali lokalno združite {base} v {head} in potisnite.",
    "Create a merge commit": "Ustvari commit združitve",
    "Delete {head}": "Izbriši {head}",
    "How to merge": "Način združitve",
    "Its commits on top of the base, one by one": "Njeni commiti na vrhu osnove, enega za drugim",
    "No conflicts with {base}.": "Brez konfliktov z {base}.",
    "No conflicts with {base}; {count} commit behind it. | No conflicts with {base}; {count} commits behind it.": "Brez konfliktov z {base}; zaostaja za {count} commit. | Brez konfliktov z {base}; zaostaja za {count} commita. | Brez konfliktov z {base}; zaostaja za {count} commite. | Brez konfliktov z {base}; zaostaja za {count} commitov.",
    "One commit with all its changes": "En commit z vsemi spremembami",
    "Ready for review": "Pripravljeno za pregled",
    "Rebase and merge": "Prestavi in združi",
    "Resolve conflicts": "Razreši konflikte",
    "Revert": "Razveljavi",
    "Squash and merge": "Stisni in združi",
    "The {branch} branch is gone.": "Veje {branch} ni več.",
    "{base} already has these commits.": "{base} že ima te commite.",
    "{count} approval: {people}. | {count} approvals: {people}.": "{count} odobritev: {people}. | {count} odobritvi: {people}. | {count} odobritve: {people}. | {count} odobritev: {people}.",
    "{have} of {count} approval. | {have} of {count} approvals.": "{have} od {count} odobritve. | {have} od {count} odobritev. | {have} od {count} odobritev. | {have} od {count} odobritev.",
    "{have} of {count} approval: {people}. | {have} of {count} approvals: {people}.": "{have} od {count} odobritve: {people}. | {have} od {count} odobritev: {people}. | {have} od {count} odobritev: {people}. | {have} od {count} odobritev: {people}.",
    "{name} deleted": "{name} izbrisana",
    "{people} asked for changes.": "{people} zahteva spremembe."
  }
}
</i18n>
