<script setup lang="ts">
import { mdiBroom, mdiDatabaseOutline, mdiFileImageOutline, mdiMagnify, mdiSourceRepository } from '@mdi/js'

// Site administration → Repositories: what the data folder holds (repositories, uploads, database), every repository
// by size with a button to pack it now (git gc; a scheduled `git maintenance` runs anyway, server/plugins), and
// repositories on disk the database doesn't know (copied in, or from before accounts): adopting registers them.
const dates = useDates()
const { data, refresh: refreshSizes } = await useLiveFetch('/api/admin/repos')
// With thousands of repositories, their sizes come in as they're measured.
useRefreshWhile(refreshSizes, () => !!data.value?.measuring, 3)
const { data: unadopted, refresh } = await useLiveFetch('/api/admin/unadopted')
const error = ref('')
async function adopt(owner: string, name: string) {
  error.value = ''
  await $fetch('/api/admin/adopt', { method: 'POST', body: { owner, name } }).catch(e => error.value = errorMessage(e))
  await Promise.all([refresh(), refreshSizes()])
}

const STORAGE = [
  { key: 'repos', icon: mdiSourceRepository, title: t('Repositories') },
  { key: 'uploads', icon: mdiFileImageOutline, title: t('Uploads') },
  { key: 'database', icon: mdiDatabaseOutline, title: t('Database') },
] as const
const HEADERS = [
  { title: t('Repository'), key: 'name', sortable: true },
  { title: t('On disk'), key: 'bytes', sortable: true, align: 'end' as const },
  { title: t('Last push'), key: 'pushedAt', sortable: true },
  { title: t('More'), key: 'actions', sortable: false, align: 'end' as const, headerProps: { class: 'text-transparent' } },
]
const search = ref('')
const shown = computed(() => (data.value?.repos ?? []).filter(r => `${r.owner}/${r.name}`.toLowerCase().includes((search.value ?? '').trim().toLowerCase())))
const packing = ref<string>()
async function gc(owner: string, name: string) {
  packing.value = `${owner}/${name}`
  try {
    const { before, after } = await $fetch('/api/admin/repos/gc', { method: 'POST', body: { owner, name } })
    toast.success(`${owner}/${name}: ${formatBytes(before)} → ${formatBytes(after)}`)
    await refreshSizes()
  }
  catch (e) {
    toast.error(e)
  }
  packing.value = undefined
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="data" class="grid gap-3 sm:grid-cols-3">
      <v-card v-for="s in STORAGE" :key="s.title" variant="tonal" class="px-4 py-3">
        <div class="flex items-center gap-2 text-label-large text-medium-emphasis">
          <v-icon :icon="s.icon" size="18" />{{ s.title }}
        </div>
        <div class="text-headline-small">
          {{ formatBytes(data.storage[s.key]) }}
        </div>
      </v-card>
    </div>
    <v-text-field
      v-if="data && data.repos.length > 25" v-model="search" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Search repositories')" :aria-label="t('Search repositories')"
      density="compact" hide-details clearable class="flex-none w-full sm:w-80"
    />
    <v-card v-if="data?.repos.length" variant="outlined" class="border-outline-variant">
      <v-data-table :headers="HEADERS" :items="shown" :sort-by="[{ key: 'bytes', order: 'desc' }]" density="compact" :items-per-page="25" hover>
        <template #[`item.name`]="{ item }">
          <nuxt-link :to="repoPath(item.owner, item.name)" class="text-primary no-underline hover:underline">{{ item.owner }}/{{ item.name }}</nuxt-link>
          <v-chip v-if="item.private" size="x-small" variant="outlined" :text="t('Private')" class="ml-2" />
          <v-chip v-if="item.archivedAt" size="x-small" variant="tonal" color="warning" :text="t('Archived')" class="ml-1" />
        </template>
        <template #[`item.bytes`]="{ item }">
          <template v-if="item.bytes !== null">
            {{ formatBytes(item.bytes) }}
          </template>
          <span v-else class="text-disabled">…</span>
        </template>
        <template #[`item.pushedAt`]="{ item }">
          <span v-if="item.pushedAt" :title="dates.datetime(item.pushedAt)">{{ dates.ago(item.pushedAt) }}</span>
          <span v-else class="text-disabled">{{ t('never') }}</span>
        </template>
        <template #[`item.actions`]="{ item }">
          <v-btn
            :prepend-icon="mdiBroom" size="small" variant="text" :text="t('Optimize')" :loading="packing === `${item.owner}/${item.name}`"
            :title="t('Pack its objects now (git gc)')" @click="gc(item.owner, item.name)"
          />
        </template>
      </v-data-table>
    </v-card>

    <h2 class="text-title-medium mt-2">
      {{ t('Not registered') }}
    </h2>

    <i18n-t keypath="Bare repositories in the data folder ({path}) that aren't registered yet. Adopted ones start private; an owner that doesn't exist becomes an organization you own." tag="p" class="text-body-medium text-medium-emphasis">
      <template #path>
        <code>repos/&lt;owner&gt;/&lt;name&gt;.git</code>
      </template>
    </i18n-t>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
    <v-card v-if="unadopted?.length" variant="outlined" class="border-outline-variant">
      <v-list class="py-0">
        <v-list-item v-for="r in unadopted" :key="`${r.owner}/${r.name}`" :prepend-icon="mdiSourceRepository" :title="`${r.owner}/${r.name}`" class="hairline-b">
          <template #append>
            <v-btn color="primary" variant="tonal" size="small" :text="t('Adopt')" @click="adopt(r.owner, r.name)" />
          </template>
        </v-list-item>
      </v-list>
    </v-card>
    <v-alert v-else type="info" variant="tonal" :text="t('Every repository on disk is registered.')" />
  </div>
</template>
