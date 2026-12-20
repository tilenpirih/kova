<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiSourceBranch } from '@mdi/js'

const props = defineProps<{ repo: Repo, branch: string, parent: string, defaultMessage: string, changes: () => Change[] | Promise<Change[]>, title?: string }>()
const emit = defineEmits<{ done: [branch: string, isNew: boolean] }>()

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
    const done = await $fetch<{ branch: string }>(`${api}/contents`, {
      method: 'POST',
      body: {
        branch: props.branch,
        parent: props.parent,
        message: message.value.trim() || props.defaultMessage,
        newBranch: isNew ? newBranch.value : undefined,
        changes: await props.changes(),
      },
    })
    open.value = false
    await refreshNuxtData()
    emit('done', done.branch, isNew)
  }
  catch (e) {
    toast.error(e)
  }
  saving.value = false
}
</script>

<template>
  <app-dialog v-model="open" max-width="560">
    <app-card :title="title ?? t('Commit changes')">
      <form novalidate class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="commit">
        <slot />
        <app-text-field v-model="message" :label="t('Message')" :placeholder="defaultMessage" persistent-placeholder autofocus />
        <app-radio-group v-model="target" hide-details>
          <app-radio value="branch" :disabled="!access?.push">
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
          </app-radio>
          <app-radio value="new" :label="t('To a new branch, and open a pull request')" />
        </app-radio-group>
        <app-text-field v-if="target === 'new'" v-model="newBranch" :label="t('New branch')" :prepend-inner-icon="mdiSourceBranch" class="font-code" />
        <div class="flex gap-2 justify-end">
          <app-btn variant="text" :text="t('Cancel')" @click="open = false" />
          <app-btn type="submit" color="primary" :loading="saving" :text="t('Commit')" />
        </div>
      </form>
    </app-card>
  </app-dialog>
</template>
