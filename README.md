# self-hosted-git

A lightweight self-hosted git forge with a modern UI: Nuxt 4, Vuetify 4, [trees](https://trees.software) and
[diffs](https://diffs.com). Plan and progress: [docs/plan.md](docs/plan.md).

## Develop

Needs Node 26 (`nvm use`), pnpm via corepack (`corepack enable`) and git ≥ 2.38.

```sh
pnpm install
pnpm dev        # http://localhost:3000
pnpm lint       # pnpm lint:fix to fix
pnpm typecheck
pnpm build && node .output/server/index.mjs
```
