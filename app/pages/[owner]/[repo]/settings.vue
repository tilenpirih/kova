<script setup lang="ts">
import type { Repo } from '#shared/types/git'
import type { ProtectionRule, TagRule } from '#shared/types/issues'
import { mdiAccountPlusOutline, mdiArchiveArrowDownOutline, mdiArchiveArrowUpOutline, mdiDeleteOutline, mdiDownloadOutline, mdiPencilOutline, mdiShieldLockOutline, mdiSourceBranch, mdiSwapHorizontal, mdiSync, mdiTagOutline } from '@mdi/js'

const props = defineProps<{ repo: Repo }>()
const ROLES = repoRoles()

// Maintainers and admins only (the API checks each call too); others get what the tab's absence says: nothing here.
if (props.repo.access !== 'admin' && props.repo.access !== 'maintain')
  throw createError({ statusCode: 404, message: t('Not found'), fatal: true })
const { owner, name } = props.repo
const api = `/api/repos/${owner}/${name}`
useHead({ title: () => `${t('Settings')} · ${owner}/${name}` })

// Its parts, one at a time (?tab=), so a page isn't fifteen cards long. Maintainers get those that are theirs.
const admin = props.repo.access === 'admin'
const SECTIONS = repoSections(props.repo)

const form = reactive({ description: props.repo.description, private: props.repo.private, template: props.repo.template, topics: [...props.repo.topics] })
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

// How pull requests merge: the order they're picked in counts.
const METHODS = [
  { value: 'merge', title: t('Create a merge commit'), subtitle: t('All its commits, and a merge commit on top') },
  { value: 'squash', title: t('Squash and merge'), subtitle: t('One commit with all its changes') },
  { value: 'rebase', title: t('Rebase and merge'), subtitle: t('Its commits on top of the base, one by one') },
]
const merging = reactive({ mergeMethods: [...props.repo.mergeMethods], deleteMerged: props.repo.deleteMerged })

