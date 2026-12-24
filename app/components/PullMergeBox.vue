<script setup lang="ts">
import type { PullDetail } from '#shared/types/issues'
import { mdiAccountClockOutline, mdiAlertCircleOutline, mdiCheckCircle, mdiChevronDown, mdiClockCheckOutline, mdiCloseCircle, mdiPencilCircleOutline, mdiSourceBranchRemove, mdiSourceBranchSync, mdiSourceMerge, mdiUndoVariant } from '@mdi/js'

// The bottom of a pull request's conversation: can it merge, what's missing, and the button (merge commit, squash or
// rebase, the last choice remembered). After it's in: who merged it, and the head branch's delete button.
const props = defineProps<{ pull: PullDetail, owner: string, name: string, number: number, canEdit: boolean, canWrite?: boolean }>()

const emit = defineEmits<{ changed: [] }>()

const api = computed(() => `/api/repos/${props.owner}/${props.name}/pulls/${props.number}`)

const METHODS = [
  { value: 'merge', title: t('Create a merge commit'), hint: t('All its commits, and a merge commit on top'), later: t('Merge when ready'), set: t('It merges by itself once it\'s ready, with a merge commit.') },
  { value: 'squash', title: t('Squash and merge'), hint: t('One commit with all its changes'), later: t('Squash when ready'), set: t('It merges by itself once it\'s ready, squashed into one commit.') },
  { value: 'rebase', title: t('Rebase and merge'), hint: t('Its commits on top of the base, one by one'), later: t('Rebase when ready'), set: t('It merges by itself once it\'s ready, rebased onto the base.') },
] as const
const method = useCookie<typeof METHODS[number]['value']>('merge-method', { default: () => 'merge', maxAge: 365 * 86_400 })
const selectedMethod = computed({ get: () => [method.value], set: (picked: typeof method.value[]) => method.value = picked[0] ?? 'merge' })
const how = (value: string) => METHODS.find(m => m.value === value) ?? METHODS[0]
// Waiting for approvals or checks: it can be set to merge by itself then. The merge button does that while it can't
// merge yet; with checks still running that no rule asks for, both are there.
const canWait = computed(() => props.pull.canAutoMerge && !props.pull.autoMerge)
const later = computed(() => canWait.value && !!props.pull.blocked)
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
const merge = () => act(() => $fetch(`${api.value}/merge`, { method: 'POST', body: { method: method.value, sha: props.pull.headSha } }), t('Merged'))
// By itself, once the approvals and checks it waits for are in.
async function mergeWhenReady() {
  busy.value = true
  try {
    const { merged } = await $fetch<{ merged: boolean }>(`${api.value}/auto-merge`, { method: 'PUT', body: { method: method.value } })
    toast.success(merged ? t('Merged') : t('It merges once it\'s ready'))
    emit('changed')
  }
  catch (e) {
    toast.error(e)
  }
  busy.value = false
}
const dontMerge = () => act(() => $fetch(`${api.value}/auto-merge`, { method: 'DELETE' }), t('It won\'t merge by itself'))
const update = (method: 'merge' | 'rebase') => act(() => $fetch(`${api.value}/update`, { method: 'POST', body: { method } }), t('{head} is up to date with {base}', { head: props.pull.head, base: props.pull.base }))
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
// A fork's CI: the runs shown here, so not one that a push since brought.
const approveRuns = () => act(() => Promise.all(props.pull.heldRuns.map(r => $fetch(`/api/repos/${props.owner}/${props.name}/actions/runs/${r.number}`, { method: 'POST', body: { action: 'approve' } }))), t('Approved: it runs once a runner is free'))
const deleteBranch = () => act(() => $fetch(`/api/repos/${props.owner}/${props.name}/branches/${encodeURIComponent(props.pull.head)}`, { method: 'DELETE' }), t('{name} deleted', { name: props.pull.head }))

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
  else if (p.outdated)
    lines.push({ ok: false, text: t('{count} commit behind {base}: it has to be brought up to date. | {count} commits behind {base}: it has to be brought up to date.', { base, count: p.behind }, p.behind) })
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
  for (const owners of p.missingOwners)
    lines.push({ ok: false, text: t('Its files are {owners}\'s: waiting for that approval.', { owners: owners.join(' / ') }) })
  if (p.openThreads)
    lines.push({ ok: false, text: t('{count} review thread to resolve. | {count} review threads to resolve.', { count: p.openThreads }, p.openThreads) })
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

          <i18n-t v-if="pull.mergeSha" tag="span" keypath="{name} merged it into {base} as {sha}.">
            <template #name>
              <b>{{ pull.mergedBy ?? t('Someone') }}</b>
            </template>
            <template #base>
              <code class="font-code">{{ pull.base }}</code>
            </template>
            <template #sha>
              <nuxt-link :to="repoPath(owner, name, 'commit', pull.mergeSha)" class="font-code text-primary">{{ pull.mergeSha.slice(0, 7) }}</nuxt-link>
            </template>
          </i18n-t>
          <i18n-t v-else tag="span" keypath="{name} merged it into {base}.">
            <template #name>
              <b>{{ pull.mergedBy ?? t('Someone') }}</b>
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
        <v-menu v-if="pull.canUpdate" location="bottom start">
          <template #activator="{ props: menu }">
            <v-btn
              v-bind="menu" :prepend-icon="mdiSourceBranchSync" :append-icon="mdiChevronDown" variant="tonal" :color="pull.outdated ? 'primary' : undefined"
              size="small" class="self-start ml-7" :loading="busy" :text="t('Update branch')"
            />
          </template>
          <v-list density="compact">
            <v-list-item :title="t('Merge {base} into it', { base: pull.base })" :subtitle="t('One more commit, which brings the new ones')" @click="update('merge')" />
            <v-list-item
              :title="t('Rebase it onto {base}', { base: pull.base })" :disabled="!pull.canUpdate.rebase"
              :subtitle="pull.canUpdate.rebase ? t('Its commits on top: a force-push') : t('{head} is protected: no force-push', { head: pull.head })" @click="update('rebase')"
            />
          </v-list>
        </v-menu>
      </div>
      <template v-if="pull.checks.length || pull.requiredChecks.length">
        <v-divider />
        <div class="px-4 py-2">
          <commit-checks :checks="pull.checks" :required="pull.requiredChecks" />
        </div>
      </template>
      <template v-if="pull.heldRuns.length">
        <v-divider />
        <div class="flex flex-wrap items-center gap-2 px-4 py-3">
          <v-icon :icon="mdiAccountClockOutline" color="warning" size="20" />
          <span class="flex-1 min-w-48 text-body-medium">
            {{ t('{count} workflow from a fork waits for approval to run. | {count} workflows from a fork wait for approval to run.', pull.heldRuns.length) }}
            <span v-if="canWrite" class="text-medium-emphasis">{{ t('Look at the changes first: they run on this site\'s runners, without its secrets.') }}</span>
          </span>
          <v-btn v-if="canWrite" variant="tonal" size="small" :loading="busy" :text="t('Approve and run')" @click="approveRuns" />
        </div>
      </template>
      <template v-if="pull.autoMerge">
        <v-divider />
        <div class="flex flex-wrap items-center gap-2 px-4 py-3">
          <v-icon :icon="mdiClockCheckOutline" color="success" size="20" />
          <span class="flex-1 min-w-48 text-body-medium">
            {{ how(pull.autoMerge.method).set }}
            <template v-if="pull.autoMerge.by">{{ t('Set by {name}.', { name: pull.autoMerge.by }) }}</template>
          </span>
          <v-btn v-if="canWrite" variant="text" size="small" :loading="busy" :text="t('Cancel')" @click="dontMerge" />
        </div>
      </template>
      <v-divider />
      <div class="flex flex-wrap items-center gap-2 p-4">
        <span v-if="pull.blocked" class="flex-1 min-w-48 text-body-small text-medium-emphasis">{{ pull.blocked }}.</span>
        <v-spacer v-else />
        <v-btn v-if="pull.draft && canEdit" variant="outlined" :loading="busy" :text="t('Ready for review')" @click="ready" />
        <v-btn
          v-if="canWait && !later" :prepend-icon="mdiClockCheckOutline" variant="outlined" color="success" :loading="busy" :text="how(method).later"
          :title="t('By itself, once its approvals and checks are in')" @click="mergeWhenReady"
        />
        <v-btn-group v-if="!pull.draft && !(pull.autoMerge && pull.blocked)" color="success" :variant="later ? 'tonal' : 'flat'" divided density="comfortable">
          <v-btn
            :prepend-icon="later ? mdiClockCheckOutline : mdiSourceMerge" :disabled="!!pull.blocked && !later" :loading="busy" :text="later ? how(method).later : how(method).title"
            :title="later ? t('By itself, once its approvals and checks are in') : undefined" @click="later ? mergeWhenReady() : merge()"
          />
          <v-menu location="bottom end">
            <template #activator="{ props: menu }">
              <v-btn v-bind="menu" :icon="mdiChevronDown" :disabled="!!pull.blocked && !later" size="small" :aria-label="t('How to merge')" />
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
