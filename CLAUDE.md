# Kova

Kova, a lightweight self-hosted git forge: Nuxt 4, vuetify0 (`@vuetify/v0`, headless), UnoCSS, the `git` CLI,
`@pierre/trees`, `@pierre/diffs`.
The plan, its phases and open decisions are in `docs/plan.md`: read it before starting a task, tick its boxes when one is
done.

## Commands

Node 26 (`.nvmrc`), pnpm 12 (corepack, `packageManager` in package.json).

- `pnpm dev`, `pnpm build`, `pnpm preview`
- `pnpm lint` (`pnpm lint:fix`), `pnpm typecheck` and `pnpm test` (node:test, `test/`): all pass before a task is done,
  and it was tried in the browser

## Conventions (same as ~/Work/TIM)

- @antfu/eslint-config formats everything, no Prettier: no semicolons, single quotes.
- Components in templates in kebab-case: `<app-btn>`, `<repo-tree>`.
- UI kit: app/components/app (`<app-btn>`, `<app-text-field>`, `<app-select>`, `<app-menu>`, `<app-dialog>` …), Vuetify's
  components with their props and look, rebuilt on vuetify0's headless composables (usePopover, Tabs, Dialog,
  createCalendar …) and native elements (popover, `<dialog>`, `<details>`). Need one that isn't there: ask the
  `vuetify-mcp` server (.mcp.json) about vuetify0 first, copy Vuetify's measurements (its CSS is the reference: same
  sizes, state-layer opacities times `--v-theme-overlay-multiplier`), and keep its styles in `@layer components`
  so utilities beat them. Vue's `inheritAttrs` won't reach the element under a renderless vuetify0 root: bind `$attrs`.
- Styling: those components plus UnoCSS utilities (`flex gap-2 p-4`), the theme colours (`bg-surface-container`,
  `text-on-surface`) and the type scale (`text-title-medium`, `text-medium-emphasis`) from `uno.config.ts`. A component
  class UnoCSS would also read as a utility (`list-item`, `table`, `tab`) goes in its `blocklist`.
