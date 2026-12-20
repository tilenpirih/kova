<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiSourceFork } from '@mdi/js'

// Fork: a copy of the repo under you or an organization, to change and offer back with a pull request.
const props = defineProps<{ repo: Repo }>()
const open = defineModel<boolean>({ default: false })

const user = useUser()
const orgs = ref<{ name: string }[]>()
watch(open, async o => {
  if (o)
    orgs.value ??= await $fetch<{ name: string }[]>('/api/me/orgs').catch(() => [])
}, { immediate: true })
// Not where it already is: an owner can't fork their own repo into itself.
const owners = computed(() => [user.value!.name, ...(orgs.value ?? []).map(o => o.name)].filter(o => o !== props.repo.owner))
const form = reactive({ owner: '', name: props.repo.name })
watch(owners, o => form.owner ||= o[0] ?? '', { immediate: true })
const busy = ref(false)
async function fork() {
  busy.value = true
  try {
    const made = await $fetch<{ owner: string, name: string, existing: boolean }>(`/api/repos/${encodeURIComponent(props.repo.owner)}/${props.repo.name}/forks`, { method: 'POST', body: form })
    if (made.existing)
      toast.success(t('{owner} has a fork of it already', { owner: made.owner }))
    open.value = false
    await navigateTo(repoPath(made.owner, made.name))
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <app-dialog v-model="open" max-width="480">
    <app-card :title="t('Fork {name}', { name: `${repo.owner}/${repo.name}` })" :prepend-icon="mdiSourceFork">
      <div class="card-text flex flex-col gap-3">
        <p class="text-body-medium text-medium-emphasis">
          {{ t('Your own copy of its branches and tags, to change without write access here. Then offer the changes back with a pull request.') }}
        </p>
        <app-alert v-if="orgs && !owners.length" type="info" variant="tonal" density="compact" :text="t('It\'s yours already: an organization you\'re in could fork it.')" />
        <form v-else id="fork-form" novalidate class="flex flex-col gap-3" @submit.prevent="fork">
          <app-select v-model="form.owner" :items="owners" :label="t('Owner')" hide-details />
          <app-text-field v-model="form.name" :label="t('Name')" hide-details />
        </form>
      </div>
      <div class="card-actions">
        <div class="flex-grow-1" />
        <app-btn slim variant="text" :text="t('Cancel')" @click="open = false" />
        <app-btn slim type="submit" form="fork-form" color="primary" variant="flat" :loading="busy" :disabled="!form.owner || !form.name.trim()" :text="t('Fork')" />
      </div>
    </app-card>
  </app-dialog>
</template>
