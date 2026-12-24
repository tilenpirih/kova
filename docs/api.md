# Kova's API

Everything the pages do goes through a JSON API under `/api`, and scripts can use the same one. Its full description
is OpenAPI 3 at **`<your site>/api/openapi.json`**: open it in any OpenAPI viewer, or generate a client from it. This
page covers what most scripts need.

## Signing in

Make a personal access token in Settings → Tokens and send it with every request:

```sh
curl -H "Authorization: Bearer $TOKEN" https://git.example.com/api/repos
```

`Authorization: token …` (GitHub's form) works too, as does Basic auth with your username and the token as the
password, which is what git itself sends. The token acts as you: it can do what you can, nothing more. Requests that
change something and come from a browser on another site are refused, but scripts send no `Origin` and aren't affected.

Errors come back as JSON with an HTTP status: `{ "statusCode": 404, "message": "Repository not found" }`. A private
repository you can't see is a 404, as if it didn't exist.

## Common calls

| What | Call |
| --- | --- |
| Your repositories, or someone's | `GET /api/repos?owner=acme` (`&subgroups` for its subgroups' too) |
| Create one | `POST /api/repos` `{ "owner": "acme", "name": "site", "private": true }` |
| Import one | `POST /api/repos` `{ "owner": "acme", "name": "site", "importUrl": "https://github.com/acme/site.git" }` |
| Issues | `GET /api/repos/acme/site/issues?state=open&labels=bug,ui&assignee=ana&q=login&page=2` (also `author`, `milestone`, `sort`) |
| Open an issue | `POST /api/repos/acme/site/issues` `{ "title": "…", "body": "…", "assignees": ["ana"] }` |
| Close it, relabel it … | `PATCH /api/repos/acme/site/issues/12` `{ "state": "closed", "labels": [1, 4] }` |
| Change many at once | `POST /api/repos/acme/site/issues/bulk` `{ "numbers": [12, 15], "state": "closed" }` |
| Say what an issue waits for | `POST /api/repos/acme/site/issues/12/blockers` `{ "issue": "acme/api#4" }` |
| Comment | `POST /api/repos/acme/site/issues/12/comments` `{ "body": "Done in #13" }` |
| Pull requests | `GET /api/repos/acme/site/pulls?state=open` |
| Open one | `POST /api/repos/acme/site/pulls` `{ "title": "…", "head": "feature", "base": "main" }` |
| Merge it | `POST /api/repos/acme/site/pulls/13/merge` `{ "method": "squash" }` |
| … or once its approvals and checks are in | `PUT /api/repos/acme/site/pulls/13/auto-merge` `{ "method": "squash" }` |
| Bring its branch up to date with the base | `POST /api/repos/acme/site/pulls/13/update` |
| Compare two branches, tags or commits | `GET /api/repos/acme/site/compare?base=v1.0.0&head=main` |
| Rename a branch | `PATCH /api/repos/acme/site/branches/old-name` `{ "name": "new-name" }` |
| Commit status (outside CI) | `POST /api/repos/acme/site/statuses/<sha>` `{ "state": "success", "context": "ci/build" }` |
| Run a workflow | `POST /api/repos/acme/site/actions/dispatch` `{ "workflow": ".github/workflows/deploy.yml", "branch": "main" }` |
| Workflow runs | `GET /api/repos/acme/site/actions/runs` |
| A workflow's badge | `GET /acme/site/actions/workflows/ci.yml/badge.svg` (`?branch=`, `?event=`), as on GitHub |
| CI secrets of a whole organization | `POST /api/owners/acme/actions/secrets` `{ "name": "TOKEN", "value": "…", "secret": true }` |
| An organization's or repo's token (a bot with a role) | `POST /api/owners/acme/tokens` or `POST /api/repos/acme/site/tokens` `{ "name": "deploy", "role": "write" }` |
| Make a subgroup | `POST /api/orgs` `{ "name": "platform", "parent": "acme" }` |
| Rename or move one | `POST /api/owners/acme/platform/transfer` `{ "name": "infra", "parent": "acme" }` |

Lists come 50 to a page (`?page=`), with `pages` or `more` saying whether there are others.

A repo in a subgroup has the subgroup's whole path as its owner: `GET /api/repos/acme/platform/api/issues`, or with
the owner as one encoded segment, `acme%2Fplatform`; both work. Clone URLs are the same path:
`https://kova.example/acme/platform/api.git`.

## Other ways in

- **git** over HTTPS (`https://git.example.com/acme/site.git`, the token as password) or SSH, with Git LFS on both.
  A wiki clones the same way: `acme/site.wiki.git`.
- **Webhooks** (repository Settings → Webhooks) send GitHub's payloads and headers when something happens.
- **Atom feeds** of a repository's releases (`/acme/site/releases.atom`) and of a branch's commits
  (`/acme/site/commits.atom?ref=main`); a private one takes the token as a password.
- **MCP** for AI assistants at `/api/mcp` (the README has the line to add it).
- **CI runners** (act_runner, Forgejo's runner) speak their own protocol at `/api/actions/…`. They register with the
  token from Site administration → Runners; see the README's CI section.

The API follows the pages, so it can change between versions. The release notes say when it does, and
`/api/openapi.json` always matches the running version.
