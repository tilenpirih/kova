/** The signed-in user, as pages see it. */
export interface SessionUser {
  id: number
  name: string
  fullName: string
  email: string
  isAdmin: boolean
  /** Here by an access token that only reads: everything they see, nothing they change. */
  readOnly?: boolean
  /** Their own theme (shared/themes.ts); null: the site's. */
  theme: string | null
  /** Display preferences; null: the browser's time zone, the default formats. */
  timezone: string | null
  dateFormat: string | null
  timeFormat: string | null
  /** Their language (i18n/i18n.locales.json); null: the browser's. */
  locale: string | null
  /** Notifications by email too (when the server has SMTP). */
  emailNotifications: boolean
  /** The site asks them for two-factor sign-in, and they haven't set it up: nothing but their settings opens until then. */
  setUpTwoFactor?: true
}

/** The site's own settings (admin → Branding). */
export interface Site {
  name: string
  /** A theme from shared/themes.ts, or 'custom' (the colour and style below); '' for an older site (siteTheme). */
  theme?: string
  /** The custom theme's seed colour, '#rrggbb'. */
  color: string
  /** Material's scheme style (app/utils/theme.ts STYLES). */
  style: string
  /** Theme colours set by hand ('#rrggbb' by name), over the scheme's. */
  colors: { light: Partial<Record<string, string>>, dark: Partial<Record<string, string>> }
  /** The uploaded logo's file extension; '' for the built-in icon. */
  logo: string
  registration: 'open' | 'closed'
  /** Who has to sign in with a code too. */
  twoFactor: 'optional' | 'admins' | 'everyone'
  /** A line at the top of every page, until each person puts it away; `html` is its Markdown, `id` this one's. */
  announcement: { text: string, html: string, kind: 'info' | 'warning', id: string } | null
  /** Changes on every save: the logo URL carries it, so browsers fetch a new one. */
  version: string
  /** Not a setting: whether this server sends email (NUXT_SMTP_URL), as pages see it. */
  mail?: boolean
  /** Not a setting: the other accounts people can sign in with (NUXT_OAUTH_*). */
  oauth?: { id: string, name: string }[]
}

/** Something that happened in a repo, for the activity feed. */
export interface ActivityItem {
  id: number
  /** push, issue_opened, issue_closed, issue_reopened, pull_opened, pull_merged, pull_closed, pull_reopened, comment, review, release. */
  kind: string
  actor: string | null
  owner: string
  repo: string
  issue: { number: number, title: string, pull: boolean } | null
  /** A push: ref, count, commits (sha, message), deleted. A review: review ('approved', 'changes_requested'). A release: tag, title. */
  data: Record<string, any>
  /** The start of a comment's or review's text. */
  excerpt: string | null
  createdAt: string
}

/** An issue or pull request someone follows, with what happened in it last. */
export interface NotificationItem {
  id: number
  /** Why it reached them: mention, assigned, review_requested, ci (their run failed), author, participating, watching. */
  reason: string
  unread: boolean
  updatedAt: string
  owner: string
  repo: string
  /** What it's about: an issue or pull request, or a commit (comments on its lines). */
  issue: { number: number, title: string, pull: boolean, state: 'open' | 'closed' | 'merged' } | null
  commit: { sha: string, subject: string } | null
  /** comment: its id, for a comment or review; run: a CI run's number, for one that failed. */
  last: { kind: string, actor: string | null, comment: number | null, run: number | null } | null
}

/** An audit log entry (server/utils/audit.ts). */
export interface AuditEntry {
  id: number
  /** auth.login, repo.deleted …: its kind before the dot. */
  action: string
  actorId: number | null
  actorName: string | null
  targetType: 'user' | 'repo' | 'org' | 'site' | 'runner' | null
  targetId: number | null
  targetName: string | null
  /** Its page is there, to link to. */
  targetThere: boolean
  details: Record<string, unknown>
  ip: string | null
  createdAt: string
}

/** What an access token may do: everything its owner can; that but for their account and the site; read. */
export type TokenScope = 'all' | 'write' | 'read'
