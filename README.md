# self-hosted-git

A lightweight self-hosted git forge with a modern UI: Nuxt 4, Vuetify 4, [trees](https://trees.software) and
[diffs](https://diffs.com). Plan and progress: [docs/plan.md](docs/plan.md).

## Develop

Needs Node 26 (`nvm use`), pnpm via corepack (`corepack enable`) and git ≥ 2.38.

Repositories are bare git repos in `data/repos/<owner>/<name>.git` (or `$NUXT_DATA_DIR/repos/…`). To try it with one
you have:

```sh
git clone --bare ~/code/some-project data/repos/me/some-project.git
```

```sh
pnpm install
pnpm dev        # http://localhost:3000
pnpm test       # node:test, test/
pnpm lint       # pnpm lint:fix to fix
pnpm typecheck
pnpm build && node .output/server/index.mjs
```
