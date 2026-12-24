<script setup lang="ts">
import type { Commit, Repo } from '#shared/types/git'
import type { Templates } from '#shared/types/issues'
import { mdiAlertOutline, mdiCheckCircle, mdiSourceBranch, mdiSourceCommit, mdiSourcePull, mdiSwapHorizontal, mdiTagOutline } from '@mdi/js'

// /owner/repo/compare/<base>...<head>: what head has that base lacks, for branches, tags and commits; for two branches
// the form to ask for the merge too, if you're signed in.
const props = defineProps<{ repo: Repo }>()

const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
const route = useRoute()
useHead({ title: () => `${t('Compare')} · ${owner}/${name}` })

// Only one branch: the one with the changes, as on GitHub.
const spec = computed(() => [route.params.spec].flat().join('/').split('...'))
const base = computed(() => (spec.value.length > 1 && spec.value[0]) || props.repo.defaultBranch || '')
const head = computed(() => spec.value.at(-1) ?? '')
const choose = (b: string, h: string) => navigateTo(comparePath(owner, name, b, h), { replace: true })
const ready = computed(() => !!base.value && !!head.value && base.value !== head.value)
const user = useUser()
// Forks' branches can be the head too, as owner:branch.
const { data: forks } = useLazyFetch<{ owner: string, branches: string[] }[]>(`${api}/forks`, { server: false, default: () => [] })
// Then the tags, and a commit once its SHA is typed (or in the address).
const icon = (value: string, prependIcon: string) => ({ title: value, value, props: { prependIcon } })
const isSha = (text: string) => /^[0-9a-f]{7,64}$/i.test(text) && !props.repo.branches.includes(text) && !props.repo.tags.includes(text)
const typed = reactive({ base: '', head: '' })
// The lists only once one is used, as in RefSelect: a thousand tags cost the page's render.
const used = ref(false)
function refs(side: 'base' | 'head', current: string, other: string, more: string[] = []) {
  if (!used.value)
    return []
  const branches = new Set(props.repo.branches)
  return [
    ...[...new Set([typed[side].trim(), current])].filter(isSha).map(sha => icon(sha, mdiSourceCommit)),
    ...[...branches, ...more].filter(b => b !== other).map(b => icon(b, mdiSourceBranch)),
    ...props.repo.tags.filter(tag => tag !== other && !branches.has(tag)).map(tag => icon(tag, mdiTagOutline)),
  ]
}
const bases = computed(() => refs('base', base.value, head.value))
const heads = computed(() => refs('head', head.value, base.value, forks.value.flatMap(f => f.branches.map(b => `${f.owner}:${b}`))))

interface Compare { base: string, head: string, mergeBase: string | null, headSha: string, commits: Commit[], count: number, pull: boolean, conflicts: string[], open: number | null }
// Only once both branches are picked. Awaited, so the server renders the title the browser would fill in (a title
// filled in only while hydrating left the button disabled in the server's HTML).
const { data, error, status, execute } = await useFetch<Compare>(`${api}/compare`, { query: { base, head }, immediate: ready.value, watch: false })
watch([base, head], () => ready.value && execute())
// Two branches and someone signed in: a pull request. Otherwise it's to look at.
const asks = computed(() => !!user.value && (data.value && ready.value ? data.value.pull : ![base.value, head.value].some(r => isSha(r) || props.repo.tags.includes(r))))

