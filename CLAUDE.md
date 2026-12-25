# Kova

Kova, a lightweight self-hosted git forge: Nuxt 4, Vuetify 4, UnoCSS, the `git` CLI, `@pierre/trees`, `@pierre/diffs`.
The plan, its phases and open decisions are in `docs/plan.md`: read it before starting a task, tick its boxes when one is
done.

## Commands

Node 26 (`.nvmrc`), pnpm 12 (corepack, `packageManager` in package.json).

- `pnpm dev`, `pnpm build`, `pnpm preview`
- `pnpm lint` (`pnpm lint:fix`), `pnpm typecheck` and `pnpm test` (node:test, `test/`): all pass before a task is done,
  and it was tried in the browser
- `pnpm test:e2e` (`e2e/`, after `pnpm build`): the built server on empty data, with the real git, ssh and a stand-in
  CI runner. `access.test.ts` asks every endpoint, read from the files, as a stranger and as a reader: a new endpoint is
  in it by itself. A change to access, approvals, CI or git transport gets its test here. `KOVA_WORKERS=4` in front
  tries it on four workers.

## Conventions (same as ~/Work/TIM)

- @antfu/eslint-config formats everything, no Prettier: no semicolons, single quotes.
- Components in templates in kebab-case: `<v-btn>`, `<repo-tree>`.
- Styling: Vuetify components plus UnoCSS utilities. Vuetify's own utility classes are off (`settings.scss`), so use
  UnoCSS (`flex gap-2 p-4`), the theme colours (`bg-surface-container`, `text-on-surface`) and the type scale
  (`text-title-medium`, `text-medium-emphasis`) from `uno.config.ts`.
  Utilities in the template, not a `<style>` block, also for what `v-html` or a Vuetify component puts inside:
  `[&_p]:inline` on the parent. A block is for what they can't say (custom properties per theme, a class on thousands
  of rows).
- A line break between two elements in a template is dropped with its space: `{{ ' ' }}` where words need one.
- Icon-only buttons have a `:title` (and an `aria-label`), not a `v-tooltip` each: a tooltip mounts a component per button.
- Vuetify's layout items (app bar, the announcement) inside a component of their own need `:order`.
- Theme colours live only in `vuetify.config.ts`; UnoCSS picks them up from there.
- Icons: import from `@mdi/js`, pass as `:icon="mdiSourceBranch"`.
- `@pierre/trees` and `@pierre/diffs`: their vanilla classes in `.client.vue` wrappers (`docs/plan.md` has the pattern).
  React is not installed; don't import their `/react` entry points.
  Set them up in a function ref (`:ref="bind"`), not `onMounted`: on a page's first load a `.client` component's
  `onMounted` runs before its element exists. Coming from another page it is the other way round (the page is built
  detached until its data arrives): anything that measures waits for `isConnected` (CodeEditor.client.vue).
  In a page use them as `<lazy-commit-diff>`, `<lazy-repo-tree>` … with `useViewer` (its preloading): they are 200 KB of
  scripts that most pages, and the links to them, don't need.
- A dynamic `import()` in something every page has (a plugin, the layout) is still fetched ahead by every page: Nuxt
  lists it as a prefetch. Large and rarely needed: take it out in nuxt.config's `build:manifest`, as Mermaid is.
