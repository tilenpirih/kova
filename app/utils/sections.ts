import { mdiAccountMultipleOutline, mdiAccountOutline, mdiCogOutline, mdiHistory, mdiKeyChainVariant, mdiKeyOutline, mdiPaletteOutline, mdiPlayCircleOutline, mdiServerOutline, mdiShieldLockOutline, mdiSourceBranch, mdiSourceRepository, mdiSync, mdiWebhook } from '@mdi/js'

/** A part of a settings page (`<section-pages>`, ?tab=). `about` is what's in it: ⌘K finds a part by those words. */
export interface Section { value: string, title: string, icon: string, about: string }

export function accountSections(): Section[] {
  return [
    { value: 'profile', title: t('Profile'), icon: mdiAccountOutline, about: t('Name, picture, email, time zone, notifications, theme') },
    { value: 'security', title: t('Security'), icon: mdiShieldLockOutline, about: t('Passkeys, two-factor sign-in, connected accounts, sessions') },
    { value: 'tokens', title: t('Tokens'), icon: mdiKeyOutline, about: t('For git over HTTPS, the API and AI assistants (MCP)') },
    { value: 'keys', title: t('Keys'), icon: mdiKeyChainVariant, about: t('SSH keys for git, SSH and GPG keys for signed commits') },
  ]
}

export function adminSections(): Section[] {
  return [
    { value: 'branding', title: t('Branding'), icon: mdiPaletteOutline, about: t('The site\'s name, logo, theme and colours') },
    { value: 'general', title: t('General'), icon: mdiCogOutline, about: t('Sign-up, two-factor sign-in for everyone, an announcement') },
    { value: 'users', title: t('Users'), icon: mdiAccountMultipleOutline, about: t('Accounts, admins, invitations') },
    { value: 'repos', title: t('Repositories'), icon: mdiSourceRepository, about: t('Sizes, optimizing, repositories found on disk') },
    { value: 'runners', title: t('Runners'), icon: mdiServerOutline, about: t('The machines CI runs on') },
    { value: 'audit', title: t('Audit log'), icon: mdiHistory, about: t('Sign-ins and changes to accounts, repositories and settings') },
  ]
}

/** Maintainers get those that are theirs; everyone below, none. */
export function repoSections({ access, mirror }: { access: string, mirror?: unknown }): Section[] {
  const admin = access === 'admin'
  if (!admin && access !== 'maintain')
    return []
  return [
    ...(admin || mirror ? [{ value: 'general', title: t('General'), icon: mdiCogOutline, about: t('Description, topics, who sees it, export, rename, transfer, archive, delete') }] : []),
    ...(admin ? [{ value: 'access', title: t('Access'), icon: mdiAccountMultipleOutline, about: t('Collaborators, deploy keys, access tokens') }] : []),
    { value: 'branches', title: t('Branches and tags'), icon: mdiSourceBranch, about: t('The default branch, how pull requests merge, protected branches and tags') },
    { value: 'webhooks', title: t('Webhooks'), icon: mdiWebhook, about: t('Tell another server or a chat what happens here') },
    { value: 'mirrors', title: t('Push mirrors'), icon: mdiSync, about: t('A copy elsewhere, kept up to date') },
    { value: 'ci', title: t('CI'), icon: mdiPlayCircleOutline, about: t('Secrets and variables') },
  ]
}
