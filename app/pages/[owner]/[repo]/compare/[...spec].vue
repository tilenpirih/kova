<script setup lang="ts">
import type { Commit, Repo } from '#shared/types/git'
import { mdiAlertOutline, mdiArrowLeft, mdiCheckCircle, mdiSourceBranch, mdiSourcePull } from '@mdi/js'

// /owner/repo/compare/<base>...<head>: what merging head into base would bring, and the form to ask for it.
const props = defineProps<{ repo: Repo }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

definePageMeta({ middleware: 'auth' })
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
const route = useRoute()
useHead({ title: () => `Compare · ${owner}/${name}` })

const spec = computed(() => [route.params.spec].flat().join('/'))
const base = computed(() => spec.value.split('...')[0] || props.repo.defaultBranch || '')
const head = computed(() => spec.value.split('...')[1] ?? '')
const choose = (b: string, h: string) => navigateTo(`${repoPath(owner, name, 'compare')}/${b}...${h}`, { replace: true })
const ready = computed(() => !!base.value && !!head.value && base.value !== head.value)
// Forks' branches can be the head too, as owner:branch.
const { data: forks } = useLazyFetch<{ owner: string, branches: string[] }[]>(`${api}/forks`, { server: false, default: () => [] })
const heads = computed(() => [...props.repo.branches.filter(b => b !== base.value), ...forks.value.flatMap(f => f.branches.map(b => `${f.owner}:${b}`))])

interface Compare { base: string, head: string, mergeBase: string | null, headSha: string, commits: Commit[], conflicts: string[], open: number | null }
// Only once both branches are picked. Awaited, so the server renders the title the browser would fill in (a title
// filled in only while hydrating left the button disabled in the server's HTML).
const { data, error, status, execute } = await useFetch<Compare>(`${api}/compare`, { query: { base, head }, immediate: ready.value, watch: false })
watch([base, head], () => ready.value && execute())

