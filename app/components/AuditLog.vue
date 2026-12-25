<script setup lang="ts">
import type { AuditEntry } from '#shared/types/site'
import { mdiMagnify } from '@mdi/js'

// The audit log (server/utils/audit.ts): everyone's in Site administration, with filters; your own in Settings →
// Security. Filters and the page are in the URL.
const props = defineProps<{ url: string, filters?: boolean }>()

const route = useRoute()
const router = useRouter()
const query = computed(() => ({
  page: route.query.page,
  ...props.filters && { actor: route.query.actor, action: route.query.action, target: route.query.target },
}))
const { data, pending } = await useFetch<{ entries: AuditEntry[], total: number, pages: number }>(() => props.url, { query, default: () => ({ entries: [], total: 0, pages: 1 }) })

function filter(key: 'actor' | 'action' | 'target', value: string | null | undefined) {
  router.replace({ path: route.path, query: { ...route.query, [key]: value || undefined, page: undefined } })
}
const actor = ref(String(route.query.actor ?? ''))
const target = ref(String(route.query.target ?? ''))
watch(refDebounced(actor, 400), v => filter('actor', v))
watch(refDebounced(target, 400), v => filter('target', v))

const KINDS = computed(() => [
  { value: 'auth', title: t('Sign-ins and security') },
  { value: 'user', title: t('People') },
  { value: 'repo', title: t('Repositories') },
  { value: 'org', title: t('Organizations') },
  { value: 'site', title: t('Site settings') },
  { value: 'runner', title: t('Runners') },
])

const METHODS: Record<string, string> = { password: t('with a password'), passkey: t('with a passkey'), ldap: t('with LDAP'), oauth: t('with another account') }
const REASONS: Record<string, string> = { password: t('wrong password'), code: t('wrong two-factor code'), disabled: t('account turned off'), passkey: t('unknown passkey'), ldap: t('refused by LDAP') }

/** What happened, in words. */
const roleName = (role: string) => ({ owner: t('owner'), member: t('member'), none: t('none'), read: t('read'), write: t('write'), maintain: t('maintain'), admin: t('admin') })[role] ?? role
function label(e: AuditEntry) {
  const d = e.details
  switch (e.action) {
    case 'auth.login': return t('Signed in')
    case 'auth.login_failed': return t('Sign-in failed')
    case 'auth.password_changed': return t('Changed the password')
    case 'auth.email_changed': return t('Changed the email address')
    case 'auth.password_set': return t('Set a password')
    case 'auth.password_reset': return t('Set a new password with a link')
    case 'auth.two_factor_enabled': return t('Turned two-factor sign-in on')
    case 'auth.two_factor_disabled': return t('Turned two-factor sign-in off')
    case 'auth.passkey_added': return t('Added a passkey')
    case 'auth.passkey_removed': return t('Removed a passkey')
    case 'auth.token_created': return t('Made an access token')
    case 'auth.token_deleted': return t('Deleted an access token')
    case 'auth.ssh_key_added': return t('Added an SSH key')
    case 'auth.ssh_key_removed': return t('Removed an SSH key')
    case 'auth.gpg_key_added': return t('Added a GPG key')
    case 'auth.gpg_key_removed': return t('Removed a GPG key')
    case 'auth.identity_added': return t('Connected an account elsewhere')
    case 'auth.identity_removed': return t('Disconnected an account elsewhere')
    case 'user.created': return t('Account made')
    case 'user.admin_granted': return t('Made an admin')
    case 'user.admin_revoked': return t('No longer an admin')
    case 'user.disabled': return t('Account turned off')
    case 'user.enabled': return t('Account turned on')
    case 'user.invited': return t('Invited someone')
    case 'user.invite_revoked': return t('Took an invite back')
    case 'user.reset_link': return t('Made a link to set a new password')
    case 'repo.created': return d.import ? t('Imported a repository') : t('Made a repository')
    case 'repo.adopted': return t('Adopted a repository found on disk')
    case 'repo.deleted': return t('Deleted a repository')
    case 'repo.renamed': return t('Renamed a repository')
    case 'repo.transferred': return t('Transferred a repository')
    case 'repo.visibility': return d.private ? t('Made a repository private') : t('Made a repository public')
    case 'repo.archived': return t('Archived a repository')
    case 'repo.unarchived': return t('Unarchived a repository')
    case 'repo.collaborator': return d.role ? t('Gave a collaborator a role') : t('Removed a collaborator')
    case 'repo.protection': return d.removed ? t('Unprotected a branch') : t('Protected a branch')
    case 'repo.branch_renamed': return t('Renamed a branch')
    case 'repo.default_branch': return t('Changed the default branch')
    case 'org.webhook_added':
    case 'repo.webhook_added': return t('Added a webhook')
    case 'org.webhook_changed':
    case 'repo.webhook_changed': return t('Changed a webhook')
    case 'org.webhook_removed':
    case 'repo.webhook_removed': return t('Removed a webhook')
    case 'org.secret_set':
    case 'repo.secret_set': return t('Set a CI secret')
    case 'org.secret_removed':
    case 'repo.secret_removed': return t('Removed a CI secret')
    case 'org.variable_set':
    case 'repo.variable_set': return t('Set a CI variable')
    case 'org.variable_removed':
    case 'repo.variable_removed': return t('Removed a CI variable')
    case 'repo.token_created':
    case 'org.token_created': return t('Made an access token')
    case 'repo.token_revoked':
    case 'org.token_revoked': return t('Revoked an access token')
    case 'repo.issue_deleted': return t('Deleted an issue')
    case 'repo.push_mirror_added': return t('Added a push mirror')
    case 'repo.push_mirror_removed': return t('Removed a push mirror')
    case 'org.created': return t('Made an organization')
    case 'org.deleted': return t('Deleted an organization')
    case 'org.renamed': return t('Renamed or moved an organization')
    case 'org.base_role': return t('Changed what members may do')
    case 'org.member': return d.role ? t('Gave a member a role') : t('Removed a member')
    case 'org.team_created': return t('Made a team')
    case 'org.team_changed': return t('Changed a team')
    case 'org.team_deleted': return t('Deleted a team')
    case 'site.settings': return t('Changed the site\'s settings')
    case 'site.logo': return d.removed ? t('Removed the logo') : t('Changed the logo')
    case 'site.ldap': return t('Changed LDAP sign-in')
    case 'runner.registered': return t('A runner registered')
    case 'runner.removed': return t('Removed a runner')
    case 'runner.token_renewed': return t('Made a new runner registration token')
    default: return e.action
  }
}

