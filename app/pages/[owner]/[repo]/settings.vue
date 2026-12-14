<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { ProtectionRule } from '#shared/types/issues'
import { mdiAccountPlusOutline, mdiArchiveArrowDownOutline, mdiArchiveArrowUpOutline, mdiDeleteOutline, mdiPencilOutline, mdiShieldLockOutline, mdiSwapHorizontal, mdiSync } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })
const ROLES = repoRoles()

// Maintainers and admins only (the API checks each call too); others get what the tab's absence says: nothing here.
if (props.repo.access !== 'admin' && props.repo.access !== 'maintain')
  throw createError({ statusCode: 404, message: t('Not found'), fatal: true })
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
useHead({ title: () => `Settings · ${owner}/${name}` })

const form = reactive({ description: props.repo.description, private: props.repo.private, topics: [...props.repo.topics] })
async function save(body: Record<string, unknown> = form) {
  try {
    await $fetch(api, { method: 'PATCH', body })
    toast.success(tg('Saved'))
    await refreshNuxtData()
  }
  catch (e) {
    toast.error(e)
  }
}

// Rename, or move to yourself or an organization you're in.
const user = useUser()
const { data: orgs } = await useFetch('/api/me/orgs')
const owners = computed(() => [...new Set([owner, user.value!.name, ...(orgs.value ?? []).map(o => o.name)])])
const move = reactive({ owner, name })
async function transfer() {
  try {
    const to = await $fetch<{ owner: string, name: string }>(`${api}/transfer`, { method: 'POST', body: move })
    toast.success(t('Now {repo}', { repo: `${to.owner}/${to.name}` }))
    await navigateTo(repoPath(to.owner, to.name, 'settings'))
  }
  catch (e) {
    toast.error(e)
  }
}

// People with a role here of their own, on top of the owner and the organization's members and teams (ROLES).
// Maintainers see the settings for protected branches, webhooks and mirrors; the rest is for admins.
const isAdmin = props.repo.access === 'admin'
const { data: collaborators, refresh: refreshCollaborators } = await useFetch<{ name: string, fullName: string, role: string }[]>(`${api}/collaborators`, { immediate: isAdmin })
const personSearch = ref('')
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(personSearch, 250) }, server: false })
const invite = reactive({ name: null as string | null, role: 'write' })
async function setRole(name: string, role: string) {
  try {
    await $fetch(`${api}/collaborators`, { method: 'POST', body: { name, role } })
    await refreshCollaborators()
  }
  catch (e) {
    toast.error(e)
  }
}
async function addCollaborator() {
  await setRole(invite.name!, invite.role)
  invite.name = null
}
async function removeCollaborator(name: string) {
  await $fetch(`${api}/collaborators/${name}`, { method: 'DELETE' }).catch(toast.error)
  await refreshCollaborators()
}

