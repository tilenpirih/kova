<script setup lang="ts">
import { mdiAlertCircleOutline, mdiArchiveOutline, mdiBookOpenPageVariantOutline, mdiCheckboxMarkedCircleOutline, mdiCodeTags, mdiCogOutline, mdiContentCopy, mdiEye, mdiEyeOutline, mdiHistory, mdiLockOutline, mdiPlayCircleOutline, mdiSourceFork, mdiSourcePull, mdiSourceRepository, mdiStar, mdiStarOutline, mdiSync, mdiTimerOutline, mdiViewColumnOutline } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// A repo's header and tabs; the tab's page fills the rest of the window and scrolls inside itself.
const route = useRoute()
const owner = computed(() => String(route.params.owner))
const name = computed(() => String(route.params.repo))
const { data: repo, error, refresh } = await useFetch(() => `/api/repos/${owner.value}/${name.value}`)
// /acme/platform is the subgroup's page when acme has no repo platform (the two never share a name). Nuxt's dev build
// warns once (E4016) that the child page isn't rendered then: it isn't meant to be.
const group = computed(() => error.value?.statusCode === 404 ? `${owner.value}/${name.value}` : undefined)
if (error.value && !group.value)
  throw createError({ statusCode: error.value.statusCode, message: errorMessage(error.value), fatal: true })
// A renamed or transferred repo's old address (the API answers for it): on to the new one, the rest of the URL kept.
if (repo.value && `${repo.value.owner}/${repo.value.name}`.toLowerCase() !== `${owner.value}/${name.value}`.toLowerCase()) {
  const rest = route.path.slice(repoPath(owner.value, name.value).length)
  await navigateTo({ path: repoPath(repo.value.owner, repo.value.name) + rest, query: route.query, hash: route.hash }, { redirectCode: 301, replace: true })
}
useHead({ title: () => `${owner.value}/${name.value}` })

// The tab from the path's part after the repo: /owner/repo/<part>/…; tree, blob, blame, search, branches, tags and
// releases are the code's.
const TABS: Record<string, string> = { issues: 'issues', milestones: 'issues', pull: 'pulls', pulls: 'pulls', compare: 'pulls', board: 'board', time: 'time', commits: 'commits', commit: 'commits', actions: 'actions', wiki: 'wiki', settings: 'settings' }
const tab = computed(() => TABS[route.path.slice(repoPath(owner.value, name.value).length).split('/')[1] ?? ''] ?? 'code')
// The owner's path, each part a link: acme / platform.
const ownerCrumbs = computed(() => owner.value.split('/').map((part, i, parts) => ({ part, path: `/${parts.slice(0, i + 1).join('/')}` })))

// Clone from the address the browser used (behind a proxy, the one it forwards). SSH on port 22 gets the short form.
const url = useRequestURL({ xForwardedHost: true, xForwardedProto: true })
const sshPort = Number(useRuntimeConfig().public.sshPort)
const cloneWith = useCookie<'http' | 'ssh'>('clone_with', { default: () => 'http', maxAge: 365 * 86_400 })
const cloneUrl = computed(() => cloneWith.value === 'ssh' && sshPort
  ? sshPort === 22 ? `git@${url.hostname}:${owner.value}/${name.value}.git` : `ssh://git@${url.hostname}:${sshPort}/${owner.value}/${name.value}.git`
  : `${url.origin}/${owner.value}/${name.value}.git`)
const { copy, copied } = useClipboard({ copiedDuring: 1500 })
const copyClone = () => copy(cloneUrl.value)

const user = useUser()
async function star() {
  await $fetch(`/api/repos/${owner.value}/${name.value}/star`, { method: repo.value!.starred ? 'DELETE' : 'PUT' }).catch(toast.error)
  await refresh()
}
const forking = ref(false)
// A fork's changes go back into the upstream's default branch; the compare page there picks another branch of the fork.
const upstreamCompare = computed(() => {
  const up = repo.value?.fork
  return up?.defaultBranch && repo.value!.defaultBranch ? `${repoPath(up.owner, up.name, 'compare')}/${up.defaultBranch}...${owner.value}:${repo.value!.defaultBranch}` : undefined
})
async function watchRepo() {
  const was = repo.value!.watching
  await $fetch(`/api/repos/${owner.value}/${name.value}/watch`, { method: was ? 'DELETE' : 'PUT' }).catch(toast.error)
  toast.success(was ? t('Not watching: only what you take part in notifies you') : t('Watching: its issues and pull requests notify you'))
  await refresh()
}
</script>

