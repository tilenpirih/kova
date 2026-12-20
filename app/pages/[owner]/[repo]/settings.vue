<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { ProtectionRule } from '#shared/types/issues'
import { mdiAccountPlusOutline, mdiArchiveArrowDownOutline, mdiArchiveArrowUpOutline, mdiDeleteOutline, mdiPencilOutline, mdiShieldLockOutline, mdiSwapHorizontal, mdiSync } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const ROLES = repoRoles()

// Maintainers and admins only (the API checks each call too); others get what the tab's absence says: nothing here.
if (props.repo.access !== 'admin' && props.repo.access !== 'maintain')
  throw createError({ statusCode: 404, message: t('Not found'), fatal: true })
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
useHead({ title: () => `${t('Settings')} · ${owner}/${name}` })

const form = reactive({ description: props.repo.description, private: props.repo.private, topics: [...props.repo.topics] })
async function save(body: Record<string, unknown> = form) {
  try {
    await $fetch(api, { method: 'PATCH', body })
    toast.success(t('Saved'))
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
const APPROVALS = Array.from({ length: 11 }, (_, n) => ({ title: n ? String(n) : t('None'), value: n }))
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
    toast.success(t('Saved'))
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
        <app-card v-if="isAdmin" variant="outlined" class="border-outline-variant" :title="t('General')">
          <form novalidate class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save()">
            <app-text-field v-model="form.description" :label="t('Description')" />
            <app-select
              v-model="form.topics"
              combobox :label="t('Topics')" multiple chips closable-chips :hint="t('Lowercase words with hyphens, so people find it: vue, self-hosted')"
              persistent-hint
            />
            <app-switch v-model="form.private" :label="t('Private: only members and collaborators can see it')" hide-details />
            <app-btn type="submit" color="primary" class="self-start" :text="t('Save')" />
          </form>
        </app-card>
        <app-card v-if="repo.mirror" variant="outlined" class="border-outline-variant" :title="t('Mirror')" :subtitle="t('Its branches and tags are fetched from the source every hour; pushes go there, not here.')">
          <div class="flex flex-col gap-3 px-4 pb-4">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-medium">
              <a :href="repo.mirror.url" target="_blank" rel="noopener noreferrer" class="font-code text-primary break-all">{{ repo.mirror.url }}</a>
              <span v-if="repo.mirror.syncedAt" class="text-medium-emphasis" :title="dates.datetime(repo.mirror.syncedAt)">{{ t('· fetched {syncedAt}', { syncedAt: dates.ago(repo.mirror.syncedAt) }) }}</span>
            </div>
            <app-alert v-if="repo.mirror.error" type="error" variant="tonal" density="compact" :text="t('Last fetch failed: {error}', { error: repo.mirror.error })" />
            <div class="flex flex-wrap gap-2">
              <app-btn :prepend-icon="mdiSync" color="primary" variant="tonal" :loading="syncing" :text="t('Fetch now')" @click="mirror('sync')" />
              <app-btn variant="text" :text="t('Stop mirroring')" @click="mirror('stop')" />
            </div>
          </div>
        </app-card>
        <app-card v-if="isAdmin" variant="outlined" class="border-outline-variant" :title="t('Collaborators')" :subtitle="t('People with a role here of their own, besides the owner and its organization\'s members and teams.')">
          <app-list v-if="collaborators?.length" class="py-0">
            <app-list-item v-for="c in collaborators" :key="c.name" :title="c.fullName || c.name" :subtitle="`@${c.name}`" class="hairline-b">
              <template #prepend>
                <user-avatar :name="c.name" :size="32" class="mr-3" />
              </template>
              <template #append>
                <app-select
                  :model-value="c.role" :items="ROLES" density="compact" hide-details variant="plain"
                  class="w-28" :aria-label="t('{name}\'s role', { name: c.name })" @update:model-value="(role: string) => setRole(c.name, role)"
                />
                <app-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Remove {name}', { name: c.name })" @click="removeCollaborator(c.name)" />
              </template>
            </app-list-item>
          </app-list>
          <form novalidate class="flex flex-wrap gap-2 p-4" @submit.prevent="addCollaborator">
            <app-select
              v-model="invite.name"
              v-model:search="personSearch" autocomplete :items="(people ?? []).filter(p => !collaborators?.some(c => c.name === p.name))"
              item-title="name" item-value="name" :label="t('Person')" density="compact" hide-details class="min-w-48 flex-1"
            >
              <template #item="{ props: itemProps, item }">
                <app-list-item v-bind="itemProps" :subtitle="item.fullName">
                  <template #prepend>
                    <user-avatar :name="item.name" :size="28" class="mr-3" />
                  </template>
                </app-list-item>
              </template>
            </app-select>
            <app-select
              v-model="invite.role" :items="ROLES" :label="t('Role')" density="compact" hide-details class="min-w-36 flex-1"
              :item-props="(r: typeof ROLES[number]) => ({ title: r.title, subtitle: r.subtitle })"
            />
            <app-btn type="submit" color="primary" :prepend-icon="mdiAccountPlusOutline" :disabled="!invite.name" :text="t('Add')" />
          </form>
        </app-card>
        <app-card
          variant="outlined" class="border-outline-variant" :title="t('Push mirrors')"
          :subtitle="t('A copy on another server (GitHub, GitLab …) that gets every branch and tag a few seconds after they change here. Not Git LFS files.')"
        >
          <app-list v-if="pushMirrors?.length" class="py-0">
            <app-list-item v-for="m in pushMirrors" :key="m.id" lines="two" class="hairline-b">
              <div class="list-item-title font-code break-all whitespace-normal">
                {{ m.url }}
              </div>
              <div class="list-item-subtitle">
                <span v-if="m.error" class="text-error">{{ t('Last push failed: {error}', { error: m.error }) }}</span>
                <span v-else-if="m.syncedAt" :title="dates.datetime(m.syncedAt)">{{ t('Pushed {syncedAt}', { syncedAt: dates.ago(m.syncedAt) }) }}</span>
              </div>
              <template #append>
                <app-btn :icon="mdiSync" variant="text" size="small" :loading="pushing === m.id" :aria-label="t('Push now')" :title="t('Push now')" @click="pushNow(m.id)" />
                <app-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Remove this mirror')" @click="removePushMirror(m.id)" />
              </template>
            </app-list-item>
          </app-list>
          <form novalidate class="flex flex-col gap-2 p-4" @submit.prevent="addPushMirror">
            <app-text-field v-model="newPushMirror.url" :label="t('Repository URL (http or https)')" density="compact" hide-details />
            <div class="flex flex-wrap items-start gap-2">
              <app-text-field v-model="newPushMirror.username" :label="t('Username')" density="compact" hide-details class="min-w-36 flex-1" />
              <app-password-input
                v-model="newPushMirror.password" :label="t('Token')" density="compact" class="min-w-48 flex-[2]" autocomplete="off"
                :hint="t('Kept on this server to push with: make one that can push to only that repository')" persistent-hint
              />
            </div>
            <app-btn type="submit" color="primary" class="self-start" :prepend-icon="mdiSync" :disabled="!newPushMirror.url" :loading="pushing === 'new'" :text="t('Add and push')" />
          </form>
        </app-card>
        <app-card
          variant="outlined" class="border-outline-variant" :title="t('Protected branches')"
          :subtitle="t('Who may push straight to a branch, and who may merge pull requests into it. A pattern like release/* covers many.')"
        >
          <app-list v-if="rules?.length" class="py-0">
            <app-list-item
              v-for="r in rules" :key="r.id" :prepend-icon="mdiShieldLockOutline" lines="three" class="hairline-b"
              :subtitle="ruleSummary(r)"
            >
              <template #title>
                <span class="font-code">{{ r.pattern }}</span>
              </template>
              <template #append>
                <app-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Edit {pattern}', { pattern: r.pattern })" @click="Object.assign(rule, { ...r, requiredChecks: [...r.requiredChecks] })" />
                <app-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Unprotect {pattern}', { pattern: r.pattern })" @click="removeRule(r.id)" />
              </template>
            </app-list-item>
          </app-list>
          <form novalidate class="grid items-center gap-3 p-4 sm:grid-cols-2" @submit.prevent="saveRule">
            <app-select v-model="rule.pattern" combobox :items="repo.branches" :label="t('Branch or pattern')" :hint="t('A name, or * for any part: release/*')" persistent-hint class="sm:col-span-2" />
            <app-select v-model="rule.pushLevel" :items="PUSH_LEVELS" :label="t('Who can push')" hide-details />
            <app-select v-model="rule.mergeLevel" :items="MERGE_LEVELS" :label="t('Who can merge pull requests')" hide-details />
            <app-select v-model="rule.requiredApprovals" :items="APPROVALS" :label="t('Approvals needed to merge')" hide-details />
            <div class="flex flex-col justify-center gap-1">
              <app-switch v-model="rule.allowForcePush" :label="t('Allow force-push')" color="primary" hide-details density="compact" />
              <app-switch v-model="rule.allowDeletion" :label="t('Allow deleting it')" color="primary" hide-details density="compact" />
            </div>
            <app-select
              v-model="rule.requiredChecks"
              combobox :items="contexts" :label="t('Checks that must pass')" multiple chips closable-chips class="sm:col-span-2"
              :hint="t('Commit statuses from your CI (ci/build …): a pull request merges once these say success')" persistent-hint
            />
            <app-btn type="submit" color="primary" :prepend-icon="mdiShieldLockOutline" class="justify-self-start" :disabled="!rule.pattern" :text="t('Protect')" />
          </form>
        </app-card>
        <repo-webhooks :api="api" />
        <repo-secrets :api="api" />
        <scoped-tokens v-if="isAdmin" :api="api" :subtitle="t('For a script, a deploy or a CI elsewhere: a role in this repository alone, no one\'s account.')" />
        <app-card v-if="isAdmin" variant="outlined" class="border-outline-variant" :title="t('Rename or transfer')" :subtitle="t('Clone URLs and links change with it; the old ones lead here until another repo takes the name.')">
          <form novalidate class="flex flex-wrap gap-2 px-4 pb-4" @submit.prevent="transfer">
            <app-select v-model="move.owner" :items="owners" :label="t('Owner')" density="compact" hide-details class="min-w-40 flex-1" />
            <app-text-field v-model="move.name" :label="t('Name')" density="compact" hide-details class="min-w-48 flex-1" />
            <app-btn type="submit" :prepend-icon="mdiSwapHorizontal" :disabled="move.owner === owner && move.name === name" :text="t('Move')" />
          </form>
        </app-card>
        <app-card
          v-if="isAdmin" variant="outlined" class="border-warning" :title="repo.archived ? t('Unarchive this repository') : t('Archive this repository')"
          :subtitle="repo.archived ? t('It takes pushes, issues and pull requests again.') : t('Read-only for everyone: no pushes, issues, comments or merges. You can undo it.')"
        >
          <div class="px-4 pb-4">
            <app-btn
              :prepend-icon="repo.archived ? mdiArchiveArrowUpOutline : mdiArchiveArrowDownOutline" color="warning" variant="tonal"
              :text="repo.archived ? t('Unarchive') : t('Archive')" @click="save({ archived: !repo.archived })"
            />
          </div>
        </app-card>
        <app-card v-if="isAdmin" variant="outlined" class="border-error" :title="t('Delete this repository')" :subtitle="t('Its code, issues and tracked time go for good.')">
          <div class="flex flex-wrap gap-2 px-4 pb-4">
            <app-text-field v-model="confirmName" :label="t('Type {name} to confirm', { name })" hide-details density="compact" class="min-w-64" />
            <app-btn color="error" :disabled="confirmName !== name" :text="t('Delete repository')" @click="remove" />
          </div>
        </app-card>
      </div>
    </div>
  </div>
</template>
