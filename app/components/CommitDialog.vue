<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiSourceBranch } from '@mdi/js'

const props = defineProps<{
  repo: Repo
  branch: string
  title?: string
  /** What was changed on `parent`, and what the commit says without a message. */
  edits?: { parent: string, defaultMessage: string, changes: () => Change[] | Promise<Change[]> }
  /** Or a commit to cherry-pick onto the branch, or to revert there. */
  apply?: { sha: string, how: 'pick' | 'revert' }
}>()
const emit = defineEmits<{ done: [branch: string, isNew: boolean, commit: string] }>()

// "Commit changes" for edits made in the browser: a message, and straight to the branch (if its protection allows) or
// to a new branch to open a pull request from. Emits where the commit went.
type Change = { path: string, content: string | null, base64?: boolean } | { path: string, from: string }
const open = defineModel<boolean>({ default: false })
const api = `/api/repos/${props.repo.owner}/${props.repo.name}`
const user = useUser()

const { data: access } = await useFetch<{ push: boolean }>(`${api}/push-access`, { query: { branch: toRef(() => props.branch) } })
const message = ref('')
const target = ref<'branch' | 'new'>(access.value?.push ? 'branch' : 'new')
watch(access, a => target.value = a?.push ? 'branch' : 'new')
function freeName() {
  let n = 1
  while (props.repo.branches.includes(`${user.value!.name}-patch-${n}`)) n++
  return `${user.value!.name}-patch-${n}`
}
const newBranch = ref(freeName())
const saving = ref(false)
async function commit() {
  saving.value = true
  // Read before the awaits: refreshNuxtData refetches the push access, whose watcher resets the target.
  const isNew = target.value === 'new'
  try {
    const to = { branch: props.branch, newBranch: isNew ? newBranch.value : undefined }
    const done = props.apply
      ? await $fetch<{ branch: string, commit: string }>(`${api}/commit/${props.apply.sha}/apply`, { method: 'POST', body: { ...to, how: props.apply.how } })
      : await $fetch<{ branch: string, commit: string }>(`${api}/contents`, {
          method: 'POST',
          body: { ...to, parent: props.edits!.parent, message: message.value.trim() || props.edits!.defaultMessage, changes: await props.edits!.changes() },
        })
    open.value = false
    await refreshNuxtData()
    emit('done', done.branch, isNew, done.commit)
  }
  catch (e) {
    toast.error(e)
  }
  saving.value = false
}
</script>

<template>
  <v-dialog v-model="open" max-width="560">
    <v-card :title="title ?? t('Commit changes')">
      <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="commit">
        <slot />
        <v-text-field v-if="edits" v-model="message" :label="t('Message')" :placeholder="edits.defaultMessage" persistent-placeholder autofocus />
        <v-radio-group v-model="target" hide-details>
          <v-radio value="branch" :disabled="!access?.push">
            <template #label>
              <span>
                <i18n-t tag="span" keypath="Straight to {branch}">
                  <template #branch>
                    <b>{{ branch }}</b>
                  </template>
                </i18n-t>
                <span v-if="!access?.push" class="text-medium-emphasis"> {{ t('(protected: changes go in through pull requests)') }}</span>
              </span>
            </template>
          </v-radio>
          <v-radio value="new" :label="t('To a new branch, and open a pull request')" />
        </v-radio-group>
        <v-text-field v-if="target === 'new'" v-model="newBranch" :label="t('New branch')" :prepend-inner-icon="mdiSourceBranch" class="font-code" />
        <div class="flex flex-wrap gap-2 justify-end">
          <v-btn variant="text" :text="t('Cancel')" @click="open = false" />
          <v-btn type="submit" color="primary" :loading="saving" :disabled="!branch" :text="t('Commit')" />
        </div>
      </v-form>
    </v-card>
  </v-dialog>
</template>
