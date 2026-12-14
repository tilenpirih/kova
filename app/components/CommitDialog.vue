<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiSourceBranch } from '@mdi/js'

const props = defineProps<{ repo: Repo, branch: string, parent: string, defaultMessage: string, changes: () => Change[] | Promise<Change[]>, title?: string }>()
const emit = defineEmits<{ done: [branch: string, isNew: boolean] }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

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
  <v-dialog v-model="open" max-width="560">
    <v-card :title="title ?? t('Commit changes')">
      <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="commit">
        <slot />
        <v-text-field v-model="message" :label="t('Message')" :placeholder="defaultMessage" persistent-placeholder autofocus />
        <v-radio-group v-model="target" hide-details>
          <v-radio value="branch" :disabled="!access?.push">
            <template #label>
              <span>

                <i18n-t tag="span" scope="global" keypath="Straight to {branch}">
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
        <div class="flex gap-2 justify-end">
          <v-btn variant="text" :text="tg('Cancel')" @click="open = false" />
          <v-btn type="submit" color="primary" :loading="saving" :text="t('Commit')" />
        </div>
      </v-form>
    </v-card>
  </v-dialog>
</template>

<i18n lang="json">
{
  "en": {
    "(protected: changes go in through pull requests)": "(protected: changes go in through pull requests)",
    "Commit": "Commit",
    "Commit changes": "Commit changes",
    "Message": "Message",
    "New branch": "New branch",
    "To a new branch, and open a pull request": "To a new branch, and open a pull request"
  },
  "sl": {
    "(protected: changes go in through pull requests)": "(zaščitena: spremembe pridejo vanjo prek zahtev za združitev)",
    "Commit": "Shrani",
    "Commit changes": "Shrani spremembe",
    "Message": "Sporočilo",
    "New branch": "Nova veja",
    "To a new branch, and open a pull request": "V novo vejo in odpri zahtevo za združitev"
  }
}
</i18n>
