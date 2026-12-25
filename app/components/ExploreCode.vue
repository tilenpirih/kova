<script setup lang="ts">
import type { CodeSearchAll } from '#shared/types/git'
import { mdiAccountGroupOutline, mdiFileSearchOutline, mdiMagnify } from '@mdi/js'

// Explore's Code tab: a text (?q=) in every repository the visitor can see, or in one owner's (?owner=). The server
// looks through some at a time; this goes on asking until ten more have it, and then on request.
const route = useRoute()
const q = computed(() => String(route.query.q ?? ''))
const owner = computed(() => String(route.query.owner ?? '') || undefined)
const typed = ref(q.value)
watch(q, value => typed.value = value)
const go = (query: Record<string, string | undefined>) => navigateTo({ path: route.path, query: { ...route.query, page: undefined, ...query } })

const found = shallowRef<CodeSearchAll['repos']>([])
const progress = shallowRef<Omit<CodeSearchAll, 'repos'>>()
const error = ref('')
const running = shallowRef<AbortController>()

async function look(from?: number) {
  running.value?.abort()
  const mine = running.value = new AbortController()
  error.value = ''
  if (!from) {
    found.value = []
    progress.value = undefined
  }
  const enough = found.value.length + 10
  try {
    while (codeQuery(q.value).text.length >= 2) {
      const { repos, ...rest } = await $fetch<CodeSearchAll>('/api/explore/code', { query: { q: q.value, owner: owner.value, from }, signal: mine.signal })
      if (mine.signal.aborted)
        return
      found.value = [...found.value, ...repos]
      progress.value = rest
      from = rest.next
      if (!from || found.value.length >= enough)
        break
    }
  }
  catch (e) {
    if (!mine.signal.aborted)
      error.value = errorMessage(e)
  }
  if (running.value === mine)
    running.value = undefined
}
onMounted(() => look())
watch([q, owner], () => look())
onBeforeUnmount(() => running.value?.abort())
</script>

<template>
  <div class="flex flex-col gap-3">
    <form class="flex flex-wrap items-center gap-2" role="search" @submit.prevent="go({ q: typed.trim() || undefined })">
      <v-text-field
        v-model="typed" :prepend-inner-icon="mdiMagnify" data-search :placeholder="t('Search the code')" :aria-label="t('Search the code')"
        density="compact" hide-details autofocus class="flex-1 min-w-56"
      />
      <v-chip v-if="owner" :prepend-icon="mdiAccountGroupOutline" closable :close-label="t('Search every repository')" @click:close="go({ owner: undefined })">
        {{ t('Only in {name}', { name: owner }) }}
      </v-chip>
    </form>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
    <v-progress-linear v-if="running && q" :indeterminate="!progress" :model-value="progress && 100 * progress.searched / progress.total" />
    <p v-if="progress && found.length" class="text-body-medium text-medium-emphasis" aria-live="polite">
      {{ t('In {count} repository | In {count} repositories', found.length) }}
      <template v-if="progress.next">
        · {{ t('{searched} of {total} looked through', { searched: progress.searched, total: progress.total }) }}
      </template>
    </p>

    <section v-for="r in found" :key="`${r.owner}/${r.name}`" class="flex flex-col gap-2 mt-2">
      <h2 class="flex items-center gap-2 text-title-medium min-w-0">
        <nuxt-link :to="repoPath(r.owner, r.name)" class="truncate text-on-surface no-underline hover:underline">
          {{ r.owner }}/{{ r.name }}
        </nuxt-link>
        <span v-if="r.private" class="i-mdiLockOutline size-4 shrink-0 text-medium-emphasis" role="img" :aria-label="t('Private')" :title="t('Private')" />
        <v-spacer />
        <nuxt-link v-if="r.truncated" :to="{ path: repoPath(r.owner, r.name, 'search'), query: { q } }" class="shrink-0 text-body-medium text-primary no-underline hover:underline">
          {{ t('Everything found here') }}
        </nuxt-link>
      </h2>
      <code-matches :owner="r.owner" :name="r.name" :at="r.ref" :files="r.files" :q="q" />
    </section>

    <v-btn v-if="progress?.next && !running && found.length" variant="tonal" class="self-center mt-2" :text="t('Look further')" @click="look(progress.next)" />
    <v-empty-state
      v-if="!running && !found.length && !error && (progress || codeQuery(q).text.length < 2)" :icon="mdiFileSearchOutline"
      :headline="progress?.total ? t('No repository contains “{text}”', { text: q }) : t('Search the code of every repository')"
      :text="t('It looks through the default branches of the repositories you can see, forks left out, for the text as typed, in any case. Add path:server/ or path:*.ts to look only there.')"
    />
  </div>
</template>