// The title from the one commit, else from the branch's name (fix/login-redirect → Fix login redirect); it follows
// another pick of branches until it's typed over.
const form = reactive({ title: '', body: '', draft: false, reviewers: [] as string[] })
// The repo's PULL_REQUEST_TEMPLATE.md starts the text.
const { data: templates } = await useFetch<Templates>(`${api}/issues/templates`)
form.body = templates.value?.pull ?? ''
const { data: people } = useLazyFetch<string[]>(`${api}/pulls/reviewers`, { server: false, immediate: !!user.value, default: () => [] })
let suggested = ''
watch(data, d => {
  if (!d || form.title !== suggested)
    return
  suggested = d.commits.length === 1 ? d.commits[0]!.subject : (d.head.split(/[/:]/).pop() ?? d.head).replace(/[-_]+/g, ' ').replace(/^./, c => c.toUpperCase())
  form.title = suggested
}, { immediate: true })
const busy = ref(false)
async function open() {
  if (busy.value)
    return
  busy.value = true
  try {
    const { number } = await $fetch<{ number: number }>(`${api}/pulls`, { method: 'POST', body: { ...form, base: base.value, head: head.value } })
    refreshNuxtData(repoKey(owner, name))
    await navigateTo(repoPath(owner, name, 'pull', String(number)))
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    busy.value = false
  }
}
const { diffStyle, chosen, narrow } = useDiffStyle()
useViewer('CommitDiff', !!data.value?.commits.length)
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6 flex flex-col gap-4">
      <div>
        <h1 class="text-headline-small">
          {{ asks ? t('Open a pull request') : t('Compare') }}
        </h1>
        <p class="text-body-medium text-medium-emphasis">
          {{ asks ? t('Pick the branch with the changes, and the one they should go into.') : t('What changed from one branch, tag or commit to another.') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2" @focusin="used = true">
        <v-autocomplete
          v-model:search="typed.base" :model-value="base" :items="bases" :label="asks ? t('Into') : t('From')" :prepend-inner-icon="mdiSourceBranch" density="compact" hide-details
          class="w-full sm:w-64 sm:flex-none" @update:model-value="(b: string) => b && choose(b, head)"
        />
        <v-btn
          :icon="mdiSwapHorizontal" variant="text" size="small" class="mx-auto sm:mx-0" :disabled="!ready || head.includes(':')" :aria-label="t('Swap the two')" :title="t('Swap the two')"
          @click="choose(head, base)"
        />
        <v-autocomplete
          v-model:search="typed.head" :model-value="head || null" :items="heads" :label="asks ? t('From') : t('To')" :prepend-inner-icon="mdiSourceBranch" density="compact" hide-details
          class="w-full sm:w-64 sm:flex-none" :placeholder="asks ? t('The branch with the changes') : undefined" persistent-placeholder @update:model-value="(h: string) => h && choose(base, h)"
        />
      </div>

      <v-progress-linear v-if="status === 'pending'" indeterminate />
      <v-alert v-if="error" type="warning" variant="tonal" :text="errorMessage(error)" />
      <template v-else-if="data && ready">
        <v-alert v-if="data.open" type="info" variant="tonal">
          <i18n-t tag="span" keypath="{pull} already asks to merge {head} into {base}.">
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
        <v-alert v-else-if="!data.mergeBase" type="info" variant="tonal" :text="t('{base} and {head} have no history in common.', { base, head })" />
        <v-alert v-else-if="!data.commits.length" type="info" variant="tonal" :text="t('{base} already has everything on {head}.', { base, head })" />
        <template v-else>
          <div v-if="data.pull" class="flex items-center gap-2 text-body-medium">
            <v-icon :icon="data.conflicts.length ? mdiAlertOutline : mdiCheckCircle" :color="data.conflicts.length ? 'warning' : 'success'" />
            <span v-if="data.conflicts.length">{{ t('Conflicts in {files}: you can still open it, and resolve them on the branch.', { files: data.conflicts.join(', ') }) }}</span>
            <span v-else>{{ t('Merges cleanly.') }}</span>
          </div>
          <v-card v-if="asks" variant="outlined" class="border-outline-variant">
            <v-form class="flex flex-col gap-3 p-4" @submit.prevent="open">
              <v-text-field v-model="form.title" :label="t('Title')" hide-details />
              <markdown-editor v-model="form.body" :owner="owner" :repo="name" :rows="6" :placeholder="t('What it changes and why. Fixes #12 closes that issue when it\'s merged.')" @submit="form.title && open()" />
              <v-autocomplete
                v-if="people.some(p => p !== user?.name)" v-model="form.reviewers" :items="people.filter(p => p !== user?.name)" :label="t('Ask for a review')"
                multiple chips closable-chips density="compact" hide-details
              >
                <template #chip="{ props: chip, item }">
                  <v-chip v-bind="chip" :close-label="t('Remove {name}', { name: item })" />
                </template>
              </v-autocomplete>
              <div class="flex flex-wrap items-center gap-2">
                <v-switch v-model="form.draft" :label="t('Draft: not ready to merge yet')" hide-details density="compact" />
                <v-spacer />
                <v-btn type="submit" color="primary" :prepend-icon="mdiSourcePull" :loading="busy" :disabled="!form.title.trim()" :text="t('Open pull request')" />
              </div>
            </v-form>
          </v-card>
          <h2 class="text-title-medium">
            {{ t('{count} commit | {count} commits', data.count) }}
            <span v-if="data.count > data.commits.length" class="text-body-small text-medium-emphasis">{{ t('the newest {count} here', data.commits.length) }}</span>
          </h2>
          <!-- Plain rows: up to 250 of them (commits/[...spec].vue says what v-list-items cost). -->
          <v-card variant="outlined" class="border-outline-variant max-h-96 overflow-auto">
            <div @click="followLink">
              <a v-for="c in data.commits" :key="c.sha" :href="repoPath(owner, name, 'commit', c.sha)" class="row-link hairline-b flex items-center gap-3 px-4 py-2">
                <user-avatar :name="c.author" :size="24" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-body-medium">{{ c.subject }}</span>
                  <span class="block text-body-small text-medium-emphasis">{{ c.author }} · {{ timeAgo(c.date) }}</span>
                </span>
                <span class="font-code text-body-small text-medium-emphasis">{{ c.sha.slice(0, 7) }}</span>
              </a>
            </div>
          </v-card>
          <div class="flex items-center">
            <h2 class="text-title-medium flex-1">
              {{ t('Files changed') }}
            </h2>
            <v-btn-toggle v-if="!narrow" v-model="chosen" mandatory density="compact" variant="outlined" divided color="primary">
              <v-btn value="split" :text="t('Split')" size="small" />
              <v-btn value="unified" :text="t('Unified')" size="small" />
            </v-btn-toggle>
          </div>
        </template>
      </template>
    </div>
    <lazy-commit-diff
      v-if="data && ready && data.commits.length" :key="`${base}...${head}`" class="hairline-t min-h-[60dvh]"
      :src="`${api}/compare/patch?base=${encodeURIComponent(base)}&head=${encodeURIComponent(head)}`" :diff-style="diffStyle"
      :picture="(side, path) => pictureUrl(owner, name, side === 'after' ? data!.headSha : data!.mergeBase, path)"
    />
  </div>
</template>
