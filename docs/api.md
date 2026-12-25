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
password, which is what git itself sends. The token acts as you: it can do what you can, nothing more, and less if you
say so when making it: **Repositories** (`"scope": "write"`) is everything but your account, other tokens and the
site's administration, **Reading** (`"read"`) clones and looks and changes nothing. One can have an end
(`"expiresAt": "2027-06-30T00:00:00Z"`); after it, the API answers 401.

Requests that change something and come from a browser on another site are refused, but scripts send no `Origin` and
aren't affected.

Errors come back as JSON with an HTTP status: `{ "statusCode": 404, "message": "Repository not found" }`. A private
repository you can't see is a 404, as if it didn't exist.

## Common calls

| What | Call |
| --- | --- |
| Your repositories, or someone's | `GET /api/repos?owner=acme` (`&subgroups` for its subgroups' too) |
| Create one | `POST /api/repos` `{ "owner": "acme", "name": "site", "private": true }` |
| Import one | `POST /api/repos` `{ "owner": "acme", "name": "site", "importUrl": "https://github.com/acme/site.git" }` |
| Search the code | `GET /api/repos/acme/site/search?q=useFetch+path:*.vue&ref=main`; everywhere you can see, or one owner's: `GET /api/explore/code?q=useFetch&owner=acme` (`&from=` its `next` for the rest) |
| Issues | `GET /api/repos/acme/site/issues?state=open&labels=bug,ui&assignee=ana&q=login&page=2` (also `author`, `milestone`, `sort`) |
| One with its conversation | `GET /api/repos/acme/site/issues/12` (`?last=100` for the first 10 comments and the last 100 of a long one) |
| Open an issue | `POST /api/repos/acme/site/issues` `{ "title": "…", "body": "…", "assignees": ["ana"] }` |
| Pin it, lock its conversation | `PATCH /api/repos/acme/site/issues/12` `{ "pinned": true, "locked": true }` |
| Close it, relabel it … | `PATCH /api/repos/acme/site/issues/12` `{ "state": "closed", "labels": [1, 4] }` |
| Change many at once | `POST /api/repos/acme/site/issues/bulk` `{ "numbers": [12, 15], "state": "closed" }` |
| Say what an issue waits for | `POST /api/repos/acme/site/issues/12/blockers` `{ "issue": "acme/api#4" }` |
| Comment | `POST /api/repos/acme/site/issues/12/comments` `{ "body": "Done in #13" }` |
| Pull requests | `GET /api/repos/acme/site/pulls?state=open` |
| Open one | `POST /api/repos/acme/site/pulls` `{ "title": "…", "head": "feature", "base": "main" }` |
| Merge it | `POST /api/repos/acme/site/pulls/13/merge` `{ "method": "squash" }` |
| … with another message | `POST …/pulls/13/merge` `{ "message": "Title\n\nWhy" }`; what it would say: `GET …/pulls/13/merge-message` |
| … or once its approvals and checks are in | `PUT /api/repos/acme/site/pulls/13/auto-merge` `{ "method": "squash" }` |
| How a repository merges | `PATCH /api/repos/acme/site` `{ "mergeMethods": ["squash", "rebase"], "deleteMerged": true }` |
| Bring its branch up to date with the base | `POST /api/repos/acme/site/pulls/13/update` |
| Compare two branches, tags or commits | `GET /api/repos/acme/site/compare?base=v1.0.0&head=main` |
| Rename a branch | `PATCH /api/repos/acme/site/branches/old-name` `{ "name": "new-name" }` |
| Everything but the code, as a file | `GET /api/repos/acme/site/export` (below) |
| Your notifications | `GET /api/notifications` (unread ones; `?all`, `?reason=mention`, `?repo=acme/site`, `?limit=`) |
| … read | `PATCH /api/notifications` `{ "ids": [31, 40] }`; without `ids` all of them, or those of a `reason` or a `repo` |
| Who the token is | `GET /api/me` |
| Commit status (outside CI) | `POST /api/repos/acme/site/statuses/<sha>` `{ "state": "success", "context": "ci/build" }` |
| Run a workflow | `POST /api/repos/acme/site/actions/dispatch` `{ "workflow": ".github/workflows/deploy.yml", "branch": "main" }` |
| Workflow runs | `GET /api/repos/acme/site/actions/runs` |
| A workflow's badge | `GET /acme/site/actions/workflows/ci.yml/badge.svg` (`?branch=`, `?event=`), as on GitHub |
| CI secrets of a whole organization | `POST /api/owners/acme/actions/secrets` `{ "name": "TOKEN", "value": "…", "secret": true }` |
| An organization's or repo's token (a bot with a role) | `POST /api/owners/acme/tokens` or `POST /api/repos/acme/site/tokens` `{ "name": "deploy", "role": "write", "expiresAt": "2027-06-30T00:00:00Z" }` |
| Make a subgroup | `POST /api/orgs` `{ "name": "platform", "parent": "acme" }` |
| Rename or move one | `POST /api/owners/acme/platform/transfer` `{ "name": "infra", "parent": "acme" }` |

