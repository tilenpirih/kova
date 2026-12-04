<script setup lang="ts">
import { mdiAlertCircleOutline, mdiCheckCircleOutline, mdiClockOutline, mdiGithub, mdiGitlab, mdiLockOutline, mdiOpenInNew, mdiTeaOutline } from '@mdi/js'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Migrate repositories' })

type Service = 'github' | 'gitlab' | 'gitea'
// Where each makes a token, and what it needs to read repos, issues and releases (private ones too).
const SERVICES: Record<Service, { name: string, icon: string, url: string, scopes: string, tokenPage: (url: string) => string }> = {
  github: { name: 'GitHub', icon: mdiGithub, url: 'https://github.com', scopes: 'repo', tokenPage: url => `${url}/settings/tokens/new?scopes=repo&description=Kova` },
  gitlab: { name: 'GitLab', icon: mdiGitlab, url: 'https://gitlab.com', scopes: 'read_api, read_repository', tokenPage: url => `${url}/-/user_settings/personal_access_tokens?name=Kova&scopes=read_api,read_repository` },
  gitea: { name: 'Gitea or Forgejo', icon: mdiTeaOutline, url: '', scopes: 'read:repository, read:issue, read:user', tokenPage: url => `${url}/user/settings/applications` },
}

const route = useRoute()
const user = useUser()
const { data: orgs } = await useFetch('/api/me/orgs')
const owners = computed(() => [user.value!.name, ...(orgs.value ?? []).map(o => o.name)])

interface Found { login: string, repos: { fullName: string, name: string, description: string, private: boolean }[] }
const found = ref<Found | null>(null)
const listing = ref(false)
const error = ref('')
const source = reactive({ service: 'github' as Service, url: SERVICES.github.url, token: '' })
// "gitea.example.com" works too.
const serverUrl = computed(() => source.url.trim().replace(/\/+$/, '').replace(/^(?!https?:\/\/)(?=.)/, 'https://'))
watch(() => source.service, (service, old) => {
  if (!source.url || source.url === SERVICES[old].url)
    source.url = SERVICES[service].url
  found.value = null
})

const selected = ref<string[]>([])
const search = ref('')
async function list() {
  listing.value = true
  error.value = ''
  try {
    found.value = await $fetch<Found>('/api/imports/repos', { method: 'POST', body: { ...source, url: serverUrl.value } })
    selected.value = []
  }
  catch (e) {
    error.value = errorMessage(e)
  }
  finally {
    listing.value = false
  }
}

const headers = [{ title: 'Repository', key: 'fullName' }, { title: 'Becomes', key: 'name', sortable: false }]
const options = reactive({ owner: String(route.query.owner ?? '') || user.value!.name, issues: true, releases: true, wiki: true })
const { data: imports, refresh } = await useFetch('/api/imports', { default: () => [] })
const starting = ref(false)
async function start() {
  starting.value = true
  try {
    await $fetch('/api/imports', { method: 'POST', body: { ...source, url: serverUrl.value, ...options, repos: selected.value } })
    toast.success(selected.value.length === 1 ? 'Migration started' : `${selected.value.length} migrations started`)
    selected.value = []
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    starting.value = false
  }
}

const busy = computed(() => imports.value.some(i => i.status === 'queued' || i.status === 'running'))
useIntervalFn(() => busy.value && refresh(), 2000)
const STATUS: Record<string, { icon: string, color?: string }> = {
  queued: { icon: mdiClockOutline },
  done: { icon: mdiCheckCircleOutline, color: 'success' },
  failed: { icon: mdiAlertCircleOutline, color: 'error' },
}
const warnings = (text: string) => text.trim().split('\n').filter(Boolean)
</script>