// The title from the one commit, else from the branch's name (fix/login-redirect → Fix login redirect); it follows
// another pick of branches until it's typed over.
const form = reactive({ title: '', body: '', draft: false })
let suggested = ''
watch(data, d => {
  if (!d || form.title !== suggested)
    return
  suggested = d.commits.length === 1 ? d.commits[0]!.subject : (d.head.split(/[/:]/).pop() ?? d.head).replace(/[-_]+/g, ' ').replace(/^./, c => c.toUpperCase())
  form.title = suggested
}, { immediate: true })
const busy = ref(false)
async function open() {
  busy.value = true
  try {
    const { number } = await $fetch<{ number: number }>(`${api}/pulls`, { method: 'POST', body: { ...form, base: base.value, head: head.value } })
    await navigateTo(repoPath(owner, name, 'pull', String(number)))
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    busy.value = false
  }
}
const diffStyle = useCookie<'split' | 'unified'>('diff-style', { default: () => 'split', maxAge: 365 * 24 * 60 * 60 })
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-4">
      <div>
        <h1 class="text-headline-small">
          {{ t('Open a pull request') }}
        </h1>
        <p class="text-body-medium text-medium-emphasis">
          {{ t('Pick the branch with the changes, and the one they should go into.') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <v-autocomplete
          :model-value="base" :items="repo.branches" :label="t('Into')" :prepend-inner-icon="mdiSourceBranch" density="compact" hide-details class="w-full sm:w-64 sm:flex-none"
          @update:model-value="(b: string) => b && choose(b, head)"
        />
        <v-icon :icon="mdiArrowLeft" class="hidden sm:block" />
        <v-autocomplete
          :model-value="head || null" :items="heads" :label="tg('From')" :prepend-inner-icon="mdiSourceBranch" density="compact" hide-details
          class="w-full sm:w-64 sm:flex-none" :placeholder="t('The branch with the changes')" persistent-placeholder @update:model-value="(h: string) => h && choose(base, h)"
        />
      </div>

      <v-progress-linear v-if="status === 'pending'" indeterminate />
      <v-alert v-if="error" type="warning" variant="tonal" :text="errorMessage(error)" />
      <template v-else-if="data && ready">
        <v-alert v-if="data.open" type="info" variant="tonal">
          <i18n-t tag="span" scope="global" keypath="{pull} already asks to merge {head} into {base}.">
            <template #pull>
              <nuxt-link :to="repoPath(owner, name, 'pull', String(data.open))" class="text-primary">#{{ data.open }}</nuxt-link>
            </template>
            <template #head>
              {{ head }}
            </template>
            <template #base>
              {{ base }}
            </template>
          </i18n-t>
        </v-alert>
        <v-alert v-else-if="!data.commits.length" type="info" variant="tonal" :text="t('{base} already has everything on {head}.', { base, head })" />
        <template v-else>
          <div class="flex items-center gap-2 text-body-medium">
            <v-icon :icon="data.conflicts.length ? mdiAlertOutline : mdiCheckCircle" :color="data.conflicts.length ? 'warning' : 'success'" />
            <span v-if="data.conflicts.length">{{ t('Conflicts in {files}: you can still open it, and resolve them on the branch.', { files: data.conflicts.join(', ') }) }}</span>
            <span v-else>{{ t('Merges cleanly.') }}</span>
          </div>
          <v-card variant="outlined" class="border-outline-variant">
            <v-form class="flex flex-col gap-3 p-4" @submit.prevent="open">
              <v-text-field v-model="form.title" :label="tg('Title')" hide-details />
              <markdown-editor v-model="form.body" :owner="owner" :repo="name" :rows="6" :placeholder="t('What it changes and why. Fixes #12 closes that issue when it\'s merged.')" @submit="form.title && open()" />
              <div class="flex flex-wrap items-center gap-2">
                <v-switch v-model="form.draft" :label="t('Draft: not ready to merge yet')" hide-details density="compact" />
                <v-spacer />
                <v-btn type="submit" color="primary" :prepend-icon="mdiSourcePull" :loading="busy" :disabled="!form.title.trim()" :text="t('Open pull request')" />
              </div>
            </v-form>
          </v-card>
          <h2 class="text-title-medium">
            {{ t('{count} commit | {count} commits', data.commits.length) }}
          </h2>
          <v-card variant="outlined" class="border-outline-variant">
            <v-list class="py-0" density="compact">
              <v-list-item v-for="c in data.commits" :key="c.sha" :to="repoPath(owner, name, 'commit', c.sha)" class="hairline-b">
                <template #prepend>
                  <user-avatar :name="c.author" :size="24" class="mr-3" />
                </template>
                <v-list-item-title>{{ c.subject }}</v-list-item-title>
                <v-list-item-subtitle>{{ c.author }} · {{ timeAgo(c.date) }}</v-list-item-subtitle>
              </v-list-item>
            </v-list>
          </v-card>
          <div class="flex items-center">
            <h2 class="text-title-medium flex-1">
              {{ t('Files changed') }}
            </h2>
            <v-btn-toggle v-model="diffStyle" mandatory density="compact" variant="outlined" divided color="primary">
              <v-btn value="split" :text="tg('Split')" size="small" />
              <v-btn value="unified" :text="tg('Unified')" size="small" />
            </v-btn-toggle>
          </div>
        </template>
      </template>
    </div>
    <commit-diff
      v-if="data && ready && data.commits.length" :key="`${base}...${head}`" class="hairline-t min-h-[60dvh]"
      :src="`${api}/compare/patch?base=${encodeURIComponent(base)}&head=${encodeURIComponent(head)}`" :diff-style="diffStyle"
    />
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Conflicts in {files}: you can still open it, and resolve them on the branch.": "Conflicts in {files}: you can still open it, and resolve them on the branch.",
    "Draft: not ready to merge yet": "Draft: not ready to merge yet",
    "Files changed": "Files changed",
    "Into": "Into",
    "Merges cleanly.": "Merges cleanly.",
    "Open a pull request": "Open a pull request",
    "Open pull request": "Open pull request",
    "Pick the branch with the changes, and the one they should go into.": "Pick the branch with the changes, and the one they should go into.",
    "The branch with the changes": "The branch with the changes",
    "What it changes and why. Fixes #12 closes that issue when it's merged.": "What it changes and why. Fixes #12 closes that issue when it's merged.",
    "{base} already has everything on {head}.": "{base} already has everything on {head}.",
    "{count} commit | {count} commits": "{count} commit | {count} commits"
  },
  "sl": {
    "Conflicts in {files}: you can still open it, and resolve them on the branch.": "Konflikti v {files}: še vedno jo lahko odprete in jih razrešite na veji.",
    "Draft: not ready to merge yet": "Osnutek: še ni pripravljen za združitev",
    "Files changed": "Spremenjene datoteke",
    "Into": "V",
    "Merges cleanly.": "Združi se brez konfliktov.",
    "Open a pull request": "Odpri zahtevo za združitev",
    "Open pull request": "Odpri zahtevo za združitev",
    "Pick the branch with the changes, and the one they should go into.": "Izberite vejo s spremembami in tisto, v katero naj gredo.",
    "The branch with the changes": "Veja s spremembami",
    "What it changes and why. Fixes #12 closes that issue when it's merged.": "Kaj spremeni in zakaj. Fixes #12 zapre to zadevo, ko je združena.",
    "{base} already has everything on {head}.": "{base} že ima vse z {head}.",
    "{count} commit | {count} commits": "{count} commit | {count} commita | {count} commiti | {count} commitov"
  }
}
</i18n>
