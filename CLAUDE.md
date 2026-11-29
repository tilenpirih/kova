# self-hosted-git

A lightweight self-hosted git forge: Nuxt 4, Vuetify 4, UnoCSS, the `git` CLI, `@pierre/trees`, `@pierre/diffs`.
The plan, its phases and open decisions are in `docs/plan.md`: read it before starting a task, tick its boxes when one is
done.

## Commands

Node 26 (`.nvmrc`), pnpm 12 (corepack, `packageManager` in package.json).

- `pnpm dev`, `pnpm build`, `pnpm preview`
- `pnpm lint` (`pnpm lint:fix`) and `pnpm typecheck`: both pass before a task is done

## Conventions (same as ~/Work/TIM)

- @antfu/eslint-config formats everything, no Prettier: no semicolons, single quotes.
- Components in templates in kebab-case: `<v-btn>`, `<repo-tree>`.
- Styling: Vuetify components plus UnoCSS utilities. Vuetify's own utility classes are off (`settings.scss`), so use
  UnoCSS (`flex gap-2 p-4`), the theme colours (`bg-surface-container`, `text-on-surface`) and the type scale
  (`text-title-medium`, `text-medium-emphasis`) from `uno.config.ts`.
- Theme colours live only in `vuetify.config.ts`; UnoCSS picks them up from there.
- Icons: import from `@mdi/js`, pass as `:icon="mdiSourceBranch"`.
- `@pierre/trees` and `@pierre/diffs`: their vanilla classes in `.client.vue` wrappers (`docs/plan.md` has the pattern).
  React is not installed; don't import their `/react` entry points.
- Git: spawn the binary with an argument array, never a shell string; `--end-of-options` before user-supplied refs and
  paths.
- Comments say why, not what. Mark a deliberate shortcut with a `ponytail:` comment naming its limit and the way up.