- Git: everything through `server/utils/git.ts` (spawned with an argument array, never a shell string, user config
  ignored, literal pathspecs). `--end-of-options` before user-supplied refs, `--` before paths; refs and SHAs from URLs
  go through `resolveSpec`/`openCommit` first. `pnpm test` covers it. Spawning costs the event loop ~2 ms: what a full
  SHA gives never changes, so keep it with `memo` (treeEntry, log, a folder's view and blame do); `listRefs` keeps the
  refs until their folders or packed-refs change, so refs change only through git, never by writing the files.
- Pull requests: issues with a `pull_requests` row (`queryIssues` gives `pull`; `ONLY_ISSUES`/`ONLY_PULLS` filter).
  Merging, branch protection and protected tags live in server/utils/pulls.ts (`autoMerge.ts` for "merge when ready",
  `codeOwners.ts` and `reviewers.ts` for who is asked); git plumbing (mergeTree, commitTree, rebaseOnto,
  updateRef with the old SHA, preReceiveHook) in git.ts, tested in test/git.test.ts. Every receive-pack goes through
  `receivePackHook` (HTTP and SSH alike).
- A file read to be written back keeps its bytes: `gitRaw` and a Buffer (`editLines`, suggestions.ts), or refuse what
  isn't `isUtf8`: `git()` decodes, and an older encoding's letters come back as "�".
- Forks: server/utils/forks.ts. A fork's pull request has `head_owner` set and its head as `owner:branch` (`headLabel`);
  its branch lives in the upstream's refs/pull/<n>/head, so same-repo branch SQL adds `p.head_owner IS NULL`, and
  nothing upstream writes to a fork's branch. Its CI is `untrusted` (no secrets, a token that only reads) and `held`
  until someone who can write allows it: anything a job is given asks for that first.
- Access: roles read < write < maintain < admin (`hasAccess`); who has which comes from the `repo_access` view
  (owner, organization base role and owners, collaborators, teams). Use it (`visibleRepos`, `writableRepos`) in SQL
  that lists repos, never a hand-written join on org_members.
- CI: server/utils/actions.ts (runs, jobs, statuses), workflows.ts (triggers, matrix, plans; plain node, tested),
  protobuf.ts + runnerProtocol.ts (the runners' wire format), server/api/actions/[...rpc].post.ts (their endpoint).
  A local variable named `run` hides db.ts's `run` from Nitro's auto-import in the whole file: call it `wfRun`.
  Secrets and variables: ciSecrets.ts (a repo's, and its organizations' from the nearest up).
  Artifacts: server/utils/artifacts.ts (v3 under /api/actions_pipeline, v4 through /twirp), its own signed URLs.
- Subgroups (shared/utils/groups.ts): an owner's name may be a path (`acme/platform`), so split `owner/repo` at the
  last `/`, never the first. Org membership checks go through `orgRole` (inherited) and SQL through `org_tree`, not
  `org_members` alone. A new page or route under `[owner]/[repo]` starts with a word in `REPO_WORDS` (test/groups
  fails otherwise); one under `server/api/owners/[owner]` with one in `OWNER_WORDS`. Owners in API URLs the client
  builds by hand: `encodeURIComponent` them.
- Issues: lists go through `listIssues` (server/utils/issues.ts: filters, counts, pages) and `<issue-list>`; a change to
  one through `changeIssue` (issueChange.ts), which records it and tells people; the caller checks who may.
- Issues: a new list of issues adds `seeConfidential(user)` to its SQL (confidential ones; openIssue already 404s
  them), and people lists add `NOT_BOT` (access-token bots, server/utils/bots.ts). An issue's rarely used actions go in
  its "⋯" menu (IssueMenu.vue), not as new buttons; a feature most won't use shows only once it's set or opened.
- Wiki: server/utils/wiki.ts; git URLs go through `findGitRepo` (a repo or its `.wiki`).
- Something that happens in a repo goes through server/utils/events.ts (`issueEvent`, `commentEvent`,
  `assignedEvent`, `pushEvent`, `releaseEvent`): it feeds the activity table, notifications (and their emails) and
  webhooks at once. Anything that moves a branch (push, merge, web edit, applied suggestion, resolved conflicts,
  mirror fetch) calls `refMoved`, which also closes "Fixes #12" issues.
- Patterns people write (workflow filters, CODEOWNERS): pieces for `matcher` (server/utils/glob.ts), never a `RegExp`
  built from their text, which a few stars and a long name keep busy for minutes.
- What changes how someone signs in (an address, a passkey, an account elsewhere): `requireConfirmed(event)` on the server,
  `withPassword(() => $fetch(…))` in the page, which asks for the password when it was last given over an hour ago.
- Webhooks: what they send in webhooks.ts, their settings (a repo's or an organization's) in hookSettings.ts.
- Approvals: a rule that drops them asks `stillApproved` (pulls.ts) at the moment they count, so no path a change comes
  by has to remember to.
- Runtime config on the server: `useRuntimeConfig()`, never `useRuntimeConfig(event)`, which deep-copies the whole
  config and reads every key's env var again on each request (a quarter of an API call's CPU once i18n's config joined).
- Workers: `KOVA_WORKERS` runs a process per core (server/cluster.mjs), so what a module keeps in memory is per
  worker. A cache of what a full SHA gives is fine; anything another request must see goes in the database (rate
  limits; settings re-read on `PRAGMA data_version`) or a signed token (`signToken`, sign.ts). Timers and start-up
  work run where `isLead` (server/utils/cluster.ts). A read, then a write that depends on it, goes in `transaction()`
  (BEGIN IMMEDIATE holds the other workers off); one process no longer makes it atomic.
- Talking to another server: `outbound` (server/utils/outbound.ts), never a bare `fetch`: an address someone gives
  (webhook, import, mirror, push service) is checked as each connection is made, unless an admin gave it (`internal`);
  `isPublicHost` refuses it when it's typed in. git goes through `remoteEnv` (http(s) only, no redirects, credentials in
  the environment, pinned to the addresses checked).
- Git hooks are extensionless files Node may read as ES modules: `process.getBuiltinModule`, never `require`.
- A page on an alias route (`/pull/:n` is issues/[number].vue): navigate with `{ path: route.path, query }`, never a
  query alone, which resolves to the canonical path and loses it.
  Two pages with the same parameters (/branches and /tags) can't be aliases: the router takes going from one to the
  other for staying, and the link does nothing. A page each, around one component (RepoRefs.vue).
- Refs in API URLs: `?ref=` and `?path=` through `openQuerySpec`; the two sides of a comparison through `openSide`.
- What a push prints back (`remote: …`) comes from `postReceiveHook` (`pullLinks`).
- Database: `node:sqlite`, plain SQL through `one`/`all`/`run`/`insert`/`transaction` (server/utils/db.ts), `?`
  parameters only, snake_case columns aliased to camelCase. Schema changes are a new entry in `server/db/migrations.ts`,
  never an edit of a shipped one.
- Searches in SQL: `holds`/`holdsWords` (server/utils/search.ts), never a bare `LIKE`: it ignores the case of a to z only
  ("čas" ≠ "Čas") and reads `%` as a pattern. `named(TABLE, query.sort, …)` for a table looked up by a name from a URL.
- API handlers: `readValidatedBody(event, zodSchema.parse)` (a refused field is worded by server/plugins/errors.ts); `requireUser`/`requireAdmin`; repos through
  `openRepo(event, 'read' | 'write' | 'admin')`, which hides private repos as 404s and follows a renamed repo's old
  address (`findRepoOrMoved`; plain `findRepo` only to ask whether a name is taken). Watch RAM: stream big output
  (`gitStream`, `sendStreamed`), don't buffer it. Not h3's `sendStream`: under load it drops an answer on a busy
  keep-alive connection (server/utils/stream.ts).
  A body is limited before a handler runs (`limitBody`, body.ts: middleware/context.ts), but for the paths in its
  `STREAMED`: those write it to disk as it comes, or call `limitBody` themselves.
- Pages: `useLiveFetch` for what is refreshed (a failed refresh keeps what's shown), `useRefreshWhile` for what finishes
  by itself (CI), `useQuerySearch` for a search field that lives in the URL. What someone types and hasn't sent:
  `useTextDraft` (kept in the tab) or `useUnsaved` (asks before leaving). What's typed before a page has
  hydrated comes back by itself (plugins/early.client.ts). Deleting something asks first with
  `await confirmed({ title, text, action })`.
- A page someone may share says what it is with `usePreview` (Open Graph), beside its `useHead` title.
- Settings pages are parts (`<section-pages>`, ?tab=) listed in app/utils/sections.ts, whose `about` ⌘K searches.
- Shortcuts: `useShortcuts`; a list's rows have `data-row` and its search field `data-search`, for j/k and /.
- Notifications: `toast.success('Saved')`, `$fetch(…).catch(toast.error)` (app/utils/toast.ts, Vuetify's snackbar queue
  in app.vue). No per-page `v-snackbar`; an error that belongs to a form stays a `v-alert` beside it.
- Borders: no CSS reset, so UnoCSS's `border` sets only a width. Use `hairline`, `hairline-b`, `hairline-r`
  (layers.css) or a Vuetify component's `border` prop.
- Pictures from users: `<lazy-image-cropper>` crops square to 256 px WebP in the browser (no image library on the
  server); issue text uploads through `<markdown-editor>`. What people upload loses its metadata (GPS, camera) through
  `stripMetadata` (server/utils/metadata.ts), the orientation kept; nothing is compressed again.
- Drag to sort: `useDragSort` (app/composables), pointer events and the model, as the board uses it. Not HTML5 drag
  and drop (no touch, no gap, the browser's ghost).
- Lists rendered on the server that can reach hundreds of rows (a folder, history, blame): plain `<a :href>` with
  `followLink` (app/utils/repo.ts) on the list, icons in CSS or an inline SVG, plain avatars (UserAvatar), not a
  v-list-item, v-btn or NuxtLink per row. Each Vuetify component costs the render: git/git's top folder made the page
  620 KB and the server's heaviest render. `scripts/bench/bench.mjs` measures pages and load.
- Lists have no end somewhere: draw the first ones and a "Show more" (branches.vue), and pick from many with
  `<pick-list>` (a select, searchable past 15) or `<repo-picker>` (asks the server as you type: `/api/repos` gives 200).
- A list row that is a link with buttons in it: `.row-link` (layers.css) stretches the link under them.
- VueUse is installed (`useClipboard`, `refDebounced`, `useNow` …): reach for it before writing a helper.
- Vuetify: ask the `vuetify-mcp` server (.mcp.json) about components and props before hand-building UI. Vuetify 4.4 has
  VDateInput, VTimeInput, VEmptyState, VHotkey, VCommandPalette, VPasswordInput, VPie, VHeatmap, VSplitBtn in core
  (labs, if ever needed: vuetify.config.ts `labComponents`). Dates and times in forms: `<date-field>` ('YYYY-MM-DD') and `<time-field>`
  ('HH:mm'), which follow the user's formats.
- Dates: stores/dates.ts (`useDates()`): stored in UTC, shown in the user's zone and formats. Zones through Intl
  (shared/utils/zoneOffset.ts), no dayjs timezone plugin: `local()` is the wall clock as a UTC dayjs, for formatting and
  calendar arithmetic only; back to an instant through `toUtc`.
- No link inside a link (`v-list-item :to` around a `v-btn :to`): the browser splits it and hydration fails.
- No `//` in a static template attribute (`placeholder="https://…"`): vue-tsc misreads everything after it and reports
  bogus `.value` errors on later bindings. Leave the URL out or bind it from the script.
- Dates: `timeAgo`, `fullDate`, `authorDay` (app/utils/time.ts) read git's timestamp as is, so the server and the
  browser render the same thing whatever their time zones.
- Text people read goes through i18n (wordbake: the build bakes each language's text into its own copy of the
  scripts); the English text is the key. `t('…')` everywhere, auto-imported, no `useI18n()` line: components, plain
  .ts, the server (which answers in the request's language, or a job's or another person's through
  `withLocale(locale, () => …)`; `getLocale()` says which, on the server only: in a page `useI18n().locale`, or it
  breaks in the browser alone, which test/clientImports.test.ts catches and vue-tsc doesn't). The key is a string literal written in the call: `t(name)`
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

## Films and screenshots

`scripts/demo-video`: `env.sh build`, then `node journey.mjs [step …]` records the trailer's clips on its own server
(:3003, its own data), `journey.mjs shots` retakes docs/media (the website's `public/shots` are copies), and
`CUT=home env.sh trailer` composes the film (its room is modelled and lit in Blender, `room/room.py`, and filmed in the
browser, `room/film.mjs`: its shots are kept in `.work/out/room`). After a change to the UI that shows in them, retake the shots.

## Test data

Bare clones of local repos in `data/repos/<owner>/<name>.git` (gitignored), e.g.
`git clone --bare ~/Work/TIM data/repos/tilko/tim.git`.
