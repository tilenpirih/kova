<script setup lang="ts">
import type { AuditEntry } from '#shared/types/site'
import { mdiMagnify } from '@mdi/js'

// The audit log (server/utils/audit.ts): everyone's in Site administration, with filters; your own in Settings →
// Security. Filters and the page are in the URL.
const props = defineProps<{ url: string, filters?: boolean }>()

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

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
  { value: 'user', title: tg('People') },
  { value: 'repo', title: tg('Repositories') },
  { value: 'org', title: tg('Organizations') },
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
    case 'repo.webhook_added': return t('Added a webhook')
    case 'repo.webhook_removed': return t('Removed a webhook')
    case 'repo.secret_set': return t('Set a CI secret')
    case 'repo.secret_removed': return t('Removed a CI secret')
    case 'repo.variable_set': return t('Set a CI variable')
    case 'repo.variable_removed': return t('Removed a CI variable')
    case 'repo.token_created':
    case 'org.token_created': return t('Made an access token')
    case 'repo.token_revoked':
    case 'org.token_revoked': return t('Revoked an access token')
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
    case 'user.invited':
    case 'user.invite_revoked': return d.email
    case 'repo.created': return d.import ?? ''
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
    case 'repo.webhook_added':
    case 'repo.webhook_removed':
    case 'repo.push_mirror_added':
    case 'repo.push_mirror_removed': return d.url
    case 'site.settings': return (d.changed as string[]).join(', ')
    default: return d.name ?? d.login ?? ''
  }
}
/** What it was done to, unless it's the actor themselves (their sign-in, their own password). */
const targetOf = (e: AuditEntry) => e.targetType === 'user' && e.targetName === e.actorName ? null : e.targetName
const targetLink = (e: AuditEntry) => ['user', 'org'].includes(e.targetType!) || (e.targetType === 'repo' && e.action !== 'repo.deleted') ? `/${e.targetName}` : undefined
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-if="filters" class="flex flex-wrap gap-2">
      <v-text-field v-model="actor" :label="t('Who')" :prepend-inner-icon="mdiMagnify" density="compact" hide-details clearable class="min-w-40 flex-1" @click:clear="actor = ''" />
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

