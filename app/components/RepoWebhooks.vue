<script setup lang="ts">
import type { Webhook, WebhookDelivery } from '#shared/types/git'
import { mdiAlertCircle, mdiCheckCircle, mdiCircleOutline, mdiDeleteOutline, mdiHistory, mdiPlus, mdiReplay, mdiSend } from '@mdi/js'

// A repo's webhooks in its settings: add, pause, ping, delete, and each one's deliveries (what went out, what came
// back) with a button to send one again.
const props = defineProps<{ api: string }>()
const dates = useDates()
const { data: hooks, refresh } = await useFetch<Webhook[]>(`${props.api}/hooks`)
const EVENTS = [
  { value: 'push', title: 'Pushes' },
  { value: 'pull_request', title: 'Pull requests' },
  { value: 'issues', title: 'Issues' },
  { value: 'issue_comment', title: 'Comments' },
]
const eventNames = (events: string[]) => events.map(e => EVENTS.find(x => x.value === e)?.title ?? e).join(', ')
const ok = (status: number | null | undefined) => status != null && status >= 200 && status < 300

const emptyHook = () => ({ url: '', secret: '', events: ['push', 'pull_request'] })
const form = reactive(emptyHook())
const adding = ref(false)
async function add() {
  adding.value = true
  try {
    // "ci.example.com/hook" works too.
    await $fetch(`${props.api}/hooks`, { method: 'POST', body: { ...form, url: form.url.trim().replace(/^(?!https?:\/\/)/, 'https://') } })
    Object.assign(form, emptyHook())
    toast.success('Added, and pinged')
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
      ok(answer.status) ? toast.success(`Delivered: ${answer.status}`) : toast.error(`Not delivered: ${answer.status ?? 'no answer'}`)
  }
  catch (e) {
    toast.error(e)
  }
  await Promise.all([refresh(), load()])
}
async function remove(hook: Webhook) {
  await $fetch(`${props.api}/hooks/${hook.id}`, { method: 'DELETE' }).catch(toast.error)
  if (open.value === hook.id)
    open.value = undefined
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
    variant="outlined" class="border-outline-variant" title="Webhooks"
    subtitle="A POST to a URL when something happens here, in GitHub's format: CI servers and chat bots understand it."
  >
    <v-list v-if="hooks?.length" class="py-0">
      <template v-for="h in hooks" :key="h.id">
        <v-list-item class="hairline-b" lines="two">
          <template #prepend>
            <v-icon
              :icon="h.lastStatus === undefined ? mdiCircleOutline : ok(h.lastStatus) ? mdiCheckCircle : mdiAlertCircle"
              :color="h.lastStatus === undefined ? undefined : ok(h.lastStatus) ? 'success' : 'error'"
              :aria-label="h.lastStatus === undefined ? 'Nothing sent yet' : `Last delivery: ${h.lastStatus ?? 'no answer'}`"
            />
          </template>
          <v-list-item-title class="font-code text-body-medium" :class="{ 'text-disabled': !h.active }">
            {{ h.url }}
          </v-list-item-title>
          <v-list-item-subtitle>
            {{ eventNames(h.events) }}{{ h.signed ? ' · signed' : '' }}{{ h.active ? '' : ' · paused' }}
          </v-list-item-subtitle>
          <template #append>
            <div class="flex items-center">
              <v-switch
                :model-value="h.active" density="compact" hide-details color="primary" class="mr-1" :aria-label="h.active ? 'Pause' : 'Resume'"
                @update:model-value="act(h, { action: 'active', active: !!$event })"
              />
              <v-btn :icon="mdiSend" variant="text" size="small" aria-label="Send a ping" title="Send a ping" @click="act(h, { action: 'ping' })" />
              <v-btn
                :icon="mdiHistory" :variant="open === h.id ? 'tonal' : 'text'" size="small" :aria-expanded="open === h.id" aria-label="Deliveries"
                title="Deliveries" @click="toggle(h.id)"
              />
              <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="`Delete the webhook to ${h.url}`" @click="remove(h)" />
            </div>
          </template>
        </v-list-item>
        <v-expand-transition>
          <div v-if="open === h.id" class="hairline-b bg-surface-container-low">
            <p v-if="!deliveries.length" class="p-4 text-body-medium text-medium-emphasis">
              Nothing sent yet.
            </p>
            <v-expansion-panels v-else variant="accordion" flat tile>
              <v-expansion-panel v-for="d in deliveries" :key="d.id" bg-color="transparent">
                <v-expansion-panel-title class="py-2">
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                    <v-chip :color="ok(d.status) ? 'success' : 'error'" size="small" label :text="d.status === null ? 'No answer' : String(d.status)" />
                    <span class="font-code text-body-small">{{ d.event }}</span>
                    <span class="text-body-small text-medium-emphasis" :title="dates.datetime(d.createdAt)">{{ dates.ago(d.createdAt) }} · {{ d.durationMs }} ms</span>
                  </div>
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <div class="flex flex-col gap-2">
                    <div class="flex items-center gap-2 text-label-medium">
                      Sent
                      <span class="font-code text-medium-emphasis truncate">{{ d.guid }}</span>
                      <v-spacer />
                      <v-btn :prepend-icon="mdiReplay" size="small" variant="tonal" text="Send again" @click="act(h, { action: 'redeliver', delivery: d.id })" />
                    </div>
                    <pre class="payload">{{ pretty(d.payload) }}</pre>
                    <span class="text-label-medium">Answer</span>
                    <pre class="payload">{{ d.response || '(empty)' }}</pre>
                  </div>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </div>
        </v-expand-transition>
      </template>
    </v-list>
    <v-form class="flex flex-col gap-3 p-4" @submit.prevent="add">
      <v-text-field v-model="form.url" label="Payload URL" placeholder="ci.example.com/hook" hide-details="auto" class="font-code" />
      <v-text-field
        v-model="form.secret" label="Secret (optional)" type="password" autocomplete="new-password"
        hint="Signs each payload (X-Hub-Signature-256), so the other end knows it's from here" persistent-hint
      />
      <div>
        <span class="text-label-medium text-medium-emphasis">Send on</span>
        <v-chip-group v-model="form.events" multiple column selected-class="text-primary">
          <v-chip v-for="e in EVENTS" :key="e.value" :value="e.value" :text="e.title" filter variant="outlined" />
        </v-chip-group>
      </div>
      <v-btn type="submit" color="primary" :prepend-icon="mdiPlus" class="self-start" :loading="adding" :disabled="!form.url || !form.events.length" text="Add webhook" />
    </v-form>
  </v-card>
</template>

<style scoped>
.payload {
  margin: 0;
  max-height: 20rem;
  overflow: auto;
  padding: 0.75rem;
  border-radius: 8px;
  background: rgb(var(--v-theme-surface-container-highest));
  font: 0.75rem/1.5 var(--v-font-code);
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
