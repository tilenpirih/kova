<div align="center">
<a name="readme-top"></a>

<img src="docs/kova.svg" width="112" alt="Kova">

# Kova

<h3>A lightweight self-hosted git forge with a UI people enjoy using</h3>

Code, pull requests with review, issues on boards and time tracking, run by one Node process, the `git` binary and
one SQLite file. No Redis, no Postgres, no search cluster: one container and one folder to back up. The name is
Slovene: _kovati_, to forge.

<br/>

[![License][badge-license]][license] &nbsp;
[![Nuxt][badge-nuxt]][nuxt] &nbsp;
[![Vuetify][badge-vuetify]][vuetify] &nbsp;
[![SQLite][badge-sqlite]][node-sqlite] &nbsp;
[![Docker][badge-docker]](#run-it)

<br/>

[Website](https://kova.tilenpirih.com) &middot; [Why Kova](#why-kova) &middot; [Features](#feature-tour) &middot;
[Run it](#run-it) &middot;
[Configuration](#configuration) &middot; [Develop](#develop) &middot; [Architecture](#architecture) &middot;
[FAQ](#faq) &middot; [Contributing](#contributing)

</div>

<br/>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/media/code-light.webp">
  <img src="docs/media/code.webp" alt="A file in Kova: the repository's tree beside highlighted code">
</picture>

<p align="center">
  <sub><b>Browsing code</b> &middot; the whole repository's tree beside the file, highlighted, with blame, history
  and editing a click away. This is Kova's own source, in the demo.</sub>
</p>

> [!NOTE]
> Kova is young and moves fast: read the [release notes](https://github.com/tilenpirih/kova/releases) before you
> upgrade, and the plan and progress live in [docs/plan.md](docs/plan.md). Try it on something you can lose before you
> trust it with something you can't.

<br/>

<details>
<summary><kbd>Table of contents</kbd></summary>

<br/>

- [Why Kova](#why-kova)
- [Feature Tour](#feature-tour)
  - [Code](#code)
  - [Pull requests](#pull-requests)
  - [Issues, boards and time](#issues-boards-and-time)
  - [People and hosting](#people-and-hosting)
  - [Around it](#around-it)
- [Run it](#run-it)
- [Configuration](#configuration)
  - [Sign-in with other accounts](#sign-in-with-other-accounts)
  - [Backups](#backups)
- [CI](#ci)
- [Develop](#develop)
  - [Demo data](#demo-data)
- [Architecture](#architecture)
- [Tests](#tests)
- [FAQ](#faq)
- [Contributing](#contributing)
- [Acknowledgements](#acknowledgements)
- [License](#license)

</details>

<br/>

## Why Kova

GitLab needs gigabytes of RAM and a fleet of services; Gitea and Forgejo are light but look and feel dated. Kova is
lighter than both, with a UI you don't mind spending the day in.

- **Light.** One Node process spawns `git` for everything git does and keeps the rest in one SQLite file. Under
  80 MB of RAM idle; the image caps the heap at 192 MB.
- **Plain git on disk.** Repositories are ordinary bare repos in a folder. Stop Kova and they still clone; copy one in
  and it shows up, ready to adopt.
- **A modern UI.** Vuetify 4 (Material 3), a virtualized file tree from [trees][trees] and a real diff viewer from
  [diffs][diffs]: thousands of files and long diffs stay smooth. ⌘K goes anywhere, and phones get their own layouts.
- **Work tracking included.** Boards per repository and per organization, a stopwatch, time reports with an hourly
  rate. What small teams usually bolt on with another tool.
- **GitHub's shapes.** GitHub's URLs, its webhook JSON and its commit status API, so the CI and chat integrations you
  already have keep working.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## Feature Tour

<table>
<tr>
<td width="33%" valign="top">

**Read and write code**

A file tree for the whole repository, highlighted files, blame, history, commits as split or unified diffs, code
search. Edit, create, upload, rename and move files in the browser, as a commit or a pull request.

</td>
<td width="33%" valign="top">

**Review and merge**

Line comments, suggested changes to apply, pending reviews, approvals. Merge, squash or rebase without a worktree,
conflicts resolved in the browser, protected branches enforced on every push.

</td>
<td width="33%" valign="top">

**Plan and track**

Issues with labels, milestones and several assignees; a kanban board per repository and per organization; a
stopwatch in the header and time reports by person, issue, repository or day.

</td>
</tr>
</table>

<table>
<tr>
<td width="50%" align="center">
<img src="docs/media/commit.webp" width="100%" alt="A commit's split diff beside its changed files"><br/>
<sub><b>Commits</b> &middot; the changed files as a tree beside every diff, split or unified, with comments on
lines.</sub>
</td>
<td width="50%" align="center">
<img src="docs/media/pull.webp" width="100%" alt="A pull request's conversation with an approval"><br/>
<sub><b>Pull requests</b> &middot; the conversation, reviews and their verdicts, and time tracked on the work
itself.</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<img src="docs/media/review.webp" width="100%" alt="A comment thread under a changed line"><br/>
<sub><b>Review</b> &middot; threads under the lines they are about, sent one at a time or as one review.</sub>
</td>
<td width="50%" align="center">
<img src="docs/media/checks.webp" width="100%" alt="A CI run's jobs, steps and log"><br/>
<sub><b>CI</b> &middot; GitHub Actions workflows on your own runners: each job's steps and their log, live.</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<img src="docs/media/board.webp" width="100%" alt="A repository's kanban board"><br/>
<sub><b>Board</b> &middot; drag cards between columns, with labels, people and time spent against the
estimate.</sub>
</td>
<td width="50%" align="center">
<img src="docs/media/issues.webp" width="100%" alt="The issue list of a project with 2,400 issues"><br/>
<sub><b>Issues</b> &middot; three years and 2,400 issues of history, filtered and paged on the server.</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<img src="docs/media/time.webp" width="100%" alt="The time report with a stopwatch running"><br/>
<sub><b>Time</b> &middot; a running stopwatch, then the month by person, with an hourly rate and a CSV
export.</sub>
</td>
<td width="50%" align="center">
<img src="docs/media/palette.webp" width="100%" alt="The command palette searching for pull"><br/>
<sub><b>⌘K</b> &middot; jump to a file, branch, repository or page, or search the code, from anywhere.</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<img src="docs/media/home.webp" width="100%" alt="The home page's activity feed"><br/>
<sub><b>Home</b> &middot; what happened in the repositories you watch, your organizations beside it.</sub>
</td>
<td width="50%" align="center">
<img src="docs/media/themes.webp" width="100%" alt="The theme picker in settings, in the light theme"><br/>
<sub><b>Themes</b> &middot; eleven, each with a light and a dark side; the site picks one, anyone may pick their
own.</sub>
</td>
</tr>
</table>

<table>
<tr>
<td width="20%" align="center"><img src="docs/media/phone-repo.webp" width="100%" alt="A repository on a phone"></td>
<td width="20%" align="center"><img src="docs/media/phone-code.webp" width="100%" alt="A file on a phone"></td>
<td width="20%" align="center"><img src="docs/media/phone-board.webp" width="100%" alt="The board on a phone"></td>
<td width="20%" align="center"><img src="docs/media/phone-issue.webp" width="100%" alt="An issue on a phone"></td>
<td width="20%" align="center"><img src="docs/media/phone-time.webp" width="100%" alt="Time tracking on a phone"></td>
</tr>
<tr>
<td colspan="5" align="center"><sub><b>On a phone</b> &middot; navigation along the bottom, tabs that scroll,
board columns that snap. Installable as an app.</sub></td>
</tr>
</table>

<sub>Screenshots from the demo data (`pnpm seed`): made-up people and organizations, and Kova's own repository.</sub>

<br/>

### Code

| Capability    | Detail                                                                                                                                                                                                                                                                                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **File tree** | The whole repository at a commit, virtualized and searchable; 4,000 files load in about 25 ms                                                                                                                                                                                                                                                                     |
| **Files**     | Highlighted, line links (`#L10-L20`) and permalinks, blame (past the commits in `.git-blame-ignore-revs`), history, raw and download, images, videos, sounds and PDFs; READMEs and other Markdown rendered, with Mermaid diagrams, math, footnotes and a menu of their headings; Jupyter notebooks as pages, CSV files as tables; the repository's license, named |
| **History**   | Commits grouped by day, searched by word, SHA or author; a file's across renames; a commit's changed files as a tree beside all its diffs, split or unified; comments on its lines; signed ones (SSH, GPG) verified; the branches and tags one is in, cherry-picked or reverted in the browser; insights: commits a week and who made them                        |
| **Refs**      | Branches and tags with ahead/behind, renamed or compared (any two branches, tags or commits), archives to download, releases with files, download counts and notes written from what was merged; merged branches cleared at once                                                                                                                                  |
| **Search**    | ⌘K for files, branches, issues, repositories, people and settings; code search in one repository or all you can see (`git grep`), only in the files you name with `path:`                                                                                                                                                                                         |
| **Editing**   | Edit, create, upload, rename, move and delete files, by the tree's context menu or dragging in it; one commit, to the branch or to a new one with a pull request                                                                                                                                                                                                  |

### Pull requests

| Capability             | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Compare**            | Any two branches, or a fork's (`owner:branch`): commits, files, whether it merges cleanly; a push answers with the link that opens the pull request, and makes a repository that isn't there                                                                                                                                                                                                                                                                                              |
| **Review**             | Approve or ask for changes; line comments in threads, resolved when done; ` ```suggestion ` blocks applied with a click, or several as one commit; pending reviews sent at once; files marked viewed, and all changes or only those since your last review; changes of spaces hidden at a click, generated files (lock files, `linguist-generated`) folded; changed pictures side by side or swiped; reviewers asked, by you or by `CODEOWNERS`; a review of someone who's away dismissed |
| **Merge**              | Merge, squash or rebase without a worktree (`merge-tree`, `commit-tree`, `replay`); the branch moves only if nobody pushed meanwhile; or set it to merge by itself once its approvals and checks are in; a branch behind its base brought up to date from the page; which of these, and whether the branch goes with it, is the repository's to say; the commit's message yours to change                                                                                                 |
| **Conflicts**          | Resolved in the browser, each conflict kept from one side or both, then one merge of the base into the head branch; binary files still locally                                                                                                                                                                                                                                                                                                                                            |
| **Forks**              | Your own copy under you or an organization, hardlinked so it takes no room until it changes; its pull requests follow its pushes, and their CI runs without secrets, once someone who can write allows it                                                                                                                                                                                                                                                                                 |
| **Protected branches** | Who may push and merge, approvals needed (again after a push, code owners' too), threads resolved, up to date with the base, force-push and deletion, patterns like `release/*`, required status checks; protected tags; enforced on HTTP and SSH pushes alike                                                                                                                                                                                                                            |

### Issues, boards and time

| Capability       | Detail                                                                                                                                                                                                                                                                                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Issues**       | Markdown with a toolbar, task lists, suggestions for @ and #, and a preview; labels, milestones, due dates (told the day before), several assignees, reactions, pictures and videos pasted or dropped in; templates and forms (GitHub's); blocked by others, confidential, repeating, pinned; conversations locked, spam deleted; many changed at once |
| **Boards**       | A kanban board per repository and one per organization across its repositories; drag and drop that works by touch too; columns load as they scroll, for years of issues                                                                                                                                                                                |
| **Time**         | A stopwatch per person (in the header too), time typed in as from–to or a duration, estimates against time spent                                                                                                                                                                                                                                       |
| **Reports**      | This or last week or month, the last 30 days, this year; by person, issue, repository or day; an hourly rate; CSV; filters in the URL to bookmark                                                                                                                                                                                                      |
| **From commits** | "Fixes #12" in a commit closes the issue once it reaches the default branch                                                                                                                                                                                                                                                                            |

### People and hosting

| Capability       | Detail                                                                                                                                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Git**          | Clone, fetch and push over HTTPS (protocol v2, partial clones) and SSH, with a password, an access token (everything, repositories only or reading only; until a day) or an SSH key; deploy keys and tokens for a repository or an organization; Git LFS on both, from the browser and with imports too |
| **People**       | Users and organizations with teams, a members' base role, collaborators (read, write, maintain, admin), invites by email, accounts turned off                                                                                                                                                           |
| **Sign-in**      | Passwords, two-factor codes (TOTP), passkeys, LDAP, sign-in with GitHub, Google or any OpenID Connect provider; two-factor required of everyone or of admins if you say so; sessions to see and sign out; the password again before another way in; an email when one changes                           |
| **Repositories** | Create, from a template or with an import from a URL; migrate from GitHub, GitLab, Gitea, Forgejo or another Kova; keep an import as a pull mirror, push mirrors to GitHub or anywhere; rename, transfer, archive, star, topics                                                                         |
| **Admin**        | The site's name, logo and theme; who may sign up, an announcement on every page; users and invites; repositories by size with Optimize (`git gc`); bare repos found on disk to adopt; audit log                                                                                                         |

### Around it

| Capability          | Detail                                                                                                                                                                                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Activity**        | A feed of what happened in the repositories you watch, and on each profile, with a calendar of the year; Atom feeds of a repository's releases and commits                                                                                                       |
| **Notifications**   | An inbox for mentions (yours or your team's, `@acme/backend`), assignments and news in what you opened, commented on or watch, filtered by reason or repository, and email if you want it                                                                        |
| **Webhooks**        | GitHub's JSON and headers (Gitea's too), signed, for pushes, issues, pull requests, releases and CI runs of a repository or a whole organization, with a delivery log and redelivery; or chat messages for Slack, Mattermost, Rocket.Chat and Discord            |
| **CI**              | GitHub Actions workflows run by act_runner or Forgejo's runner: matrices, needs, secrets (a repository's or a whole organization's), artifacts, logs live and in colour, re-runs, schedules, `concurrency` groups; results as checks, and a badge for the README |
| **Commit statuses** | GitHub's API for an outside CI to report to; shown on pull requests, commits and commit lists                                                                                                                                                                    |
| **Wiki**            | Per repository, markdown pages with `[[links]]` and history, a git repository of its own to clone and push                                                                                                                                                       |
| **API**             | The JSON API the pages use, described as OpenAPI at `/api/openapi.json` ([docs/api.md](docs/api.md))                                                                                                                                                             |
| **AI assistants**   | An MCP server at `/api/mcp`: Claude Code, Cursor and the like read code, CI logs, issues and pull requests, and write, review and merge as you, with a token                                                                                                     |
| **Your way**        | English or Slovenian; light, dark or as the device; eleven themes; your time zone and date and time formats; keyboard shortcuts (`?` lists them)                                                                                                                 |

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## Run it

One container (`ghcr.io/tilenpirih/kova`, amd64 and arm64); everything to back up is the `/data` volume:

```sh
curl -O https://raw.githubusercontent.com/tilenpirih/kova/main/compose.yaml
docker compose up -d   # http://localhost:3000, git over SSH on port 2222
```

The first account to register becomes the site admin. Settings come from the environment; compose.yaml has them
commented. Upgrading is `docker compose pull && docker compose up -d`: the database is copied before its schema
changes. [docs/deploy.md](docs/deploy.md) has the rest: HTTPS with Caddy or nginx, SSH on port 22, backups, going back
a version, running without Docker.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## Configuration

| Variable               | What                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `NUXT_DATA_DIR`        | Where `app.db`, `repos/` and `uploads/` live (`/data` in the image)                         |
| `NUXT_PUBLIC_SSH_PORT` | git over SSH listens here and clone URLs show it; `0` turns SSH off                         |
| `NUXT_BASE_URL`        | The address links in emails and webhooks use (else the one an admin last opened it at)      |
| `NUXT_SMTP_URL`        | `smtp://user:password@host:587` (`smtps://` for TLS from the start): notifications by email |
| `NUXT_SMTP_FROM`       | The sender, e.g. `Git <git@example.com>`                                                    |
| `KOVA_WORKERS`         | Processes serving at once, up to one per core (default 1); see docs/deploy.md               |

`/api/health` answers when the database and git do (the image's health check uses it). Every six hours each
repository gets `git maintenance run --auto`; pull mirrors fetch every hour; push mirrors get each change a few seconds
after it lands (a failed one tries again hourly).

### Sign-in with other accounts

People can sign in with GitHub, Google or any OpenID Connect provider (GitLab, Microsoft Entra, Keycloak, Authentik …)
once you register this site as an app there, as with Gitea and Forgejo: each site has its own app, so there are no
shared keys. The app's redirect (callback) URL is `<your site>/api/auth/oauth/<github|google|oidc>/callback`; set
`NUXT_BASE_URL` behind a proxy so it's the address people use.

| Provider | Where to make the app                                                                   | Settings                                                                                     |
| -------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| GitHub   | github.com → Settings → Developer settings → OAuth Apps → New OAuth App                 | `NUXT_OAUTH_GITHUB_ID`, `NUXT_OAUTH_GITHUB_SECRET`                                           |
| Google   | console.cloud.google.com → APIs & Services → Credentials → OAuth client ID, web app     | `NUXT_OAUTH_GOOGLE_ID`, `NUXT_OAUTH_GOOGLE_SECRET`                                           |
| OpenID   | your provider's admin; the issuer is the URL before `/.well-known/openid-configuration` | `NUXT_OAUTH_OIDC_ISSUER`, `_ID`, `_SECRET`, `_NAME` (the button says "Continue with <name>") |

A new identity gets an account while registration is open (with its verified email). If an account already has that
email, the person signs in with its password and connects the provider in Settings → Security instead, so an email
address alone never opens someone's account. Two-factor sign-in still asks for its code.

### LDAP

People sign in with their directory username (or email) and password, as with Gitea's "LDAP via BindDN": a search
account finds them, then their own password binds as them; Kova keeps no copy of it. Their first sign-in makes their
account, whether sign-up is open or not, so narrow who may in the filter.

| Variable                                                                                | What                                                                                    |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `NUXT_LDAP_URL`                                                                         | `ldap://host:389` or `ldaps://host:636`: with `NUXT_LDAP_BASE`, it turns LDAP on        |
| `NUXT_LDAP_BASE`                                                                        | Where people are, e.g. `ou=people,dc=example,dc=com`                                    |
| `NUXT_LDAP_BIND_DN`, `_BIND_PASSWORD`                                                   | The account that searches (else anonymous)                                              |
| `NUXT_LDAP_FILTER`                                                                      | Finds someone by what they typed: `(\|(uid={login})(mail={login}))`; add `(memberOf=…)` |
| `NUXT_LDAP_USERNAME_ATTRIBUTE`, `NUXT_LDAP_EMAIL_ATTRIBUTE`, `NUXT_LDAP_NAME_ATTRIBUTE` | `uid`, `mail`, `cn` (Active Directory: `sAMAccountName`, `mail`, `displayName`)         |
| `NUXT_LDAP_START_TLS`                                                                   | `true` upgrades `ldap://`; a private CA goes in `NODE_EXTRA_CA_CERTS`                   |

### Backups

Everything is in the data folder: `app.db` (users, issues, pull requests, everything git doesn't know), `repos/`
(plain bare repositories), `uploads/` and the SSH host key. Copy the database with
`docker compose exec kova sqlite3 /data/app.db ".backup /data/app.db.backup"` while Kova runs, then the rest with
restic, rsync or whatever you already use ([docs/deploy.md](docs/deploy.md#backups)).

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## CI

Kova runs GitHub Actions workflows (`.forgejo/workflows`, `.gitea/workflows` or `.github/workflows`, the first that
has any) on runners you start anywhere with Docker: Gitea's **act_runner** or **Forgejo's runner**, which speak the
same protocol. Site administration → Runners has the registration token and the command:

```sh
docker run -d --name kova-runner --restart unless-stopped \
  -v /var/run/docker.sock:/var/run/docker.sock -v kova-runner:/data \
  -e GITEA_INSTANCE_URL=https://git.example.com \
  -e GITEA_RUNNER_REGISTRATION_TOKEN=<token> \
  gitea/act_runner:latest
```

Workflows start on `push` (branch, tag and path filters), `pull_request` (opened, synchronize, reopened, and
ready_for_review and closed where asked for), `release` (once it's published), `workflow_dispatch` ("Run workflow" in
the Actions tab, with its inputs) and `schedule` (cron, in UTC, from the default branch). Matrices, `needs` and job
`if: always()` work, and so do `run-name` and `concurrency`, a workflow's or a job's: one of a group at a time, the
newest waiting for it or, with `cancel-in-progress`, taking its place. `uses:` actions come from GitHub; the job's token
(`github.token`) clones and pushes its repository. Secrets and variables are in repository Settings. Each job's result
is a commit status, so pull requests show it and a protected branch can require it. An organization has secrets and
variables too, for every repository in it and its subgroups; the nearest one of a name wins.

A pull request from a fork runs only once someone with write access allows it (on the pull request or the run, again
after each push), without secrets or variables and with a token that only reads.

Artifacts (`upload-artifact`, `download-artifact`) are kept with the run and listed on its page for a download, 90 days
at most. v3 works as it is; the official v4 refuses any host but GitHub's, so use a fork that speaks Gitea's protocol:

```yaml
- uses: actions/upload-artifact@v3 # or, for v4:
- uses: christopherhx/gitea-upload-artifact@v4 # and christopherhx/gitea-download-artifact@v4
```

An outside CI (Woodpecker, Drone, Jenkins …) works too: it learns about pushes and pull requests from a webhook
(repository Settings → Webhooks: GitHub's JSON and headers, signed with `X-Hub-Signature-256`) and reports back as
GitHub's commit statuses, with an access token (Settings → Tokens, for repositories only) of someone with write access:

```sh
curl -X POST https://git.example.com/api/repos/acme/website/statuses/$SHA \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"state": "success", "context": "ci/build", "description": "Built in 42 s", "target_url": "https://ci.example.com/7"}'
```

States: `pending`, `success`, `failure`, `error`. They show on pull requests, commits and commit lists; a protected
branch can require contexts to say `success` before a pull request merges into it.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## AI assistants (MCP)

Kova answers the Model Context Protocol at `<your site>/api/mcp`, with a personal access token (Settings → Tokens, which
also shows this line ready to paste):

```sh
claude mcp add --transport http kova https://git.example.com/api/mcp --header "Authorization: Bearer $TOKEN"
```

The assistant can then read and search code, commits, branches, issues and pull requests (with their diffs) and CI runs
with their logs; open and change issues, comment, commit files without a clone, open pull requests, review and merge
them, as you and with your access. Notifications and webhooks go out as when you do it
in the browser. With a token made for reading only it is offered the tools that look, and nothing it sends changes
anything.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## Develop

Needs Node 26 (`nvm use`), pnpm through corepack (`corepack enable`) and a recent git: merges need 2.38 or newer,
rebase merges use `git replay`, which is newer still.

```sh
pnpm install
pnpm dev        # http://localhost:3000; the first account you register is the site admin
pnpm test       # node:test, test/
pnpm lint       # pnpm lint:fix to fix
pnpm typecheck
pnpm build && node .output/server/index.mjs
```

Everything lives in `data/` (or `$NUXT_DATA_DIR`): `app.db` (SQLite) and the bare repositories in
`repos/<owner>/<name>.git`. A bare repo copied in shows up under Site administration → Repositories, to adopt.

### Demo data

```sh
pnpm seed --reset   # into data-demo/ (never data/), wiping it first
pnpm dev:demo       # http://127.0.0.1:3001 (SSH on 2223), next to pnpm dev (SSH on 2222)
```

Users in different organizations and roles, repositories with history and branches, issues on boards (several with more
than one person on them), and three months of tracked time, so "last month" in the time report is a full one.
acme/website has pull requests (one approved and ready to merge, a draft, one merged) with an outside CI's checks, a
protected `main` that takes changes only through them, milestones and a release. acme/kova (this project's own history) has three years of issues, 2,400 of them, most
closed: the board and the lists as a long-running project has them. Every account's password is `demo-password`
(scripts/seed.ts):

| User         | Who                                               |
| ------------ | ------------------------------------------------- |
| mira         | site admin                                        |
| alice        | owns the acme organization                        |
| bob          | acme member; his stopwatch is running             |
| carol        | in acme and globex                                |
| dave         | owns globex                                       |
| frank        | globex member                                     |
| erin         | in no organization; collaborator on acme/website  |
| gregor, hana | acme members                                      |
| ivan         | globex member who left: his account is turned off |
| jana         | globex member                                     |

Open the demo at `127.0.0.1`, not `localhost`: browsers share cookies between ports of one host, so signing in on one
server would sign you out of the other.

A video tour of all of it, on the same data: `scripts/demo-video/env.sh record` builds the current code, seeds a
folder of its own, runs it on :3003 and records every chapter with Playwright
(`scripts/demo-video/.work/out/kova-tour.mp4`, captions in a band under it); `env.sh pretty` composes the film with
HyperFrames (`kova-tour-hf.mp4`, 1080p or `RES=4k`, and its chapters for a YouTube description): pages turned
sideways, a narrator reading the captions (Kokoro, offline; `VOICE=` picks another) over a quiet bed of music, clicks
and keys you hear. The trailer follows one bug from its issue to its release, cut to a track's beat, between a room at
night and the same one in the morning (modelled in Blender, `room/`): `env.sh build`, then
`node scripts/demo-video/journey.mjs` records it (with real CI) and `CUT=home env.sh trailer` composes it; earlier cuts
are in `cuts/`. `journey.mjs shots` takes this README's screenshots. The music is CC BY (Jamendo, incompetech.com): the
credit lines are written beside each film. It needs ffmpeg, Chromium, uv (for the voice's Python), git-lfs and Docker
(the tour's CI runs on act_runner); `data-demo/` and the dev servers stay untouched.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## Architecture

```mermaid
flowchart LR
  Browser["Browser"] -->|HTTP| Web
  Client["git client"] -->|smart HTTP| Web
  Client -->|SSH| Ssh

  subgraph Kova["One Node process: Nuxt 4 and Nitro"]
    Web["Pages (SSR), JSON API,<br/>git smart HTTP"]
    Ssh["SSH server (ssh2)"]
    Jobs["Pull mirrors,<br/>git maintenance"]
  end

  Web -->|spawn| Git["git"]
  Ssh -->|spawn| Git
  Jobs -->|spawn| Git
  Git --> Repos[("repos/owner/name.git<br/>bare repositories")]
  Web --> Db[("app.db<br/>SQLite")]
  Web -->|webhooks, email| Out["CI, chat, SMTP"]
```

Git is the source of truth for code; SQLite holds what git doesn't know (people, permissions, issues, pull requests,
comments). Merges run without a worktree: `git merge-tree --write-tree` gives the merged tree or the conflicts, then
`git commit-tree`, and `git update-ref` with the old SHA, so a branch that moved meanwhile fails instead of losing a
push.

<details>
<summary><kbd>Stack and repo layout</kbd></summary>

<br/>

**Stack**

- **App:** Nuxt 4 (SSR) and Nitro: the UI, the JSON API and git's HTTP protocol in one process (or one per core,
  `KOVA_WORKERS`)
- **UI:** Vuetify 4, UnoCSS, [trees][trees] for the file tree, [diffs][diffs] for code and diffs (Shiki), Pinia
- **Git:** the `git` CLI, spawned
- **Database:** SQLite through Node's built-in `node:sqlite`, plain SQL, no ORM
- **SSH:** an embedded `ssh2` server, keys straight from the database, with a small patch
  ([patches/](patches/ssh2.patch)) for the post-quantum key exchange today's OpenSSH asks for

**Repo layout**

```
app/
  pages/           GitHub's URLs: /owner/repo, /blob/…, /commit/…, /pull/…
  components/      the UI; .client.vue wrappers around trees and diffs
  composables/     useColorScheme, useDragSort …
server/
  api/             the JSON API
  middleware/      git smart HTTP (git.ts), request context and cross-site checks
  plugins/         the SSH server, pull mirrors, scheduled git maintenance
  routes/          raw files, archives, release downloads, avatars, the site's logo and manifest
  utils/           git.ts (every git call), pulls.ts (merging, protection),
                   events.ts (activity, notifications, webhooks), db.ts
  db/              migrations.ts: the schema
shared/            types and themes both sides use
scripts/seed.ts    demo data
test/              node:test
docs/plan.md       the plan: phases, decisions, what's next
```

Notes for anyone changing the server:

- **Every git call goes through `server/utils/git.ts`.** Spawned with an argument array, never a shell string, user
  config ignored, literal pathspecs. `--end-of-options` before refs that came from a user and `--` before paths, or a
  branch named `--upload-pack=…` becomes an option.
- **Every push goes through `receivePackHook`**, over HTTP and SSH alike: branch protection is its pre-receive hook.
- **Anything that moves a branch calls `refMoved`** (push, merge, web edit, applied suggestion, resolved conflicts,
  mirror fetch): it feeds activity, notifications and webhooks, and closes "Fixes #12" issues.
- **The schema changes by a new entry in `server/db/migrations.ts`**, never by editing one that shipped.

[CLAUDE.md](CLAUDE.md) has the rest of the conventions.

</details>

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## Tests

Node's own test runner, no framework:

```sh
pnpm test        # node:test over test/*.test.ts
pnpm test:e2e    # e2e/, against the built server (pnpm build first)
pnpm lint
pnpm typecheck
```

`test/git.test.ts` runs the git layer against real repositories: refs with slashes, nothing in a URL that git would
read as an option or a revision, literal paths, repo names that stay inside the data folder, blame, SSH commands,
merges, conflicts and rebases without a worktree, branch patterns and the pre-receive hook, code search, committing
files without a worktree, imports from public addresses only. The others cover two-factor codes against the RFC's
test vectors, suggestion blocks, chat messages for webhooks, durations as people type them, and the themes.

`e2e/` starts the built server on an empty data folder and uses it as people and programs do: it asks every endpoint as
a stranger and as someone who may only read, tries to get a change into a protected branch without its approval, runs
CI through a stand-in runner (a fork's too, which must get no secrets), and clones and pushes with the real git over
HTTP and SSH. `KOVA_WORKERS=4 pnpm test:e2e` does it all on four workers.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## FAQ

**How is it different from Gitea or Forgejo?**
Same idea, a light forge you host yourself. Kova spends its effort on the UI, and has boards and time tracking built
in. It measures lighter too: under two thirds of their memory idle, and git/git pushes in about a quarter of the time
([the comparison](https://kova.tilenpirih.com/compare)). Gitea and Forgejo have years in production and package
registries.

**Does it run CI?**
Yes, on runners you add (act_runner or Forgejo's runner, in Docker on any machine): GitHub Actions workflows, results as
checks on commits and pull requests ([CI](#ci)). An outside CI that listens to webhooks works too.

**Can I move my repositories in, or out?**
Yes. Migrate from GitHub, GitLab, Gitea, Forgejo or another Kova (issues, pull requests, labels, milestones and
releases too), import from a URL (with a token for a private one), or copy bare repos into the data folder and adopt
them. Out is the same: they are plain git, and a push mirror keeps a copy elsewhere up to date, Git LFS files too.
Everything that isn't git (issues, pull requests, comments, tracked time, releases) downloads as one file of JSON lines
from the repository's settings ([what's in it](docs/api.md#an-export)), and `app.db` opens in any SQLite tool.

**Why SQLite and not Postgres?**
One file next to the repositories, through Node's built-in `node:sqlite`: no server, no native module, nothing to
tune. Running on several nodes is not a goal.

**Will it scale to my company?**
If one machine is enough, very likely, and one machine goes a long way. On 4 cores with the git/git repository, one
Kova process served 40 of its heaviest pages a second (about 400 people reading code at the same moment) in under
300 MB of RAM; by GitLab's own sizing that's the traffic of some 8,500 users. `KOVA_WORKERS=4` puts every core to
work: nearly twice the pages, ~12,500 by that yardstick. Those are a synthetic test's ceilings, so leave room;
[docs/deploy.md](docs/deploy.md#more-people-workers) has the table and how they were measured. What Kova doesn't do:
several machines behind a load balancer, SAML (OpenID Connect covers Keycloak, Entra and Authentik), runner
fleets, package registries. That's GitLab's ground.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## Contributing

[Issues][issues] and pull requests are welcome.

1. Fork, then follow [Develop](#develop); `pnpm seed` gives you data to try things on.
2. Branch, make the change, and keep `pnpm lint`, `pnpm typecheck` and `pnpm test` passing.
3. Try it in the browser, on a phone width too, and in both light and dark.
4. Open a pull request saying what changed and why, with a screenshot for anything visual.

[docs/plan.md](docs/plan.md) has what's planned, and [CLAUDE.md](CLAUDE.md) the conventions: how git is called, where
events go, styling, dates.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## Acknowledgements

- **[trees][trees] and [diffs][diffs]** by Pierre: the file tree and the code and diff views, the heart of the UI.
- **[Nuxt][nuxt]**, **[Vuetify][vuetify]**, **[UnoCSS](https://unocss.dev/)**: the app and its look.
- **[git](https://git-scm.com/)**: `merge-tree`, `replay` and friends do the hard parts without a worktree.
- **[ssh2](https://github.com/mscdex/ssh2)**: the SSH server inside the same process.
- **[Material Color Utilities](https://github.com/material-foundation/material-color-utilities)**: a whole Material 3
  theme from one colour.
- **Catppuccin, Nord, Tokyo Night, Rosé Pine, Gruvbox, Solarized and Dracula**: the palettes the themes are after.
- **GitHub, Gitea and Forgejo**: the URLs, webhook payloads and status API Kova speaks, so existing tools just work.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

## License

[AGPL-3.0-or-later][license] © Kova contributors.

You may run, change and share Kova. If you run a changed version for others to use over a network, offer them its
source. Components it depends on keep their own licenses.

<br/>

<div align="center">
<img src="docs/kova.svg" width="40" alt="">
<br/><br/>
<sub>Plain git underneath. &middot; <a href="#readme-top">&#9650; back to top</a></sub>
</div>

<!-- links -->

[issues]: https://github.com/tilenpirih/kova/issues
[license]: LICENSE
[trees]: https://trees.software
[diffs]: https://diffs.com
[nuxt]: https://nuxt.com/
[vuetify]: https://vuetifyjs.com/
[node-sqlite]: https://nodejs.org/api/sqlite.html

<!-- badges -->

[badge-license]: https://img.shields.io/badge/license-AGPL--3.0-2F6BDB?style=for-the-badge&labelColor=1a1a1a
[badge-nuxt]: https://img.shields.io/badge/Nuxt-4-00DC82?style=for-the-badge&logo=nuxt&logoColor=white&labelColor=1a1a1a
[badge-vuetify]: https://img.shields.io/badge/Vuetify-4-1867C0?style=for-the-badge&logo=vuetify&logoColor=white&labelColor=1a1a1a
[badge-sqlite]: https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?style=for-the-badge&logo=sqlite&logoColor=white&labelColor=1a1a1a
[badge-docker]: https://img.shields.io/badge/Docker-one%20container-2496ED?style=for-the-badge&logo=docker&logoColor=white&labelColor=1a1a1a
