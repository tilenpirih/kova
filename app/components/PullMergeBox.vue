<script setup lang="ts">
import type { PullDetail } from '#shared/types/issues'
import { mdiAlertCircleOutline, mdiCheckCircle, mdiChevronDown, mdiCloseCircle, mdiPencilCircleOutline, mdiSourceBranchRemove, mdiSourceBranchSync, mdiSourceMerge, mdiUndoVariant } from '@mdi/js'

// The bottom of a pull request's conversation: can it merge, what's missing, and the button (merge commit, squash or
// rebase, the last choice remembered). After it's in: who merged it, and the head branch's delete button.
const props = defineProps<{ pull: PullDetail, owner: string, name: string, number: number, canEdit: boolean, canWrite?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const api = computed(() => `/api/repos/${props.owner}/${props.name}/pulls/${props.number}`)

const METHODS = [
  { value: 'merge', title: 'Create a merge commit', hint: 'All its commits, and a merge commit on top' },
  { value: 'squash', title: 'Squash and merge', hint: 'One commit with all its changes' },
  { value: 'rebase', title: 'Rebase and merge', hint: 'Its commits on top of the base, one by one' },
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
const merge = () => act(() => $fetch(`${api.value}/merge`, { method: 'POST', body: { method: method.value } }), 'Merged')
const ready = () => act(() => $fetch(api.value, { method: 'PATCH', body: { draft: false } }), 'Ready for review')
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
const deleteBranch = () => act(() => $fetch(`/api/repos/${props.owner}/${props.name}/branches/${props.pull.head}`, { method: 'DELETE' }), `${props.pull.head} deleted`)

// One line per thing that matters: conflicts, approvals, draft.
const checks = computed(() => {
  const p = props.pull
  const lines: { ok: boolean | null, text: string }[] = []
  if (p.state === 'conflicts')
    lines.push({ ok: false, text: `Conflicts with ${p.base} in ${p.conflicts.join(', ')}: resolve them here, or merge ${p.base} into ${p.head} locally and push.` })
  else if (p.state === 'gone')
    lines.push({ ok: false, text: `The ${p.headSha ? p.base : p.head} branch is gone.` })
  else if (p.state === 'empty')
    lines.push({ ok: null, text: `${p.base} already has these commits.` })
  else
    lines.push({ ok: true, text: `No conflicts with ${p.base}${p.behind ? `; ${p.behind} ${p.behind === 1 ? 'commit' : 'commits'} behind it` : ''}.` })
  if (p.changesRequested.length)
    lines.push({ ok: false, text: `${p.changesRequested.join(', ')} asked for changes.` })
  if (p.requiredApprovals || p.approvals.length) {
    const enough = p.approvals.length >= p.requiredApprovals
    const n = p.approvals.length
    // "1 of 2 approvals" while short of them; "2 approvals" once there, however many were needed.
    const count = enough ? `${n} ${n === 1 ? 'approval' : 'approvals'}` : `${n} of ${p.requiredApprovals} ${p.requiredApprovals === 1 ? 'approval' : 'approvals'}`
    lines.push({ ok: enough, text: `${count}${n ? `: ${p.approvals.join(', ')}` : ''}.` })
  }
  if (p.draft)
    lines.push({ ok: null, text: 'A draft: not ready to merge yet.' })
  return lines
})
</script>

<template>
  <v-card variant="outlined" :class="pull.state === 'merged' ? 'border-tertiary' : pull.blocked ? 'border-outline-variant' : 'border-success'">
    <div v-if="pull.state === 'merged' || pull.state === 'closed'" class="flex flex-wrap items-center gap-3 p-4">
      <v-icon :icon="pull.state === 'merged' ? mdiSourceMerge : mdiCloseCircle" :color="pull.state === 'merged' ? 'tertiary' : 'error'" />
      <span class="flex-1 min-w-48 text-body-medium">
        <template v-if="pull.state === 'merged'">
          <b>{{ pull.mergedBy ?? 'Someone' }}</b> merged it into <code class="font-code">{{ pull.base }}</code>
          <template v-if="pull.mergeSha">
            as <nuxt-link :to="repoPath(owner, name, 'commit', pull.mergeSha)" class="font-code text-primary">{{ pull.mergeSha.slice(0, 7) }}</nuxt-link>
          </template>.
        </template>
        <template v-else>Closed without merging.</template>
      </span>
      <v-btn v-if="pull.canDeleteBranch" :prepend-icon="mdiSourceBranchRemove" variant="outlined" :loading="busy" :text="`Delete ${pull.head}`" @click="deleteBranch" />
      <v-btn
        v-if="pull.state === 'merged' && canWrite" :prepend-icon="mdiUndoVariant" variant="text" :loading="busy" text="Revert"
        title="A new pull request that undoes this one" @click="revert"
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
          size="small" class="self-start ml-7" text="Resolve conflicts"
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
        <v-btn v-if="pull.draft && canEdit" variant="outlined" :loading="busy" text="Ready for review" @click="ready" />
        <v-btn-group v-if="!pull.draft" color="success" variant="flat" divided density="comfortable">
          <v-btn :prepend-icon="mdiSourceMerge" :disabled="!!pull.blocked" :loading="busy" :text="METHODS.find(m => m.value === method)!.title" @click="merge" />
          <v-menu location="bottom end">
            <template #activator="{ props: menu }">
              <v-btn v-bind="menu" :icon="mdiChevronDown" :disabled="!!pull.blocked" size="small" aria-label="How to merge" />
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
