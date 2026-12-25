# Plan: Kova, a lightweight self-hosted git forge

GitLab needs gigabytes of RAM and a fleet of services; Gitea/Forgejo are light but look and feel dated. This is a forge
that is **as light as Gitea, with a UI people enjoy using**: Vuetify 4 (Material 3), a virtualized file tree
([trees.software](https://trees.software)) and a proper diff viewer ([diffs.com](https://diffs.com/docs#codeview)).

Built module by module with AI assistance. Each phase below ships something usable on its own; tick the boxes as we go.

## Goals

- **Light**: one Node process (or one per core, `KOVA_WORKERS`) + the `git` binary + one SQLite file. No Redis, no
  Postgres, no search cluster. Target idle RSS under 150 MB (Phase 0 baseline: 114 MB for the production server).
- **Fast and modern UI**: virtualized trees and diffs, syntax highlighting, keyboard first (⌘K), light/dark.
- **Plain git on disk**: repos are ordinary bare repositories. Stop the app and they're still clonable; copy an existing
  bare repo in and it shows up.
- **One container** to deploy, one volume (`/data`) to back up.

Not goals (for now): GitLab-scale features (multi-node, SAML, runner fleets), federation, package registries.

## Stack

| Part | Choice | Why |
|---|---|---|
| App | Nuxt 4 (SSR) + Nitro | UI, JSON API and git's HTTP protocol in one process |
| UI | Vuetify 4 + UnoCSS, @nuxt/fonts (Inter, JetBrains Mono) | Same setup as TIM |
| File tree | `@pierre/trees` (Apache-2.0) | Path-first, virtualized, search, git status decorations, drag/drop, context menu |
| Code and diffs | `@pierre/diffs` (Apache-2.0) | Shiki highlighting, split/stacked diffs, line annotations (review comments), merge conflicts, virtualization, web workers |
| Git | the `git` CLI, spawned | Complete, fast, maintained; what Gitea and GitLab (Gitaly) do too. isomorphic-git is slow and partial, nodegit is dead |
| DB | SQLite through Node's built-in `node:sqlite`, plain SQL | One file next to the repos; no ORM, native module or query engine in memory. Prisma 7 has no adapter for `node:sqlite` (only for better-sqlite3/libsql, native builds), so the schema is `server/db/migrations.ts` |
| SSH | `ssh2` embedded server (Phase 3) | Same process, keys straight from the DB |
| Tooling | pnpm 12, Node 26, ESLint (@antfu), TypeScript 6, vue-tsc | Same as TIM |

## Architecture

```
browser ──HTTP──▶ Nitro (Nuxt server)
                   ├─ pages (SSR)                       app/pages/**
                   ├─ JSON API                          server/api/**
                   ├─ git smart HTTP  /:owner/:repo.git server/middleware/git.ts ─spawn─▶ git upload-pack / receive-pack
                   └─ git reads (tree, blob, log, diff) server/utils/git.ts ─spawn──▶ git ls-tree / cat-file / log / diff
git client ─SSH──▶ ssh2 server :2222 (Phase 3) ──────────────────────────spawn──▶ git upload-pack / receive-pack

/data
├─ repos/<owner>/<repo>.git    bare repositories (the source of truth for code)
├─ app.db                      SQLite: users, permissions, PRs, issues, comments (what git doesn't know)
└─ uploads/, lfs/, ssh_host_key
```

Rules for the git layer:

- **Spawn with an argument array, never a shell string.** Put `--end-of-options` (or `--`) before every ref or path that
  came from a user, or a branch named `--upload-pack=…` becomes an option. Timeouts and an output cap on every call.
- **Blobs through one `git cat-file --batch`** per request instead of a process per file.
- **Merges without a worktree**: `git merge-tree --write-tree` (git ≥ 2.38) gives the merged tree or the conflicts, then
  `git commit-tree` and `git update-ref <ref> <new> <old>` (fails if the branch moved meanwhile).
- **After a push**: a `post-receive` hook appends the `old new ref` lines to a file whose path the app passes in the
  hook's environment; when `receive-pack` exits the app reads it and updates PRs, sends webhooks, starts CI.
  Branch protection is a `pre-receive` hook that asks the app over localhost.

## Using trees and diffs from Vue

Both packages have a vanilla JS API plus React wrappers; React is an optional peer dependency and we don't install it.
Each one gets a small client-only Vue component around the vanilla class:

```vue
<!-- app/components/RepoTree.client.vue -->
<script setup lang="ts">
import { FileTree } from '@pierre/trees'

const props = defineProps<{ paths: string[] }>()
let tree: FileTree | undefined
// In a function ref, not onMounted: a .client component's onMounted can run before its element exists.
function bind(el: unknown) {
  if (!(el instanceof HTMLElement) || tree)
    return
  tree = new FileTree({ paths: props.paths, flattenEmptyDirectories: true, search: true })
  tree.render({ containerWrapper: el })
}
watch(() => props.paths, paths => tree?.resetPaths(paths))
onBeforeUnmount(() => tree?.cleanUp())
</script>

<template>
  <div :ref="bind" class="h-full" />
</template>
```

What we use from each:

- **trees**: `FileTree` (paths from `git ls-tree -r --name-only`), `setGitStatus()` for changed files in a PR,
  `scrollToPath()`, search, context menu (rename/delete in the web editor), `themeToTreeStyles()` and the
  `--trees-*-override` CSS variables fed from Vuetify's `--v-theme-*`.
- **diffs**: `File` for a blob view, `FileDiff` for one file, `CodeView` (`setItems`) for a whole commit or PR
  (virtualized), `parsePatchFiles()` on `git diff` output, line annotations for review comments, `UnresolvedFile` for
  merge conflicts, `@pierre/diffs/edit` for the web editor, `@pierre/diffs/worker` to highlight off the main thread.
  `setThemeType('light' | 'dark')` follows Vuetify's theme.
- Later, server rendering for first paint: `@pierre/trees/ssr` (`preloadFileTree`) and `@pierre/diffs/ssr`.

## URLs

GitHub's layout, which everyone already knows:

| URL | Page |
|---|---|
| `/` | Dashboard: your repos, activity |
| `/:owner` | User or organization |
| `/:owner/:repo` | Repo home: README, files, clone URL |
| `/:owner/:repo/tree/:ref/:path*`, `/blob/…`, `/raw/…`, `/blame/…` | Browse, view, raw file, blame |
| `/:owner/:repo/commits/:ref`, `/commit/:sha`, `/compare/:base...:head` | History and diffs |
| `/:owner/:repo/branches`, `/tags`, `/releases` | Refs |
| `/:owner/:repo/pulls`, `/pull/:n`, `/issues`, `/issues/:n` | Collaboration |
| `/:owner/:repo/settings` | Repo settings |
| `/:owner/:repo.git/…` | git clone/push over HTTP |

A ref can contain slashes (`tree/feature/login/src/app.ts`): match the longest prefix that is an existing branch or tag,
as GitHub does; full SHAs work too. Usernames can't take a route's name (`api`, `login`, `settings`, `admin`, `_nuxt` …).

## Phases

### Phase 0: Foundation ✅

- [x] Nuxt 4, Vuetify 4 (vuetify-nuxt-module), UnoCSS, @nuxt/fonts, ESLint, TypeScript; config copied from TIM
- [x] Light/dark theme, rendered on the server from a cookie (no flash)
- [x] Baseline: lint, typecheck and build pass; production server idle at 114 MB RSS
- [x] Dockerfile + compose.yaml: two-stage `node:26-alpine` build plus `apk add git`, volume `/data`, runs as `node`,
      `NODE_OPTIONS=--max-old-space-size=96` (192 since the comparison: 96 ran out under load), health check on
      `/api/health`. 220 MB image; 37 MB RSS idle, 65 MB after a clone and a push
- [x] Published image (docs/deploy.md): CI (.github/workflows/ci.yml) runs lint, types and tests, then builds
      `ghcr.io/tilenpirih/kova` for amd64 and arm64 (`:edge` from main; `:1.2.3`, `:1.2`, `:latest` from a `v*` tag).
      The build stage runs once on the builder's platform; tini as PID 1 (reaps git's orphans, `docker stop` in
      ~0.2 s), sqlite for live backups, npm dropped. The version (package.json or the tag) in `/api/health` and Site
      administration. GHCR over Docker Hub: no second account or secret, no pull limits for a public image

### Phase 1: Read-only repository browser

No database and no login yet: point `NUXT_DATA_DIR` at a folder of bare repos and browse them. Useful on its own as a
viewer for repos you already have, and it builds every screen the later phases need.

- [x] `server/utils/git.ts`: the safe spawn wrapper (above), with `test/git.test.ts` for refs with slashes, option-like
      input, literal paths and repo names. The `cat-file --batch` reader isn't needed yet (a page reads one or two blobs)
- [x] Repo list (`DATA_DIR/repos/*/*.git`)
- [x] Repo home: README rendered (markdown → sanitized HTML, relative links and images into the repo), branch/tag
      switcher, last commit, directory listing (the phone's way around; the tree is hidden there)
- [x] File tree (trees): whole repo per commit, cached forever by SHA; 4k files load in ~25 ms
- [x] Repo home's sidebar, as GitHub's: languages by bytes (linguist-languages' names, colours and extensions;
      vendored, built and docs folders left out; server/utils/languages.ts, tested), the latest release, and the
      number of commits by the last one. In the browser (`about.get.ts`), kept per commit. `.gitattributes`'
      `linguist-vendored`, `-generated`, `-documentation`, `-detectable` and `-language` count as on GitHub (one
      `git check-attr --source`, only in a repo that has a .gitattributes; git 2.40+, older ones skip them)
- [x] Each file and folder in a listing with its last commit's subject and date, as GitHub's: one `git log
      --name-only` walk of the folder's history, stopped once every entry has one (30,000 commits back at most;
      what's left then, a second walk for those names alone, to the first commit); an answer whose version of the
      entry isn't the one shown (a change a merge didn't keep, or one a merge changed again) is `git log -1`'s instead,
      so merges count as on GitHub. Kept per commit; loaded after the page (`last-commits.get.ts`)
- [x] File view (diffs `CodeView`): highlighting, line links `#L10-L20`, history, raw/download, images, binary and
      1 MB cutoffs
- [x] Commit log with paging, grouped by day; commit page with a changed-files tree (git status) beside all diffs,
      split/unified remembered, patch loaded in the browser
- [x] Code blocks in READMEs, issues, releases and the editor's preview highlighted (`v-highlight`): in the browser,
      with the Shiki @pierre/diffs already has, loaded only on pages with code blocks; both themes in CSS variables
- [x] Blame (`git blame --porcelain`, parsed in git.ts and tested), highlighted in the browser (`highlightLines`)
- [x] Branches and tags pages (last commit, ahead/behind the default branch in one `for-each-ref`); download as
      zip/tar.gz (`git archive`, streamed)
- [x] ⌘K (Vuetify's VCommandPalette, labs): go to a file, branch, repo or page, search the code; every typed word
      must match. It runs items' onClick on Enter but follows `to` only on a click, so items navigate in onClick
- [x] Code search (`/owner/repo/search`): `git grep -F -i` at a ref, five lines a file, 100 files, 1 MB of output
- [x] Code and diffs on the page's own surface (`--diffs-*-bg` from Vuetify's in every wrapper), not Pierre's near-black
- [ ] Polish, decided against for now: tree and code render only in the browser. `@pierre/diffs/ssr` would run Shiki
      and its grammars in the server process (the RAM goal), and `@pierre/trees/ssr` needs the whole file list in each
      page's HTML, which the code page fetches in the browser on purpose. Worth it only if first paint matters more

Memory, measured with the three test repos: 106 MB idle. Under load V8 grows its heap to ~300 MB because it may, not
because it keeps anything: with `--max-old-space-size=96` the same 80 requests end at 175 MB and work the same.

Gotchas found on the way (also in CLAUDE.md):

- `/:owner/:repo` itself matched only the parent page, not the code page's optional catch-all: the code page has an
  alias for it.
- A `.client.vue` component's `onMounted` runs before its element exists when it hydrates on a page's first load:
  the wrappers set up in a function ref instead.
- A link inside a link (a `v-list-item :to` with a `v-btn :to` in it) is invalid HTML; the browser splits it and
  hydration fails.
- `core.hooksPath` relative to the data folder runs no hook at all (git takes it from the repo's folder): it's
  absolute now. And a hook file under a `"type": "module"` package.json is an ES module: no `require` in hooks.
- Dates render from git's own timestamp (the author's clock), not converted: the server's and the browser's time
  zones can differ.

### Phase 2: Users and hosting ✅ (mostly)

- [x] SQLite (`node:sqlite`): users and organizations (one namespace), sessions, org members, repos, collaborators,
      tokens, settings
- [x] Sign up/in with email and password (scrypt, from TIM), session cookie (hashed token), TOTP two-factor with a QR
      code (from TIM, RFC-tested); rate limits on sign-in, sign-up, Basic auth; cross-site POSTs refused
- [x] First user becomes admin; open or closed registration; admins add users and make admins
- [x] Branding (admin): site name, logo (also the favicon, cropped square), Material 3 theme from one colour and a
      style, and every theme colour by hand on top (light and dark), previewed live and rendered on the server
- [x] Themes (shared/themes.ts, after Ventic's): Kova (the default blue), Catppuccin, Nord, Tokyo Night, Rosé Pine,
      Gruvbox, Solarized, Dracula, Forest, Graphite, Midnight (OLED), each a light and a dark side from an accent and
      the theme's own surface, Material 3 for the rest. The admin picks the site's (or their own colour); anyone may
      pick theirs in Settings → Profile (users.theme), rendered on the server
- [x] Invites by email (Site administration → Users): a one-use link for 7 days to make an account with that address,
      sign-up open or not, as an admin if asked; with a password or GitHub/Google. Links to set a new password (an
      admin's, a day) and "Forgot password?" by email when there's SMTP. Only the token's hash is kept, the link shown
      once to the admin. Accounts turned off (someone left): no sign-in of any kind (password, session, token, SSH,
      OAuth), their work and tracked time kept; on again with a click
- [x] Organizations: create, owners and members, profile pages for users and organizations
- [x] Create (optionally with a README commit), edit, delete repos; public/private; admins adopt repos found on disk
- [x] Clone/fetch/push over smart HTTP (protocol v2 for fetches, partial clones), password or personal access token
- [x] Access: site admin, owner, org owner (admin), org member (write), collaborator role, public read
- [x] Personal access tokens (stored hashed), password change (signs out other sessions)
- [x] Display preferences per user: time zone (else the browser's), date and time format (dayjs + Pinia, as DAS-PDR);
      everything stored in UTC
- [x] Sessions: device, address, sign-in and last-seen; sign out one or all others
- [x] Explore: repositories, organizations, people; home lists your organizations
- [x] `pnpm seed`: demo users, organizations, repos with history, issues, a month of tracked time (`pnpm dev:demo`)
- [x] Collaborators: added, given a role and removed in the repo's settings
- [x] Rename and transfer repos (the folder moves; old URLs redirect, Phase 11), topics, stars, archiving. Archived is
      read-only for everyone: `accessTo` says read and `openRepo` refuses every non-GET call except admin ones (settings)
      and `archived: true` ones (stars), since readers can open issues and comment
- [x] Import from a URL (New repository → Import, or "+" → Import repository): `git clone --bare` of the branches
      and tags (`cloneBare`): http(s) only, no redirects, a username and token for private ones passed in the
      environment and not kept, no remote left behind. Only admins reach this machine or its network
      (`isPublicHost`). In the request: 10 minutes at most
- [x] Migrate from GitHub (and Enterprise), GitLab, Gitea or Forgejo (`/new/migrate`, "+" → Migrate repositories;
      server/utils/forges.ts for their APIs, imports.ts for the job, migration 39): a token lists the repos it sees, the
      chosen ones come over in the background one at a time, the token only in memory (a restart fails what it cut
      off). With them: issues and pull requests at their numbers (GitLab's merge requests after its last issue), heads
      in refs/pull/<n>/head (a fork's branch named owner:branch), comments, reviews and line comments, labels,
      milestones, releases with their files (GitLab's as links), wiki (on main), topics, visibility. The token's owner
      is the importer, others match through their sign-in identity, anyone else's name goes on top of what they wrote.
      Nothing goes through events.ts; @names link to the people there. Tried against Forgejo 11 and GitHub
      (junegunn/vim-plug: 1,320 issues and pull requests, 5,653 comments, its wiki and release files, in 92 s);
      GitLab's shape in test/forges.test.ts. Wiki pages are found case aside, as GitHub's (home.md is Home).
      Not yet: review verdicts, Gitea's review comments, who merged on GitHub and Gitea, attachments in
      issue text (their links stay)
- [x] Sign in with GitHub, Google or any OpenID Connect provider (server/utils/oauth.ts; `NUXT_OAUTH_*`, an app per
      site as Gitea/Forgejo do it): state and PKCE in a cookie; a known identity signs in (its two-factor code still
      asked), a new one gets an account while registration is open, an email that has an account is refused (sign in
      with the password, connect in Settings → Security); disconnecting the last way in is refused. Tried against a
      mock OpenID provider; GitHub and Google need real apps to try

### Phase 3: SSH ✅

- [x] `ssh2` server on :2222 (`NUXT_PUBLIC_SSH_PORT`, 0 turns it off) with users' keys from the DB, running
      upload-pack/receive-pack with the same access rules as HTTP; protocol v2, partial clones; a friendly no for a shell
- [x] Host key (ed25519) created on first start in `DATA_DIR/ssh_host_ed25519_key`
- [x] SSH keys in Settings (fingerprint, last used); the Clone menu offers HTTP or SSH
- [x] Post-quantum key exchange (`mlkem768x25519-sha256`, Node's own ML-KEM): a patch to ssh2 (patches/ssh2.patch), so
      OpenSSH 10.1+ no longer warns at every fetch and push

### Phase 4: Pull requests and code review (mostly)

A pull request is an issue with a `pull_requests` row (Gitea's way): one numbering, and comments, labels, people and
time tracking work on it unchanged. Reviews are comments of kind `approved` / `changes_requested`.

- [x] Compare branches (`/compare/<base>...<head>`): commits, files, whether it merges cleanly, an open one for the pair
- [x] Pull requests: description, commits, files changed; open/merged/closed; `refs/pull/N/head`; drafts; listed apart
      from issues; branches show their open pull request
- [x] Review: approve or ask for changes (not your own), counted per reviewer's last word
- [x] Line comments as diffs line annotations (the gutter's "+"), threads with replies, shown in the conversation with
      their file and line, "outdated" once the head moved on
- [x] Review: ```` ```suggestion ```` blocks ("Suggest a change" fills one with the line; shown as the change, and
      "Apply" commits it to the head branch while it isn't outdated), resolve a thread (folds it, here and in the
      conversation), "Viewed" per file in its header (folds it until the file changes: kept with its blob)
- [x] Pending reviews: a line comment can "Start a review" (comments.pending, seen only by its author), then the
      Files tab's Review menu (or Approve / Ask for changes, or the conversation's Send) sends them all at once with a
      comment, approval or request for changes: one event, one notification. Discard drops them
- [x] Line comments on commits too (the commit page's gutter "+"), in the activity feed and notifications (and their
      emails): those @mentioned, the commit's author (the account with its email), others in the thread, watchers.
      A notification points at an issue or at a commit (migration 22 made the table again). Your own (or, with write
      access, anyone's) can be deleted there and on pull requests; comments in the conversation can be edited
- [x] Merge, squash or rebase without a worktree (`merge-tree`, `commit-tree`, `git replay`), the base moved only if
      it's still where it was; "Fixes #12" in the title, text or commits closes it; delete the branch after
- [x] Conflicts resolved in the browser (the pull request's Conflicts tab): each conflicting text file in `UnresolvedFile`,
      every conflict kept from one side or both; then one merge of the base into the head branch (merge-tree's marked
      tree, the resolved files on it, both parents), if neither moved and the head isn't protected. Binary and
      delete/modify conflicts: locally. (Hand edits of a conflict: not yet)
- [x] Protected branches as GitLab's: who can push (no one / write / admin), who can merge (write / admin), approvals
      needed, force-push, deletion; patterns (`release/*`). Enforced by a pre-receive hook on HTTP and SSH pushes
      (core.hooksPath on their command line; the app passes this person's rules in the environment)
- [x] Required status checks: a protected branch lists contexts that must say success on a pull request's head
- [x] Roles read / write / maintain / admin (migration 26): maintain is GitLab's Maintainer, write plus protected
      branches, webhooks, mirrors and CI secrets; admin keeps access, visibility, rename, transfer and delete. Protected
      branches take "maintainers" as a level

### Phase 5: Issues, board and time tracking ✅ (mostly)

- [x] Issues: markdown, comments, close/reopen events, labels (starting set; manage in a dialog), assignee, @mentions,
      `#12` links; filters (state, label, title) in the URL
- [x] Markdown editor: toolbar, shortcuts (Ctrl+B/I/E/K, Ctrl+Enter sends), task lists, a server-rendered preview.
      A textarea on purpose: the text stays markdown as typed (see To decide)
- [x] Kanban board per repo: default columns, drag and drop, add/rename/delete columns; the last column is "done" and
      closes what's dropped in it
- [x] Time tracking: a stopwatch per person (in the header too), time added by hand, estimate vs spent, per-person totals
      per issue; reports (`/time` across repos, a Time tab per repo) by person, issue, repo or day, with CSV export.
      People with tracked time can't be deleted, so the records stay whole
- [x] Time typed in: from–to or a duration, on an issue or from the report (any issue); entries can be corrected
- [x] Board: animated moves, a card menu (up, down, to a column) for phones and keyboards
- [x] Board drag and drop on pointer events (`useDragSort`, no library): a lifted copy follows the pointer, a gap opens
      where it lands and the cards slide aside, it glides into place on drop; touch starts on a long press (a swipe
      still scrolls), the board and columns scroll at their edges, Escape puts it back. Columns drag by their header
      ("done" stays last) or move from their menu. A filter (words, "Mine") on top
- [x] Several assignees per issue; profile pictures (cropped with vue-advanced-cropper, 256 px WebP), else initials on a
      colour from the name
- [x] Pictures pasted, dropped or attached into issue text (`DATA_DIR/uploads/repos/<id>`), shown only to those who can
      see the repo
- [x] Your issues across repos (`/issues`): on you, or opened by you
- [x] Time report: periods (this/last week, this/last month, last 30 days, this year), decimal hours, an hourly rate
- [x] Milestones: a page with progress and due dates, a filter on the issues list, a picker on the issue
- [x] "Fixes #12" in a pushed commit closes it, once it reaches the default branch (a post-receive hook writes what
      the push changed to a file the app reads: `afterPush`, HTTP and SSH)
- [x] Org-wide board (the organization's Board tab): its repos' boards lined up by column name, "done" columns last;
      a card moves on its own repo's board (into the column of that name); filters for words, yours, and repos.
      Cards are one component (BoardCard) on both boards; server/utils/board.ts builds a repo's board for both
- [x] Years of issues: board columns load 50 cards at a time as they scroll into view, the filter runs on the server
      (and is in the URL), "done" holds every closed issue with the last closed on top; issue, pull request and
      "your issues" lists in pages of 50 (`?page=`). The seed gives acme/kova 2,400 issues to feel it
- [x] Board columns windowed (BoardCards): only the cards near the view are rendered, so a column with thousands loaded
      scrolls and drags like one with twenty; as the gap moves only its column renders. Cards come and go at once
      (no fade), they still slide
- [x] Time report filters (period, organization, person, grouping) in the URL, to link or bookmark a report

### Phone and PWA

- [x] Phone layouts: compact repo header, tabs that scroll, lists and reports that stack, board columns that snap
- [x] Bottom navigation on phones (Home, Explore, Issues, Time), Material 3's pill on the current one
- [x] Notifications stacked as in TIM (Vuetify's snackbar queue, no vue-sonner): container colours, a timer, paused on
      hover
- [x] PWA: manifest from the site's name, logo and colour (`/site/manifest.webmanifest`), installable, an offline
      page (public/sw.js: pages from the network, offline.html when there's none; nothing else cached, not in dev)

### Phase 6: Editing in the browser

- [x] Edit a file (`@pierre/diffs/edit`) and commit to the branch or to a new branch with a PR
- [x] Create, rename (the path field), delete and upload files, files dropped on a folder's listing too; one commit
      through `commitFiles` (no worktree), the branch's protection applies
- [x] The tree's context menu (right click, or a row's "…"): copy the path, history; on a branch you can write to,
      edit, new file and upload into a folder, rename or move and delete a file or a whole folder, in one commit
- [x] Dragging files and folders in the tree onto a folder (the tree's own drag and drop): one commit moves them all,
      through the same dialog as Rename (straight to the branch or a pull request); cancelled, the tree goes back. A
      drag selects its row without opening it

### Phase 7: Activity, notifications, webhooks

- [x] Activity feed (home's first tab: the repos you watch; a profile's Activity tab: what they did), watch/unwatch
      (the eye by the star; owners and organization members watch theirs), in-app notifications: one per person and
      issue, unread again on news, for its author, assignees, commenters, @mentions and watchers; the bell (Inbox in
      the phone's bottom navigation), read when opened. All from server/utils/events.ts, which feeds webhooks too
- [x] Email over SMTP for notifications (nodemailer; `NUXT_SMTP_URL`, `NUXT_SMTP_FROM`): each notification also as a
      plain-text email with the text, a link and why it came; a switch in Settings → Profile (shown when SMTP is set)
- [x] Webhooks (repo settings): push, issues, issue_comment, pull_request in GitHub's JSON and headers (and Gitea's),
      HMAC-signed with a secret, a ping when added; the last 50 deliveries per hook with what went out and came back,
      sent again with a click; pause, delete. Pushes, merges and edits in the browser all go through `refMoved`.
      No redirects followed; only admins point one inside the network
- [x] Webhook formats for Slack (Mattermost and Rocket.Chat take it too) and Discord: one line with a link per event,
      a push's commits under it (server/utils/chat.ts, tested)

### Phase 8: CI/CD

- [x] Commit status API and checks on PRs, for an external CI (Woodpecker, Drone, Jenkins) that listens to webhooks:
      `POST /api/repos/<owner>/<repo>/statuses/<sha>` with GitHub's fields (state, context, description, target_url)
      and a personal access token (`Authorization: Bearer …`, `token …` or Basic; the API takes them now, not only
      git). The latest per context; shown on pull requests (with Details links), commits and commit lists
- [x] CI runners (server/utils/actions.ts, workflows.ts, protobuf.ts; server/api/actions): Gitea's runner protocol
      (act_runner, Forgejo's runner) over Connect with binary protobuf, hand-coded for its few messages (tested; no
      protobuf toolchain). Workflows from .forgejo, .gitea or .github/workflows (the first with any); push (branch, tag,
      path filters), pull_request (opened, synchronize, reopened; from its head, refs/pull/N/head), workflow_dispatch
      with inputs and schedule (cron, Phase 11). Matrices (include/exclude) and needs planned on the server, each job
      sent as a workflow of its own (Gitea's jobparser); `if: always()/failure()` after a failed need, else skipped.
      Jobs are commit statuses (`<workflow> / <job> (<event>)`), so required checks work. The job's token clones and
      pushes its repo (write, that repo only); its pushes start no workflows. Secrets (masked by the runner) and
      variables per repo; runners site-wide (Site administration → Runners), registered with one token. Nothing starts
      until a runner exists. Logs in uploads/repos/<id>/actions. A job whose runner goes quiet for ten minutes fails.
      Tried with act_runner 0.6.1 (host labels): matrix, needs, skips, secrets, token clone, cancel, re-run, dispatch,
      PRs
- Not in CI then, all done since: artifacts (artifacts.ts), organizations' secrets, a notification when your run fails.
  Runners stay site-wide

### Phase 9: Extras, as needed

- ~~Releases with files~~ (done: `/owner/repo/releases`, new tags made from a branch, files streamed to
  `uploads/repos/<id>/releases/<asset id>`, downloads at `/releases/download/<tag>/<name>`, counted); Git LFS; ~~pull mirrors~~ (done: an import can stay a mirror, fetched every hour by server/plugins/mirrors.ts or
  "Fetch now", with prune; pushes, edits and merges refused; moves go through refMoved; public sources only, as
  credentials aren't kept) and ~~push mirrors~~ (done: repo settings → Push mirrors, a URL with a username and token
  kept in app.db; branches and tags with prune, not refs/pull/*; `refMoved` queues a push 5 s later, so
  every way a branch moves reaches it; a failed one again hourly from server/plugins/mirrors.ts)
- [x] Git LFS (server/utils/lfs.ts, server/routes/[owner]/[repo]/info/lfs): the batch API with basic transfers,
  objects in `<repo>.git/lfs/objects` (git-lfs's own layout: rename, transfer, delete and backups take them along),
  checked against their SHA-256 on upload. Transfers carry a token from the batch call (an hour, in memory), so a
  password isn't checked per object; over SSH `git-lfs-authenticate` hands out the same. Raw files and the file view
  show the content, not the pointer. No file locking (git-lfs says so on push). Tried with git-lfs 3.6 on HTTP and SSH
- ~~Code search with `git grep`~~ (done, per repo; an index such as zoekt only if that gets too slow)
- [x] Teams (migration 26, Gitea's way): members, a role, all the organization's repos or chosen ones; an
  organization's base role for members (none, read, write; write was the rule). `repo_access` (a view) has every
  role from every source, for accessTo and the lists' SQL alike
- [x] Subgroups (migration 28, GitLab's; shared/utils/groups.ts): an organization inside another, named by its whole
  path (`acme/platform`, users.parent_id), so its repos are `acme/platform/api` in URLs, clone addresses (HTTP and
  SSH, LFS) and on disk (`repos/acme/platform/api.git`). `org_tree` (a recursive view) carries roles down:
  an organization's members and owners have theirs in every subgroup below (`orgRole`, `repo_access`), a team with
  all repos has its subgroups' too, and a team may pick a subgroup's repo (`platform/api`). The organization's page
  lists its subgroups; New subgroup, members inherited ("via acme"), Settings: rename, move into another
  organization (folders move along), delete when empty. Board, time report and Explore counts span subgroups.
  Reading a path: the router's `:owner` takes several segments up to the repo (app/router.options.ts), so below the
  top level no subgroup or repo may be named after a repo page's word (`issues`, `tree` …; tested against the page
  folders); `/acme/platform` is the repo layout showing the subgroup when there's no such repo (a repo and a subgroup
  never share a name). The server's `[owner]` routes get the subgroup as one segment (`acme%2Fplatform`): a Nitro
  plugin rewrites API and file paths before h3 reads them. Its repos' old URLs redirect after a rename or move (the
  organization's own page doesn't). Not yet: a subgroup back to the top level, private subgroups, organization-level
  CI secrets
- [x] Wiki (server/utils/wiki.ts): `<repo>.wiki.git` beside the repo, pages as markdown files on main, `[[Page]]` and
  `[[text|Page]]` links, history and old versions, edits refused if the wiki moved meanwhile; clones and pushes like
  the repo (same access, no hooks); rename, transfer and delete take it along; repo names can't end in .wiki
- ~~Admin: disk use, scheduled `git maintenance`~~ (done: Site administration → Repositories: storage totals, every repo
  by size with Optimize (`git gc`); `git maintenance run --auto` every six hours, server/plugins/maintenance.ts)
- i18n (@nuxtjs/i18n, as TIM): later
- [x] API docs: Nitro's OpenAPI from the route files at /api/openapi.json (defineRouteMeta on the endpoints scripts
  use), docs/api.md for the common calls. Nitro's Scalar/Swagger UI stays off: it loads unpinned scripts from a CDN
  onto this origin
- [x] MCP server for AI assistants (`/api/mcp`, server/utils/mcp.ts, tested): JSON-RPC over streamable HTTP, plain JSON
      answers, no sessions or event stream. A personal access token as Bearer; each tool is a call to the JSON API as
      that user (issues, pull requests, comments, reviews, labels, milestones), so access checks and events stay in one
      place. Only wrong tokens count towards the auth rate limit now. Settings → Tokens shows the `claude mcp add` line

### Phase 10: What Gitea, GitLab and Forgejo users ask for most

Picked from their trackers by votes (Gitea #1872 subgroups had the most), as long as it fits a light forge. Rarely
used actions stay out of the way: an issue's "⋯" menu, a repo's or an organization's settings.

- [x] Subgroups (Phase 9, Gitea #1872, Forgejo #12873)
- [x] Pinned repos (Gitea #10375): up to six on a user's or organization's page ("Pin repositories", for them only)
- [x] A label that comes off when its issue closes (GitLab #17461): a trigger on issues.closed_at, so every way of
      closing does it
- [x] Subscribe to or mute an issue (issue_subscriptions; a mute keeps @mentions and assignments), and Notifications →
      Following: the repos you watch and the open issues you follow (GitLab #14972)
- [x] Create a branch from an issue (Gitea #20226, GitLab #15901): named `<number>-<title>`, listed on the issue
- [x] Revert a merged pull request (Gitea #6375): one commit undoing it (merge, squash or rebase), in a new pull request
- [x] Confidential issues (Gitea #3217): seen by their author, the people on them and those who can write
      (`seeConfidential` in every list, the board, the feed and notifications; openIssue 404s)
- [x] Move an issue to another repo (Gitea #453): GitLab's way, a copy with its comments, labels and milestone by name,
      people, subscriptions and time; the old one closes and links to it
- [x] Repeating issues (GitLab #15981): a copy opens every day, week or month (server/plugins/recurring.ts)
- [x] Review comments on several lines (Gitea #12640): drag the gutter's "+"; a suggestion replaces them all
- [x] Runner priority (GitLab #14976, Gitea #27042): preferred, normal or fallback in Site administration → Runners;
      a job waits half a minute for an idle runner ranked higher (`pickJob`, tested)
- [x] Organization and repo access tokens (Gitea #25900, Forgejo #14026): repo settings and organization settings →
      Access tokens (folded); each a bot (server/utils/bots.ts, migration 36) with a role through repo_access, no
      password or email, kept out of people lists; revoked, it's turned off but stays the author of what it wrote
- [x] Browser push notifications (GitLab #17232): Settings → Profile, per device; every notification also as a push
      (server/utils/push.ts), shown by public/sw.js. Web Push by hand with node:crypto (webpush.ts: RFC 8291 and VAPID,
      checked against the RFC's example), no library; push services on the internet only (admins excepted)
- [x] Wiki folders, uploads and search (Gitea #823, #574, #3670): `Guides/Setup` as a title makes a folder (the
      sidebar groups them; a rename keeps the folder); any file up to 10 MB attached in the editor is committed to the
      wiki's uploads/; `?q=` searches titles and text (git grep). An edit is refused only if that page changed
- [x] Snippets (Gitea #16670, GitLab #15958): `/snippets`, a few files in a small git repo each
      (DATA_DIR/snippets/<id>.git; server/utils/snippets.ts), a user's or an organization's, public or private; edited
      in the browser (CodeEditor), cloned read-only at /snippets/<id>.git, raw files. In "+" and the account menu; a
      profile's Snippets tab only when it has some

### Ops (with Phase 2, or when you ask)

- [x] Image and compose file (Phase 0 box), config through `NUXT_*` env (`DATA_DIR`, `BASE_URL`, `SSH_PORT`, `SMTP_*`);
      docs/deploy.md: install, Caddy and nginx in front, SSH on 22, backups, upgrades and going back, no Docker, releasing
- [x] Backups: `docker compose exec kova sqlite3 /data/app.db ".backup …"` plus the folder; repos are plain git
- [x] Upgrades: the schema migrates at start (server/plugins/database.ts, so a failure stops the process with the reason
      in its log instead of answering 500s), after a copy to `app.db.v<schema>.bak`; an older version refuses a newer
      database (test/db.test.ts). Tried on the container: 24 → 25 left `app.db.v24.bak`
- [x] Behind a proxy: `X-Forwarded-For` believed only from this machine or its network, last entry only (rate limits
      couldn't be dodged by sending a new one); the address in emails and webhooks without `NUXT_BASE_URL` is the one
      an admin's browser uses, kept in settings (a `Host:` header could point password-reset links elsewhere)
- ~~Health endpoint~~ (`/api/health`: the database and git answer, and the version); logs are stdout (`docker compose logs`)
- [x] More people: `KOVA_WORKERS` (server/cluster.mjs, the image's command), node:cluster workers on one machine. The
      first leads (server/utils/cluster.ts): it starts alone (schema, SSH host key, imports a restart cut off) and
      runs the timers; a worker that stops is replaced, one that never got going stops the lot. What lived in one
      process's memory moved: rate limits to SQLite (migration 40), settings re-read on `PRAGMA data_version`, LFS and
      OAuth two-factor tokens signed (sign.ts, a key per start), imports run where their token is, hooks written by
      rename (git takes an empty pre-receive as a yes). Tried: 21st wrong sign-in refused whichever worker answers, a
      site rename on all of them, LFS and pushes through any, a killed lead replaced as lead. scripts/bench `kova-4`
      and a capacity step (GitLab's per-1,000-users mix): on 4 cores 1 process ~11,000 users, 4 workers ~16,000;
      pages ×2, git the same; 51 → 173 MB idle. Multi-node stays a non-goal
- [x] Found by the capacity step: h3's `sendStream` drops an answer whose keep-alive connection is still sending the
      last one (a hung request and a stuck `git cat-file` each); `sendStreamed` (server/utils/stream.ts,
      test/stream.test.ts) for all downloads, and a client that leaves now stops git. The Branches page's ahead-behind
      list kept until a ref moves (13 → 505 a second on git/git's 1,028 refs)
- [x] Losing the server: Litestream beside Kova streams app.db to S3 (docs/deploy.md); tried replicating a live Kova
      and restoring it (integrity ok). Repositories hourly with restic

## Comparison page

`/compare` (not linked, noindex): Kova next to Gitea, Forgejo and GitLab CE (and GitHub, for features), for the landing
page later. The numbers are `scripts/bench/bench.mjs`'s: each forge's official image, one at a time on the same machine
from an empty volume; git/git (83k commits, 1,031 branches and tags) pushed over HTTP; six pages timed in Chromium until
their content shows, with an empty cache and a warm one; 16 clients of load; clones; memory and CPU from the
container's cgroup. It writes `scripts/bench/results.json`, which the page reads at build time, so a new run updates
it. The features were checked against each one's docs, release notes and English UI strings at the version measured
(Gitea 28.4.0, Forgejo 17.0.2, GitLab CE 19.6.2; December 2026). Measured again 2026-12-25 on another machine (a
laptop's four performance cores) with Gitea 28.5.0, Forgejo 17.0.5 and GitLab CE 19.7.0: only numbers from one machine
compare, so all of them were.

What the first run found, and what changed for it (2026-12-02):

- 16 people opening a big repo's pages at once killed the process: V8 ran out of its 96 MB heap (exit 134). The image
  caps it at 192 MB now; the same load peaks at ~470 MB RSS that way (~750 MB with no cap) and nothing dies.
- Nothing was compressed. Pages and JSON go out brotli or gzip now (server/plugins/compress.ts; Nuxt hands its pages
  over as bytes, so text bodies of either kind), the built JS and CSS precompressed (`compressPublicAssets`).
  git/git's home page went from 638 KB to 26 KB on the wire, its file list from 147 KB to 28 KB.
- A folder's listing was a v-list-item (1 KB with its own icon SVG) and a NuxtLink per entry; git/git's top folder has
  563. Plain links now, the two icons in CSS, one click handler (`followLink`, blame's hunks too). The home page's
  render went from 204 to ~60 ms.

### Phase 11: From the comparison

Most worth it first. Performance (the second round, 2026-12-02; benchmark on 4 cores, Kova on Node):

- [x] git spawns: ~2–3 ms of the event loop each (Node forks itself), 4–7 a page. `listRefs` keeps the refs until
      their folders or packed-refs change (stat, not a process), HEAD is read from its file, and what a full SHA gives
      is kept with `memo` (git.ts): tree entries, logs, a folder's view, a file's blame; the same request at once runs
      git once. A repeat visit: repo home and history 0 processes (were 6 and 4), a file or raw file 1 (6 and 3).
      `cat-file --batch` wasn't needed after that
- [x] Server render: history rows and avatars as plain elements (UserAvatar was a v-avatar with a v-img), the branch
      switcher's thousand items only once it's focused, and dates through Intl instead of dayjs's tz() (it built a
      formatter per call: 14 ms of a blame's render; it was also an hour off on days the browser's own zone changes
      its clocks). Repo home 54 → 20 ms on a production build, history 65 → 16, blame 442 → 36 (kept)
- [x] Server bundle: Shiki and @pierre left it (highlight.ts was compiled for the server too and its import pulled
      every grammar in), @mdi/js is bundled instead of copied whole: .output/server 34 → 16 MB, 10 MB less at rest
- Result: repo homes 31 → 64 a second (Gitea 51, Forgejo 57), raw files 174 → 571 (316, 279), a 7,000-line file
  29 → 51 (10, 11); the six pages' first visits 2.5 → 0.95 s (1.8, 1.8); 51 MB idle, 76 MB after use, 270 MB at most
- [x] JavaScript on a first visit: ~476 KB brotli'd (Gitea ~230 KB); since Phase 12 an issue list loads 294 KB of it
      (511 before) and an issue or pull request 334 (569): the diff viewer and the tree come only where they show. The palette loads on first ⌘K now and labs
      components are imported where they're used, which saved little: the rest is Vue, Vuetify, Nuxt and the tree.
      The analysis (`nuxi analyze`, 2026-12-13): the entry chunk 192 → 181 KB brotli'd once the theme's colours are
      worked out on the server and handed over in the payload (plugins/site.ts): Material's colour library (83 KB
      raw) now loads only with the theme pickers. What's left, each module compressed alone: Nuxt 47 KB, Vue's
      runtime 40, @vuetify/v0 20, vue-router 15, the icons 13, unhead 12, VOverlay 11; nothing else stands out
- [x] Clones: a repo with packs and no bitmap (what a push or an import leaves) gets a `git gc` a minute later and
      in the six-hourly maintenance (`housekeep`, git.ts), which writes one: a full clone of git/git in the benchmark
      9.8 → 5.5 s (GitLab 5.2–5.7, Forgejo 10, Gitea 12)
- [x] Image: 242 → 205 MB (Gitea 178, Forgejo 197): node's binary copied onto alpine:3.24 instead of the whole official
      image (its npm, corepack and headers, 23 MB, can't be deleted in a later layer), the server bundle 34 → 16 MB. The
      binary itself is 139 MB of it (Bun's whole image is 158 MB)
- [ ] The first blame of a file is still git's ~400 ms; kept after that
- [x] After languages, passkeys, LDAP and forks (2026-12-14), A/B against the 0.2.0 image on the same data: API calls
      had lost a quarter (commits 3,950 → 2,920 a second). `useRuntimeConfig(event)` deep-copies the runtime config and
      reads an env var per key on every request; i18n's config made that 24 % of an API call's CPU. The shared
      `useRuntimeConfig()` instead (CLAUDE.md): back to 0.2.0's or better (repo API 3,940 → 4,470). ldapts and
      nodemailer load on first use (12 MB and 40 ms of every start), Material's schemes are kept (2–3 % of a render).
      What i18n costs and keeps: ~40 KB of JavaScript a page (vue-i18n 17 KB, the components' messages in both
      languages, compiled to ASTs), 1–3 ms of a render, ~10 MB at rest. The file page's "first visit" in the benchmark
      is 300 or 1,000 ms by chance: the code shows at ~290 ms each time, but Playwright looks again only every 500 ms

Features the others have and Kova doesn't (from the table):

- [x] Pictures pasted into issues and wikis lose their metadata, as GitLab does: a phone photo's EXIF says where it
      was taken, and a public repo serves it to anyone. Segments dropped from the file, nothing decoded or compressed
      again (server/utils/metadata.ts, tested): JPEG keeps its orientation, all keep their colour profile.
      Recompressing to save space was left out: pictures are mostly screenshots of text, which lossy encoding
      blurs, an encoder means an image library on the server, and they're small next to the repos
- [x] Passkeys and security keys (WebAuthn, @simplewebauthn; migration 46, server/utils/passkeys.ts): added in
      Settings → Security, then "Sign in with a passkey" with no password. User verification is required, so a passkey
      is both factors and skips the two-factor code, as on GitHub. The challenge waits in a signed cookie, so any
      worker can check it; the relying party is the host the site is opened at
- [x] Old URLs redirect after a rename or transfer (Gitea, Forgejo, GitLab; migration 43, `repo_redirects`): a repo's
      earlier addresses, its organization's renames and moves included, lead to it until a repo or subgroup takes
      the name. Pages answer 301 with the rest of the path kept (in the browser, a replace), git over HTTP a 301 on
      its first request (git says "redirecting to …" and follows), SSH, LFS, raw files and the API serve it where it
      is (`findRepoOrMoved`; `findRepo` stays exact for "is the name taken?"). Only those who can see the repo learn
      its new address
- [x] Blame highlighted: the whole file through the Shiki @pierre/diffs already loads (so a comment over several
      lines stays one), each line's spans into its row (app/utils/highlight.ts `highlightLines`); past 5,000 lines plain
- [x] `schedule:` (cron): five fields in UTC (ranges, steps, lists, month and weekday names; day of month or weekday
      when both are given, as cron), from the default branch's head, as GitHub; archived repos and mirrors don't run
      them. The lead worker looks once a minute (plugins/actions.ts; a late timer catches up a few minutes, downtime
      isn't made up); each repo's scheduled workflows are kept by its head's SHA, so a quiet repo costs no git.
      `cronMatches` in workflows.ts, tested
- [x] CI artifacts (migration 48, server/utils/artifacts.ts): actions/upload-artifact@v3 through act_runner's
      ACTIONS_RUNTIME_URL, and v4 through Twirp with signed upload URLs, as Gitea and Forgejo speak them (the official
      v4 refuses any host but GitHub's: christopherhx/gitea-upload-artifact@v4 or forgejo's). download-artifact in
      later jobs, a list with downloads on the run's page (a v3 folder zipped on the fly), gone after their days
      (90 at most)
- [x] LDAP sign-in (ldapts, server/utils/ldap.ts), as Gitea's "LDAP via BindDN": NUXT_LDAP_URL and NUXT_LDAP_BASE turn
      it on, a search account finds the person, their own password binds as them; the first sign-in makes the
      account (sign-up open or not). StartTLS and ldaps://, tested against OpenLDAP
- [x] Audit log (migration 45, server/utils/audit.ts): sign-ins and how, failed ones, security changes, and what admins
      and owners change, names kept beside ids. Site administration → Audit log, and each person's own in
      Settings → Security
- [x] Scheduled workflows read one table (migration 47): each repo's crons are kept as its default branch moves,
      instead of the lead worker reading every repo's refs each minute
- [x] Languages: English and Slovenian, picked in the account menu and Settings (migration 44), else the browser's.
      The English text is the key, in i18n/locales/<code>.json (`pnpm i18n:extract`). The server answers in the
      request's language, a background job (an import) in its owner's. test/i18n.test.ts fails on text outside `t()`
      and on a translation that drops a placeholder
- [x] wordbake instead of @nuxtjs/i18n (2026-12-17): each language's text baked into its own copy of the scripts at
      build time, no catalog or i18n library in the browser. The components' `<i18n>` blocks moved into the catalogs;
      Vuetify's labels load per language (app/plugins/vuetify-locale.ts)
- [x] Forks (migration 49, server/utils/forks.ts): a local clone, its objects (and LFS's) hardlinked, under you or an
      organization, one per owner. A pull request from a fork names its head `owner:branch`; the branch is kept in the
      upstream's refs/pull/<n>/head, following the fork's pushes (`forkMoved`, from refMoved) and caught up when looked
      at. Nobody but the fork's owner touches its branch: no conflict resolving, suggestions or branch deletion from
      upstream. Their pull requests' CI came with Phase 12: without secrets, once someone allows it

### Phase 12: Everything once more (2026-12-24)

All of server/, shared/ and app/ read, every page driven on a desktop and a phone, in both schemes and both languages.
Migrations 50–73. What came of it (the commits say more):

Bugs, some seventy of them. The ones that lost something or let someone in:

- [x] `?next=/\evil.com` after signing in led off the site (`localPath`, tested); a name that changes its address after
      the check could reach the server's own network (`outbound`: checked as each connection is made)
- [x] A stranger's request could fill the memory: a login of gigabytes, or a few KB of gzip to the runners' endpoint
      (`limitBody`: 1 MB, signed in 40)
- [x] A push over HTTP, a Git LFS file or a release's that took longer than five minutes was cut off: Node's
      `requestTimeout` (`patient`: as long as something comes)
- [x] A last owner could be demoted; a merged pull request reopened; two repositories created under one name at once
      lost the first one's folder; a deleted organization's bots stayed as people with a working token
- [x] Notifications and their count kept showing an issue's title after access to it was gone
- [x] One broken workflow file stopped all the others; `pull_request` runs with `branches:` and every scheduled run
      couldn't be run again; CI artifacts of a busy job were refused as wrong passwords
- [x] A stream that failed never answered; one mirror whose folder was missing stopped them all; repositories in
      subgroups, wikis and snippets got no maintenance
- [x] A tag made by publishing a release started no CI, webhook or push mirror; a deleted branch stayed in its mirrors
- [x] Chat messages could ping a whole channel (`@everyone`, `<!channel>`)
- [x] A refused API call answered with zod's issues as JSON; now in words (server/plugins/errors.ts)
- [x] One new site in 256 never started: ssh2 made its host key a byte short (patches/ssh2.patch)
- [x] An approval held for changes nobody had approved: after another base, or commits made while the pull request was
      closed (`stillApproved`); a pattern with many stars kept the server busy for seconds (`glob.ts`)

Features:

- [x] Issues and pull requests share a list with filters in the URL, search in their text, several changed at once;
      templates and GitHub's forms; reactions; drafts kept; @ and # suggested while typing; "Blocked by"
- [x] Reviews asked of people, teams and `CODEOWNERS`; merging by itself once ready; "Update branch"; pictures compared
- [x] Branch rules: approvals again after a push, code owners', threads resolved, up to date; protected tags; deploy
      keys; branches renamed; any two refs compared
- [x] CI: an organization's secrets, fork pull requests (held, no secrets), logs in colour and by step, a failure
      reaches who started it; webhooks for releases and runs
- [x] Signed commits (SSH) verified; template repositories; the license named; Atom feeds; insights; a year's calendar
      on profiles; a push answers with its pull request's link
- [x] Two-factor sign-in required of admins or everyone; who may sign up; an announcement; settings in parts, which ⌘K
      finds along with people; keyboard shortcuts
- [x] MCP: code, commits, CI logs, merging, and commits without a clone
- [x] `concurrency` of a workflow or a job (one of a group at a time, `cancel-in-progress`) and `run-name`; their
      expressions worked out by the server (`expressions.ts`). Workflows on `release`, and on a pull request's
      `ready_for_review` and `closed`
- [x] CI badges at GitHub's address (`…/actions/workflows/ci.yml/badge.svg`), copied from the Actions page
- [x] Commits signed with GPG verified too (openpgp.ts: node's crypto, no library), with the keys in Settings → Keys
- [x] Searches (server/utils/search.ts): every word, in any order, and any case in every alphabet: SQLite's own knows a to
      z only, so "čas" didn't find "Čas"
- [x] What's typed before a page's scripts arrive (a slow connection) stays, and a form sent then is sent once they're there
      (app/plugins/early.client.ts); it was lost
- [x] Reviews: `?w=1` (GitHub's) leaves out what only spaces changed; generated files folded, by name or `.gitattributes`
      (`generatedFiles`); blame passes over the commits in `.git-blame-ignore-revs`
- [x] Several suggestions applied as one commit (picked, or all), their threads resolved. A file in an older encoding
      keeps its bytes (`editLines`); the editor and the conflict resolver leave it to a clone
- [x] Git LFS and the browser: a file written on a path `.gitattributes` gives to LFS is kept as an object, its pointer
      committed (`lfsClean`); a fork's pull request brings its LFS objects along, or a merge had pointers to nothing
- [x] Imports, migrations and pull mirrors bring the Git LFS files (`lfsFetch.ts`: the batch API, basic transfers,
      through `outbound`), after the code; one that isn't here yet says so on its page. Push mirrors send them on ahead
      of each push (`sendCopyLfs`: only what's new to the other side, once all of them went)
- [x] A repository's way out: `GET …/export` (Settings → General; server/utils/exports.ts, docs/api.md "An export"), a
      line of JSON for each label, milestone, issue, comment, time entry and release, a page of rows at a time. Its
      shapes are forges.ts's, so a migration from another Kova (migration 67) reads it: pictures, estimates, the board's
      columns, reviews and resolved threads come along; an approval from there is history, it merges nothing here
- [x] Issues in the open (migration 68, all in the "⋯" menu): pinned on top of the list (three), a conversation locked
      to those who can write (`assertUnlocked`: comments, reviews, reactions, edits), an issue deleted by an admin (spam,
      a pasted secret), its number never given again (`nextNumber`)
- [x] `@acme/backend` mentions a team (`followers`, events.ts), if whoever writes it can write there or is in the
      organization; the editor offers teams after an @
- [x] Migrations bring reviews: who approved, what they said with it, Gitea's line comments, GitLab's resolved threads
- [x] Code search over every repository one can see, or an organization's (Explore → Code, ⌘K, MCP): `GET
      /api/explore/code` runs `git grep` on some at a time for two seconds and says where to go on from; `path:server/`
      and `path:*.ts` in any code search (`codeQuery`) say which files
- [x] Access tokens that do less than their owner (migration 69, `tokenUser` in auth.ts): everything, repositories only
      (no account, no other tokens, no administration), or reading only; and until a day. Held to it before any endpoint,
      by the request's method, and in `accessTo` for git and Git LFS; e2e/access.test.ts asks every endpoint with them
      An email a week before one ends (migration 72, accountMail.ts)
- [x] A security change to an account (its password, email address, two-factor sign-in, a new passkey, key or token) is
      said to its person by email, an address changed to the old one (`tellOfChange`, from `audit`)
- [x] Merging (migration 70, Settings → Branches and tags): which ways a repository allows, the preferred one first; the
      branch deleted once it's in (not a protected one, nor one another pull request needs); the commit's message changed
      before it's made (`mergeMessage`); a squash credits everyone who wrote its commits (`Co-authored-by`). Merged
      branches deleted all at once on the Branches page
- [x] A pull request's changes since your last review of it (migration 71, `sinceReview` in pulls.ts): what you saw is
      merged with today's base first (`mergeTree`, in memory), so what only came from the base isn't in it
- [x] A file's history goes on under its old name past a rename (`renamedFrom`); blame steps back to before a change
- [x] A commit's page: the branches and tags it's in and the pull request it came with (`places.get.ts`,
      `pullOfCommit`; asked after the page, 20 ms in git/git with the commit graph a gc writes), and cherry-picked onto
      another branch or reverted, straight there or on a new branch for a pull request (`transplant` in git.ts)
- [x] A push to a repository that isn't there makes it, private, where its person may (`makeByPush`), over HTTP and SSH;
      an empty repository's first branch is its default one, whatever it's called (post-receive: HEAD said `main`, and a
      clone checked nothing out)
- [x] Due dates on issues (migration 73, `dueOn`): in the "⋯" menu, on rows and cards, red once past, a sort; the people
      on it hear of it the day before (`remindDue`); from Gitea, Forgejo, GitLab and Kova in a migration
- [x] How many of an issue's tasks (`- [x]`) are done, on its row and card (`countTasks`)
- [x] Videos, sounds and PDFs shown on their file's page (shared/utils/media.ts). Release files, Git LFS objects, CI
      artifacts and raw files in ranges (`sendRanged`, `sendFile`): a download that broke off goes on, a video can be
      skipped through, and a picture a browser has isn't sent again
- [x] Videos in issues, comments and wikis: pasted, dropped or picked (MP4, MOV, WebM, 25 MB), without where a phone took
      them (`blankMp4`, metadata.ts); `![](demo.mp4)` in any Markdown is a player, as on GitLab
- [x] Jupyter notebooks as pages (server/utils/notebook.ts): text, highlighted code, what it printed or drew, sanitized
- [x] Math in Markdown, `$x^2$`, `$$ … $$` and ```` ```math ````: kept from the Markdown on the server, drawn in the
      browser as MathML by KaTeX (app/utils/math.ts), loaded only for a page that has some
- [x] CSV and TSV files as tables (server/utils/csv.ts), Excel's `;` too; a link in a chat shows what it leads to
      (Open Graph, `usePreview`)
- [x] Webhooks of an organization, for every repository in it and in its subgroups (migration 77,
      server/utils/hookSettings.ts, e2e/webhooks.test.ts), and the site's search from a browser's address bar
      (OpenSearch)
- [x] Another way into an account (its email address, a passkey, an account elsewhere) and turning two-factor sign-in on
      take the password again after an hour, and never work by an access token (`requireConfirmed`, `withPassword`,
      e2e/signin.test.ts). Pushes to a browser end with the session they were asked for in: whoever sat there next read
      them
- [x] A review counts while its author may still review: whoever left approves nothing any more and holds nothing up. One
      of someone who's away can be dismissed (maintainers, `POST …/pulls/12/dismiss`): it stays in the thread and counts no
      more
- [x] A subgroup moved to another organization takes its repositories away from the old one's teams, and its own teams lose
      people who were only in the old one (migration 78; both kept their access). Whoever moves a repository to an
      organization where they're no owner still runs it, as who makes one there. e2e/roles.test.ts changes organizations,
      teams and collaborators at random and asks after each step whether everyone's role is what a second telling of the
      rules says
- [x] A push that a restart kept from its push mirrors goes there within the hour (server/plugins/mirrors.ts); a board opened by
      two people at once gets its first columns once
- [x] A username made from an account elsewhere, and a branch's name from an issue's title, lose their accents without a
      dash in their place ("žagar" was "z-agar"; shared/utils/unaccented.ts), and an address there gives what's before its
      @. Signing in with an account elsewhere is tested against a stand-in OpenID Connect provider (e2e/signin.test.ts)
- [x] Markdown: Mermaid diagrams (app/utils/diagrams.ts: drawn in the browser, loaded only for a page that has one, as
      pictures in both themes' colours), `:tada:` (suggested as it's typed) and footnotes

Performance, measured on 82,000 issues (40,000 in one repository) and 5,000 repositories, before → after: an issue list
150 → 51 ms (its API 70 → 14), the pull requests' 143 → 52, an organization's board of 500 repositories 744 → 232,
site administration's repositories 11,000 → 1,080, notifications 72 → 28. First visits on a slow phone (4× slower CPU,
10 Mbit/s): a repository's home answers after 1.1 s instead of 1.7.

Against `main` with scripts/bench (git/git, 2026-12-24, one after the other on the same machine): a page's JavaScript
494 → 375 KB, a history's 484 → 291; renders the same but for the history's (18 → 23 ms: a search field, faces, a link
per person). What only the browser can open (dialogs in app.vue) is `<client-only>`: each cost every page's render.
V8's young generation was tried from 8 to 128 MB (garbage is a fifth of a render): its own 16 MB is the fastest.

Tests: `pnpm test:e2e` (e2e/) runs the built server with the real git and ssh and a stand-in runner: every endpoint
asked as a stranger and as a reader, approvals, a fork's CI. It found lists breaking on `?page=1e99` (`whole`). CI runs it on one
worker and on four. Beside it, once: 10,000 requests with one odd value each, 109,000 odd addresses, and an hour of
random clicks as four people on three screen sizes. They found names with a null byte, `?sort=constructor`, sixteen
lines in the log for every page a bot asks for, and links to deleted repositories in the audit log.

Known limits:

- [ ] X.509 signatures only show as signed, not verified (`signatures.ts`)
- [ ] A repository called `insights` inside a subgroup is hidden by the page of that name: every word in `REPO_WORDS` is
      a repository's page, and a new page adds one

### Before release: every feature by hand (2026-12-03)

Signed in as an owner, a collaborator, a stranger and signed out, on a desktop and a phone; HTTP and SSH git. Fixed:

- [x] Every 404 and 500 page reached the browser as mangled bytes: compress.ts compressed Nuxt's own inner fetch of
      `/__nuxt_error`, which Nuxt then sent on as text
- [x] "Create pull request" stayed disabled when the compare page was opened directly (a title filled in only while
      hydrating)
- [x] A repo's Settings, the web editor and Time opened for people who can't use them (the API refused each save):
      404 for non-maintainers and for read access or an archived repo; signed out to the login page
- [x] The issue list's label filter didn't show the label it filtered by; the time report's cramped currency field;
      "1 entries"/"1 branches"; the Actions runner alert stretched to the page's height
- [x] Lists of issues and pull requests showed nothing at all when empty: the empty state hung off the pager's `v-if`
- [x] Clearing Explore's or the wiki's search with its ✕ threw (the field becomes null)
- [x] A pushed commit marked every review comment outdated. Now a push carries the comments whose lines it left
      alone to the new head, moved by what changed above them (a thread as one, "resolved" and all; on the deletions
      side through the merge bases), so they stay on their line and suggestions on them still apply; the others are
      outdated and show in the conversation only, as on GitHub (pulls.ts carryComments, server/utils/hunks.ts).
      "Resolved" belongs to a thread on its commit, so a new thread on the line number an outdated resolved one had
      starts unresolved
- [x] Task lists in an issue or your own comment tick by clicking: each checkbox carries its line in the source
      (markdown-it's own map), the browser flips that line and saves it as an edit (shared/utils/tasks.ts); saves go
      one at a time, each from the text the last sent, so quick ticks on a slow connection lose none
- [x] The issue list's label filter by name in the URL (`?label=bug`); the API takes `labels=bug,ui` as GitHub's
- [x] A stopwatch stopped within a minute leaves no entry (it showed as 0m); those saved before are gone
- [x] A hundred jobs waiting for a label no runner has (`macos-latest`, a build after each push) kept every later job of
      the whole site from its runner: a runner looked at the hundred oldest only. Its labels are part of the query now
- [x] Workflows no server could plan: a matrix of ten lists of ten (ten billion jobs) took the whole server down with one
      push, jobs that need each other waited for good. Both say so on the Actions page now, as does a folder of more
      than 1 MB; the files are read by one git and kept parsed (the Actions page parsed them all on each view)
- [x] A CI log was read whole for each new line asked for, every two seconds by everyone looking: a build that prints
      a hundred megabytes took the server down. It goes out half a megabyte at a time, from where the last answer
      ended (server/utils/jobLog.ts), and 100 MB of one are kept (GitLab's limit)
- [x] A job that waits says why: no runner has its labels, or those that do are offline
- [x] A time report over more than 2,000 entries (a team's year) left out the oldest without a word, so its hours and
      amounts were too low. `/api/time` gives them 2,000 to a page and the report adds up once it has all of them
- [x] A team's repositories, a repository's pins and the one an issue moves to were picked from the first 200 only:
      `<repo-picker>` asks the server as you type
- [x] Lists that were drawn whole, however long: an issue's conversation (its first 10 and last 100, more on asking or
      when a link goes to one; `?last=`, `?from=`), releases (30), branches and tags (100), an organization's members
      (100, with a search), filter menus (100, the rest by searching). An issue no longer brings every branch's name
- [x] Sixteen people at once on the heaviest pages of a very large organization (3,000 members, 1,000 repositories, 300
      teams, a repository of 5,000 branches; 26 pages in turn) took the process down in seconds: each render holds its
      data and HTML, and the image's heap is 192 MB. Pages are drawn four at a time now, the rest in line
      (server/utils/turns.ts): as many a second as before, and more go in while git is what they wait for. The board,
      the members and the teams of such an organization are lighter (one role menu for all, thirty teams at a time)
- [x] "Tags" on the Branches page did nothing, nor "Branches" on the Tags page: one was the other's alias, which the
      router takes for the page one is on
- [x] A pull request's Commits tab follows a push, and says when it lists the newest 250 only
- [x] A failed CI run opens at the job that failed; a hundred jobs stay in a list of their own, the log beside them
- [x] A select with more than 15 to pick from (labels, milestones, branches) is one to type in: `<pick-list>`
- [x] Notifications by reason and by repository, more than the newest 100, and "Mark all read" for what's shown. A
      mention or a request for a review stays one until it's read, whatever is said after it
- [x] Phones: page numbers from a list's middle were wider than the screen, and the admin's list of people pushed the
      search and the menu out of the app bar (its hidden heading left the table's scroll box). The bell's "99+" was cut
- [x] The smallest phones (320 px), every menu and dialog opened: a message was wider than the screen, "Save" left its
      dialog beside two other buttons, and a repository was "a… / w…" (a name that doesn't fit has its own line now)
- [x] Behind a proxy a request could now and then end in a 502: Node closes an idle connection after five seconds, Caddy
      keeps them for minutes and sent into one just closing. Kova keeps them longer now (`patient`, server/utils/body.ts)
- [x] Whoever wrote a review hears of it when someone dismisses it; `@acme/backend` in a comment links to that
      organization's teams; webhooks hear of a deleted issue (`issues`, `deleted`, without its text)
- [x] Two page widths (`--page-max` 80rem, `--page-narrow` 48rem) instead of six: a repo's tabs all start their
      content at the same place, a form in a repo keeps its column there; a pull request's Files changed takes the
      whole width as a commit's diff does
- [x] Phones: a file's toolbar is one group (rarer actions in its ⋯ menu), the issue list's buttons stay together
- [x] The issue list's toolbar fits one row on a desktop: the search starts at its least and grows into what's left,
      and the Milestones button gives way to the milestone filter once there is one (its menu ends with All milestones)
- [x] An issue's time panel follows a stopwatch started or stopped from the header's chip, and counts a running one
      only once it stops (it showed as "alice 0m"); "Spent" shows once there's time or an estimate
- [x] `actions/checkout` couldn't clone (found by the tour's real act_runner, 2026-12-04): it sends `AUTHORIZATION:
      basic …` and auth.ts took only `Basic `. Schemes are case-insensitive now (RFC 7235); the earlier runner tries
      cloned with plain git, which sends `Basic`
- [x] Words: empty states say what's empty and what to do ("No closed issues", "No branches match “x”", Clear
      filters), "Send review", "Create branch", "Server error", and "Couldn't reach the server" instead of
      ofetch's `<no response>`

## To decide

My recommendation first; tell me if you want otherwise.

1. ~~Name~~: decided, **Kova** (Slovene *kovati*, to forge; "Git" can't be part of a name, by Git's trademark
   policy). The mark: a K whose arms are branches meeting in a commit, the spark (docs/kova.svg;
   server/routes/site/logo.get.ts draws it in the site theme's colour). Kova blue #2f6bdb, spark #ff8a3d
2. ~~Database~~: decided, SQLite through `node:sqlite` with plain SQL (see Stack).
3. **SSH**: embedded `ssh2` rather than OpenSSH in the container with `AuthorizedKeysCommand` (Gitea's way: two
   processes and a callback script).
4. **CI**: external CI through webhooks and the status API first (Phase 8), Actions runners only if you miss them.
5. ~~Users~~: decided, multi-user (Phase 2 is in).
6. **Markdown editor**: a textarea with a toolbar, so issue text stays markdown exactly as typed (code, tables,
   ```` ```suggestion ```` blocks for Phase 4). Tiptap if WYSIWYG is wanted: it would round-trip through markdown and
   can lose what it doesn't model.
7. **Tabs**: underline tabs (as GitHub and GitLab) instead of inset ones.
8. **Runtime**: Node, one image. After Phase 11's second round Node leads Gitea and Forgejo on every page and load
   number with a third of their memory. Bun (scripts/bench/Dockerfile.bun, `kova-bun`: the same build unchanged, the
   test suite passes under `bun test`, push, clone, SSH and the hooks work) is faster still: 90 repo homes a second to
   Node's 64, raw files 1,470 to 571, a 158 MB image to 226 MB; but 135 MB after use to 76 MB, and 340 MB at most to
   270 MB even told to size its heap for 256 MB (`BUN_JSC_forceRAMSize`; ~600 MB without). Not both: two images
   double the testing and the "which one are you on?", for a difference a small team won't feel. If image size or
   raw throughput ever matter more than RAM, switch wholesale (dev too), after trying email, OAuth sign-in, LFS and a
   runner on it. `bun:sqlite` is no reason: Kova's queries take the same on both (SQLite is the same C library).
   Bun 1.5.0 (2026-12-19, 0.4.0's build, two runs): 5–20 % faster than 1.4.5 (API calls 1.8–2.8× Node's), but the same
   ~139 MB after use to Node's 79 and ~390 MB at most to 260, and its image grew to 204 MB (Node's 209): no reason to
   switch. `bun compile` (AOT, less memory) would need the hooks off `process.execPath`, which would be the server.

## How we work

- One phase, or one box of it, per session. Done means `pnpm lint`, `pnpm typecheck` and `pnpm build` pass and it was
  tried in the browser.
- Tick boxes and record decisions here; conventions live in `CLAUDE.md`.
