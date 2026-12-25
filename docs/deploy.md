# Deploying Kova

Kova is one container: the Node server, `git`, and a `/data` volume that holds everything (the SQLite database, the
repositories as plain bare git repos, uploads and the SSH host key). A small VPS is plenty: `docker stats` shows about
100 MB of RAM once it has served some clones, pushes and pages, and one process keeps up with hundreds of people
clicking around at once ([More people](#more-people-workers) has the numbers, and how to use every core).

- [Install](#install)
- [HTTPS: a proxy in front](#https-a-proxy-in-front)
- [git over SSH](#git-over-ssh)
- [CI runners](#ci-runners)
- [More people: workers](#more-people-workers)
- [Backups](#backups)
- [Losing the server](#losing-the-server)
- [Upgrades](#upgrades)
- [Without Docker](#without-docker)
- [Releasing a version](#releasing-a-version) (for maintainers)

## Install

On a server with Docker and a domain name pointing at it:

```sh
mkdir kova && cd kova
curl -O https://raw.githubusercontent.com/tilenpirih/kova/main/compose.yaml
```

Edit `compose.yaml`: set `NUXT_BASE_URL` to the address people will use (`https://git.example.com`), and anything
else from its commented `environment` (email, sign-in with GitHub or Google; the README's Configuration has them all).
Then:

```sh
docker compose up -d
docker compose logs -f   # "Listening on http://0.0.0.0:3000"
```

Open the site and create an account straight away: **the first account becomes the site admin**. If the server is on
the internet before you get there, start it with the port bound to `127.0.0.1` and reach it over an SSH tunnel
(`ssh -L 3000:localhost:3000 server`) for that first sign-up. Then, for a private forge, turn off "Anyone can create an
account" in Site administration → Branding and invite people from Users.

The image is `ghcr.io/tilenpirih/kova`, for amd64 and arm64 (a Raspberry Pi 4 runs it):

| Tag        | What                                                    |
| ---------- | ------------------------------------------------------- |
| `:latest`  | The newest release                                      |
| `:0.5`     | The newest 0.5.x: fixes only, no surprises              |
| `:0.5.0`   | Exactly that release                                    |
| `:edge`    | Whatever is on `main` (tested, not released)            |

`/api/health` answers `{"ok":true,"version":"0.5.0"}` while the database and git work; the image's health check uses
it, and so can an uptime monitor. Site administration shows the version too.

## HTTPS: a proxy in front

Kova speaks plain HTTP on port 3000. Put a reverse proxy in front for TLS, and publish 3000 only to the machine itself
(`'127.0.0.1:3000:3000'` in `compose.yaml`). Kova believes the proxy's `X-Forwarded-For` (rate limits per address)
only when the proxy is on the same machine or a private network, so don't publish 3000 to the internet as well.

**Caddy** gets and renews the certificate on its own:

```caddyfile
git.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

**nginx**: pushes and release files can be large and should stream through, not be buffered on disk:

```nginx
server {
    listen 443 ssl;
    server_name git.example.com;
    # ssl_certificate … (certbot --nginx adds these)

    client_max_body_size 0;        # pushes and uploads of any size
    proxy_request_buffering off;   # stream pushes straight to git
    proxy_buffering off;           # and clones back
    proxy_read_timeout 1h;         # a big first clone

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Behind Cloudflare's proxy, note its 100 MB request limit: bigger pushes need SSH (Cloudflare doesn't proxy SSH either,
so point a separate DNS-only name at the server for it).

## git over SSH

Kova runs its own SSH server for git (no shell), on port 2222 by default; people add their keys in Settings → Keys.
Clone URLs then read `ssh://git@git.example.com:2222/owner/repo.git`.

For the shorter `git@git.example.com:owner/repo.git`, git's SSH has to be on port 22, where the server's own sshd
usually is. Move sshd elsewhere first (`Port 2200` in `/etc/ssh/sshd_config`, then reconnect on that port), then:

```yaml
    ports:
      - '22:22'
    environment:
      NUXT_PUBLIC_SSH_PORT: 22   # where it listens in the container, and what clone URLs show
```

The setting is both the port Kova listens on and the one clone URLs show, so publish it as the same number on both
sides.

`NUXT_PUBLIC_SSH_PORT: 0` turns SSH off (HTTPS only).

## CI runners

Workflows run on runners, not in Kova's container: act_runner (or Forgejo's runner) on any machine with Docker, the
same server or another. Site administration → Runners shows the registration token and a `docker run` line to paste.
Each job runs in a fresh container and clones the repository from the address the runner registered with
(`GITEA_INSTANCE_URL`), so job containers have to reach it too: use the site's public address, not `localhost`. Workflows start only once a runner has registered. A runner that stops
reporting for ten minutes has its job marked failed.

Anyone who can read a repository may fork it and open a pull request, workflow changes included. Those runs wait until
someone with write access allows them, again after each push, and get no secrets and a token that only reads. They still
run on your runner: read the change before allowing it, and don't give runners more of your network than jobs need.

To run jobs on the runner's own machine instead of in containers (no Docker; its tools are what the jobs get), register
it with host labels: `-e GITEA_RUNNER_LABELS=self-hosted:host`, and write `runs-on: self-hosted` in workflows.

## More people: workers

One Kova process renders pages on one core; git runs in processes of its own on the others. `KOVA_WORKERS` starts a
worker per core instead, behind the same port, with the same data and SSH:

```yaml
    environment:
      KOVA_WORKERS: 4   # the server's cores
```

Measured on 4 cores of a laptop (Core i9-13900H) with the git/git repository (83,000 commits, 4,900 files;
`scripts/bench`), 16 clients asking at once, as fast as they're answered:

|                                    | 1 process (default) | `KOVA_WORKERS: 4` |
| ---------------------------------- | ------------------- | ----------------- |
| Repository home pages a second     | 50 (p99 396 ms)     | 103 (p99 249 ms)  |
| File pages a second                | 41 (p99 452 ms)     | 80 (p99 333 ms)   |
| Raw files a second                 | 560                 | 864               |
| Fetches, pushes a second           | 227, 22             | 220, 28           |
| RAM idle, after use, at the most   | 52, 86, 384 MB      | 178, 327, 821 MB  |
| People browsing at the same moment | ~400                | ~800              |
| People, by GitLab's sizing         | ~8,500              | ~12,500           |

*At the same moment*: someone reading code opens a page every ten seconds or so, so 41 file pages a second (the
heaviest of the everyday pages) is about 400 people doing it at once. *By GitLab's sizing*: GitLab plans an install
by its peak requests a second, 20 API, 2 page, 2 git fetch and 1 push per 1,000 users, CI included
([reference architectures](https://docs.gitlab.com/administration/reference_architectures/)); each kind measured on
its own, then added up. Both are ceilings from one repository, warm caches and nobody signed in, so leave room: real
repositories, big diffs and first visits cost more.

Workers nearly double what pages can take; pushes and fetches barely move, because git already ran on every core. Each
worker is a whole Kova with its own memory (~45 MB idle, up to ~200 MB under load), so give them RAM: 4 workers fit
in 1 GB. Nothing else changes for people using the site. Without Docker: `KOVA_WORKERS=4 node .output/server/cluster.mjs`.

## Backups

Everything is in `/data`. For a consistent copy, either stop Kova for the moment it takes:

```sh
docker compose stop
tar czf kova-$(date +%F).tgz -C /var/lib/docker/volumes/kova_kova-data/_data .
docker compose start
```

or copy the database live, then the folder with what you already use (restic, borg, rsync), leaving the live database
out:

```sh
docker compose exec kova sqlite3 /data/app.db ".backup /data/app.db.backup"
restic backup /var/lib/docker/volumes/kova_kova-data/_data --exclude 'app.db' --exclude 'app.db-wal' --exclude 'app.db-shm'
```

(`docker volume inspect kova_kova-data` shows where the volume is; the name starts with the folder `compose.yaml` is
in. A bind mount such as `./data:/data` works too: make the folder `chown 1000:1000` first, the container runs as uid
1000.) To restore, put the files back into an empty `/data` with the backup copy named `app.db`.

## Losing the server

A nightly backup loses up to a day of issues, reviews and settings if the machine dies. [Litestream](https://litestream.io)
next to Kova sends every change to the database to S3-compatible storage (AWS, Cloudflare R2, Backblaze B2, MinIO …)
within a second. In `compose.yaml`, beside `kova`:

```yaml
  litestream:
    image: litestream/litestream:0.5.18
    command: replicate
    user: '1000:1000'   # Kova's user: what it writes in /data stays Kova's to open
    volumes:
      - kova-data:/data
      - ./litestream.yml:/etc/litestream.yml:ro
    environment:
      LITESTREAM_ACCESS_KEY_ID: ...
      LITESTREAM_SECRET_ACCESS_KEY: ...
    restart: unless-stopped
```

and `litestream.yml` beside it:

```yaml
dbs:
  - path: /data/app.db
    replica:
      url: s3://my-bucket/kova
      # endpoint: https://<account>.r2.cloudflarestorage.com   (S3-compatible storage other than AWS)
```

The rest (repositories, uploads, the SSH host key) every hour from the host's cron, leaving the database to
Litestream. A repository an hour behind is mended by pushing again: whoever pushed still has the commits.

```sh
restic backup /var/lib/docker/volumes/kova_kova-data/_data --exclude 'app.db*' --exclude '.app.db-litestream'
```

On a new machine, with the same `compose.yaml` and `litestream.yml`: the files first, then the database, then Kova.

```sh
docker compose up --no-start                              # the empty volume
restic restore latest --target /                          # the files, back at the volume's path
docker compose run --rm litestream restore /data/app.db
docker compose up -d
```

One Litestream per database, and the volume on a local disk, not NFS: SQLite's locking needs both.

## Upgrades

```sh
docker compose pull
docker compose up -d
```

The new version updates the database's schema when it starts. Before it changes anything it copies the database to
`/data/app.db.v<old schema>.bak`, so there's a way back. The repositories are plain git and no upgrade touches them.
Read the [release notes](https://github.com/tilenpirih/kova/releases) before a jump; pin `:0.5` (or whichever) in
`compose.yaml` to take only fixes, and change the tag when you choose to. A cron job running the two commands above
upgrades on its own.

**Going back** to the version before: an older Kova refuses to start on a database a newer one has upgraded (it says
so in `docker compose logs`). Restore the copy it made, then run the older image:

```sh
docker compose down
docker compose run --rm --entrypoint sh kova -c 'ls /data/*.bak'
docker compose run --rm --entrypoint sh kova -c 'cp /data/app.db.v49.bak /data/app.db && rm -f /data/app.db-wal /data/app.db-shm'
# image: ghcr.io/tilenpirih/kova:0.4.0 in compose.yaml (the version you came from)
docker compose up -d
```

Delete `app.db-wal` and `app.db-shm` with it, as above: they belong to the newer database. Issues, comments and settings
changed since the upgrade are lost with the restore; commits pushed meanwhile stay in the repositories.

## Without Docker

Node 26, git 2.53 or newer (merges use `git merge-tree` and `git replay --ref-action`; the image has 2.54), and
pnpm through corepack:

```sh
git clone https://github.com/tilenpirih/kova && cd kova
git checkout v0.5.0
corepack enable && pnpm install --frozen-lockfile && pnpm build
NUXT_DATA_DIR=/var/lib/kova PORT=3000 node .output/server/cluster.mjs
```

As a systemd service (`/etc/systemd/system/kova.service`, run by a `kova` user that owns `/var/lib/kova`):

```ini
[Unit]
Description=Kova
After=network.target

[Service]
User=kova
WorkingDirectory=/opt/kova
Environment=NODE_ENV=production PORT=3000 NUXT_DATA_DIR=/var/lib/kova NUXT_BASE_URL=https://git.example.com
Environment=NODE_OPTIONS=--max-old-space-size=192
# Environment=KOVA_WORKERS=4
ExecStart=/usr/bin/node .output/server/cluster.mjs
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Upgrade: `git fetch --tags && git checkout v0.5.0 && pnpm install --frozen-lockfile && pnpm build`, then
`systemctl restart kova`.

## Releasing a version

For maintainers. Every push to `main` runs lint, types and tests (`.github/workflows/ci.yml`) and, when they pass,
publishes `:edge`. A release:

1. Set `version` in `package.json`, commit and push.
2. `gh release create v0.5.0 --generate-notes` (or Releases → Draft a new release). The tag starts the same workflow,
   which publishes `:0.5.0`, `:0.5` and `:latest`.

The package takes the repository's visibility, so a public repository's image can be pulled without signing in. A
fork that publishes from a private repository changes it in the package's settings (Package settings → Change
visibility).