/** The particulars: which method, which name, from where. */
function detail(e: AuditEntry) {
  const d = e.details as Record<string, any>
  switch (e.action) {
    case 'auth.login': return METHODS[d.method] ?? t('with {provider}', { provider: d.method })
    // The name typed, unless it's the account's (then that's the target).
    case 'auth.login_failed': return [e.targetName ? '' : d.login, REASONS[d.reason] ?? d.reason].filter(Boolean).join(' · ')
    case 'user.created': return d.via === 'register' ? t('signed up') : d.via === 'admin' ? t('by an admin') : d.via === 'invite' ? t('with an invite') : d.via === 'ldap' ? t('at the first LDAP sign-in') : t('with {provider}', { provider: d.via })
    case 'auth.email_changed': return `${d.from} → ${d.to}`
    case 'user.invited':
    case 'user.invite_revoked': return d.email
    case 'repo.created': return d.import ?? (d.push ? t('by pushing to it') : '')
    case 'repo.renamed':
    case 'repo.transferred':
    case 'org.renamed': return t('was {from}', { from: d.from })
    case 'repo.collaborator':
    case 'org.member': return d.role ? `${d.name}: ${roleName(d.role)}` : d.name
    case 'org.base_role': return roleName(d.role)
    case 'org.team_created':
    case 'org.team_changed':
    case 'org.team_deleted': return d.team
    case 'repo.protection': return d.pattern
    case 'repo.issue_deleted': return `#${d.number} ${d.title}`
    case 'repo.branch_renamed': return `${d.from} → ${d.name}`
    case 'org.webhook_added':
    case 'org.webhook_changed':
    case 'org.webhook_removed':
    case 'repo.webhook_added':
    case 'repo.webhook_changed':
    case 'repo.webhook_removed':
    case 'repo.push_mirror_added':
    case 'repo.push_mirror_removed': return d.url
    case 'site.settings': return (d.changed as string[]).join(', ')
    default: return d.name ?? d.login ?? ''
  }
}
/** What it was done to, unless it's the actor themselves (their sign-in, their own password). */
const targetOf = (e: AuditEntry) => e.targetType === 'user' && e.targetName === e.actorName ? null : e.targetName
const targetLink = (e: AuditEntry) => e.targetThere ? `/${e.targetName}` : undefined
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-if="filters" class="flex flex-wrap gap-2">
      <v-text-field v-model="actor" :label="t('Who')" :prepend-inner-icon="mdiMagnify" data-search density="compact" hide-details clearable class="min-w-40 flex-1" @click:clear="actor = ''" />
      <v-select :model-value="route.query.action ?? null" :items="KINDS" :label="t('What')" density="compact" hide-details clearable class="min-w-48 flex-1" @update:model-value="v => filter('action', v as string | null)" />
      <v-text-field v-model="target" :label="t('Repository, organization or person')" density="compact" hide-details clearable class="min-w-48 flex-[2]" @click:clear="target = ''" />
    </div>
    <div class="hairline rounded-lg" :class="{ 'opacity-60': pending }">
      <div v-for="(e, i) in data.entries" :key="e.id" class="flex gap-3 px-4 py-3" :class="{ 'hairline-b': i < data.entries.length - 1 }">
        <user-avatar v-if="e.actorName" :name="e.actorName" :size="28" class="mt-0.5 shrink-0" />
        <div v-else class="w-7 shrink-0" />
        <div class="min-w-0 flex-1">
          <div class="text-body-medium break-words">
            {{ label(e) }}
            <template v-if="targetOf(e)">
              ·
              <nuxt-link v-if="targetLink(e)" :to="targetLink(e)" class="font-500 text-primary no-underline hover:underline">{{ targetOf(e) }}</nuxt-link>
              <span v-else class="font-500">{{ targetOf(e) }}</span>
            </template>
          </div>
          <div class="text-body-small text-medium-emphasis break-words">
            <span v-if="e.actorName">{{ e.actorName }} · </span>
            <span v-if="detail(e)">{{ detail(e) }} · </span>
            <span :title="fullDate(e.createdAt)">{{ timeAgo(e.createdAt) }}</span>
            <span v-if="e.ip"> · {{ e.ip }}</span>
          </div>
        </div>
      </div>
      <div v-if="!data.entries.length" class="px-4 py-8 text-center text-medium-emphasis">
        {{ filters && (route.query.actor || route.query.action || route.query.target) ? t('Nothing matches these filters') : t('Nothing yet') }}
      </div>
    </div>
    <list-pages :pages="data.pages" />
  </div>
</template>
