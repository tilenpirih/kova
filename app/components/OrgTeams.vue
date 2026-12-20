<script setup lang="ts">
import type { Access } from '#shared/types/git'
import { mdiAccountMultipleOutline, mdiDeleteOutline, mdiPencilOutline, mdiPlus, mdiSourceRepository } from '@mdi/js'

// An organization's teams (Gitea's way): people, a role, and all its repos or the ones chosen. Above them, the base
// role every member has in every repo. Its owners change both; members see them.
const props = defineProps<{ org: string, members: string[], canManage: boolean }>()
const ROLES = repoRoles()

const api = `/api/owners/${encodeURIComponent(props.org)}`

interface Team { id?: number, name: string, description: string, role: Access, allRepos: boolean, members: string[], repos: string[] }
const { data, refresh } = await useFetch<{ baseRole: 'none' | 'read' | 'write', teams: Team[] }>(`${api}/teams`)
// Its repos and its subgroups', by their path in it (platform/api).
const { data: repos } = await useFetch('/api/repos', { query: { owner: props.org, subgroups: 1 } })
const repoPaths = computed(() => (repos.value ?? []).map(r => `${r.owner}/${r.name}`.slice(props.org.length + 1)).sort())

const BASE_ROLES = [
  { title: t('Write'), value: 'write', subtitle: t('Every member pushes to every repository') },
  { title: t('Read'), value: 'read', subtitle: t('Every member sees every repository; teams give more') },
  { title: t('None'), value: 'none', subtitle: t('Members see only public repositories and their teams\'') },
]
async function setBaseRole(baseRole: string) {
  await $fetch(api, { method: 'PATCH', body: { baseRole } }).then(() => toast.success(t('Saved')), toast.error)
  await refresh()
}

// One dialog makes or changes a team, all of it at once.
const editing = ref<Team>()
const saving = ref(false)
const edit = (team?: Team) => editing.value = team ? { ...team, members: [...team.members], repos: [...team.repos] } : { name: '', description: '', role: 'write', allRepos: false, members: [], repos: [] }
async function save() {
  saving.value = true
  try {
    await $fetch(`${api}/teams`, { method: 'POST', body: editing.value })
    editing.value = undefined
    toast.success(t('Saved'))
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
  saving.value = false
}
async function remove(team: Team) {
  await $fetch(`${api}/teams/${team.id}`, { method: 'DELETE' }).catch(toast.error)
  await refresh()
}
</script>

<template>
  <div v-if="data" class="flex flex-col gap-4">
    <app-card variant="outlined" class="border-outline-variant" :title="t('Members\' base role')" :subtitle="t('What everyone in the organization may do in all its repositories. Teams and collaborators add to it.')">
      <div class="px-4 pb-4">
        <app-select
          :model-value="data.baseRole" :items="BASE_ROLES" :disabled="!canManage" hide-details class="max-w-md"
          :item-props="(r: typeof BASE_ROLES[number]) => ({ title: r.title, subtitle: r.subtitle })" @update:model-value="setBaseRole"
        />
      </div>
    </app-card>

    <div class="flex items-center justify-between gap-2">
      <h2 class="text-title-medium">
        {{ t('Teams') }}
      </h2>
      <app-btn v-if="canManage" :prepend-icon="mdiPlus" color="primary" variant="tonal" :text="t('New team')" @click="edit()" />
    </div>
    <app-empty-state
      v-if="!data.teams.length" :icon="mdiAccountMultipleOutline" :headline="t('No teams yet')"
      :text="t('A team gives its people a role in all the organization\'s repositories, or in the ones you choose.')"
    />
    <app-card v-for="team in data.teams" :key="team.id" variant="outlined" class="border-outline-variant">
      <app-card-item>
        <div class="card-title flex items-center gap-2">
          {{ team.name }}
          <app-chip size="small" color="primary" variant="tonal" :text="roleTitle(team.role)" />
        </div>
        <div v-if="team.description" class="card-subtitle">
          {{ team.description }}
        </div>
        <template v-if="canManage" #append>
          <app-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Change {name}', { name: team.name })" @click="edit(team)" />
          <app-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Delete {name}', { name: team.name })" @click="remove(team)" />
        </template>
      </app-card-item>
      <div class="flex flex-col gap-2 px-4 pb-4 text-body-medium">
        <div class="flex flex-wrap items-center gap-2">
          <avatar-stack v-if="team.members.length" :names="team.members" />
          <span class="text-medium-emphasis">{{ team.members.length ? team.members.join(', ') : t('No one yet') }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-1">
          <app-icon :icon="mdiSourceRepository" size="16" class="text-medium-emphasis" />
          <span v-if="team.allRepos" class="text-medium-emphasis">{{ t('Every repository') }}</span>
          <app-chip v-for="r in team.repos" v-else :key="r" size="small" :to="`/${org}/${r}`" :text="r" />
          <span v-if="!team.allRepos && !team.repos.length" class="text-medium-emphasis">{{ t('No repositories yet') }}</span>
        </div>
      </div>
    </app-card>

    <app-dialog :model-value="!!editing" max-width="560" @update:model-value="open => !open && (editing = undefined)">
      <app-card v-if="editing" :title="editing.id ? t('Change {name}', { name: editing.name }) : t('New team')">
        <form novalidate class="flex flex-col gap-3 px-6 pb-2" @submit.prevent="save">
          <app-text-field v-model="editing.name" :label="t('Name')" autofocus />
          <app-text-field v-model="editing.description" :label="t('Description')" />
          <app-select v-model="editing.role" :items="ROLES" :label="t('Role')" :item-props="(r: typeof ROLES[number]) => ({ title: r.title, subtitle: r.subtitle })" />
          <app-select v-model="editing.members" autocomplete :items="members" :label="t('People')" multiple chips closable-chips :hint="t('People in the organization')" persistent-hint />
          <app-switch v-model="editing.allRepos" :label="t('Every repository of the organization and its subgroups, new ones too')" hide-details />
          <app-select
            v-if="!editing.allRepos"
            v-model="editing.repos" autocomplete :items="repoPaths" :label="t('Repositories')" multiple chips
            closable-chips
          />
          <button type="submit" hidden />
        </form>
        <div class="card-actions">
          <div class="flex-grow-1" />
          <app-btn slim variant="text" :text="t('Cancel')" @click="editing = undefined" />
          <app-btn slim color="primary" variant="flat" :loading="saving" :disabled="!editing.name" :text="t('Save')" @click="save" />
        </div>
      </app-card>
    </app-dialog>
  </div>
</template>
