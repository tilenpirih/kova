# One container: Node, git and the built server. Repositories, the database and the SSH host key live in /data.
#   docker compose up -d     (compose.yaml), or
#   docker build -t forge . && docker run -p 3000:3000 -p 2222:2222 -v forge-data:/data forge

FROM node:26-alpine AS build
WORKDIR /app
RUN npm i -g corepack && corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Scripts skipped: postinstall (nuxt prepare) needs the source, and the build prepares anyway.
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . ./
RUN pnpm build

FROM node:26-alpine
RUN apk add --no-cache git && mkdir /data && chown node:node /data
WORKDIR /app
# Nitro traced the server's dependencies into .output: no install here.
COPY --from=build /app/.output ./
ENV NODE_ENV=production \
  HOST=0.0.0.0 \
  PORT=3000 \
  NUXT_DATA_DIR=/data \
  NUXT_PUBLIC_SSH_PORT=2222 \
  # V8 grows the heap because it may, not because it keeps anything (docs/plan.md, Phase 1): same work, less RAM.
  NODE_OPTIONS=--max-old-space-size=96
USER node
VOLUME /data
EXPOSE 3000 2222
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server/index.mjs"]