// Rename, or move to yourself or an organization you're in.
const user = useUser()
const { data: orgs } = await useFetch('/api/me/orgs')
const owners = computed(() => [...new Set([owner, user.value!.name, ...(orgs.value ?? []).map(o => o.name)])])
const move = reactive({ owner, name })
async function transfer() {
  if (!await confirmed({ title: t('Move it to {repo}?', { repo: `${move.owner}/${move.name}` }), text: t('Links and clone URLs change. The old ones lead here until another repository takes the name.'), action: t('Move'), color: 'primary' }))
    return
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
const { data: collaborators, refresh: refreshCollaborators } = await useLiveFetch<{ name: string, fullName: string, role: string }[]>(`${api}/collaborators`, { immediate: admin })
const personSearch = ref('')
const { data: people } = useFetch('/api/users', { query: { q: refDebounced(personSearch, 250) }, server: false })
const invite = reactive({ name: null as string | null, role: 'write' })
async function setRole(name: string, role: string) {
  try {
    await $fetch(`${api}/collaborators`, { method: 'POST', body: { name, role } })
    return true
  }
  catch (e) {
    toast.error(e)
    return false
  }
  finally {
    await refreshCollaborators()
  }
}
async function addCollaborator() {
  if (await setRole(invite.name!, invite.role))
    invite.name = null
}
async function removeCollaborator(name: string) {
  if (!await confirmed({ title: t('Remove {name}?', { name }), text: t('Their role here goes. What they have through the organization stays.'), action: t('Remove') }))
    return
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
const { data: rules, refresh: refreshRules } = await useLiveFetch<ProtectionRule[]>(`${api}/protection`)
const emptyRule = () => ({ pattern: props.repo.defaultBranch ?? 'main', pushLevel: 'none', mergeLevel: 'write', requiredApprovals: 0, requiredChecks: [] as string[], dropApprovals: false, ownersApprove: false, threadsResolved: false, upToDate: false, allowForcePush: false, allowDeletion: false })
// Contexts the repo's CI has reported, to require.
const { data: contexts } = await useFetch<string[]>(`${api}/statuses`, { default: () => [] })
const rule = reactive(emptyRule())
const levelName = (value: string) => PUSH_LEVELS.find(l => l.value === value)!.short
function ruleSummary(r: ProtectionRule) {
  return [
    t('Push: {push} · merge: {merge}', { push: levelName(r.pushLevel), merge: levelName(r.mergeLevel) }),
    r.requiredApprovals && t('{count} approval | {count} approvals', { count: r.requiredApprovals }, r.requiredApprovals),
    r.dropApprovals && t('approved again after changes'),
    r.ownersApprove && t('code owners approve'),
    r.threadsResolved && t('threads resolved'),
    r.upToDate && t('up to date'),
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
async function removeRule({ id, pattern }: ProtectionRule) {
  if (!await confirmed({ title: t('Unprotect {pattern}?', { pattern }), text: t('Everyone with write access can push to it then.'), action: t('Unprotect') }))
    return
  await $fetch(`${api}/protection/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshRules()
}

// Protected tags: a release is made from one, so who makes them.
const TAG_LEVELS = PUSH_LEVELS.filter(l => l.value !== 'write').map(l => l.value === 'none' ? { ...l, title: t('No one') } : l)
const { data: tagRules, refresh: refreshTagRules } = await useLiveFetch<TagRule[]>(`${api}/protection/tags`)
const tagRule = reactive({ pattern: 'v*', level: 'maintain' })
async function saveTagRule() {
  await $fetch(`${api}/protection/tags`, { method: 'POST', body: tagRule }).then(() => toast.success(t('Saved')), toast.error)
  await refreshTagRules()
}
async function removeTagRule({ id, pattern }: TagRule) {
  if (!await confirmed({ title: t('Unprotect {pattern}?', { pattern }), text: t('Everyone with write access can make, move and delete these tags then.'), action: t('Unprotect') }))
    return
  await $fetch(`${api}/protection/tags/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refreshTagRules()
}

// A pull mirror: fetch now, or stop and keep it as a repository of its own.
const dates = useDates()
const syncing = ref(false)
async function mirror(action: 'sync' | 'stop') {
  if (action === 'stop' && !await confirmed({ title: t('Stop mirroring?'), text: t('It becomes a repository of its own and takes pushes. It can\'t be made a mirror again.'), action: t('Stop mirroring') }))
    return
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
const { data: pushMirrors, refresh: refreshPushMirrors } = await useLiveFetch<{ id: number, url: string, username: string, syncedAt: string | null, error: string | null }[]>(`${api}/push-mirrors`)
const newPushMirror = reactive({ url: '', username: '', password: '' })
// A first push may take minutes: it's done when it has a time or an error.
useRefreshWhile(refreshPushMirrors, () => !!pushMirrors.value?.some(m => !m.syncedAt), 5)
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
  await $fetch<{ done: boolean }>(`${api}/push-mirrors/${id}`, { method: 'POST' }).then(({ done }) => toast.success(done ? t('Pushed') : t('Still pushing: it goes on by itself')), toast.error)
  pushing.value = undefined
  await refreshPushMirrors()
}
async function removePushMirror(id: number, url: string) {
  if (!await confirmed({ title: t('Remove this mirror?'), text: t('{url} keeps what it has, and gets nothing new.', { url }), action: t('Remove') }))
    return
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
    <section-pages v-slot="{ section }" :sections="SECTIONS" :label="t('Settings')" class="page-container py-6">
      <template v-if="section === 'general'">
        <v-card v-if="admin" variant="outlined" class="border-outline-variant" :title="t('General')">
          <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save()">
            <v-text-field v-model="form.description" :label="t('Description')" />
            <v-combobox
              v-model="form.topics" :label="t('Topics')" multiple chips closable-chips :hint="t('Lowercase words with hyphens, so people find it: vue, self-hosted')"
              persistent-hint
            >
              <template #chip="{ props: chip, item }">
                <v-chip v-bind="chip" :close-label="t('Remove {name}', { name: item })" />
              </template>
            </v-combobox>
            <v-switch v-model="form.private" :label="t('Private: only members and collaborators can see it')" hide-details />
            <v-switch v-model="form.template" :label="t('Template: new repositories can start from its files')" hide-details class="-mt-3" />
            <v-btn type="submit" color="primary" class="self-start" :text="t('Save')" />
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
        <v-card
          v-if="admin" variant="outlined" class="border-outline-variant" :title="t('Export')"
          :subtitle="t('Issues, pull requests, comments, labels, milestones, tracked time and releases in one file, a line of JSON for each. The code is yours with a git clone.')"
        >
          <div class="px-4 pb-4">
            <v-btn :href="`${api}/export`" download :prepend-icon="mdiDownloadOutline" variant="tonal" :text="t('Download')" />
          </div>
        </v-card>
        <v-card v-if="admin" variant="outlined" class="border-outline-variant" :title="t('Rename or transfer')" :subtitle="t('Clone URLs and links change with it; the old ones lead here until another repo takes the name.')">
          <v-form class="flex flex-wrap gap-2 px-4 pb-4" @submit.prevent="transfer">
            <v-select v-model="move.owner" :items="owners" :label="t('Owner')" density="compact" hide-details class="min-w-40 flex-1" />
            <v-text-field v-model="move.name" :label="t('Name')" density="compact" hide-details class="min-w-48 flex-1" />
            <v-btn type="submit" :prepend-icon="mdiSwapHorizontal" :disabled="move.owner === owner && move.name === name" :text="t('Move')" />
          </v-form>
        </v-card>
        <v-card
          v-if="admin" variant="outlined" class="border-warning" :title="repo.archived ? t('Unarchive this repository') : t('Archive this repository')"
          :subtitle="repo.archived ? t('It takes pushes, issues and pull requests again.') : t('Read-only for everyone: no pushes, issues, comments or merges. You can undo it.')"
        >
          <div class="px-4 pb-4">
            <v-btn
              :prepend-icon="repo.archived ? mdiArchiveArrowUpOutline : mdiArchiveArrowDownOutline" color="warning" variant="tonal"
              :text="repo.archived ? t('Unarchive') : t('Archive')" @click="save({ archived: !repo.archived })"
            />
          </div>
        </v-card>
        <v-card v-if="admin" variant="outlined" class="border-error" :title="t('Delete this repository')" :subtitle="t('Its code, issues and tracked time go for good.')">
          <div class="flex flex-wrap gap-2 px-4 pb-4">
            <v-text-field v-model="confirmName" :label="t('Type {name} to confirm', { name })" hide-details density="compact" class="min-w-64" />
            <v-btn color="error" :disabled="confirmName !== name" :text="t('Delete repository')" @click="remove" />
          </div>
        </v-card>
      </template>
      <template v-else-if="section === 'access'">
        <v-card variant="outlined" class="border-outline-variant" :title="t('Collaborators')" :subtitle="t('People with a role here of their own, besides the owner and its organization\'s members and teams.')">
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
                <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Remove {name}', { name: c.name })" @click="removeCollaborator(c.name)" />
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
              v-model="invite.role" :items="ROLES" :label="t('Role')" density="compact" hide-details class="min-w-36 flex-1"
              :item-props="(r: typeof ROLES[number]) => ({ title: r.title, subtitle: r.subtitle })"
            />
            <v-btn type="submit" color="primary" :prepend-icon="mdiAccountPlusOutline" :disabled="!invite.name" :text="t('Add')" />
          </v-form>
        </v-card>
        <scoped-tokens :api="api" :subtitle="t('For a script, a deploy or a CI elsewhere: a role in this repository alone, no one\'s account.')" />
      </template>
      <template v-else-if="section === 'branches'">
        <v-card v-if="admin && repo.branches.length" variant="outlined" class="border-outline-variant" :title="t('Default branch')" :subtitle="t('What pages open on and clones check out, and where pull requests go unless told otherwise.')">
          <div class="px-4 pb-4">
            <v-autocomplete
              :model-value="repo.defaultBranch" :items="repo.branches" :label="t('Branch')" :prepend-inner-icon="mdiSourceBranch" density="compact" hide-details class="max-w-80"
              @update:model-value="(branch: string | null) => branch && branch !== repo.defaultBranch && save({ defaultBranch: branch })"
            />
          </div>
        </v-card>
        <v-card v-if="admin" variant="outlined" class="border-outline-variant" :title="t('Merging pull requests')" :subtitle="t('The first one is offered first; whoever merges picks another of these.')">
          <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save({ ...merging })">
            <v-select
              v-model="merging.mergeMethods" :items="METHODS" :label="t('Ways to merge')" multiple chips hide-details
              :item-props="(m: typeof METHODS[number]) => ({ title: m.title, subtitle: m.subtitle })"
            />
            <v-switch v-model="merging.deleteMerged" :label="t('Delete the branch once it\'s merged, unless it\'s protected or another pull request needs it')" hide-details />
            <v-btn type="submit" color="primary" class="self-start" :disabled="!merging.mergeMethods.length" :text="t('Save')" />
          </v-form>
        </v-card>
        <v-card
          variant="outlined" class="border-outline-variant" :title="t('Protected branches')"
          :subtitle="t('Who may push straight to a branch, and who may merge pull requests into it. A pattern like release/* covers many.')"
        >
          <v-list v-if="rules?.length" class="py-0">
            <v-list-item
              v-for="r in rules" :key="r.id" :prepend-icon="mdiShieldLockOutline" class="hairline-b [&_.v-list-item-subtitle]:line-clamp-none"
              :subtitle="ruleSummary(r)"
            >
              <template #title>
                <span class="font-code">{{ r.pattern }}</span>
              </template>
              <template #append>
                <v-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Edit {pattern}', { pattern: r.pattern })" @click="Object.assign(rule, { ...r, requiredChecks: [...r.requiredChecks] })" />
                <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Unprotect {pattern}', { pattern: r.pattern })" @click="removeRule(r)" />
              </template>
            </v-list-item>
          </v-list>
          <v-form class="grid items-center gap-3 p-4 sm:grid-cols-2" @submit.prevent="saveRule">
            <v-combobox v-model="rule.pattern" :items="repo.branches" :label="t('Branch or pattern')" :hint="t('A name, or * for any part: release/*')" persistent-hint class="sm:col-span-2" />
            <v-select v-model="rule.pushLevel" :items="PUSH_LEVELS" :label="t('Who can push')" hide-details />
            <v-select v-model="rule.mergeLevel" :items="MERGE_LEVELS" :label="t('Who can merge pull requests')" hide-details />
            <v-select v-model="rule.requiredApprovals" :items="APPROVALS" :label="t('Approvals needed to merge')" hide-details />
            <v-combobox
              v-model="rule.requiredChecks" :items="contexts" :label="t('Checks that must pass')" multiple chips closable-chips
              :title="t('Commit statuses from your CI (ci/build …): a pull request merges once these say success')" hide-details
            >
              <template #chip="{ props: chip, item }">
                <v-chip v-bind="chip" :close-label="t('Remove {name}', { name: item })" />
              </template>
            </v-combobox>
            <fieldset class="border-0 m-0 p-0 self-start">
              <legend class="p-0 mb-1 text-body-medium text-medium-emphasis">
                {{ t('To merge a pull request') }}
              </legend>
              <v-switch v-model="rule.dropApprovals" :label="t('New changes need approving again')" color="primary" hide-details density="compact" />
              <v-switch v-model="rule.ownersApprove" :label="t('Code owners approve their files')" color="primary" hide-details density="compact" />
              <v-switch v-model="rule.threadsResolved" :label="t('All review threads are resolved')" color="primary" hide-details density="compact" />
              <v-switch v-model="rule.upToDate" :label="t('It has the latest commits of the branch')" color="primary" hide-details density="compact" />
            </fieldset>
            <fieldset class="border-0 m-0 p-0 self-start">
              <legend class="p-0 mb-1 text-body-medium text-medium-emphasis">
                {{ t('Whoever can push') }}
              </legend>
              <v-switch v-model="rule.allowForcePush" :label="t('Allow force-push')" color="primary" hide-details density="compact" />
              <v-switch v-model="rule.allowDeletion" :label="t('Allow deleting it')" color="primary" hide-details density="compact" />
            </fieldset>
            <v-btn type="submit" color="primary" :prepend-icon="mdiShieldLockOutline" class="justify-self-start" :disabled="!rule.pattern" :text="t('Protect')" />
          </v-form>
        </v-card>
        <v-card
          variant="outlined" class="border-outline-variant" :title="t('Protected tags')"
          :subtitle="t('Who may still make, move or delete these tags, by a push or with a release. Like v* for every version.')"
        >
          <v-list v-if="tagRules?.length" class="py-0">
            <v-list-item v-for="r in tagRules" :key="r.id" :prepend-icon="mdiTagOutline" class="hairline-b" :subtitle="TAG_LEVELS.find(l => l.value === r.level)?.title">
              <template #title>
                <span class="font-code">{{ r.pattern }}</span>
              </template>
              <template #append>
                <v-btn :icon="mdiPencilOutline" variant="text" size="small" :aria-label="t('Edit {pattern}', { pattern: r.pattern })" @click="Object.assign(tagRule, { pattern: r.pattern, level: r.level })" />
                <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Unprotect {pattern}', { pattern: r.pattern })" @click="removeTagRule(r)" />
              </template>
            </v-list-item>
          </v-list>
          <v-form class="grid items-center gap-3 p-4 sm:grid-cols-2" @submit.prevent="saveTagRule">
            <v-combobox v-model="tagRule.pattern" :items="repo.tags" :label="t('Tag or pattern')" hide-details />
            <v-select v-model="tagRule.level" :items="TAG_LEVELS" :label="t('Who still may')" hide-details />
            <v-btn type="submit" color="primary" :prepend-icon="mdiShieldLockOutline" class="justify-self-start" :disabled="!tagRule.pattern" :text="t('Protect')" />
          </v-form>
        </v-card>
      </template>
      <repo-webhooks v-else-if="section === 'webhooks'" :api="api" />
      <template v-else-if="section === 'mirrors'">
        <v-card
          variant="outlined" class="border-outline-variant" :title="t('Push mirrors')"
          :subtitle="t('A copy on another server (GitHub, GitLab …) that gets every branch and tag a few seconds after they change here, Git LFS files too.')"
        >
          <v-list v-if="pushMirrors?.length" class="py-0">
            <v-list-item v-for="m in pushMirrors" :key="m.id" lines="two" class="hairline-b">
              <v-list-item-title class="font-code break-all whitespace-normal">
                {{ m.url }}
              </v-list-item-title>
              <v-list-item-subtitle>
                <span v-if="m.error" class="text-error">{{ t('Last push failed: {error}', { error: m.error }) }}</span>
                <span v-else-if="m.syncedAt" :title="dates.datetime(m.syncedAt)">{{ t('Pushed {syncedAt}', { syncedAt: dates.ago(m.syncedAt) }) }}</span>
                <span v-else>{{ t('Pushing…') }}</span>
              </v-list-item-subtitle>
              <template #append>
                <v-btn :icon="mdiSync" variant="text" size="small" :loading="pushing === m.id" :aria-label="t('Push now')" :title="t('Push now')" @click="pushNow(m.id)" />
                <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :aria-label="t('Remove this mirror')" @click="removePushMirror(m.id, m.url)" />
              </template>
            </v-list-item>
          </v-list>
          <v-form class="flex flex-col gap-2 p-4" @submit.prevent="addPushMirror">
            <v-text-field v-model="newPushMirror.url" :label="t('Repository URL (http or https)')" density="compact" hide-details />
            <div class="flex flex-wrap items-start gap-2">
              <v-text-field v-model="newPushMirror.username" :label="t('Username')" density="compact" hide-details class="min-w-36 flex-1" />
              <v-password-input
                v-model="newPushMirror.password" :label="t('Token')" density="compact" class="min-w-48 flex-[2]" autocomplete="off"
                :hint="t('Kept on this server to push with: make one that can push to only that repository')" persistent-hint
              />
            </div>
            <v-btn type="submit" color="primary" class="self-start" :prepend-icon="mdiSync" :disabled="!newPushMirror.url" :loading="pushing === 'new'" :text="t('Add and push')" />
          </v-form>
        </v-card>
      </template>
      <repo-secrets v-else-if="section === 'ci'" :api="api" />
    </section-pages>
  </div>
</template>
