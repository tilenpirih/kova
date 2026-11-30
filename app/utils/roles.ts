import type { Access } from '#shared/types/git'

/** The roles someone can have in a repo, as collaborator or through a team, with what each adds. */
export const ROLES: { title: string, value: Access, subtitle: string }[] = [
  { title: 'Read', value: 'read', subtitle: 'See it, open issues, comment' },
  { title: 'Write', value: 'write', subtitle: 'Push, manage issues and pull requests, track time' },
  { title: 'Maintain', value: 'maintain', subtitle: 'Also protected branches, webhooks, mirrors and CI' },
  { title: 'Admin', value: 'admin', subtitle: 'Also settings, who has access, rename, delete' },
]

export const roleTitle = (role: string) => ROLES.find(r => r.value === role)?.title ?? role
