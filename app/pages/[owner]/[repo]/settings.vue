<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import { mdiAccountPlusOutline, mdiDeleteOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
useHead({ title: () => `Settings · ${owner}/${name}` })

const form = reactive({ description: props.repo.description, private: props.repo.private })
async function save() {
  try {
    await $fetch(api, { method: 'PATCH', body: form })
    toast.success('Saved')
    await refreshNuxtData()
  }
  catch (e) {
    toast.error(e)
  }
}

// People with a role here of their own, on top of the owner and the organization's members.
const ROLES = [
  { title: 'Read: see it, open issues, comment', value: 'read' },
  { title: 'Write: push, manage issues, track time', value: 'write' },
  { title: 'Admin: settings and collaborators too', value: 'admin' },
]
const { data: collaborators, refresh: refreshCollaborators } = await useFetch<{ name: string, fullName: string, role: string }[]>(`${api}/collaborators`)
const personSearch = ref('')
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(personSearch, 250) }, server: false })
const invite = reactive({ name: null as string | null, role: 'write' })
async function setRole(name: string, role: string) {
  try {
    await $fetch(`${api}/collaborators`, { method: 'POST', body: { name, role } })
    await refreshCollaborators()
  }
  catch (e) {
    toast.error(e)
  }
}
async function addCollaborator() {
  await setRole(invite.name!, invite.role)
  invite.name = null
}
async function removeCollaborator(name: string) {
  await $fetch(`${api}/collaborators/${name}`, { method: 'DELETE' }).catch(toast.error)
  await refreshCollaborators()
}

const confirmName = ref('')
async function remove() {
  try {
    await $fetch(api, { method: 'DELETE' })
    await navigateTo(`/${owner}`)
  }
  catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-6 max-w-[48rem]">
      <v-card variant="outlined" class="border-outline-variant" title="General">
        <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save">
          <v-text-field v-model="form.description" label="Description" />
          <v-switch v-model="form.private" label="Private: only members and collaborators can see it" hide-details />
          <v-btn type="submit" color="primary" class="self-start" text="Save" />
        </v-form>
      </v-card>
      <v-card variant="outlined" class="border-outline-variant" title="Collaborators" subtitle="People with a role here of their own, besides the owner and its organization's members.">
        <v-list v-if="collaborators?.length" class="py-0">
          <v-list-item v-for="c in collaborators" :key="c.name" :title="c.fullName || c.name" :subtitle="`@${c.name}`" class="hairline-b">
            <template #prepend>
              <user-avatar :name="c.name" :size="32" class="mr-3" />
            </template>
            <template #append>
              <v-select
                :model-value="c.role" :items="ROLES" :item-title="(r: typeof ROLES[number]) => r.title.split(':')[0]" density="compact" hide-details variant="plain"
                class="w-28" :aria-label="`${c.name}'s role`" @update:model-value="(role: string) => setRole(c.name, role)"
              />
              <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="`Remove ${c.name}`" @click="removeCollaborator(c.name)" />
            </template>
          </v-list-item>
        </v-list>
        <v-form class="flex flex-wrap gap-2 p-4" @submit.prevent="addCollaborator">
          <v-autocomplete
            v-model="invite.name" v-model:search="personSearch" :items="(people ?? []).filter(p => !collaborators?.some(c => c.name === p.name))"
            item-title="name" item-value="name" label="Person" density="compact" hide-details class="min-w-48 flex-1"
          >
            <template #item="{ props: itemProps, item }">
              <v-list-item v-bind="itemProps" :subtitle="item.fullName">
                <template #prepend>
                  <user-avatar :name="item.name" :size="28" class="mr-3" />
                </template>
              </v-list-item>
            </template>
          </v-autocomplete>
          <v-select v-model="invite.role" :items="ROLES" label="Role" density="compact" hide-details class="min-w-48 flex-1" />
          <v-btn type="submit" color="primary" :prepend-icon="mdiAccountPlusOutline" :disabled="!invite.name" text="Add" />
        </v-form>
      </v-card>
      <v-card variant="outlined" class="border-error" title="Delete this repository" subtitle="Its code, issues and tracked time go for good.">
        <div class="flex flex-wrap gap-2 px-4 pb-4">
          <v-text-field v-model="confirmName" :label="`Type ${name} to confirm`" hide-details density="compact" class="min-w-64" />
          <v-btn color="error" :disabled="confirmName !== name" text="Delete repository" @click="remove" />
        </div>
      </v-card>
    </div>
  </div>
</template>
