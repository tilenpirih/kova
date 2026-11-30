# <img src="docs/kova.svg" alt="" width="36" align="top"> Kova

A lightweight self-hosted git forge with a modern UI: Nuxt 4, Vuetify 4, [trees](https://trees.software) and
[diffs](https://diffs.com). The name is Slovene: _kovati_, to forge. Plan and progress: [docs/plan.md](docs/plan.md).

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

## Run it

One container; everything to back up is the `/data` volume (the repositories are plain bare git repos):

```sh
docker compose up -d   # http://localhost:3000, git over SSH on port 2222
```

Settings come from the environment (compose.yaml has them commented):

| Variable               | What                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `NUXT_DATA_DIR`        | Where `app.db`, `repos/` and `uploads/` live (`/data` in the image)                         |
| `NUXT_PUBLIC_SSH_PORT` | git over SSH listens here and clone URLs show it; `0` turns SSH off                         |
| `NUXT_BASE_URL`        | The address links in webhooks and emails use (else the one the site was last opened at)     |
| `NUXT_SMTP_URL`        | `smtp://user:password@host:587` (`smtps://` for TLS from the start): notifications by email |
| `NUXT_SMTP_FROM`       | The sender, e.g. `Git <git@example.com>`                                                    |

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

`/api/health` answers when the database and git do (the image's health check uses it). Every six hours each
repository gets `git maintenance run --auto`; pull mirrors fetch every hour.

## CI

A CI server (Woodpecker, Drone, Jenkins …) learns about pushes and pull requests from a webhook (repository Settings →
Webhooks: GitHub's JSON and headers, signed with `X-Hub-Signature-256`) and reports back as GitHub's commit statuses,
with a personal access token (your Settings → Tokens) of someone with write access:

```sh
curl -X POST https://git.example.com/api/repos/acme/website/statuses/$SHA \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"state": "success", "context": "ci/build", "description": "Built in 42 s", "target_url": "https://ci.example.com/7"}'
```

States: `pending`, `success`, `failure`, `error`. They show on pull requests, commits and commit lists; a protected
branch can require contexts to say `success` before a pull request merges into it. Webhooks can also post to Slack
(and Mattermost, Rocket.Chat) or Discord as chat messages.

## Demo data

```sh
pnpm seed --reset   # into data-demo/ (never data/), wiping it first
pnpm dev:demo       # http://127.0.0.1:3001 (SSH on 2223), next to pnpm dev (SSH on 2222)
```

Users in different organizations and roles, repositories with history and branches, issues on boards (several with more
than one person on them), and three months of tracked time, so "last month" in the time report is a full one.
acme/website has pull requests (one approved and ready to merge, a draft, one merged) and a protected `main` that takes
changes only through them. acme/forge (this project's own history) has three years of issues, 2,400 of them, most
closed: the board and the lists as a long-running project has them. Every account's password is `demo-password` (scripts/seed.ts):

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
