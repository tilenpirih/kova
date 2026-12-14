<script setup lang="ts">
import { mdiBroom, mdiDatabaseOutline, mdiFileImageOutline, mdiSourceRepository } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// Site administration → Repositories: what the data folder holds (repositories, uploads, database), every repository
// by size with a button to pack it now (git gc; a scheduled `git maintenance` runs anyway, server/plugins), and
// repositories on disk the database doesn't know (copied in, or from before accounts): adopting registers them.
const dates = useDates()
const { data, refresh: refreshSizes } = await useFetch('/api/admin/repos')
const { data: unadopted, refresh } = await useFetch('/api/admin/unadopted')
const error = ref('')
async function adopt(owner: string, name: string) {
  error.value = ''
  await $fetch('/api/admin/adopt', { method: 'POST', body: { owner, name } }).catch(e => error.value = errorMessage(e))
  await Promise.all([refresh(), refreshSizes()])
}

const HEADERS = [
  { title: tg('Repository'), key: 'name', sortable: true },
  { title: t('On disk'), key: 'bytes', sortable: true, align: 'end' as const },
  { title: t('Last push'), key: 'pushedAt', sortable: true },
  { title: '', key: 'actions', sortable: false, align: 'end' as const },
]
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
      <v-card v-for="s in [{ icon: mdiSourceRepository, title: 'Repositories', bytes: data.storage.repos }, { icon: mdiFileImageOutline, title: 'Uploads', bytes: data.storage.uploads }, { icon: mdiDatabaseOutline, title: 'Database', bytes: data.storage.database }]" :key="s.title" variant="tonal" class="px-4 py-3">
        <div class="flex items-center gap-2 text-label-large text-medium-emphasis">
          <v-icon :icon="s.icon" size="18" />{{ s.title }}
        </div>
        <div class="text-headline-small">
          {{ formatBytes(s.bytes) }}
        </div>
      </v-card>
    </div>
    <v-card v-if="data?.repos.length" variant="outlined" class="border-outline-variant">
      <v-data-table :headers="HEADERS" :items="data.repos" :sort-by="[{ key: 'bytes', order: 'desc' }]" density="compact" :items-per-page="25" hover>
        <template #[`item.name`]="{ item }">
          <nuxt-link :to="repoPath(item.owner, item.name)" class="text-primary no-underline hover:underline">{{ item.owner }}/{{ item.name }}</nuxt-link>
          <v-chip v-if="item.private" size="x-small" variant="outlined" :text="tg('Private')" class="ml-2" />
          <v-chip v-if="item.archivedAt" size="x-small" variant="tonal" color="warning" :text="tg('Archived')" class="ml-1" />
        </template>
        <template #[`item.bytes`]="{ item }">
          {{ formatBytes(item.bytes) }}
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

    <i18n-t scope="global" keypath="Bare repositories in the data folder ({path}) that aren't registered yet. Adopted ones start private; an owner that doesn't exist becomes an organization you own." tag="p" class="text-body-medium text-medium-emphasis">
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

<i18n lang="json">
{
  "en": {
    "Adopt": "Adopt",
    "Every repository on disk is registered.": "Every repository on disk is registered.",
    "Last push": "Last push",
    "Not registered": "Not registered",
    "On disk": "On disk",
    "Optimize": "Optimize",
    "Pack its objects now (git gc)": "Pack its objects now (git gc)",
    "never": "never"
  },
  "sl": {
    "Adopt": "Prevzemi",
    "Every repository on disk is registered.": "Vsi repozitoriji na disku so registrirani.",
    "Last push": "Zadnji potisk",
    "Not registered": "Ni registrirano",
    "On disk": "Na disku",
    "Optimize": "Optimiziraj",
    "Pack its objects now (git gc)": "Zapakiraj njegove objekte zdaj (git gc)",
    "never": "nikoli"
  }
}
</i18n>
