# self-hosted-git

A lightweight self-hosted git forge with a modern UI: Nuxt 4, Vuetify 4, [trees](https://trees.software) and
[diffs](https://diffs.com). Plan and progress: [docs/plan.md](docs/plan.md).

## Develop

Needs Node 26 (`nvm use`), pnpm via corepack (`corepack enable`) and git ≥ 2.38.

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

## Demo data

```sh
pnpm seed --reset   # into data-demo/ (never data/), wiping it first
pnpm dev:demo       # http://127.0.0.1:3001 (SSH on 2223), next to pnpm dev (SSH on 2222)
```

Users in different organizations and roles, repositories with history and branches, issues on boards (several with more
than one person on them), and three months of tracked time, so "last month" in the time report is a full one.
acme/website has pull requests (one approved and ready to merge, a draft, one merged) and a protected `main` that takes
changes only through them. Every account's password is `demo-password` (scripts/seed.ts):

| User         | Who                                              |
| ------------ | ------------------------------------------------ |
| mira         | site admin                                       |
| alice        | owns the acme organization                       |
| bob          | acme member; his stopwatch is running            |
| carol        | in acme and globex                               |
| dave         | owns globex                                      |
| frank        | globex member                                    |
| erin         | in no organization; collaborator on acme/website |
| gregor, hana | acme members                                     |
| ivan, jana   | globex members                                   |

Open the demo at `127.0.0.1`, not `localhost`: browsers share cookies between ports of one host, so signing in on one
server would sign you out of the other.
