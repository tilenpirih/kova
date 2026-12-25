<script setup lang="ts">
import type { Webhook, WebhookDelivery } from '#shared/types/git'
import { mdiAlertCircle, mdiCheckCircle, mdiCircleOutline, mdiDeleteOutline, mdiHistory, mdiPencilOutline, mdiPlus, mdiReplay, mdiSend } from '@mdi/js'

// A repo's webhooks in its settings, or an organization's (`org`): add, pause, ping, delete, and each one's deliveries
// (what went out, what came back) with a button to send one again.
const props = defineProps<{ api: string, org?: boolean }>()

const dates = useDates()
const { data: hooks, refresh } = await useLiveFetch<Webhook[]>(`${props.api}/hooks`)
const EVENTS = [
  { value: 'push', title: t('Pushes') },
  { value: 'pull_request', title: t('Pull requests') },
  { value: 'issues', title: t('Issues') },
  { value: 'issue_comment', title: t('Comments') },
  { value: 'release', title: t('Releases') },
  { value: 'workflow_run', title: t('CI runs') },
]
const FORMATS = [
  { value: 'github', title: t('JSON'), hint: t('GitHub\'s payloads and headers: for CI servers and tools') },
  { value: 'slack', title: t('Slack'), hint: t('A chat message; Mattermost and Rocket.Chat take it too') },
  { value: 'discord', title: t('Discord'), hint: t('A chat message for a Discord channel\'s webhook') },
]
const eventNames = (events: string[]) => events.map(e => EVENTS.find(x => x.value === e)?.title ?? e).join(', ')
const ok = (status: number | null | undefined) => status != null && status >= 200 && status < 300

