# Plan: a lightweight self-hosted git forge

GitLab needs gigabytes of RAM and a fleet of services; Gitea/Forgejo are light but look and feel dated. This is a forge
that is **as light as Gitea, with a UI people enjoy using**: Vuetify 4 (Material 3), a virtualized file tree
([trees.software](https://trees.software)) and a proper diff viewer ([diffs.com](https://diffs.com/docs#codeview)).

Built module by module with AI assistance. Each phase below ships something usable on its own; tick the boxes as we go.

## Goals

- **Light**: one Node process + the `git` binary + one SQLite file. No Redis, no Postgres, no search cluster.
  Target idle RSS under 150 MB (Phase 0 baseline: 114 MB for the production server).
- **Fast and modern UI**: virtualized trees and diffs, syntax highlighting, keyboard first (⌘K), light/dark.
- **Plain git on disk**: repos are ordinary bare repositories. Stop the app and they're still clonable; copy an existing
  bare repo in and it shows up.
- **One container** to deploy, one volume (`/data`) to back up.

Not goals (for now): GitLab-scale features (multi-node, LDAP/SAML, runner fleets), federation, package registries.

## Stack

| Part | Choice | Why |
|---|---|---|
| App | Nuxt 4 (SSR) + Nitro | UI, JSON API and git's HTTP protocol in one process |
| UI | Vuetify 4 + UnoCSS, @nuxt/fonts (Inter, JetBrains Mono) | Same setup as TIM |
| File tree | `@pierre/trees` (Apache-2.0) | Path-first, virtualized, search, git status decorations, drag/drop, context menu |
| Code and diffs | `@pierre/diffs` (Apache-2.0) | Shiki highlighting, split/stacked diffs, line annotations (review comments), merge conflicts, virtualization, web workers |
| Git | the `git` CLI, spawned | Complete, fast, maintained; what Gitea and GitLab (Gitaly) do too. isomorphic-git is slow and partial, nodegit is dead |
| DB | SQLite + Prisma (Phase 2) | One file next to the repos; Prisma workflow as in TIM |
| SSH | `ssh2` embedded server (Phase 3) | Same process, keys straight from the DB |
| Tooling | pnpm 12, Node 26, ESLint (@antfu), TypeScript 6, vue-tsc | Same as TIM |

## Architecture

```
browser ──HTTP──▶ Nitro (Nuxt server)
                   ├─ pages (SSR)                       app/pages/**
                   ├─ JSON API                          server/api/**
                   ├─ git smart HTTP  /:owner/:repo.git server/routes/** ──spawn──▶ git upload-pack / receive-pack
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
- [ ] Dockerfile + compose.yaml: TIM's two-stage `node:26-alpine` build plus `apk add git`, volume `/data`, and
      `NODE_OPTIONS=--max-old-space-size=96` (when you ask; see the memory note below)

### Phase 1: Read-only repository browser

No database and no login yet: point `NUXT_DATA_DIR` at a folder of bare repos and browse them. Useful on its own as a
viewer for repos you already have, and it builds every screen the later phases need.

- [x] `server/utils/git.ts`: the safe spawn wrapper (above), with `test/git.test.ts` for refs with slashes, option-like
      input, literal paths and repo names. The `cat-file --batch` reader isn't needed yet (a page reads one or two blobs)
- [x] Repo list (`DATA_DIR/repos/*/*.git`)
- [x] Repo home: README rendered (markdown → sanitized HTML, relative links and images into the repo), branch/tag
      switcher, last commit, directory listing (the phone's way around; the tree is hidden there)
- [x] File tree (trees): whole repo per commit, cached forever by SHA; 4k files load in ~25 ms
- [x] File view (diffs `CodeView`): highlighting, line links `#L10-L20`, history, raw/download, images, binary and
      1 MB cutoffs
- [x] Commit log with paging, grouped by day; commit page with a changed-files tree (git status) beside all diffs,
      split/unified remembered, patch loaded in the browser
- [ ] Code blocks in READMEs highlighted (Shiki)
- [ ] Blame
- [ ] Branches and tags pages; download as zip/tar.gz (`git archive`)
- [ ] ⌘K: go to file, branch, repo
- [ ] Polish: Pierre's dark theme is blacker than our surfaces (a diffs theme from Vuetify's colours); tree and code
      render only in the browser (SSR them via `@pierre/trees/ssr`, `@pierre/diffs/ssr` for first paint)

Memory, measured with the three test repos: 106 MB idle. Under load V8 grows its heap to ~300 MB because it may, not
because it keeps anything: with `--max-old-space-size=96` the same 80 requests end at 175 MB and work the same.

Gotchas found on the way (also in CLAUDE.md):

- `/:owner/:repo` itself matched only the parent page, not the code page's optional catch-all: the code page has an
  alias for it.
- A `.client.vue` component's `onMounted` runs before its element exists when it hydrates on a page's first load:
  the wrappers set up in a function ref instead.
- A link inside a link (a `v-list-item :to` with a `v-btn :to` in it) is invalid HTML; the browser splits it and
  hydration fails.
- Dates render from git's own timestamp (the author's clock), not converted: the server's and the browser's time
  zones can differ.

### Phase 2: Users and hosting

- [ ] SQLite + Prisma: users, sessions, repos, collaborators, tokens, SSH keys
- [ ] Sign up/in with email and password (scrypt, from TIM's `server/utils/password.ts`), session cookie, optional TOTP
      (TIM's `totp.ts`); OAuth (GitHub, Google) later
- [ ] First user becomes admin; open or closed registration
- [ ] Create, rename, transfer, delete repos; public/private; description and topics
- [ ] Clone/fetch/push over HTTP, signed in with password or a personal access token (Basic auth)
- [ ] Permissions: owner and collaborators (read/write/admin)
- [ ] Personal access tokens (scoped, stored hashed) and the settings pages
- [ ] Import from a URL (`git clone --mirror`, e.g. from GitHub)

### Phase 3: SSH

- [ ] `ssh2` server on :2222 with users' keys from the DB, running upload-pack/receive-pack
- [ ] Host key created on first start in `DATA_DIR`

### Phase 4: Pull requests and code review

- [ ] Compare branches (merge base, `CodeView`)
- [ ] Pull requests: description, commits, files changed; open/merged/closed; `refs/pull/N/head`; drafts
- [ ] Review: line comments as diffs line annotations, threads, ```` ```suggestion ```` blocks, resolve, approve or
      request changes, "viewed" per file
- [ ] Merge, squash or rebase via `merge-tree`; conflicts shown with `UnresolvedFile`; delete branch after merge
- [ ] Branch protection: no force-push, required approvals, required checks (pre-receive hook)

### Phase 5: Issues

- [ ] Issues: markdown, labels, milestones, assignees, @mentions, `#12` links, "Fixes #12" closes it on merge
- [ ] Markdown editor with preview; paste or drop images (stored in `DATA_DIR/uploads`)

### Phase 6: Editing in the browser

- [ ] Edit a file (`@pierre/diffs/edit`) and commit to the branch or to a new branch with a PR
- [ ] Create, rename, delete and upload files (trees context menu and drag/drop)

### Phase 7: Activity, notifications, webhooks

- [ ] Activity feed; watch/unwatch; in-app notifications; email over SMTP
- [ ] Webhooks: GitHub-compatible JSON (so existing tools work), Discord/Slack formats, delivery log with redeliver

### Phase 8: CI/CD

- [ ] Commit status API and checks on PRs, for an external CI (Woodpecker, Drone, Jenkins) that listens to webhooks
- [ ] Later, maybe: accept Forgejo Actions runners, which run GitHub Actions YAML. Most value, most work

### Phase 9: Extras, as needed

- Releases with files; Git LFS; pull mirrors (scheduled with Nitro tasks) and push mirrors
- Code search with `git grep` (an index such as zoekt only if that gets too slow)
- Organizations and teams; wiki (a second repo per repo, as GitHub)
- Admin: users, repos, disk use, scheduled `git maintenance`
- i18n (@nuxtjs/i18n, as TIM); public REST API with docs

### Ops (with Phase 2, or when you ask)

- Image and compose file (Phase 0 box), config through `NUXT_*` env (`DATA_DIR`, `BASE_URL`, `SSH_PORT`, `SMTP_*`)
- Backups: `sqlite3 app.db ".backup …"` plus the repos folder (restic/rsync); repos are plain git
- Health endpoint, logs

## To decide

My recommendation first; tell me if you want otherwise.

1. **Name**: the UI says "Git" for now.
2. **Database**: SQLite (one file, no extra container, plenty for a team) rather than Postgres. Prisma either way, so
   moving later is a schema provider change plus a data copy.
3. **SSH**: embedded `ssh2` rather than OpenSSH in the container with `AuthorizedKeysCommand` (Gitea's way: two
   processes and a callback script).
4. **CI**: external CI through webhooks and the status API first (Phase 8), Actions runners only if you miss them.
5. **Users**: multi-user from Phase 2 on, even if it's only you at first; it shapes the URLs and permissions.

## How we work

- One phase, or one box of it, per session. Done means `pnpm lint`, `pnpm typecheck` and `pnpm build` pass and it was
  tried in the browser.
- Tick boxes and record decisions here; conventions live in `CLAUDE.md`.
