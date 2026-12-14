import type { Access } from '#shared/types/git'

/** The roles someone can have in a repo, as collaborator or through a team, with what each adds (in the page's language). */
interface Role { title: string, value: Access, subtitle: string }

export function repoRoles(): Role[] {
  return [
    { title: $t('Read'), value: 'read', subtitle: $t('See it, open issues, comment') },
    { title: $t('Write'), value: 'write', subtitle: $t('Push, manage issues and pull requests, track time') },
    { title: $t('Maintain'), value: 'maintain', subtitle: $t('Also protected branches, webhooks, mirrors and CI') },
    { title: $t('Admin'), value: 'admin', subtitle: $t('Also settings, who has access, rename, delete') },
  ]
}

export const roleTitle = (role: string) => repoRoles().find(r => r.value === role)?.title ?? role