<template>
  <owner-profile v-if="group" :key="group" :name="group" />
  <div v-else-if="repo" class="flex flex-col h-[calc(100dvh_-_var(--v-layout-top)_-_var(--v-layout-bottom))]">
    <!-- Compact on phones: one line for the name and Clone, no description, the tabs scrolling sideways. -->
    <header class="hairline-b px-3 sm:px-4 pt-2 sm:pt-3 flex flex-col gap-1">
      <div class="flex items-center gap-2 text-title-medium sm:text-title-large min-w-0">
        <v-icon :icon="mdiSourceRepository" size="20" class="text-medium-emphasis shrink-0 hidden sm:inline-flex" />
        <span class="flex items-center gap-1 min-w-0">
          <template v-for="c in ownerCrumbs" :key="c.path">
            <!-- The owner gives way before the repo's name on a narrow screen: "ac… / website", not "ac… / webs…". -->
            <nuxt-link :to="c.path" class="text-medium-emphasis no-underline hover:underline truncate shrink-[8] min-w-[3ch]">{{ c.part }}</nuxt-link>
            <span class="text-medium-emphasis shrink-0">/</span>
          </template>
          <nuxt-link :to="repoPath(owner, name)" class="text-on-surface no-underline truncate">{{ name }}</nuxt-link>
        </span>
        <v-chip v-if="repo.private" :prepend-icon="mdiLockOutline" size="small" variant="outlined" class="shrink-0 hidden sm:flex" :text="tg('Private')" />
        <v-icon v-if="repo.private" :icon="mdiLockOutline" size="16" class="sm:hidden text-medium-emphasis shrink-0" :aria-label="tg('Private')" />
        <v-chip v-if="repo.archived" :prepend-icon="mdiArchiveOutline" size="small" variant="tonal" color="warning" class="shrink-0" :text="tg('Archived')" />
        <v-chip
          v-if="repo.mirror" :prepend-icon="mdiSync" size="small" variant="tonal" color="secondary" class="shrink-0" :text="t('Mirror')"
          :title="t('A mirror of {url}', { url: repo.mirror.url })" :href="repo.mirror.url" target="_blank" rel="noopener noreferrer"
        />
        <v-spacer />
        <v-btn
          v-if="user" :icon="repo.watching ? mdiEye : mdiEyeOutline" :color="repo.watching ? 'primary' : undefined" variant="text" size="small" class="shrink-0"
          :aria-label="repo.watching ? t('Stop watching') : t('Watch')" :title="repo.watching ? t('Watching: click to stop') : t('Watch: hear about every issue and pull request')"
          :aria-pressed="repo.watching" @click="watchRepo"
        />
        <v-btn
          :to="user ? undefined : '/login'" :prepend-icon="repo.starred ? mdiStar : mdiStarOutline" :color="repo.starred ? 'warning' : undefined" variant="outlined"
          size="small" class="shrink-0" :text="String(repo.stars)" :aria-label="repo.starred ? t('Unstar ({count})', { count: repo.stars }) : t('Star ({count})', { count: repo.stars })"
          :aria-pressed="repo.starred" @click="user && star()"
        />
        <v-btn
          :to="user ? undefined : '/login'" :prepend-icon="mdiSourceFork" variant="outlined" size="small" class="shrink-0" :text="String(repo.forks)"
          :aria-label="t('Fork ({count})', { count: repo.forks })" :title="t('Fork: your own copy, to change and offer back')" @click="forking = !!user"
        />
        <v-menu :close-on-content-click="false">
          <template #activator="{ props }">
            <v-btn v-bind="props" :prepend-icon="mdiCodeTags" color="primary" variant="flat" size="small" class="shrink-0" :aria-label="t('Clone')">
              <span class="hidden sm:inline">{{ t('Clone') }}</span>
            </v-btn>
          </template>
          <v-card max-width="440" :title="t('Clone')">
            <template #append>
              <v-btn-toggle v-if="sshPort" v-model="cloneWith" mandatory density="compact" variant="outlined" divided color="primary">
                <v-btn value="http" text="HTTP" />
                <v-btn value="ssh" text="SSH" />
              </v-btn-toggle>
            </template>
            <v-card-subtitle class="pb-2">
              <i18n-t v-if="cloneWith === 'ssh' && sshPort" tag="span" scope="global" keypath="With an {key} of yours.">
                <template #key>
                  <nuxt-link to="/settings?tab=keys" class="text-primary">{{ t('SSH key') }}</nuxt-link>
                </template>
              </i18n-t>
              <template v-else>
                {{ t('Sign in with your username and password, or an access token.') }}
              </template>
            </v-card-subtitle>
            <div class="flex items-center gap-1 px-4 pb-4">
              <v-text-field :model-value="cloneUrl" readonly density="compact" hide-details class="font-code" @focus="($event.target as HTMLInputElement).select()" />
              <v-btn :icon="copied ? mdiCheckboxMarkedCircleOutline : mdiContentCopy" variant="text" :aria-label="t('Copy clone URL')" @click="copyClone" />
            </div>
          </v-card>
        </v-menu>
      </div>
      <p v-if="repo.fork" class="text-body-small text-medium-emphasis truncate">
        <i18n-t scope="global" tag="span" keypath="Forked from {repo}">
          <template #repo>
            <nuxt-link :to="repoPath(repo.fork.owner, repo.fork.name)" class="text-medium-emphasis">{{ repo.fork.owner }}/{{ repo.fork.name }}</nuxt-link>
          </template>
        </i18n-t>
        <template v-if="upstreamCompare">
          ·
          <nuxt-link :to="upstreamCompare" class="text-primary">{{ t('Offer changes back') }}</nuxt-link>
        </template>
      </p>
      <div v-if="repo.description || repo.topics.length" class="hidden sm:flex items-center gap-2 min-w-0">
        <p v-if="repo.description" class="text-body-medium text-medium-emphasis truncate">
          {{ repo.description }}
        </p>
        <v-chip
          v-for="topic in repo.topics" :key="topic" :to="{ path: '/explore', query: { q: topic } }" size="x-small" color="primary" variant="tonal" class="shrink-0"
          :text="topic"
        />
      </div>
      <v-tabs :model-value="tab" density="compact" color="primary" class="self-start max-w-full -mb-px">
        <!-- exact: the repo's home is an empty child path, which vue-router counts as active on every page of the repo. -->
        <v-tab value="code" :to="repoPath(owner, name)" exact :prepend-icon="mdiCodeTags" :text="tg('Code')" />
        <v-tab value="issues" :to="repoPath(owner, name, 'issues')" :prepend-icon="mdiAlertCircleOutline" :text="tg('Issues')" />
        <v-tab value="pulls" :to="repoPath(owner, name, 'pulls')" :prepend-icon="mdiSourcePull" :text="tg('Pull requests')" />
        <v-tab value="board" :to="repoPath(owner, name, 'board')" :prepend-icon="mdiViewColumnOutline" :text="tg('Board')" />
        <v-tab v-if="repo.access !== 'read'" value="time" :to="repoPath(owner, name, 'time')" :prepend-icon="mdiTimerOutline" :text="tg('Time')" />
        <v-tab value="commits" :to="repoPath(owner, name, 'commits')" :prepend-icon="mdiHistory" :text="tg('Commits')" />
        <v-tab value="actions" :to="repoPath(owner, name, 'actions')" :prepend-icon="mdiPlayCircleOutline" :text="t('Actions')" />
        <v-tab value="wiki" :to="repoPath(owner, name, 'wiki')" :prepend-icon="mdiBookOpenPageVariantOutline" :text="tg('Wiki')" />
        <v-tab v-if="repo.access === 'admin' || repo.access === 'maintain'" value="settings" :to="repoPath(owner, name, 'settings')" :prepend-icon="mdiCogOutline" :text="tg('Settings')" />
      </v-tabs>
    </header>
    <lazy-fork-dialog v-if="forking" v-model="forking" :repo="repo" />
    <nuxt-page :repo="repo" class="flex-1 min-h-0" />
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "A mirror of {url}": "A mirror of {url}",
    "Actions": "Actions",
    "Clone": "Clone",
    "Copy clone URL": "Copy clone URL",
    "Fork ({count})": "Fork ({count})",
    "Fork: your own copy, to change and offer back": "Fork: your own copy, to change and offer back",
    "Mirror": "Mirror",
    "Not watching: only what you take part in notifies you": "Not watching: only what you take part in notifies you",
    "Offer changes back": "Offer changes back",
    "SSH key": "SSH key",
    "Sign in with your username and password, or an access token.": "Sign in with your username and password, or an access token.",
    "Star ({count})": "Star ({count})",
    "Stop watching": "Stop watching",
    "Unstar ({count})": "Unstar ({count})",
    "Watch": "Watch",
    "Watch: hear about every issue and pull request": "Watch: hear about every issue and pull request",
    "Watching: click to stop": "Watching: click to stop",
    "Watching: its issues and pull requests notify you": "Watching: its issues and pull requests notify you"
  },
  "sl": {
    "A mirror of {url}": "Zrcalo {url}",
    "Actions": "Akcije",
    "Clone": "Kloniraj",
    "Copy clone URL": "Kopiraj URL za kloniranje",
    "Fork ({count})": "Razcepi ({count})",
    "Fork: your own copy, to change and offer back": "Razcepi: lastna kopija, ki jo spreminjate in spremembe ponudite nazaj",
    "Mirror": "Zrcalo",
    "Not watching: only what you take part in notifies you": "Ne spremljate: obvestila dobite samo o tem, pri čemer sodelujete",
    "Offer changes back": "Ponudi spremembe nazaj",
    "SSH key": "Ključ SSH",
    "Sign in with your username and password, or an access token.": "Prijavite se z uporabniškim imenom in geslom ali z žetonom za dostop.",
    "Star ({count})": "Dodaj zvezdico ({count})",
    "Stop watching": "Prenehaj spremljati",
    "Unstar ({count})": "Odstrani zvezdico ({count})",
    "Watch": "Spremljaj",
    "Watch: hear about every issue and pull request": "Spremljaj: obveščeni boste o vsaki zadevi in zahtevi za združitev",
    "Watching: click to stop": "Spremljate: kliknite za prenehanje",
    "Watching: its issues and pull requests notify you": "Spremljate: o njegovih zadevah in zahtevah za združitev prejemate obvestila"
  }
}
</i18n>
