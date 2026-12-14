<script setup lang="ts">
import type { RefDetail, Repo } from '#shared/types/git'
import { mdiDeleteOutline, mdiDownload, mdiMagnify, mdiSourceBranch, mdiSourcePull, mdiTagOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// /owner/repo/branches and /tags: each with its last commit, a branch with how far it is from the default one.
definePageMeta({ alias: '/:owner()/:repo()/tags' })
const { owner, name } = props.repo
const route = useRoute()
const kind = computed(() => route.path.endsWith('/tags') ? 'tag' : 'branch')
useHead({ title: () => `${kind.value === 'tag' ? 'Tags' : 'Branches'} · ${owner}/${name}` })

const { data: refs, refresh } = await useFetch<RefDetail[]>(`/api/repos/${owner}/${name}/refs`)
const user = useUser()
const canWrite = props.repo.access !== 'read'
async function remove(branch: string) {
  try {
    await $fetch(`/api/repos/${owner}/${name}/branches/${branch}`, { method: 'DELETE' })
    toast.success(t('{name} deleted', { name: branch }))
    await Promise.all([refresh(), refreshNuxtData()])
  }
  catch (e) {
    toast.error(e)
  }
}
const search = ref('')
const shown = computed(() => (refs.value ?? [])
  .filter(r => r.kind === kind.value && r.name.toLowerCase().includes(search.value?.toLowerCase() ?? ''))
  // The default branch first.
  .sort((a, b) => Number(b.name === props.repo.defaultBranch && b.kind === 'branch') - Number(a.name === props.repo.defaultBranch && a.kind === 'branch')))
const archive = (ref: string, format: 'zip' | 'tar.gz') => `${repoPath(owner, name, 'archive', ref)}.${format}`
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <v-btn-toggle :model-value="kind" mandatory density="compact" variant="outlined" divided color="primary">
          <v-btn value="branch" :to="repoPath(owner, name, 'branches')" :prepend-icon="mdiSourceBranch" :text="t('{count} Branch | {count} Branches', repo.branches.length)" />
          <v-btn value="tag" :to="repoPath(owner, name, 'tags')" :prepend-icon="mdiTagOutline" :text="t('{count} Tag | {count} Tags', repo.tags.length)" />
        </v-btn-toggle>
        <v-text-field
          v-model="search" :prepend-inner-icon="mdiMagnify" :placeholder="kind === 'tag' ? t('Find a tag') : t('Find a branch')" density="compact" hide-details clearable
          class="w-full sm:w-auto sm:min-w-56 sm:max-w-80"
        />
      </div>
      <v-card variant="outlined" class="border-outline-variant">
        <v-list v-if="shown.length" class="py-0" lines="two">
          <v-list-item v-for="r in shown" :key="r.name" class="hairline-b">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <nuxt-link :to="repoPath(owner, name, 'tree', r.name)" class="font-code text-body-medium font-500 text-primary no-underline hover:underline break-all">
                {{ r.name }}
              </nuxt-link>
              <v-chip v-if="r.kind === 'branch' && r.name === repo.defaultBranch" size="x-small" variant="tonal" color="primary" :text="t('Default')" />
              <span v-else-if="r.kind === 'branch'" class="text-body-small text-medium-emphasis" :title="t('Compared with {defaultBranch}', { defaultBranch: repo.defaultBranch })">
                {{ t('{behind} behind · {ahead} ahead', { behind: r.behind, ahead: r.ahead }) }}
              </span>
            </div>
            <div class="flex items-center gap-2 text-body-small text-medium-emphasis min-w-0 mt-1">
              <user-avatar :name="r.commit.author" :size="18" />
              <nuxt-link :to="repoPath(owner, name, 'commit', r.commit.sha)" class="text-medium-emphasis no-underline hover:underline truncate">
                {{ r.commit.subject }}
              </nuxt-link>
              <span class="shrink-0" :title="fullDate(r.commit.date)">· {{ timeAgo(r.commit.date) }}</span>
            </div>
            <template #append>
              <template v-if="r.kind === 'branch' && r.name !== repo.defaultBranch">
                <v-btn
                  v-if="r.pull" :to="repoPath(owner, name, 'pull', String(r.pull))" :prepend-icon="mdiSourcePull" variant="tonal" color="success" size="small"
                  :text="`#${r.pull}`" class="mr-1"
                />
                <v-btn
                  v-else-if="user && r.ahead" :to="`${repoPath(owner, name, 'compare')}/${repo.defaultBranch}...${r.name}`" :icon="mdiSourcePull" variant="text"
                  size="small" :aria-label="t('Open a pull request from {name}', { name: r.name })"
                />
                <v-btn v-if="canWrite" :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="tg('Delete {name}', { name: r.name })" @click="remove(r.name)" />
              </template>
              <v-menu location="bottom end">
                <template #activator="{ props: menu }">
                  <v-btn v-bind="menu" :icon="mdiDownload" variant="text" size="small" :aria-label="t('Download {name}', { name: r.name })" />
                </template>
                <v-list density="compact" slim>
                  <v-list-item :href="archive(r.name, 'zip')" :title="t('ZIP')" />
                  <v-list-item :href="archive(r.name, 'tar.gz')" :title="t('tar.gz')" />
                </v-list>
              </v-menu>
            </template>
          </v-list-item>
        </v-list>
        <v-empty-state
          v-else :icon="kind === 'tag' ? mdiTagOutline : mdiSourceBranch"
          :headline="search ? (kind === 'tag' ? t('No tags match “{search}”', { search }) : t('No branches match “{search}”', { search })) : kind === 'tag' ? t('No tags yet') : t('No branches yet')"
          :text="kind === 'tag' && !search ? t('Push one with git push --tags.') : undefined"
        />
      </v-card>
    </div>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Compared with {defaultBranch}": "Compared with {defaultBranch}",
    "Default": "Default",
    "Download {name}": "Download {name}",
    "Find a branch": "Find a branch",
    "Find a tag": "Find a tag",
    "No branches match “{search}”": "No branches match “{search}”",
    "No branches yet": "No branches yet",
    "No tags match “{search}”": "No tags match “{search}”",
    "No tags yet": "No tags yet",
    "Open a pull request from {name}": "Open a pull request from {name}",
    "Push one with git push --tags.": "Push one with git push --tags.",
    "ZIP": "ZIP",
    "tar.gz": "tar.gz",
    "{behind} behind · {ahead} ahead": "{behind} behind · {ahead} ahead",
    "{count} Branch | {count} Branches": "{count} Branch | {count} Branches",
    "{count} Tag | {count} Tags": "{count} Tag | {count} Tags",
    "{name} deleted": "{name} deleted"
  },
  "sl": {
    "Compared with {defaultBranch}": "V primerjavi z {defaultBranch}",
    "Default": "Privzeto",
    "Download {name}": "Prenesi {name}",
    "Find a branch": "Najdi vejo",
    "Find a tag": "Najdi značko",
    "No branches match “{search}”": "Nobena veja se ne ujema z »{search}«",
    "No branches yet": "Še ni vej",
    "No tags match “{search}”": "Nobena značka se ne ujema z »{search}«",
    "No tags yet": "Še ni značk",
    "Open a pull request from {name}": "Odpri zahtevo za združitev iz {name}",
    "Push one with git push --tags.": "Potisnite jo z git push --tags.",
    "ZIP": "ZIP",
    "tar.gz": "tar.gz",
    "{behind} behind · {ahead} ahead": "{behind} zadaj · {ahead} spredaj",
    "{count} Branch | {count} Branches": "{count} veja | {count} veji | {count} veje | {count} vej",
    "{count} Tag | {count} Tags": "{count} značka | {count} znački | {count} značke | {count} značk",
    "{name} deleted": "{name} izbrisana"
  }
}
</i18n>
