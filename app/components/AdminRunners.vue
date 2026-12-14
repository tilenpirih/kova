<script setup lang="ts">
import { mdiCheck, mdiContentCopy, mdiDeleteOutline, mdiRefresh, mdiRunFast } from '@mdi/js'

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// Site administration → Runners: the machines that run CI jobs (act_runner or Forgejo's runner), the token a new one
// registers with, and the command that starts one in Docker.
const dates = useDates()
const { data, refresh } = await useFetch('/api/admin/runners')
const site = useRequestURL({ xForwardedHost: true, xForwardedProto: true }).origin
const command = computed(() => `docker run -d --name kova-runner --restart unless-stopped \\
  -v /var/run/docker.sock:/var/run/docker.sock -v kova-runner:/data \\
  -e GITEA_INSTANCE_URL=${site} \\
  -e GITEA_RUNNER_REGISTRATION_TOKEN=${data.value?.token ?? ''} \\
  -e GITEA_RUNNER_NAME=runner-1 \\
  gitea/act_runner:latest`)
const { copy, copied } = useClipboard({ copiedDuring: 1500 })

async function renew() {
  await $fetch('/api/admin/runners', { method: 'POST' }).then(() => toast.success(t('New token: runners registered before keep working')), toast.error)
  await refresh()
}
async function remove(id: number) {
  await $fetch(`/api/admin/runners/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refresh()
}
// Which runners jobs go to first: a fast machine preferred, a shared one as the fallback.
const PRIORITIES = [{ title: t('Preferred'), value: 1 }, { title: t('Normal'), value: 0 }, { title: t('Fallback'), value: -1 }]
async function setPriority(id: number, priority: number) {
  await $fetch(`/api/admin/runners/${id}`, { method: 'PATCH', body: { priority } }).then(() => toast.success(tg('Saved')), toast.error)
  await refresh()
}
// A runner asks for work every few seconds and is marked seen at most every half minute.
const online = (seenAt: string | null) => !!seenAt && Date.now() - Date.parse(seenAt) < 90_000
</script>

<template>
  <div v-if="data" class="flex flex-col gap-4">
    <v-card variant="outlined" class="border-outline-variant" :title="t('Add a runner')" :subtitle="t('A machine with Docker runs the jobs of every repository\'s workflows (.forgejo, .gitea or .github/workflows), each in a container.')">
      <div class="flex flex-col gap-3 px-4 pb-4">
        <div class="relative">
          <pre class="font-code text-body-small bg-surface-container rounded-lg p-3 pr-12 overflow-x-auto">{{ command }}</pre>
          <v-btn :icon="copied ? mdiCheck : mdiContentCopy" variant="text" size="small" class="absolute top-1 right-1" :aria-label="t('Copy the command')" @click="copy(command)" />
        </div>

        <i18n-t scope="global" keypath="Labels say which jobs a runner takes ({runsOn}). act_runner's own are ubuntu-latest, ubuntu-24.04 and ubuntu-22.04, each a Gitea runner image; give others with {variable}. Forgejo's runner registers with the same token." tag="p" class="text-body-small text-medium-emphasis">
          <template #runsOn>
            <code>runs-on</code>
          </template>
          <template #variable>
            <code>-e GITEA_RUNNER_LABELS=…</code>
          </template>
        </i18n-t>
        <div class="flex flex-wrap items-center gap-2">
          <v-text-field :model-value="data.token" :label="t('Registration token')" readonly density="compact" hide-details class="font-code max-w-md" />
          <v-btn :prepend-icon="mdiRefresh" variant="text" :text="t('New token')" @click="renew" />
        </div>
      </div>
    </v-card>

    <v-card variant="outlined" class="border-outline-variant">
      <v-empty-state v-if="!data.runners.length" :icon="mdiRunFast" :headline="t('No runners yet')" :text="t('Until one registers, workflows don\'t start.')" />
      <v-list v-else class="py-0">
        <v-list-item v-for="r in data.runners" :key="r.id" lines="two" class="hairline-b">
          <v-list-item-title class="flex items-center gap-2">
            <v-badge dot inline :color="online(r.seenAt) ? 'success' : 'outline'" />
            {{ r.name }}
            <span class="text-body-small text-medium-emphasis">{{ r.version }}</span>
            <v-chip v-if="r.busy" size="x-small" color="warning" variant="tonal" :text="t('{count} running', { count: r.busy })" />
          </v-list-item-title>
          <v-list-item-subtitle class="flex flex-wrap items-center gap-1 mt-1">
            <v-chip v-for="l in r.labels" :key="l" size="x-small" :text="l.split(':')[0]" :title="l" />
            <span class="ml-1">· {{ r.seenAt ? t('seen {when}', { when: dates.ago(r.seenAt) }) : t('never seen') }}</span>
          </v-list-item-subtitle>
          <template #append>
            <v-select
              :model-value="r.priority" :items="PRIORITIES" density="compact" variant="plain" hide-details class="w-32 mr-1" :aria-label="t('Priority')"
              :title="t('A job waits half a minute for an idle runner ranked higher before a lower one takes it')"
              @update:model-value="(priority: number) => setPriority(r.id, priority)"
            />
            <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="tg('Remove {name}', { name: r.name })" @click="remove(r.id)" />
          </template>
        </v-list-item>
      </v-list>
    </v-card>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "A job waits half a minute for an idle runner ranked higher before a lower one takes it": "A job waits half a minute for an idle runner ranked higher before a lower one takes it",
    "A machine with Docker runs the jobs of every repository's workflows (.forgejo, .gitea or .github/workflows), each in a container.": "A machine with Docker runs the jobs of every repository's workflows (.forgejo, .gitea or .github/workflows), each in a container.",
    "Add a runner": "Add a runner",
    "Copy the command": "Copy the command",
    "Fallback": "Fallback",
    "New token": "New token",
    "New token: runners registered before keep working": "New token: runners registered before keep working",
    "No runners yet": "No runners yet",
    "Normal": "Normal",
    "Preferred": "Preferred",
    "Priority": "Priority",
    "Registration token": "Registration token",
    "Until one registers, workflows don't start.": "Until one registers, workflows don't start.",
    "never seen": "never seen",
    "seen {when}": "seen {when}",
    "{count} running": "{count} running"
  },
  "sl": {
    "A job waits half a minute for an idle runner ranked higher before a lower one takes it": "Opravilo pol minute čaka na prostega višje uvrščenega izvajalca, preden ga prevzame nižje uvrščeni",
    "A machine with Docker runs the jobs of every repository's workflows (.forgejo, .gitea or .github/workflows), each in a container.": "Računalnik z Dockerjem izvaja opravila delovnih tokov vseh repozitorijev (.forgejo, .gitea ali .github/workflows), vsako v svojem vsebniku.",
    "Add a runner": "Dodaj izvajalca",
    "Copy the command": "Kopiraj ukaz",
    "Fallback": "Rezervni",
    "New token": "Nov žeton",
    "New token: runners registered before keep working": "Nov žeton: prej registrirani izvajalci delujejo še naprej",
    "No runners yet": "Še ni izvajalcev",
    "Normal": "Običajni",
    "Preferred": "Prednostni",
    "Priority": "Prioriteta",
    "Registration token": "Registracijski žeton",
    "Until one registers, workflows don't start.": "Dokler se kateri ne registrira, se delovni tokovi ne začnejo.",
    "never seen": "še ni bil viden",
    "seen {when}": "viden {when}",
    "{count} running": "teče: {count}"
  }
}
</i18n>