<template>
  <div class="page-narrow py-6 flex flex-col gap-6">
    <div>
      <h1 class="text-headline-small">
        Migrate repositories
      </h1>
      <p class="text-medium-emphasis mt-1">
        Bring repositories over from another forge with their issues, pull requests, comments, labels, milestones,
        releases and wiki. <nuxt-link to="/new?import" class="text-primary">
          One repository by its clone URL
        </nuxt-link> works from anywhere too.
      </p>
    </div>

    <v-card variant="outlined" class="border-outline-variant p-4 flex flex-col gap-3">
      <v-btn-toggle v-model="source.service" mandatory color="primary" variant="outlined" divided class="self-start">
        <v-btn v-for="(s, key) in SERVICES" :key="key" :value="key" :prepend-icon="s.icon" :text="s.name" />
      </v-btn-toggle>
      <v-form class="flex flex-col gap-3" @submit.prevent="list">
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <v-text-field v-model="source.url" label="Server" :hint="source.service === 'gitea' ? 'Where your Gitea or Forgejo is, e.g. git.example.com' : 'Change it for a server of your own'" persistent-hint />
        <v-text-field v-model="source.token" label="Access token" type="password" autocomplete="new-password" hint="Scopes" persistent-hint>
          <template #message>
            <span>
              With {{ SERVICES[source.service].scopes }}.
              <a v-if="serverUrl" :href="SERVICES[source.service].tokenPage(serverUrl)" target="_blank" rel="noopener" class="text-primary">Make one <v-icon :icon="mdiOpenInNew" size="x-small" /></a>
              It's kept in memory until the migrations finish, never saved.
            </span>
          </template>
        </v-text-field>
        <v-btn type="submit" color="primary" class="self-start" :loading="listing" :disabled="!source.token || !serverUrl" text="Show repositories" />
      </v-form>
    </v-card>

    <v-card v-if="found" variant="outlined" class="border-outline-variant p-4 flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-title-medium">What {{ found.login }} can see on {{ SERVICES[source.service].name }}</span>
        <v-spacer />
        <v-text-field v-model="search" label="Filter" density="compact" hide-details clearable class="max-w-64" />
      </div>
      <v-data-table
        v-model="selected" :headers="headers" :items="found.repos" item-value="fullName" :search="search"
        show-select select-strategy="all" density="compact" :items-per-page="25" :no-data-text="search ? 'None match the filter' : 'This account sees no repositories there'"
      >
        <template #[`item.fullName`]="{ item }">
          <div class="py-1">
            <div class="flex items-center gap-1">
              {{ item.fullName }} <v-icon v-if="item.private" :icon="mdiLockOutline" size="x-small" class="text-medium-emphasis" />
            </div>
            <div v-if="item.description" class="text-body-small text-medium-emphasis line-clamp-1">
              {{ item.description }}
            </div>
          </div>
        </template>
        <template #[`item.name`]="{ item }">
          <span class="text-medium-emphasis">{{ options.owner }}/{{ item.name }}</span>
        </template>
      </v-data-table>
      <div class="flex flex-wrap gap-x-6">
        <v-checkbox v-model="options.issues" label="Issues and pull requests, with comments, labels and milestones" hide-details density="compact" />
        <v-checkbox v-model="options.releases" label="Releases and their files" hide-details density="compact" />
        <v-checkbox v-model="options.wiki" label="Wiki" hide-details density="compact" />
      </div>
      <p class="text-body-small text-medium-emphasis">
        Each keeps its visibility. People who sign in here with the same {{ SERVICES[source.service].name }} account
        keep their issues and comments; everyone else's name goes on top of what they wrote.
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <v-select v-model="options.owner" :items="owners" label="Into" density="compact" hide-details class="max-w-56" />
        <v-btn color="primary" :loading="starting" :disabled="!selected.length" :text="selected.length === 1 ? 'Migrate 1 repository' : `Migrate ${selected.length} repositories`" @click="start" />
      </div>
    </v-card>

    <div v-if="imports.length" class="flex flex-col">
      <h2 class="text-title-medium mb-2">
        Your migrations
      </h2>
      <div v-for="i in imports" :key="i.id" class="flex gap-3 py-2 hairline-b">
        <v-progress-circular v-if="i.status === 'running'" indeterminate size="20" width="2" color="primary" class="mt-0.5" />
        <v-icon v-else :icon="STATUS[i.status]!.icon" :color="STATUS[i.status]!.color" class="mt-0.5" />
        <div class="flex-1 min-w-0">
          <div>
            <span class="text-medium-emphasis">{{ i.source }} →</span>
            <nuxt-link v-if="i.repoOwner && i.repoName" :to="repoPath(i.repoOwner, i.repoName)" class="text-primary">
              {{ i.repoOwner }}/{{ i.repoName }}
            </nuxt-link>
            <span v-else>{{ i.target }}</span>
          </div>
          <div class="text-body-small" :class="i.error ? 'text-error' : 'text-medium-emphasis'">
            {{ i.error ?? (i.status === 'queued' ? 'Waiting for the ones before it' : i.step) }}
          </div>
          <details v-if="i.warnings" class="text-body-small text-medium-emphasis">
            <summary class="cursor-pointer">
              {{ warnings(i.warnings).length }} {{ warnings(i.warnings).length === 1 ? 'thing' : 'things' }} left behind
            </summary>
            <div v-for="(w, n) in warnings(i.warnings)" :key="n">
              {{ w }}
            </div>
          </details>
        </div>
        <span class="text-body-small text-medium-emphasis" :title="fullDate(i.createdAt)">{{ timeAgo(i.createdAt) }}</span>
      </div>
    </div>
  </div>
</template>
