<script setup lang="ts">
import type { CodeSearch, Repo } from '#shared/types/git'
import { mdiFileSearchOutline, mdiMagnify } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()

const { t } = useI18n({ useScope: 'local' })

// /owner/repo/search?q=…&ref=…: lines of code with the text, at a branch, tag or commit (the default branch).
const { owner, name } = props.repo
const route = useRoute()
const q = computed(() => String(route.query.q ?? ''))
const at = computed(() => String(route.query.ref ?? '') || props.repo.defaultBranch || '')
useHead({ title: () => `${q.value ? `${q.value} · ` : ''}Search · ${owner}/${name}` })

const typed = ref(q.value)
watch(q, value => typed.value = value)
const { data, status } = await useFetch<CodeSearch>(`/api/repos/${owner}/${name}/search`, { query: { q, ref: at }, immediate: Boolean(at.value) })
const search = () => navigateTo({ query: { ...route.query, q: typed.value.trim() || undefined } })
const blob = (path: string, line?: number) => `${repoPath(owner, name, 'blob', data.value?.ref, path)}${line ? `#L${line}` : ''}`

/** The text cut around each occurrence of the query, to mark them. */
function parts(text: string) {
  const lower = text.toLowerCase()
  const needle = q.value.toLowerCase()
  const out: { text: string, hit: boolean }[] = []
  let from = 0
  for (let i = needle ? lower.indexOf(needle) : -1; i >= 0; i = lower.indexOf(needle, from)) {
    out.push({ text: text.slice(from, i), hit: false }, { text: text.slice(i, i + needle.length), hit: true })
    from = i + needle.length
  }
  out.push({ text: text.slice(from), hit: false })
  return out
}
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-3">
      <form class="flex flex-wrap gap-2" role="search" @submit.prevent="search">
        <v-text-field
          v-model="typed" :prepend-inner-icon="mdiMagnify" :placeholder="t('Search the code')" density="compact" hide-details autofocus
          class="flex-1 min-w-56" :aria-label="t('Search the code')"
        />
        <ref-select
          v-if="repo.defaultBranch" :repo="repo" :current="data?.ref ?? at" class="w-full sm:w-56 sm:flex-none"
          @change="r => navigateTo({ query: { ...route.query, ref: r } })"
        />
      </form>
      <v-progress-linear v-if="status === 'pending'" indeterminate />
      <template v-if="data?.files.length">
        <p class="text-body-medium text-medium-emphasis">
          {{ data.truncated ? t('The first {count} file in {ref} | The first {count} files in {ref}', { count: data.files.length, ref: data.ref }, data.files.length) : t('{count} file in {ref} | {count} files in {ref}', { count: data.files.length, ref: data.ref }, data.files.length) }}
        </p>
        <v-card v-for="f in data.files" :key="f.path" variant="outlined" class="border-outline-variant">
          <div class="px-4 py-2 hairline-b bg-surface-container-low">
            <nuxt-link :to="blob(f.path)" class="font-code text-body-medium text-primary no-underline hover:underline break-all">
              {{ f.path }}
            </nuxt-link>
          </div>
          <nuxt-link
            v-for="m in f.matches" :key="m.line" :to="blob(f.path, m.line)"
            class="flex gap-3 px-4 py-0.5 font-code text-body-small text-on-surface no-underline hover:bg-surface-container"
          >
            <span class="text-medium-emphasis w-10 text-right shrink-0">{{ m.line }}</span>
            <span class="whitespace-pre overflow-hidden text-ellipsis"><template v-for="(p, i) in parts(m.text)" :key="i"><mark v-if="p.hit" class="bg-primary-container text-on-primary-container rounded-sm">{{ p.text }}</mark><template v-else>{{ p.text }}</template></template></span>
          </nuxt-link>
        </v-card>
      </template>
      <v-empty-state
        v-else-if="status !== 'pending'" :icon="mdiFileSearchOutline"
        :headline="!repo.defaultBranch ? t('This repository is empty') : q.length >= 2 ? t('No file on {ref} contains “{text}”', { ref: data?.ref ?? at, text: q }) : t('Search the code')"
        :text="repo.defaultBranch ? q.length < 2 ? t('Type two characters or more. Any case matches.') : t('It looks for the text as typed, in any case. Another branch may have it.') : undefined"
      />
    </div>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "It looks for the text as typed, in any case. Another branch may have it.": "It looks for the text as typed, in any case. Another branch may have it.",
    "No file on {ref} contains “{text}”": "No file on {ref} contains “{text}”",
    "Search the code": "Search the code",
    "The first {count} file in {ref} | The first {count} files in {ref}": "The first {count} file in {ref} | The first {count} files in {ref}",
    "This repository is empty": "This repository is empty",
    "Type two characters or more. Any case matches.": "Type two characters or more. Any case matches.",
    "{count} file in {ref} | {count} files in {ref}": "{count} file in {ref} | {count} files in {ref}"
  },
  "sl": {
    "It looks for the text as typed, in any case. Another branch may have it.": "Išče besedilo, kot je vneseno, ne glede na velike in male črke. Morda ga ima druga veja.",
    "No file on {ref} contains “{text}”": "Nobena datoteka na {ref} ne vsebuje »{text}«",
    "Search the code": "Išči po kodi",
    "The first {count} file in {ref} | The first {count} files in {ref}": "Prva {count} datoteka v {ref} | Prvi {count} datoteki v {ref} | Prve {count} datoteke v {ref} | Prvih {count} datotek v {ref}",
    "This repository is empty": "Ta repozitorij je prazen",
    "Type two characters or more. Any case matches.": "Vnesite dva znaka ali več. Velike in male črke niso pomembne.",
    "{count} file in {ref} | {count} files in {ref}": "{count} datoteka v {ref} | {count} datoteki v {ref} | {count} datoteke v {ref} | {count} datotek v {ref}"
  }
}
</i18n>