- Theme colours live only in `theme.ts` (vuetify0's theme plugin, app/plugins/theme.ts: `useNuxtApp().$theme`);
  UnoCSS picks them up from there.
- Icons: import from `@mdi/js`, pass as `:icon="mdiSourceBranch"`.
- `@pierre/trees` and `@pierre/diffs`: their vanilla classes in `.client.vue` wrappers (`docs/plan.md` has the pattern).
  React is not installed; don't import their `/react` entry points.
  Set them up in a function ref (`:ref="bind"`), not `onMounted`: on a page's first load a `.client` component's
  `onMounted` runs before its element exists. Coming from another page it is the other way round (the page is built
  detached until its data arrives): anything that measures waits for `isConnected` (CodeEditor.client.vue).
- Git: everything through `server/utils/git.ts` (spawned with an argument array, never a shell string, user config
  ignored, literal pathspecs). `--end-of-options` before user-supplied refs, `--` before paths; refs and SHAs from URLs
  go through `resolveSpec`/`openCommit` first. `pnpm test` covers it. Spawning costs the event loop ~2 ms: what a full
  SHA gives never changes, so keep it with `memo` (treeEntry, log, a folder's view and blame do); `listRefs` keeps the
  refs until their folders or packed-refs change, so refs change only through git, never by writing the files.
- Pull requests: issues with a `pull_requests` row (`queryIssues` gives `pull`; `ONLY_ISSUES`/`ONLY_PULLS` filter).
  Merging and branch protection live in server/utils/pulls.ts; git plumbing (mergeTree, commitTree, rebaseOnto,
  updateRef with the old SHA, preReceiveHook) in git.ts, tested in test/git.test.ts. Every receive-pack goes through
  `receivePackHook` (HTTP and SSH alike).
- Forks: server/utils/forks.ts. A fork's pull request has `head_owner` set and its head as `owner:branch` (`headLabel`);
  its branch lives in the upstream's refs/pull/<n>/head, so same-repo branch SQL adds `p.head_owner IS NULL`, and
  nothing upstream writes to a fork's branch.
- Access: roles read < write < maintain < admin (`hasAccess`); who has which comes from the `repo_access` view
  (owner, organization base role and owners, collaborators, teams). Use it (`visibleRepos`, `writableRepos`) in SQL
  that lists repos, never a hand-written join on org_members.
- CI: server/utils/actions.ts (runs, jobs, statuses), workflows.ts (triggers, matrix, plans; plain node, tested),
  protobuf.ts + runnerProtocol.ts (the runners' wire format), server/api/actions/[...rpc].post.ts (their endpoint).
  A local variable named `run` hides db.ts's `run` from Nitro's auto-import in the whole file: call it `wfRun`.
  Artifacts: server/utils/artifacts.ts (v3 under /api/actions_pipeline, v4 through /twirp), its own signed URLs.
- Subgroups (shared/utils/groups.ts): an owner's name may be a path (`acme/platform`), so split `owner/repo` at the
  last `/`, never the first. Org membership checks go through `orgRole` (inherited) and SQL through `org_tree`, not
  `org_members` alone. A new page or route under `[owner]/[repo]` starts with a word in `REPO_WORDS` (test/groups
  fails otherwise); one under `server/api/owners/[owner]` with one in `OWNER_WORDS`. Owners in API URLs the client
  builds by hand: `encodeURIComponent` them.
- Issues: a new list of issues adds `seeConfidential(user)` to its SQL (confidential ones; openIssue already 404s
  them), and people lists add `NOT_BOT` (access-token bots, server/utils/bots.ts). An issue's rarely used actions go in
  its "⋯" menu (IssueMenu.vue), not as new buttons; a feature most won't use shows only once it's set or opened.
- Wiki: server/utils/wiki.ts; git URLs go through `findGitRepo` (a repo or its `.wiki`).
- Something that happens in a repo goes through server/utils/events.ts (`issueEvent`, `commentEvent`,
  `assignedEvent`, `pushEvent`, `releaseEvent`): it feeds the activity table, notifications (and their emails) and
  webhooks at once. Anything that moves a branch (push, merge, web edit, applied suggestion, resolved conflicts,
  mirror fetch) calls `refMoved`, which also closes "Fixes #12" issues.
- Runtime config on the server: `useRuntimeConfig()`, never `useRuntimeConfig(event)`, which deep-copies the whole
  config and reads every key's env var again on each request (a quarter of an API call's CPU once i18n's config joined).
- Workers: `KOVA_WORKERS` runs a process per core (server/cluster.mjs), so what a module keeps in memory is per
  worker. A cache of what a full SHA gives is fine; anything another request must see goes in the database (rate
  limits; settings re-read on `PRAGMA data_version`) or a signed token (`signToken`, sign.ts). Timers and start-up
  work run where `isLead` (server/utils/cluster.ts). A read, then a write that depends on it, goes in `transaction()`
  (BEGIN IMMEDIATE holds the other workers off); one process no longer makes it atomic.
- Talking to another server: git through `remoteEnv` (http(s) only, no redirects, credentials in the environment);
  a URL someone gives (import, webhook) passes `isPublicHost` unless an admin gives it.
- Git hooks are extensionless files Node may read as ES modules: `process.getBuiltinModule`, never `require`.
- A page on an alias route (`/pull/:n` is issues/[number].vue): navigate with `{ path: route.path, query }`, never a
  query alone, which resolves to the canonical path and loses it.
- Database: `node:sqlite`, plain SQL through `one`/`all`/`run`/`insert`/`transaction` (server/utils/db.ts), `?`
  parameters only, snake_case columns aliased to camelCase. Schema changes are a new entry in `server/db/migrations.ts`,
  never an edit of a shipped one.
- API handlers: `readValidatedBody(event, zodSchema.parse)`; `requireUser`/`requireAdmin`; repos through
  `openRepo(event, 'read' | 'write' | 'admin')`, which hides private repos as 404s and follows a renamed repo's old
  address (`findRepoOrMoved`; plain `findRepo` only to ask whether a name is taken). Watch RAM: stream big output
  (`gitStream`, `sendStreamed`), don't buffer it. Not h3's `sendStream`: under load it drops an answer on a busy
  keep-alive connection (server/utils/stream.ts).
- Notifications: `toast.success('Saved')`, `$fetch(…).catch(toast.error)` (app/utils/toast.ts, `<app-toasts>` in
  app.vue). No per-page toast; an error that belongs to a form stays an `<app-alert>` beside it.
- Borders: no CSS reset, so UnoCSS's `border` sets only a width. Use `hairline`, `hairline-b`, `hairline-r`
  (layers.css) or a kit component's `border` prop.
- Pictures from users: `<lazy-image-cropper>` crops square to 256 px WebP in the browser (no image library on the
  server); issue text uploads through `<markdown-editor>`. What people upload loses its metadata (GPS, camera) through
  `stripMetadata` (server/utils/metadata.ts), the orientation kept; nothing is compressed again.
- Drag to sort: `useDragSort` (app/composables), pointer events and the model, as the board uses it. Not HTML5 drag
  and drop (no touch, no gap, the browser's ghost).
- Lists rendered on the server that can reach hundreds of rows (a folder, history, blame): plain `<a :href>` with
  `followLink` (app/utils/repo.ts) on the list, icons in CSS or an inline SVG, plain avatars (UserAvatar), not a
  app-list-item, app-btn or NuxtLink per row. Each component costs the render: with Vuetify, git/git's top folder made
  the page 620 KB and the server's heaviest render. `scripts/bench/bench.mjs` measures pages and load.
- VueUse is installed (`useClipboard`, `refDebounced`, `useNow` …): reach for it before writing a helper.
- Dates and times in forms: `<date-field>` ('YYYY-MM-DD', typed or picked) and `<time-field>` ('HH:mm', typed), which
  follow the user's formats.
- Dates: stores/dates.ts (`useDates()`): stored in UTC, shown in the user's zone and formats. Zones through Intl
  (shared/utils/zoneOffset.ts), no dayjs timezone plugin: `local()` is the wall clock as a UTC dayjs, for formatting and
  calendar arithmetic only; back to an instant through `toUtc`.
- No link inside a link (`app-list-item :to` around an `app-btn :to`): the browser splits it and hydration fails.
- HTML the server renders into a page (markdown): `<raw-html :html>`, not `v-html`. Vue 3.5 sets a template's v-html
  again on hydration, so the text is painted twice and Lighthouse's LCP moves to after the scripts (RawHtml.ts).
- No `//` in a static template attribute (`placeholder="https://…"`): vue-tsc misreads everything after it and reports
  bogus `.value` errors on later bindings. Leave the URL out or bind it from the script.
- Dates: `timeAgo`, `fullDate`, `authorDay` (app/utils/time.ts) read git's timestamp as is, so the server and the
  browser render the same thing whatever their time zones.
- Text people read goes through i18n (wordbake: the build bakes each language's text into its own copy of the
  scripts); the English text is the key. `t('…')` everywhere, auto-imported, no `useI18n()` line: components, plain
  .ts, the server (which answers in the request's language, or a job's or another person's through
  `withLocale(locale, () => …)`; `getLocale()` says which). The key is a string literal written in the call: `t(name)`
  shows `name` untranslated in the browser (map to literal calls instead). A sentence with a link or a component
  inside: `<i18n-t keypath="…">` with named slots, never a bound `:keypath`. Plurals: `t('{count} file | {count}
files', count)`; Slovenian has four forms. Values `{'@'}` for the characters vue-i18n reserves. No `v-for="t in …"`
  or other local `t`: it hides `t`. Arrays of labels built at module level are functions (SSR shares the module
  between requests). Keys live in i18n/locales/<code>.json; dev adds a new one as you save, `pnpm i18n:extract`
  (`wordbake extract`) tidies them; translate the `TODO_TRANSLATION` values there. test/i18n.test.ts fails on text
  outside `t()`, catalogs out of date and dropped placeholders. A language switch reloads the page (its scripts are in
  their language). What only machines or git read (status lines, commit messages the server writes, webhooks) stays
  English, its line marked `// i18n: why`; whole files of it are in scripts/i18n-raw.ts `MACHINE`. h3 drops non-ASCII
  from `statusMessage`: a translated error goes in `message`. Server utils that tests run with plain node (git.ts,
  forges.ts) use the global `t`; their tests import test/t.ts, which gives them the English.
- Comments say why, not what. Mark a deliberate shortcut with a `ponytail:` comment naming its limit and the way up.

## Test data

Bare clones of local repos in `data/repos/<owner>/<name>.git` (gitignored), e.g.
`git clone --bare ~/Work/TIM data/repos/tilko/tim.git`.