// Protected branches, as GitLab's: who pushes straight to them, who merges into them, what that needs.
const PUSH_LEVELS = [
  { title: t('No one: only through pull requests'), short: t('no one'), value: 'none' },
  { title: t('People with write access'), short: t('write access'), value: 'write' },
  { title: t('Maintainers'), short: t('maintainers'), value: 'maintain' },
  { title: t('Admins'), short: t('admins'), value: 'admin' },
]
const MERGE_LEVELS = PUSH_LEVELS.slice(1)
const APPROVALS = Array.from({ length: 11 }, (_, n) => ({ title: n ? String(n) : tg('None'), value: n }))
const { data: rules, refresh: refreshRules } = await useFetch<ProtectionRule[]>(`${api}/protection`)
const emptyRule = () => ({ pattern: props.repo.defaultBranch ?? 'main', pushLevel: 'none', mergeLevel: 'write', requiredApprovals: 0, requiredChecks: [] as string[], allowForcePush: false, allowDeletion: false })
// Contexts the repo's CI has reported, to require.
const { data: contexts } = await useFetch<string[]>(`${api}/statuses`, { default: () => [] })
const rule = reactive(emptyRule())
const levelName = (value: string) => PUSH_LEVELS.find(l => l.value === value)!.short
function ruleSummary(r: ProtectionRule) {
  return [
    t('Push: {push} · merge: {merge}', { push: levelName(r.pushLevel), merge: levelName(r.mergeLevel) }),
    r.requiredApprovals && t('{count} approval | {count} approvals', { count: r.requiredApprovals }, r.requiredApprovals),
    r.requiredChecks.length && t('checks: {checks}', { checks: r.requiredChecks.join(', ') }),
    r.allowForcePush && t('force-push allowed'),
    r.allowDeletion && t('can be deleted'),
  ].filter(Boolean).join(' · ')
}
async function saveRule() {
  try {
    await $fetch(`${api}/protection`, { method: 'POST', body: rule })
    Object.assign(rule, emptyRule())
    toast.success(tg('Saved'))
    await refreshRules()
  }
  catch (e) {
    toast.error(e)
  }
}
async function removeRule(id: number) {
  await $fetch(`${api}/protection/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshRules()
}

// A pull mirror: fetch now, or stop and keep it as a repository of its own.
const dates = useDates()
const syncing = ref(false)
async function mirror(action: 'sync' | 'stop') {
  syncing.value = action === 'sync'
  try {
    await $fetch(`${api}/mirror`, { method: 'POST', body: { action } })
    toast.success(action === 'sync' ? t('Up to date') : t('Not a mirror any more: it takes pushes now'))
  }
  catch (e) {
    toast.error(e)
  }
  syncing.value = false
  await refreshNuxtData()
}

// Push mirrors: another server that gets every branch and tag a few seconds after they change here.
const { data: pushMirrors, refresh: refreshPushMirrors } = await useFetch<{ id: number, url: string, username: string, syncedAt: string | null, error: string | null }[]>(`${api}/push-mirrors`)
const newPushMirror = reactive({ url: '', username: '', password: '' })
const pushing = ref<number | 'new'>()
async function addPushMirror() {
  pushing.value = 'new'
  try {
    await $fetch(`${api}/push-mirrors`, { method: 'POST', body: newPushMirror })
    Object.assign(newPushMirror, { url: '', username: '', password: '' })
  }
  catch (e) {
    toast.error(e)
  }
  pushing.value = undefined
  await refreshPushMirrors()
}
async function pushNow(id: number) {
  pushing.value = id
  await $fetch(`${api}/push-mirrors/${id}`, { method: 'POST' }).then(() => toast.success(t('Pushed')), toast.error)
  pushing.value = undefined
  await refreshPushMirrors()
}
async function removePushMirror(id: number) {
  await $fetch(`${api}/push-mirrors/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshPushMirrors()
}

const confirmName = ref('')
async function remove() {
  try {
    await $fetch(api, { method: 'DELETE' })
    await navigateTo(`/${owner}`)
  }
  catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <div class="overflow-auto">
    <div class="page-container py-6">
      <div class="flex flex-col gap-6 max-w-[var(--page-narrow)]">
        <v-card v-if="isAdmin" variant="outlined" class="border-outline-variant" :title="t('General')">
          <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save()">
            <v-text-field v-model="form.description" :label="tg('Description')" />
            <v-combobox
              v-model="form.topics" :label="t('Topics')" multiple chips closable-chips :hint="t('Lowercase words with hyphens, so people find it: vue, self-hosted')"
              persistent-hint
            />
            <v-switch v-model="form.private" :label="t('Private: only members and collaborators can see it')" hide-details />
            <v-btn type="submit" color="primary" class="self-start" :text="tg('Save')" />
          </v-form>
        </v-card>
        <v-card v-if="repo.mirror" variant="outlined" class="border-outline-variant" :title="t('Mirror')" :subtitle="t('Its branches and tags are fetched from the source every hour; pushes go there, not here.')">
          <div class="flex flex-col gap-3 px-4 pb-4">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-medium">
              <a :href="repo.mirror.url" target="_blank" rel="noopener noreferrer" class="font-code text-primary break-all">{{ repo.mirror.url }}</a>
              <span v-if="repo.mirror.syncedAt" class="text-medium-emphasis" :title="dates.datetime(repo.mirror.syncedAt)">{{ t('· fetched {syncedAt}', { syncedAt: dates.ago(repo.mirror.syncedAt) }) }}</span>
            </div>
            <v-alert v-if="repo.mirror.error" type="error" variant="tonal" density="compact" :text="t('Last fetch failed: {error}', { error: repo.mirror.error })" />
            <div class="flex flex-wrap gap-2">
              <v-btn :prepend-icon="mdiSync" color="primary" variant="tonal" :loading="syncing" :text="t('Fetch now')" @click="mirror('sync')" />
              <v-btn variant="text" :text="t('Stop mirroring')" @click="mirror('stop')" />
            </div>
          </div>
        </v-card>
        <v-card v-if="isAdmin" variant="outlined" class="border-outline-variant" :title="t('Collaborators')" :subtitle="t('People with a role here of their own, besides the owner and its organization\'s members and teams.')">
          <v-list v-if="collaborators?.length" class="py-0">
            <v-list-item v-for="c in collaborators" :key="c.name" :title="c.fullName || c.name" :subtitle="`@${c.name}`" class="hairline-b">
              <template #prepend>
                <user-avatar :name="c.name" :size="32" class="mr-3" />
              </template>
              <template #append>
                <v-select
                  :model-value="c.role" :items="ROLES" density="compact" hide-details variant="plain"
                  class="w-28" :aria-label="t('{name}\'s role', { name: c.name })" @update:model-value="(role: string) => setRole(c.name, role)"
                />
                <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="tg('Remove {name}', { name: c.name })" @click="removeCollaborator(c.name)" />
              </template>
            </v-list-item>
          </v-list>
          <v-form class="flex flex-wrap gap-2 p-4" @submit.prevent="addCollaborator">
            <v-autocomplete
              v-model="invite.name" v-model:search="personSearch" :items="(people ?? []).filter(p => !collaborators?.some(c => c.name === p.name))"
              item-title="name" item-value="name" :label="t('Person')" density="compact" hide-details class="min-w-48 flex-1"
            >
              <template #item="{ props: itemProps, item }">
                <v-list-item v-bind="itemProps" :subtitle="item.fullName">
                  <template #prepend>
                    <user-avatar :name="item.name" :size="28" class="mr-3" />
                  </template>
                </v-list-item>
              </template>
            </v-autocomplete>
            <v-select
              v-model="invite.role" :items="ROLES" :label="tg('Role')" density="compact" hide-details class="min-w-36 flex-1"
              :item-props="(r: typeof ROLES[number]) => ({ title: r.title, subtitle: r.subtitle })"
            />
            <v-btn type="submit" color="primary" :prepend-icon="mdiAccountPlusOutline" :disabled="!invite.name" :text="tg('Add')" />
          </v-form>
        </v-card>
        <v-card
          variant="outlined" class="border-outline-variant" :title="t('Push mirrors')"
          :subtitle="t('A copy on another server (GitHub, GitLab …) that gets every branch and tag a few seconds after they change here. Not Git LFS files.')"
        >
          <v-list v-if="pushMirrors?.length" class="py-0">
            <v-list-item v-for="m in pushMirrors" :key="m.id" lines="two" class="hairline-b">
              <v-list-item-title class="font-code break-all whitespace-normal">
                {{ m.url }}
              </v-list-item-title>
              <v-list-item-subtitle>
                <span v-if="m.error" class="text-error">{{ t('Last push failed: {error}', { error: m.error }) }}</span>
                <span v-else-if="m.syncedAt" :title="dates.datetime(m.syncedAt)">{{ t('Pushed {syncedAt}', { syncedAt: dates.ago(m.syncedAt) }) }}</span>
              </v-list-item-subtitle>
              <template #append>
                <v-btn :icon="mdiSync" variant="text" size="small" :loading="pushing === m.id" :aria-label="t('Push now')" :title="t('Push now')" @click="pushNow(m.id)" />
                <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Remove this mirror')" @click="removePushMirror(m.id)" />
              </template>
            </v-list-item>
          </v-list>
          <v-form class="flex flex-col gap-2 p-4" @submit.prevent="addPushMirror">
            <v-text-field v-model="newPushMirror.url" :label="t('Repository URL (http or https)')" density="compact" hide-details />
            <div class="flex flex-wrap items-start gap-2">
              <v-text-field v-model="newPushMirror.username" :label="tg('Username')" density="compact" hide-details class="min-w-36 flex-1" />
              <v-password-input
                v-model="newPushMirror.password" :label="t('Token')" density="compact" class="min-w-48 flex-[2]" autocomplete="off"
                :hint="t('Kept on this server to push with: make one that can push to only that repository')" persistent-hint
              />
            </div>
            <v-btn type="submit" color="primary" class="self-start" :prepend-icon="mdiSync" :disabled="!newPushMirror.url" :loading="pushing === 'new'" :text="t('Add and push')" />
          </v-form>
        </v-card>
        <v-card
          variant="outlined" class="border-outline-variant" :title="t('Protected branches')"
          :subtitle="t('Who may push straight to a branch, and who may merge pull requests into it. A pattern like release/* covers many.')"
        >
          <v-list v-if="rules?.length" class="py-0">
            <v-list-item
              v-for="r in rules" :key="r.id" :prepend-icon="mdiShieldLockOutline" lines="three" class="hairline-b"
              :subtitle="ruleSummary(r)"
            >
              <template #title>
                <span class="font-code">{{ r.pattern }}</span>
              </template>
              <template #append>
                <v-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Edit {pattern}', { pattern: r.pattern })" @click="Object.assign(rule, { ...r, requiredChecks: [...r.requiredChecks] })" />
                <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Unprotect {pattern}', { pattern: r.pattern })" @click="removeRule(r.id)" />
              </template>
            </v-list-item>
          </v-list>
          <v-form class="grid items-center gap-3 p-4 sm:grid-cols-2" @submit.prevent="saveRule">
            <v-combobox v-model="rule.pattern" :items="repo.branches" :label="t('Branch or pattern')" :hint="t('A name, or * for any part: release/*')" persistent-hint class="sm:col-span-2" />
            <v-select v-model="rule.pushLevel" :items="PUSH_LEVELS" :label="t('Who can push')" hide-details />
            <v-select v-model="rule.mergeLevel" :items="MERGE_LEVELS" :label="t('Who can merge pull requests')" hide-details />
            <v-select v-model="rule.requiredApprovals" :items="APPROVALS" :label="t('Approvals needed to merge')" hide-details />
            <div class="flex flex-col justify-center gap-1">
              <v-switch v-model="rule.allowForcePush" :label="t('Allow force-push')" color="primary" hide-details density="compact" />
              <v-switch v-model="rule.allowDeletion" :label="t('Allow deleting it')" color="primary" hide-details density="compact" />
            </div>
            <v-combobox
              v-model="rule.requiredChecks" :items="contexts" :label="t('Checks that must pass')" multiple chips closable-chips class="sm:col-span-2"
              :hint="t('Commit statuses from your CI (ci/build …): a pull request merges once these say success')" persistent-hint
            />
            <v-btn type="submit" color="primary" :prepend-icon="mdiShieldLockOutline" class="justify-self-start" :disabled="!rule.pattern" :text="t('Protect')" />
          </v-form>
        </v-card>
        <repo-webhooks :api="api" />
        <repo-secrets :api="api" />
        <scoped-tokens v-if="isAdmin" :api="api" :subtitle="t('For a script, a deploy or a CI elsewhere: a role in this repository alone, no one\'s account.')" />
        <v-card v-if="isAdmin" variant="outlined" class="border-outline-variant" :title="t('Rename or transfer')" :subtitle="t('Clone URLs and links change with it; the old ones lead here until another repo takes the name.')">
          <v-form class="flex flex-wrap gap-2 px-4 pb-4" @submit.prevent="transfer">
            <v-select v-model="move.owner" :items="owners" :label="tg('Owner')" density="compact" hide-details class="min-w-40 flex-1" />
            <v-text-field v-model="move.name" :label="tg('Name')" density="compact" hide-details class="min-w-48 flex-1" />
            <v-btn type="submit" :prepend-icon="mdiSwapHorizontal" :disabled="move.owner === owner && move.name === name" :text="tg('Move')" />
          </v-form>
        </v-card>
        <v-card
          v-if="isAdmin" variant="outlined" class="border-warning" :title="repo.archived ? t('Unarchive this repository') : t('Archive this repository')"
          :subtitle="repo.archived ? t('It takes pushes, issues and pull requests again.') : t('Read-only for everyone: no pushes, issues, comments or merges. You can undo it.')"
        >
          <div class="px-4 pb-4">
            <v-btn
              :prepend-icon="repo.archived ? mdiArchiveArrowUpOutline : mdiArchiveArrowDownOutline" color="warning" variant="tonal"
              :text="repo.archived ? t('Unarchive') : t('Archive')" @click="save({ archived: !repo.archived })"
            />
          </div>
        </v-card>
        <v-card v-if="isAdmin" variant="outlined" class="border-error" :title="t('Delete this repository')" :subtitle="t('Its code, issues and tracked time go for good.')">
          <div class="flex flex-wrap gap-2 px-4 pb-4">
            <v-text-field v-model="confirmName" :label="t('Type {name} to confirm', { name })" hide-details density="compact" class="min-w-64" />
            <v-btn color="error" :disabled="confirmName !== name" :text="t('Delete repository')" @click="remove" />
          </div>
        </v-card>
      </div>
    </div>
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "A copy on another server (GitHub, GitLab …) that gets every branch and tag a few seconds after they change here. Not Git LFS files.": "A copy on another server (GitHub, GitLab …) that gets every branch and tag a few seconds after they change here. Not Git LFS files.",
    "A name, or * for any part: release/*": "A name, or * for any part: release/*",
    "Add and push": "Add and push",
    "Admins": "Admins",
    "Allow deleting it": "Allow deleting it",
    "Allow force-push": "Allow force-push",
    "Approvals needed to merge": "Approvals needed to merge",
    "Archive": "Archive",
    "Archive this repository": "Archive this repository",
    "Branch or pattern": "Branch or pattern",
    "Checks that must pass": "Checks that must pass",
    "Clone URLs and links change with it; the old ones lead here until another repo takes the name.": "Clone URLs and links change with it; the old ones lead here until another repo takes the name.",
    "Collaborators": "Collaborators",
    "Commit statuses from your CI (ci/build …): a pull request merges once these say success": "Commit statuses from your CI (ci/build …): a pull request merges once these say success",
    "Delete repository": "Delete repository",
    "Delete this repository": "Delete this repository",
    "Edit {pattern}": "Edit {pattern}",
    "Fetch now": "Fetch now",
    "For a script, a deploy or a CI elsewhere: a role in this repository alone, no one's account.": "For a script, a deploy or a CI elsewhere: a role in this repository alone, no one's account.",
    "General": "General",
    "It takes pushes, issues and pull requests again.": "It takes pushes, issues and pull requests again.",
    "Its branches and tags are fetched from the source every hour; pushes go there, not here.": "Its branches and tags are fetched from the source every hour; pushes go there, not here.",
    "Its code, issues and tracked time go for good.": "Its code, issues and tracked time go for good.",
    "Kept on this server to push with: make one that can push to only that repository": "Kept on this server to push with: make one that can push to only that repository",
    "Last fetch failed: {error}": "Last fetch failed: {error}",
    "Last push failed: {error}": "Last push failed: {error}",
    "Lowercase words with hyphens, so people find it: vue, self-hosted": "Lowercase words with hyphens, so people find it: vue, self-hosted",
    "Maintainers": "Maintainers",
    "Mirror": "Mirror",
    "No one: only through pull requests": "No one: only through pull requests",
    "Not a mirror any more: it takes pushes now": "Not a mirror any more: it takes pushes now",
    "Not found": "Not found",
    "Now {repo}": "Now {repo}",
    "People with a role here of their own, besides the owner and its organization's members and teams.": "People with a role here of their own, besides the owner and its organization's members and teams.",
    "People with write access": "People with write access",
    "Person": "Person",
    "Private: only members and collaborators can see it": "Private: only members and collaborators can see it",
    "Protect": "Protect",
    "Protected branches": "Protected branches",
    "Push mirrors": "Push mirrors",
    "Push now": "Push now",
    "Push: {push} · merge: {merge}": "Push: {push} · merge: {merge}",
    "Pushed": "Pushed",
    "Pushed {syncedAt}": "Pushed {syncedAt}",
    "Read-only for everyone: no pushes, issues, comments or merges. You can undo it.": "Read-only for everyone: no pushes, issues, comments or merges. You can undo it.",
    "Remove this mirror": "Remove this mirror",
    "Rename or transfer": "Rename or transfer",
    "Repository URL (http or https)": "Repository URL (http or https)",
    "Stop mirroring": "Stop mirroring",
    "Token": "Token",
    "Topics": "Topics",
    "Type {name} to confirm": "Type {name} to confirm",
    "Unarchive": "Unarchive",
    "Unarchive this repository": "Unarchive this repository",
    "Unprotect {pattern}": "Unprotect {pattern}",
    "Up to date": "Up to date",
    "Who can merge pull requests": "Who can merge pull requests",
    "Who can push": "Who can push",
    "Who may push straight to a branch, and who may merge pull requests into it. A pattern like release/* covers many.": "Who may push straight to a branch, and who may merge pull requests into it. A pattern like release/* covers many.",
    "admins": "admins",
    "can be deleted": "can be deleted",
    "checks: {checks}": "checks: {checks}",
    "force-push allowed": "force-push allowed",
    "maintainers": "maintainers",
    "no one": "no one",
    "write access": "write access",
    "{count} approval | {count} approvals": "{count} approval | {count} approvals",
    "{name}'s role": "{name}'s role",
    "· fetched {syncedAt}": "· fetched {syncedAt}"
  },
  "sl": {
    "A copy on another server (GitHub, GitLab …) that gets every branch and tag a few seconds after they change here. Not Git LFS files.": "Kopija na drugem strežniku (GitHub, GitLab …), ki dobi vsako vejo in značko nekaj sekund po tem, ko se tukaj spremeni. Brez datotek Git LFS.",
    "A name, or * for any part: release/*": "Ime ali * za kateri koli del: release/*",
    "Add and push": "Dodaj in potisni",
    "Admins": "Skrbniki",
    "Allow deleting it": "Dovoli brisanje",
    "Allow force-push": "Dovoli prisilni potisk",
    "Approvals needed to merge": "Odobritve, potrebne za združitev",
    "Archive": "Arhiviraj",
    "Archive this repository": "Arhiviraj ta repozitorij",
    "Branch or pattern": "Veja ali vzorec",
    "Checks that must pass": "Preverjanja, ki morajo uspeti",
    "Clone URLs and links change with it; the old ones lead here until another repo takes the name.": "URL-ji za kloniranje in povezave se spremenijo z njim; stari vodijo sem, dokler ime ne prevzame drug repozitorij.",
    "Collaborators": "Sodelavci",
    "Commit statuses from your CI (ci/build …): a pull request merges once these say success": "Stanja commitov iz vašega CI (ci/build …): zahteva za združitev se združi, ko ta javijo uspeh",
    "Delete repository": "Izbriši repozitorij",
    "Delete this repository": "Izbriši ta repozitorij",
    "Edit {pattern}": "Uredi {pattern}",
    "Fetch now": "Pridobi zdaj",
    "For a script, a deploy or a CI elsewhere: a role in this repository alone, no one's account.": "Za skripto, namestitev ali CI drugje: vloga samo v tem repozitoriju, brez osebnega računa.",
    "General": "Splošno",
    "It takes pushes, issues and pull requests again.": "Znova sprejema potiske, zadeve in zahteve za združitev.",
    "Its branches and tags are fetched from the source every hour; pushes go there, not here.": "Njegove veje in značke se vsako uro pridobijo iz vira; potiski gredo tja, ne sem.",
    "Its code, issues and tracked time go for good.": "Njegova koda, zadeve in beleženi čas izginejo za vedno.",
    "Kept on this server to push with: make one that can push to only that repository": "Hrani se na tem strežniku za potiskanje: ustvarite takšnega, ki lahko potiska samo v ta repozitorij",
    "Last fetch failed: {error}": "Zadnje pridobivanje ni uspelo: {error}",
    "Last push failed: {error}": "Zadnji potisk ni uspel: {error}",
    "Lowercase words with hyphens, so people find it: vue, self-hosted": "Besede z malimi črkami in vezaji, da ga ljudje najdejo: vue, self-hosted",
    "Maintainers": "Vzdrževalci",
    "Mirror": "Zrcalo",
    "No one: only through pull requests": "Nihče: samo prek zahtev za združitev",
    "Not a mirror any more: it takes pushes now": "Ni več zrcalo: zdaj sprejema potiske",
    "Not found": "Ni najdeno",
    "Now {repo}": "Zdaj {repo}",
    "People with a role here of their own, besides the owner and its organization's members and teams.": "Ljudje z lastno vlogo tukaj, poleg lastnika ter članov in ekip njegove organizacije.",
    "People with write access": "Ljudje s pravico pisanja",
    "Person": "Oseba",
    "Private: only members and collaborators can see it": "Zasebno: vidijo ga lahko samo člani in sodelavci",
    "Protect": "Zaščiti",
    "Protected branches": "Zaščitene veje",
    "Push mirrors": "Potisna zrcala",
    "Push now": "Potisni zdaj",
    "Push: {push} · merge: {merge}": "Potisk: {push} · združitev: {merge}",
    "Pushed": "Potisnjeno",
    "Pushed {syncedAt}": "Potisnjeno {syncedAt}",
    "Read-only for everyone: no pushes, issues, comments or merges. You can undo it.": "Samo za branje za vse: brez potiskov, zadev, komentarjev in združitev. To lahko razveljavite.",
    "Remove this mirror": "Odstrani to zrcalo",
    "Rename or transfer": "Preimenuj ali prenesi",
    "Repository URL (http or https)": "URL repozitorija (http ali https)",
    "Stop mirroring": "Prenehaj zrcaliti",
    "Token": "Žeton",
    "Topics": "Ključne besede",
    "Type {name} to confirm": "Za potrditev vnesite {name}",
    "Unarchive": "Odarhiviraj",
    "Unarchive this repository": "Odarhiviraj ta repozitorij",
    "Unprotect {pattern}": "Odstrani zaščito {pattern}",
    "Up to date": "Posodobljeno",
    "Who can merge pull requests": "Kdo lahko združuje zahteve za združitev",
    "Who can push": "Kdo lahko potiska",
    "Who may push straight to a branch, and who may merge pull requests into it. A pattern like release/* covers many.": "Kdo lahko potiska neposredno v vejo in kdo lahko vanjo združuje zahteve za združitev. Vzorec, kot je release/*, zajame več vej.",
    "admins": "skrbniki",
    "can be deleted": "jo je mogoče izbrisati",
    "checks: {checks}": "preverjanja: {checks}",
    "force-push allowed": "prisilni potisk dovoljen",
    "maintainers": "vzdrževalci",
    "no one": "nihče",
    "write access": "pravica pisanja",
    "{count} approval | {count} approvals": "{count} odobritev | {count} odobritvi | {count} odobritve | {count} odobritev",
    "{name}'s role": "Vloga {name}",
    "· fetched {syncedAt}": "· pridobljeno {syncedAt}"
  }
}
</i18n>
