<script setup lang="ts">
import type { CodeViewItem } from '@pierre/diffs'
import type { SnippetDraft } from '~/components/SnippetForm.vue'
import { mdiCheck, mdiContentCopy, mdiDeleteOutline, mdiLockOutline, mdiPencilOutline } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// A snippet: its files highlighted, each with its raw link; ?edit changes it (for its author and owners).
const route = useRoute()
const id = computed(() => Number(route.params.id))
interface Snippet { id: number, owner: string, author: string | null, title: string, description: string, private: boolean, updatedAt: string, files: { name: string, size: number, content: string | null }[], canEdit: boolean }
const { data: snippet, error, refresh } = await useFetch<Snippet>(() => `/api/snippets/${id.value}`)
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
useHead({ title: () => `${snippet.value?.title} · Snippet` })
const dates = useDates()

const items = computed<CodeViewItem<undefined>[]>(() => (snippet.value?.files ?? [])
  .filter(f => f.content !== null)
  .map(f => ({ id: f.name, type: 'file', file: { name: f.name, contents: f.content!, cacheKey: `${id.value}:${f.name}:${snippet.value!.updatedAt}` }, version: 0 })))

const url = useRequestURL({ xForwardedHost: true, xForwardedProto: true })
const cloneUrl = computed(() => `${url.origin}/snippets/${id.value}.git`)
const { copy, copied } = useClipboard({ copiedDuring: 1500 })

const editing = computed(() => route.query.edit !== undefined)
const draft = ref<SnippetDraft>()
watch(editing, e => {
  if (e && snippet.value)
    draft.value = { owner: snippet.value.owner, title: snippet.value.title, description: snippet.value.description, private: snippet.value.private, files: snippet.value.files.map(f => ({ name: f.name, content: f.content ?? '' })) }
}, { immediate: true })
const busy = ref(false)
async function save() {
  busy.value = true
  try {
    await $fetch(`/api/snippets/${id.value}`, { method: 'PUT', body: draft.value })
    await refresh()
    await navigateTo({ query: {} })
  }
  catch (e) {
    toast.error(e)
  }
  busy.value = false
}
const confirming = ref(false)
async function remove() {
  await $fetch(`/api/snippets/${id.value}`, { method: 'DELETE' }).catch(toast.error)
  await navigateTo('/snippets')
}
</script>

<template>
  <div v-if="snippet" class="page-container py-6 flex flex-col gap-4">
    <snippet-form v-if="editing && draft" v-model="draft" :busy="busy" @save="save" @cancel="navigateTo({ query: {} })" />
    <template v-else>
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex-1 min-w-48">
          <h1 class="text-headline-small flex items-center gap-2">
            {{ snippet.title }}
            <v-chip v-if="snippet.private" :prepend-icon="mdiLockOutline" size="small" variant="outlined" :text="tg('Private')" />
          </h1>
          <p class="text-body-medium text-medium-emphasis">
            <nuxt-link :to="`/${snippet.owner}`" class="text-primary no-underline hover:underline">{{ snippet.owner }}</nuxt-link>
            · <span :title="dates.datetime(snippet.updatedAt)">{{ t('updated {when}', { when: dates.ago(snippet.updatedAt) }) }}</span>
            <template v-if="snippet.author && snippet.author !== snippet.owner">
              {{ t('· by {author}', { author: snippet.author }) }}
            </template>
          </p>
        </div>
        <v-text-field
          :model-value="cloneUrl" readonly density="compact" hide-details class="font-code max-w-80" :aria-label="t('Clone URL')"
          :append-inner-icon="copied ? mdiCheck : mdiContentCopy" @click:append-inner="copy(cloneUrl)"
        />
        <template v-if="snippet.canEdit">
          <v-btn :prepend-icon="mdiPencilOutline" variant="tonal" :text="tg('Edit')" @click="navigateTo({ query: { edit: '' } })" />
          <v-btn :icon="mdiDeleteOutline" variant="text" :aria-label="t('Delete snippet')" @click="confirming = true" />
        </template>
      </div>
      <p v-if="snippet.description" class="text-body-large">
        {{ snippet.description }}
      </p>
      <div v-for="f in snippet.files.filter(x => x.content === null)" :key="f.name" class="text-body-medium">
        <a :href="`/snippets/${snippet.id}/raw/${encodeURIComponent(f.name)}`" class="text-primary font-code">{{ f.name }}</a>
        <span class="text-medium-emphasis"> {{ t('· {size}, not shown here', { size: formatBytes(f.size) }) }}</span>
      </div>
      <code-view :items="items" class="rounded-lg hairline overflow-hidden" />
      <div class="flex flex-wrap gap-3 text-body-small">
        <a v-for="f in snippet.files" :key="f.name" :href="`/snippets/${snippet.id}/raw/${encodeURIComponent(f.name)}`" class="text-primary font-code">{{ t('raw: {name}', { name: f.name }) }}</a>
      </div>
    </template>
    <v-dialog v-model="confirming" max-width="420">
      <v-card :title="t('Delete {title}?', { title: snippet.title })" :text="t('Its files and history go for good.')">
        <v-card-actions>
          <v-spacer />
          <v-btn :text="tg('Cancel')" @click="confirming = false" />
          <v-btn color="error" variant="flat" :text="tg('Delete')" @click="remove" />
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Clone URL": "Clone URL",
    "Delete snippet": "Delete snippet",
    "Delete {title}?": "Delete {title}?",
    "Its files and history go for good.": "Its files and history go for good.",
    "raw: {name}": "raw: {name}",
    "updated {when}": "updated {when}",
    "· by {author}": "· by {author}",
    "· {size}, not shown here": "· {size}, not shown here"
  },
  "sl": {
    "Clone URL": "URL za kloniranje",
    "Delete snippet": "Izbriši izrezek",
    "Delete {title}?": "Izbrišem {title}?",
    "Its files and history go for good.": "Njegove datoteke in zgodovina izginejo za vedno.",
    "raw: {name}": "surovo: {name}",
    "updated {when}": "posodobljeno {when}",
    "· by {author}": "· avtor {author}",
    "· {size}, not shown here": "· {size}, tukaj ni prikazano"
  }
}
</i18n>
