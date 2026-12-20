<script setup lang="ts">
import type { RefDetail, Repo } from '#shared/types/git'
import { mdiDeleteOutline, mdiDownload, mdiMagnify, mdiSourceBranch, mdiSourcePull, mdiTagOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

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
        <app-btn-toggle :model-value="kind" mandatory density="compact" variant="outlined" divided color="primary">
          <app-btn value="branch" :to="repoPath(owner, name, 'branches')" :prepend-icon="mdiSourceBranch" :text="t('{count} Branch | {count} Branches', repo.branches.length)" />
          <app-btn value="tag" :to="repoPath(owner, name, 'tags')" :prepend-icon="mdiTagOutline" :text="t('{count} Tag | {count} Tags', repo.tags.length)" />
        </app-btn-toggle>
        <app-text-field
          v-model="search" :prepend-inner-icon="mdiMagnify" :placeholder="kind === 'tag' ? t('Find a tag') : t('Find a branch')" density="compact" hide-details clearable
          class="w-full sm:w-auto sm:min-w-56 sm:max-w-80"
        />
      </div>
      <app-card variant="outlined" class="border-outline-variant">
        <app-list v-if="shown.length" class="py-0" lines="two">
          <app-list-item v-for="r in shown" :key="r.name" class="hairline-b">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <nuxt-link :to="repoPath(owner, name, 'tree', r.name)" class="font-code text-body-medium font-500 text-primary no-underline hover:underline break-all">
                {{ r.name }}
              </nuxt-link>
              <app-chip v-if="r.kind === 'branch' && r.name === repo.defaultBranch" size="x-small" variant="tonal" color="primary" :text="t('Default')" />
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
                <app-btn
                  v-if="r.pull" :to="repoPath(owner, name, 'pull', String(r.pull))" :prepend-icon="mdiSourcePull" variant="tonal" color="success" size="small"
                  :text="`#${r.pull}`" class="mr-1"
                />
                <app-btn
                  v-else-if="user && r.ahead" :to="`${repoPath(owner, name, 'compare')}/${repo.defaultBranch}...${r.name}`" :icon="mdiSourcePull" variant="text"
                  size="small" :aria-label="t('Open a pull request from {name}', { name: r.name })"
                />
                <app-btn v-if="canWrite" :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Delete {name}', { name: r.name })" @click="remove(r.name)" />
              </template>
              <app-menu location="bottom end">
                <template #activator="{ props: menu }">
                  <app-btn v-bind="menu" :icon="mdiDownload" variant="text" size="small" :aria-label="t('Download {name}', { name: r.name })" />
                </template>
                <app-list density="compact" slim>
                  <app-list-item :href="archive(r.name, 'zip')" :title="t('ZIP')" />
                  <app-list-item :href="archive(r.name, 'tar.gz')" :title="t('tar.gz')" />
                </app-list>
              </app-menu>
            </template>
          </app-list-item>
        </app-list>
        <app-empty-state
          v-else :icon="kind === 'tag' ? mdiTagOutline : mdiSourceBranch"
          :headline="search ? (kind === 'tag' ? t('No tags match “{search}”', { search }) : t('No branches match “{search}”', { search })) : kind === 'tag' ? t('No tags yet') : t('No branches yet')"
          :text="kind === 'tag' && !search ? t('Push one with git push --tags.') : undefined"
        />
      </app-card>
    </div>
  </div>
</template>