<i18n lang="json">
{
  "en": {
    "A runner registered": "A runner registered",
    "Account made": "Account made",
    "Account turned off": "Account turned off",
    "Account turned on": "Account turned on",
    "Added a passkey": "Added a passkey",
    "Added a push mirror": "Added a push mirror",
    "Added a webhook": "Added a webhook",
    "Added an SSH key": "Added an SSH key",
    "Adopted a repository found on disk": "Adopted a repository found on disk",
    "Archived a repository": "Archived a repository",
    "Changed LDAP sign-in": "Changed LDAP sign-in",
    "Changed a team": "Changed a team",
    "Changed the logo": "Changed the logo",
    "Changed the password": "Changed the password",
    "Changed the site's settings": "Changed the site's settings",
    "Changed what members may do": "Changed what members may do",
    "Deleted a repository": "Deleted a repository",
    "Deleted a team": "Deleted a team",
    "Deleted an access token": "Deleted an access token",
    "Deleted an organization": "Deleted an organization",
    "Disconnected an account elsewhere": "Disconnected an account elsewhere",
    "Gave a collaborator a role": "Gave a collaborator a role",
    "Gave a member a role": "Gave a member a role",
    "Imported a repository": "Imported a repository",
    "Invited someone": "Invited someone",
    "Made a link to set a new password": "Made a link to set a new password",
    "Made a new runner registration token": "Made a new runner registration token",
    "Made a repository": "Made a repository",
    "Made a repository private": "Made a repository private",
    "Made a repository public": "Made a repository public",
    "Made a team": "Made a team",
    "Made an access token": "Made an access token",
    "Made an admin": "Made an admin",
    "Made an organization": "Made an organization",
    "No longer an admin": "No longer an admin",
    "Nothing matches these filters": "Nothing matches these filters",
    "Nothing yet": "Nothing yet",
    "Protected a branch": "Protected a branch",
    "Removed a CI secret": "Removed a CI secret",
    "Removed a CI variable": "Removed a CI variable",
    "Removed a collaborator": "Removed a collaborator",
    "Removed a member": "Removed a member",
    "Removed a passkey": "Removed a passkey",
    "Removed a push mirror": "Removed a push mirror",
    "Removed a runner": "Removed a runner",
    "Removed a webhook": "Removed a webhook",
    "Removed an SSH key": "Removed an SSH key",
    "Removed the logo": "Removed the logo",
    "Renamed a repository": "Renamed a repository",
    "Renamed or moved an organization": "Renamed or moved an organization",
    "Repository, organization or person": "Repository, organization or person",
    "Revoked an access token": "Revoked an access token",
    "Runners": "Runners",
    "Set a CI secret": "Set a CI secret",
    "Set a CI variable": "Set a CI variable",
    "Set a new password with a link": "Set a new password with a link",
    "Set a password": "Set a password",
    "Sign-in failed": "Sign-in failed",
    "Sign-ins and security": "Sign-ins and security",
    "Signed in": "Signed in",
    "Site settings": "Site settings",
    "Took an invite back": "Took an invite back",
    "Transferred a repository": "Transferred a repository",
    "Turned two-factor sign-in off": "Turned two-factor sign-in off",
    "Turned two-factor sign-in on": "Turned two-factor sign-in on",
    "Unarchived a repository": "Unarchived a repository",
    "Unprotected a branch": "Unprotected a branch",
    "What": "What",
    "Who": "Who",
    "account turned off": "account turned off",
    "admin": "admin",
    "at the first LDAP sign-in": "at the first LDAP sign-in",
    "by an admin": "by an admin",
    "maintain": "maintain",
    "member": "member",
    "none": "none",
    "owner": "owner",
    "read": "read",
    "refused by LDAP": "refused by LDAP",
    "signed up": "signed up",
    "unknown passkey": "unknown passkey",
    "was {from}": "was {from}",
    "with LDAP": "with LDAP",
    "with a passkey": "with a passkey",
    "with a password": "with a password",
    "with an invite": "with an invite",
    "with another account": "with another account",
    "with {provider}": "with {provider}",
    "write": "write",
    "wrong password": "wrong password",
    "wrong two-factor code": "wrong two-factor code"
  },
  "sl": {
    "A runner registered": "Registriran izvajalec",
    "Account made": "Račun ustvarjen",
    "Account turned off": "Račun onemogočen",
    "Account turned on": "Račun omogočen",
    "Added a passkey": "Dodan ključ za dostop",
    "Added a push mirror": "Dodano potisno zrcalo",
    "Added a webhook": "Dodan webhook",
    "Added an SSH key": "Dodan ključ SSH",
    "Adopted a repository found on disk": "Prevzet repozitorij, najden na disku",
    "Archived a repository": "Arhiviran repozitorij",
    "Changed LDAP sign-in": "Spremenjena prijava LDAP",
    "Changed a team": "Spremenjena ekipa",
    "Changed the logo": "Spremenjen logotip",
    "Changed the password": "Spremenjeno geslo",
    "Changed the site's settings": "Spremenjene nastavitve strani",
    "Changed what members may do": "Spremenjeno, kaj smejo člani",
    "Deleted a repository": "Izbrisan repozitorij",
    "Deleted a team": "Izbrisana ekipa",
    "Deleted an access token": "Izbrisan žeton za dostop",
    "Deleted an organization": "Izbrisana organizacija",
    "Disconnected an account elsewhere": "Prekinjena povezava z računom drugje",
    "Gave a collaborator a role": "Sodelavcu dodeljena vloga",
    "Gave a member a role": "Članu dodeljena vloga",
    "Imported a repository": "Uvožen repozitorij",
    "Invited someone": "Poslano povabilo",
    "Made a link to set a new password": "Ustvarjena povezava za nastavitev novega gesla",
    "Made a new runner registration token": "Ustvarjen nov žeton za registracijo izvajalcev",
    "Made a repository": "Ustvarjen repozitorij",
    "Made a repository private": "Repozitorij nastavljen kot zaseben",
    "Made a repository public": "Repozitorij nastavljen kot javen",
    "Made a team": "Ustvarjena ekipa",
    "Made an access token": "Ustvarjen žeton za dostop",
    "Made an admin": "Dodeljene skrbniške pravice",
    "Made an organization": "Ustvarjena organizacija",
    "No longer an admin": "Ni več skrbnik",
    "Nothing matches these filters": "Nič se ne ujema s temi filtri",
    "Nothing yet": "Še nič",
    "Protected a branch": "Zaščitena veja",
    "Removed a CI secret": "Odstranjena skrivnost CI",
    "Removed a CI variable": "Odstranjena spremenljivka CI",
    "Removed a collaborator": "Odstranjen sodelavec",
    "Removed a member": "Odstranjen član",
    "Removed a passkey": "Odstranjen ključ za dostop",
    "Removed a push mirror": "Odstranjeno potisno zrcalo",
    "Removed a runner": "Odstranjen izvajalec",
    "Removed a webhook": "Odstranjen webhook",
    "Removed an SSH key": "Odstranjen ključ SSH",
    "Removed the logo": "Odstranjen logotip",
    "Renamed a repository": "Preimenovan repozitorij",
    "Renamed or moved an organization": "Preimenovana ali premaknjena organizacija",
    "Repository, organization or person": "Repozitorij, organizacija ali oseba",
    "Revoked an access token": "Preklican žeton za dostop",
    "Runners": "Izvajalci",
    "Set a CI secret": "Nastavljena skrivnost CI",
    "Set a CI variable": "Nastavljena spremenljivka CI",
    "Set a new password with a link": "Nastavitev novega gesla s povezavo",
    "Set a password": "Nastavi geslo",
    "Sign-in failed": "Neuspela prijava",
    "Sign-ins and security": "Prijave in varnost",
    "Signed in": "Prijava",
    "Site settings": "Nastavitve strani",
    "Took an invite back": "Preklicano povabilo",
    "Transferred a repository": "Prenesen repozitorij",
    "Turned two-factor sign-in off": "Izklopljena dvostopenjska prijava",
    "Turned two-factor sign-in on": "Vklopljena dvostopenjska prijava",
    "Unarchived a repository": "Odarhiviran repozitorij",
    "Unprotected a branch": "Odstranjena zaščita veje",
    "What": "Kaj",
    "Who": "Kdo",
    "account turned off": "račun onemogočen",
    "admin": "skrbnik",
    "at the first LDAP sign-in": "ob prvi prijavi LDAP",
    "by an admin": "s strani skrbnika",
    "maintain": "vzdrževanje",
    "member": "član",
    "none": "brez",
    "owner": "lastnik",
    "read": "branje",
    "refused by LDAP": "zavrnil LDAP",
    "signed up": "registracija",
    "unknown passkey": "neznan ključ za dostop",
    "was {from}": "prej {from}",
    "with LDAP": "z LDAP",
    "with a passkey": "s ključem za dostop",
    "with a password": "z geslom",
    "with an invite": "s povabilom",
    "with another account": "z drugim računom",
    "with {provider}": "z {provider}",
    "write": "pisanje",
    "wrong password": "napačno geslo",
    "wrong two-factor code": "napačna dvostopenjska koda"
  }
}
</i18n>