Lists come 50 to a page (`?page=`), with `pages` or `more` saying whether there are others.

A repo in a subgroup has the subgroup's whole path as its owner: `GET /api/repos/acme/platform/api/issues`, or with
the owner as one encoded segment, `acme%2Fplatform`; both work. Clone URLs are the same path:
`https://kova.example/acme/platform/api.git`.

## An export

`GET /api/repos/acme/site/export` (Settings → General → Export) answers with a line of JSON for each thing a repository
has besides its git, streamed, so a tracker of any size comes in one request:

```sh
curl -H "Authorization: Bearer $TOKEN" https://git.example.com/api/repos/acme/site/export > site.jsonl
jq -r 'select(.type == "issue" and .closedAt == null) | "#\(.number) \(.title)"' site.jsonl
```

Each line has a `type`, and they come in this order:

| `type` | What it has |
| --- | --- |
| `repository` | The first line: `format` (1), the `site` it's from, `owner`, `name`, `description`, `private`, `topics`, `exportedAt` |
| `label` | `name`, `color`, `description`, `removeOnClose` |
| `milestone` | `title`, `description`, `dueOn`, `closedAt` |
| `column` | A column of the board: `name` |
| `issue` | `number`, `title`, `body` (Markdown), `author`, dates, `labels`, `milestone`, `assignees`, `confidential`, `pinned`, `locked`, `estimateMinutes`, `dueOn`, `column`; a pull request has `pull`: `head`, `base`, `draft`, `mergeSha`, `mergedAt`, `mergedBy` |
| `comment` | The issue's `number`, `author`, `body`, dates, `kind` (`comment`, `approved`, `changes_requested`, `closed`, `reopened`, `merged` …), and `line` for one on a diff |
| `time` | The issue's `number`, `user`, `startedAt`, `seconds`, `note` |
| `release` | `tag`, `title`, `body`, `draft`, `prerelease`, `author`, `assets` (they download from `/acme/site/releases/download/<tag>/<name>`) |

`?only=issue` gives one kind of line. It holds what you can see: no confidential issue you aren't on, and other people's
tracked time only if you can write. Addresses in the text that start with `/` (pictures) are on `site`. The code, the wiki
and pull requests' commits (`refs/pull/*/head`) come with `git clone --mirror`. Another Kova reads the same address when it
migrates a repository (+ → Migrate repositories → Kova).

## Other ways in

- **git** over HTTPS (`https://git.example.com/acme/site.git`, the token as password) or SSH, with Git LFS on both.
  A wiki clones the same way: `acme/site.wiki.git`.
- **Webhooks** (Settings → Webhooks of a repository, or of an organization for every one in it) send GitHub's payloads and headers when something happens.
- **Atom feeds** of a repository's releases (`/acme/site/releases.atom`) and of a branch's commits
  (`/acme/site/commits.atom?ref=main`); a private one takes the token as a password.
- **MCP** for AI assistants at `/api/mcp` (the README has the line to add it).
- **CI runners** (act_runner, Forgejo's runner) speak their own protocol at `/api/actions/…`. They register with the
  token from Site administration → Runners; see the README's CI section.

The API follows the pages, so it can change between versions. The release notes say when it does, and
`/api/openapi.json` always matches the running version.
