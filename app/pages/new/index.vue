<script setup lang="ts">
import { mdiDownloadOutline, mdiLockOutline, mdiWeb } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

definePageMeta({ middleware: 'auth' })
useHead({ title: tg('New repository') })

const route = useRoute()
const user = useUser()
const { data: orgs } = await useFetch('/api/me/orgs')
const owners = computed(() => [user.value!.name, ...(orgs.value ?? []).map(o => o.name)])
const form = reactive({
  owner: String(route.query.owner ?? '') || user.value!.name,
  name: '',
  description: '',
  private: false,
  readme: true,
})
const error = ref('')
const busy = ref(false)

// Import: from a URL (GitHub, GitLab, another forge), with a username and token for a private one.
const importing = ref('import' in route.query)
watch(() => route.query, q => importing.value = 'import' in q)
const cloneUrl = ref('')
const importUser = ref('')
const importToken = ref('')
const mirror = ref(false)
// The name from the URL's last part, until one is typed.
watch(cloneUrl, (url, old) => {
  const guess = (u: string) => u.replace(/\/+$/, '').split('/').at(-1)?.replace(/\.git$/, '') ?? ''
  if (!form.name || form.name === guess(old))
    form.name = guess(url)
})

async function submit() {
  busy.value = true
  error.value = ''
  try {
    // "github.com/owner/name" works too.
    const url = cloneUrl.value.trim().replace(/^(?!https?:\/\/)/, 'https://')
    const importAuth = importUser.value && importToken.value ? { username: importUser.value, password: importToken.value } : undefined
    const body = importing.value ? { ...form, readme: false, importUrl: url, importAuth, mirror: mirror.value } : form
    const repo = await $fetch<{ owner: string, name: string }>('/api/repos', { method: 'POST', body })
    await navigateTo(repoPath(repo.owner, repo.name))
  }
  catch (e) {
    error.value = errorMessage(e)
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page-narrow py-6">
    <div class="flex flex-wrap items-center gap-2 mb-4">
      <h1 class="text-headline-small">
        {{ importing ? t('Import a repository') : tg('New repository') }}
      </h1>
      <v-spacer />
      <v-btn :prepend-icon="mdiDownloadOutline" :variant="importing ? 'tonal' : 'text'" :text="importing ? t('Start empty instead') : t('Import from a URL')" @click="importing = !importing" />
    </div>
    <v-form class="flex flex-col gap-3" @submit.prevent="submit">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
      <div v-if="importing" class="flex flex-col gap-3">
        <v-text-field v-model="cloneUrl" :label="t('Clone URL')" placeholder="github.com/owner/name" :hint="t('Branches and tags')" persistent-hint autofocus>
          <template #message>
            <i18n-t tag="span" scope="global" keypath="Its branches and tags are copied. With issues, pull requests, releases and wiki, or many at once: {migrate}">
              <template #migrate>
                <nuxt-link to="/new/migrate" class="text-primary">{{ t('migrate from GitHub, GitLab or Gitea') }}</nuxt-link>
              </template>
            </i18n-t>
          </template>
        </v-text-field>
        <div class="flex flex-wrap gap-2">
          <v-text-field v-model="importUser" :label="t('Username (private ones)')" autocomplete="off" class="min-w-48" />
          <v-password-input v-model="importToken" :label="t('Password or access token')" autocomplete="new-password" :hint="t('Used once, not kept')" class="min-w-48" />
        </div>
        <v-switch
          v-model="mirror" color="primary" hide-details="auto" :disabled="!!importUser"
          :label="t('Keep it as a mirror: fetch from there every hour; read-only here')"
          :hint="importUser ? t('Mirrors are of public repositories (the password isn\'t kept)') : undefined" persistent-hint
        />
      </div>
      <div class="flex gap-2 items-start">
        <v-select v-model="form.owner" :items="owners" :label="tg('Owner')" class="max-w-[40%] sm:max-w-56" />
        <span class="text-headline-small pt-3">/</span>
        <v-text-field v-model="form.name" :label="t('Repository name')" :autofocus="!importing" />
      </div>
      <v-text-field v-model="form.description" :label="tg('Description (optional)')" />
      <v-radio-group v-model="form.private" hide-details>
        <v-radio :value="false">
          <template #label>
            <div class="flex items-center gap-2">
              <v-icon :icon="mdiWeb" />
              <i18n-t tag="span" scope="global" keypath="{public}: anyone can see it; you choose who can push.">
                <template #public>
                  <b>{{ t('Public') }}</b>
                </template>
              </i18n-t>
            </div>
          </template>
        </v-radio>
        <v-radio :value="true">
          <template #label>
            <div class="flex items-center gap-2">
              <v-icon :icon="mdiLockOutline" />
              <i18n-t tag="span" scope="global" keypath="{private}: only you, the organization's members and collaborators.">
                <template #private>
                  <b>{{ tg('Private') }}</b>
                </template>
              </i18n-t>
            </div>
          </template>
        </v-radio>
      </v-radio-group>
      <v-checkbox v-if="!importing" v-model="form.readme" :label="t('Start with a README (so it can be cloned right away)')" hide-details />
      <v-btn type="submit" color="primary" size="large" class="self-start" :loading="busy" :text="importing ? tg('Import repository') : t('Create repository')" />
    </v-form>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "Branches and tags": "Branches and tags",
    "Clone URL": "Clone URL",
    "Create repository": "Create repository",
    "Import a repository": "Import a repository",
    "Import from a URL": "Import from a URL",
    "Keep it as a mirror: fetch from there every hour; read-only here": "Keep it as a mirror: fetch from there every hour; read-only here",
    "Mirrors are of public repositories (the password isn't kept)": "Mirrors are of public repositories (the password isn't kept)",
    "Password or access token": "Password or access token",
    "Public": "Public",
    "Repository name": "Repository name",
    "Start empty instead": "Start empty instead",
    "Start with a README (so it can be cloned right away)": "Start with a README (so it can be cloned right away)",
    "Used once, not kept": "Used once, not kept",
    "Username (private ones)": "Username (private ones)",
    "migrate from GitHub, GitLab or Gitea": "migrate from GitHub, GitLab or Gitea"
  },
  "sl": {
    "Branches and tags": "Veje in značke",
    "Clone URL": "URL za kloniranje",
    "Create repository": "Ustvari repozitorij",
    "Import a repository": "Uvozi repozitorij",
    "Import from a URL": "Uvozi z URL-ja",
    "Keep it as a mirror: fetch from there every hour; read-only here": "Ohrani kot zrcalo: pridobi od tam vsako uro; tukaj samo za branje",
    "Mirrors are of public repositories (the password isn't kept)": "Zrcala so lahko le javnih repozitorijev (geslo se ne hrani)",
    "Password or access token": "Geslo ali žeton za dostop",
    "Public": "Javno",
    "Repository name": "Ime repozitorija",
    "Start empty instead": "Raje začni prazno",
    "Start with a README (so it can be cloned right away)": "Začni z README (da ga je mogoče takoj klonirati)",
    "Used once, not kept": "Uporabljeno enkrat, ne hrani se",
    "Username (private ones)": "Uporabniško ime (za zasebne)",
    "migrate from GitHub, GitLab or Gitea": "selitev z GitHuba, GitLaba ali Gitee"
  }
}
</i18n>
