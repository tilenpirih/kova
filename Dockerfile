# One container: Node, git and the built server. Repositories, the database and the SSH host key live in /data.
#   docker compose up -d     (compose.yaml, the published image), or
#   docker build -t kova . && docker run -p 3000:3000 -p 2222:2222 -v kova-data:/data kova
# docs/deploy.md has the rest: a proxy in front, backups, upgrades.

# The build is plain JavaScript (ssh2's optional native parts are off, pnpm-workspace.yaml), so it runs once on the
# builder's own platform; only the last stage is made per platform (amd64, arm64).
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
RUN npm i -g corepack && corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
# Scripts skipped: postinstall (nuxt prepare) needs the source, and the build prepares anyway.
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . ./
# The image's tag (CI passes it), shown in Site administration; else package.json's version.
ARG KOVA_VERSION
RUN pnpm build

# Only node's own binary from the official image: its npm, corepack and headers (23 MB) aren't in this one at all (a
# later `rm` would still ship them in the base's layer). Alpine of the same release, so musl and libstdc++ match.
FROM node:26-alpine AS node

FROM alpine:3.24
# tini as PID 1: it reaps what git leaves behind (a timed-out fetch's pack-objects), which Node doesn't, and passes
# signals on. sqlite: a copy of the live database for backups (docs/deploy.md). libstdc++ and libatomic: what node
# links to. The `node` user (uid 1000) as in the official image, so existing volumes keep their owner.
RUN apk upgrade --no-cache && apk add --no-cache libstdc++ libatomic git tini sqlite \
  && addgroup -g 1000 node && adduser -u 1000 -G node -s /bin/sh -D node \
  && mkdir /data && chown node:node /data
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
# Nitro traced the server's dependencies into .output: no install here.
COPY --from=build /app/.output ./
ENV NODE_ENV=production \
  HOST=0.0.0.0 \
  PORT=3000 \
  NUXT_DATA_DIR=/data \
  NUXT_PUBLIC_SSH_PORT=2222 \
  # V8 grows the heap because it may, not because it keeps anything (docs/plan.md, Phase 1): a cap is the same work in
  # less RAM. 96 MB ran out (and the process died) with 16 people opening a big repo's pages at once (scripts/bench);
  # 192 held with the peak at ~470 MB, against ~750 MB with no cap. Per worker, with KOVA_WORKERS.
  NODE_OPTIONS=--max-old-space-size=192
USER node
VOLUME /data
EXPOSE 3000 2222
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
# KOVA_WORKERS=4: a worker per core for more people at once (server/cluster.mjs, docs/deploy.md); one without it.
CMD ["node", "server/cluster.mjs"]
