<script setup lang="ts">
import type { Access } from '#shared/types/git'
import { mdiAccountMultipleOutline, mdiDeleteOutline, mdiPencilOutline, mdiPlus, mdiSourceRepository } from '@mdi/js'

// An organization's teams (Gitea's way): people, a role, and all its repos or the ones chosen. Above them, the base
// role every member has in every repo. Its owners change both; members see them.
const props = defineProps<{ org: string, members: string[], canManage: boolean }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })
const ROLES = repoRoles()

const api = `/api/owners/${encodeURIComponent(props.org)}`

interface Team { id?: number, name: string, description: string, role: Access, allRepos: boolean, members: string[], repos: string[] }
const { data, refresh } = await useFetch<{ baseRole: 'none' | 'read' | 'write', teams: Team[] }>(`${api}/teams`)
// Its repos and its subgroups', by their path in it (platform/api).
const { data: repos } = await useFetch('/api/repos', { query: { owner: props.org, subgroups: 1 } })
const repoPaths = computed(() => (repos.value ?? []).map(r => `${r.owner}/${r.name}`.slice(props.org.length + 1)).sort())

const BASE_ROLES = [
  { title: tg('Write'), value: 'write', subtitle: t('Every member pushes to every repository') },
  { title: tg('Read'), value: 'read', subtitle: t('Every member sees every repository; teams give more') },
  { title: tg('None'), value: 'none', subtitle: t('Members see only public repositories and their teams\'') },
]
async function setBaseRole(baseRole: string) {
  await $fetch(api, { method: 'PATCH', body: { baseRole } }).then(() => toast.success(tg('Saved')), toast.error)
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
    toast.success(tg('Saved'))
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
    <v-card variant="outlined" class="border-outline-variant" :title="t('Members\' base role')" :subtitle="t('What everyone in the organization may do in all its repositories. Teams and collaborators add to it.')">
      <div class="px-4 pb-4">
        <v-select
          :model-value="data.baseRole" :items="BASE_ROLES" :disabled="!canManage" hide-details class="max-w-md"
          :item-props="(r: typeof BASE_ROLES[number]) => ({ title: r.title, subtitle: r.subtitle })" @update:model-value="setBaseRole"
        />
      </div>
    </v-card>

    <div class="flex items-center justify-between gap-2">
      <h2 class="text-title-medium">
        {{ t('Teams') }}
      </h2>
      <v-btn v-if="canManage" :prepend-icon="mdiPlus" color="primary" variant="tonal" :text="t('New team')" @click="edit()" />
    </div>
    <v-empty-state
      v-if="!data.teams.length" :icon="mdiAccountMultipleOutline" :headline="t('No teams yet')"
      :text="t('A team gives its people a role in all the organization\'s repositories, or in the ones you choose.')"
    />
    <v-card v-for="team in data.teams" :key="team.id" variant="outlined" class="border-outline-variant">
      <v-card-item>
        <v-card-title class="flex items-center gap-2">
          {{ team.name }}
          <v-chip size="small" color="primary" variant="tonal" :text="roleTitle(team.role)" />
        </v-card-title>
        <v-card-subtitle v-if="team.description">
          {{ team.description }}
        </v-card-subtitle>
        <template v-if="canManage" #append>
          <v-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Change {name}', { name: team.name })" @click="edit(team)" />
          <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="tg('Delete {name}', { name: team.name })" @click="remove(team)" />
        </template>
      </v-card-item>
      <div class="flex flex-col gap-2 px-4 pb-4 text-body-medium">
        <div class="flex flex-wrap items-center gap-2">
          <avatar-stack v-if="team.members.length" :names="team.members" />
          <span class="text-medium-emphasis">{{ team.members.length ? team.members.join(', ') : t('No one yet') }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-1">
          <v-icon :icon="mdiSourceRepository" size="16" class="text-medium-emphasis" />
          <span v-if="team.allRepos" class="text-medium-emphasis">{{ t('Every repository') }}</span>
          <v-chip v-for="r in team.repos" v-else :key="r" size="small" :to="`/${org}/${r}`" :text="r" />
          <span v-if="!team.allRepos && !team.repos.length" class="text-medium-emphasis">{{ tg('No repositories yet') }}</span>
        </div>
      </div>
    </v-card>

    <v-dialog :model-value="!!editing" max-width="560" @update:model-value="open => !open && (editing = undefined)">
      <v-card v-if="editing" :title="editing.id ? t('Change {name}', { name: editing.name }) : t('New team')">
        <v-form class="flex flex-col gap-3 px-6 pb-2" @submit.prevent="save">
          <v-text-field v-model="editing.name" :label="tg('Name')" autofocus />
          <v-text-field v-model="editing.description" :label="tg('Description')" />
          <v-select v-model="editing.role" :items="ROLES" :label="tg('Role')" :item-props="(r: typeof ROLES[number]) => ({ title: r.title, subtitle: r.subtitle })" />
          <v-autocomplete v-model="editing.members" :items="members" :label="tg('People')" multiple chips closable-chips :hint="t('People in the organization')" persistent-hint />
          <v-switch v-model="editing.allRepos" :label="t('Every repository of the organization and its subgroups, new ones too')" hide-details />
          <v-autocomplete
            v-if="!editing.allRepos" v-model="editing.repos" :items="repoPaths" :label="tg('Repositories')" multiple chips
            closable-chips
          />
          <button type="submit" hidden />
        </v-form>
        <v-card-actions>
          <v-spacer />
          <v-btn :text="tg('Cancel')" @click="editing = undefined" />
          <v-btn color="primary" variant="flat" :loading="saving" :disabled="!editing.name" :text="tg('Save')" @click="save" />
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "A team gives its people a role in all the organization's repositories, or in the ones you choose.": "A team gives its people a role in all the organization's repositories, or in the ones you choose.",
    "Change {name}": "Change {name}",
    "Every member pushes to every repository": "Every member pushes to every repository",
    "Every member sees every repository; teams give more": "Every member sees every repository; teams give more",
    "Every repository": "Every repository",
    "Every repository of the organization and its subgroups, new ones too": "Every repository of the organization and its subgroups, new ones too",
    "Members see only public repositories and their teams'": "Members see only public repositories and their teams'",
    "Members' base role": "Members' base role",
    "New team": "New team",
    "No one yet": "No one yet",
    "No teams yet": "No teams yet",
    "People in the organization": "People in the organization",
    "Teams": "Teams",
    "What everyone in the organization may do in all its repositories. Teams and collaborators add to it.": "What everyone in the organization may do in all its repositories. Teams and collaborators add to it."
  },
  "sl": {
    "A team gives its people a role in all the organization's repositories, or in the ones you choose.": "Ekipa svojim ljudem da vlogo v vseh repozitorijih organizacije ali v tistih, ki jih izberete.",
    "Change {name}": "Spremeni {name}",
    "Every member pushes to every repository": "Vsak član potiska v vse repozitorije",
    "Every member sees every repository; teams give more": "Vsak član vidi vse repozitorije; ekipe dajo več",
    "Every repository": "Vsi repozitoriji",
    "Every repository of the organization and its subgroups, new ones too": "Vsi repozitoriji organizacije in njenih podskupin, tudi novi",
    "Members see only public repositories and their teams'": "Člani vidijo samo javne repozitorije in repozitorije svojih ekip",
    "Members' base role": "Osnovna vloga članov",
    "New team": "Nova ekipa",
    "No one yet": "Še nihče",
    "No teams yet": "Še ni ekip",
    "People in the organization": "Ljudje v organizaciji",
    "Teams": "Ekipe",
    "What everyone in the organization may do in all its repositories. Teams and collaborators add to it.": "Kaj lahko vsak v organizaciji počne v vseh njenih repozitorijih. Ekipe in sodelavci dodajo k temu."
  }
}
</i18n>