const emptyHook = () => ({ url: '', secret: '', events: ['push', 'pull_request'], format: 'github' })
const form = reactive(emptyHook())
const adding = ref(false)
// The one being changed in the form; none: it adds one.
const editing = ref<Webhook>()
function edit(hook?: Webhook) {
  editing.value = hook
  Object.assign(form, hook ? { url: hook.url, secret: '', events: [...hook.events], format: hook.format } : emptyHook())
}
async function change(hook: Webhook) {
  adding.value = true
  try {
    await $fetch(`${props.api}/hooks/${hook.id}`, { method: 'POST', body: { action: 'edit', ...form, secret: form.secret || undefined } })
    edit()
    toast.success(t('Saved'))
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
  adding.value = false
}
async function add() {
  adding.value = true
  try {
    // "ci.example.com/hook" works too.
    await $fetch(`${props.api}/hooks`, { method: 'POST', body: { ...form, url: form.url.trim().replace(/^(?!https?:\/\/)/, 'https://') } })
    Object.assign(form, emptyHook())
    toast.success(t('Added, and pinged'))
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
  adding.value = false
}

// The deliveries of the hook that's open.
const open = ref<number>()
const deliveries = ref<WebhookDelivery[]>([])
async function load() {
  deliveries.value = open.value ? await $fetch<WebhookDelivery[]>(`${props.api}/hooks/${open.value}`).catch(() => []) : []
}
async function toggle(id: number) {
  open.value = open.value === id ? undefined : id
  await load()
}
async function act(hook: Webhook, body: object) {
  try {
    const answer = await $fetch<{ status?: number | null }>(`${props.api}/hooks/${hook.id}`, { method: 'POST', body })
    if ('status' in answer)
      ok(answer.status) ? toast.success(t('Delivered: {status}', { status: answer.status })) : toast.error(answer.status ? t('Not delivered: {status}', { status: answer.status }) : t('Not delivered: no answer'))
  }
  catch (e) {
    toast.error(e)
  }
  await Promise.all([refresh(), load()])
}
async function remove(hook: Webhook) {
  if (!await confirmed({ title: t('Delete this webhook?'), text: hook.url, action: t('Delete') }))
    return
  await $fetch(`${props.api}/hooks/${hook.id}`, { method: 'DELETE' }).catch(toast.error)
  if (open.value === hook.id)
    open.value = undefined
  if (editing.value?.id === hook.id)
    edit()
  await refresh()
}
function pretty(json: string) {
  try {
    return JSON.stringify(JSON.parse(json), null, 2)
  }
  catch {
    return json
  }
}
</script>

<template>
  <v-card
    variant="outlined" class="border-outline-variant" :title="t('Webhooks')"
    :subtitle="org ? t('A POST to a URL when something happens in any repository here or in its subgroups, in GitHub\'s format, or as a message in your chat.') : t('A POST to a URL when something happens here, in GitHub\'s format: CI servers and chat bots understand it.')"
  >
    <div v-if="hooks?.length">
      <template v-for="h in hooks" :key="h.id">
        <!-- The URL and what it gets first; the controls beside it, or under it on a phone. -->
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 hairline-b">
          <v-icon
            :icon="h.lastStatus === undefined ? mdiCircleOutline : ok(h.lastStatus) ? mdiCheckCircle : mdiAlertCircle"
            :color="h.lastStatus === undefined ? undefined : ok(h.lastStatus) ? 'success' : 'error'"
            :aria-label="h.lastStatus === undefined ? t('Nothing sent yet') : h.lastStatus === null ? t('Last delivery: no answer') : t('Last delivery: {status}', { status: h.lastStatus })"
          />
          <div class="flex-1 min-w-48">
            <div class="font-code text-body-medium break-all" :class="{ 'text-disabled': !h.active }">
              {{ h.url }}
            </div>
            <div class="text-body-small text-medium-emphasis">
              {{ [h.format !== 'github' && FORMATS.find(f => f.value === h.format)?.title, eventNames(h.events), h.signed && t('signed'), !h.active && t('paused')].filter(Boolean).join(' · ') }}
            </div>
          </div>
          <div class="flex items-center ml-auto">
            <v-switch
              :model-value="h.active" density="compact" hide-details color="primary" class="mr-1" :aria-label="h.active ? t('Pause') : t('Resume')"
              @update:model-value="act(h, { action: 'active', active: !!$event })"
            />
            <v-btn :icon="mdiSend" variant="text" size="small" :aria-label="t('Send a ping')" :title="t('Send a ping')" @click="act(h, { action: 'ping' })" />
            <v-btn
              :icon="mdiHistory" :variant="open === h.id ? 'tonal' : 'text'" size="small" :aria-expanded="open === h.id" :aria-label="t('Deliveries')"
              :title="t('Deliveries')" @click="toggle(h.id)"
            />
            <v-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Change the webhook to {url}', { url: h.url })" :title="t('Change')" @click="edit(h)" />
            <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Delete the webhook to {url}', { url: h.url })" @click="remove(h)" />
          </div>
        </div>
        <v-expand-transition>
          <div v-if="open === h.id" class="hairline-b bg-surface-container-low">
            <p v-if="!deliveries.length" class="p-4 text-body-medium text-medium-emphasis">
              {{ t('Nothing sent yet.') }}
            </p>
            <v-expansion-panels v-else variant="accordion" flat tile>
              <v-expansion-panel v-for="d in deliveries" :key="d.id" bg-color="transparent">
                <v-expansion-panel-title class="py-2">
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                    <v-chip :color="ok(d.status) ? 'success' : 'error'" size="small" label :text="d.status === null ? t('No answer') : String(d.status)" />
                    <span class="font-code text-body-small">{{ d.event }}</span>
                    <span class="text-body-small text-medium-emphasis" :title="dates.datetime(d.createdAt)">{{ t('{when} · {ms} ms', { when: dates.ago(d.createdAt), ms: d.durationMs }) }}</span>
                  </div>
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <div class="flex flex-col gap-2">
                    <div class="flex items-center gap-2 text-label-medium">
                      {{ t('Sent') }}
                      <span class="font-code text-medium-emphasis truncate">{{ d.guid }}</span>
                      <v-spacer />
                      <v-btn :prepend-icon="mdiReplay" size="small" variant="tonal" :text="t('Send again')" @click="act(h, { action: 'redeliver', delivery: d.id })" />
                    </div>
                    <pre class="m-0 max-h-80 overflow-auto p-3 rounded-lg bg-surface-container-highest [font:0.75rem/1.5_var(--v-font-code)] whitespace-pre-wrap break-all">{{ pretty(d.payload) }}</pre>
                    <span class="text-label-medium">{{ t('Answer') }}</span>
                    <pre class="m-0 max-h-80 overflow-auto p-3 rounded-lg bg-surface-container-highest [font:0.75rem/1.5_var(--v-font-code)] whitespace-pre-wrap break-all">{{ d.response || t('(empty)') }}</pre>
                  </div>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </div>
        </v-expand-transition>
      </template>
    </div>
    <v-form class="flex flex-col gap-3 p-4" @submit.prevent="editing ? change(editing) : add()">
      <v-text-field v-model="form.url" :label="t('Payload URL')" placeholder="ci.example.com/hook" hide-details="auto" />
      <div class="flex flex-wrap items-center gap-3">
        <v-btn-toggle v-model="form.format" mandatory density="compact" variant="outlined" divided color="primary">
          <v-btn v-for="f in FORMATS" :key="f.value" :value="f.value" :text="f.title" size="small" />
        </v-btn-toggle>
        <span class="text-body-small text-medium-emphasis">{{ FORMATS.find(f => f.value === form.format)?.hint }}</span>
      </div>
      <v-password-input
        v-if="form.format === 'github'" v-model="form.secret" :label="t('Secret (optional)')" autocomplete="new-password"
        :hint="editing?.signed ? t('Left empty, the secret it has stays') : t('Signs each payload (X-Hub-Signature-256), so the other end knows it\'s from here')" persistent-hint
      />
      <div>
        <span class="text-label-medium text-medium-emphasis">{{ t('Send on') }}</span>
        <v-chip-group v-model="form.events" multiple column selected-class="text-primary">
          <v-chip v-for="e in EVENTS" :key="e.value" :value="e.value" :text="e.title" filter variant="outlined" />
        </v-chip-group>
      </div>
      <div class="flex flex-wrap gap-2">
        <v-btn type="submit" color="primary" :prepend-icon="editing ? undefined : mdiPlus" :loading="adding" :disabled="!form.url || !form.events.length" :text="editing ? t('Save') : t('Add webhook')" />
        <v-btn v-if="editing" variant="text" :text="t('Cancel')" @click="edit()" />
      </div>
    </v-form>
  </v-card>
</template>
