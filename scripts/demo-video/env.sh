#!/usr/bin/env bash
# The tour video's own Kova: a production build of the current code in .work/app, on :3003 (SSH :2225), with its own
# data folder (.work/data, filled by scripts/seed.ts). The dev servers, data/ and data-demo/ stay untouched.
#   env.sh record [nobuild]   build, fresh seed, record every scene (.work/out/kova-tour.mp4), stop
#   env.sh pretty [args]      the composed film, narrated, from the recorded clips (.work/out/kova-tour-hf.mp4), see pretty.mjs
#   env.sh trailer [args]     a minute cut to music from the same clips (.work/out/kova-trailer-blue.mp4; CUT=blue-side for
#                             the other), see trailer.mjs; takes.mjs and devices.mjs record its own clips. CUT=journey is
#                             from journey.mjs's own recordings alone (build, then node journey.mjs); CUT=home, the
#                             newest, puts them between two shots of a room (room/film.mjs makes those)
#   env.sh build              production copy of the current code (~1 min)
#   env.sh reset              fresh seed, no saved sessions; (re)starts the server
#   env.sh save NAME          checkpoint: data folder and saved sessions
#   env.sh load NAME          back to a checkpoint (and a fresh server: rate limits are in memory)
#   env.sh restart | stop
# Record again from a scene on: FROM=<scene> RESUME=1 node tour.mjs, on a server in the state that scene expects. It
# drops every clip from that scene to the end, so TO=<scene> there leaves a shorter film, not one scene replaced.
# The tour also needs git-lfs (on PATH or in .work/bin) and Docker: its CI runs on act_runner (gitea/act_runner:0.6.1),
# jobs in a small node:26-alpine image with git, built on first use.
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$DIR/../.." && pwd)
WORK=$DIR/.work
DATA=$WORK/data
OUT=${DEMO_OUT:-$WORK/out/}
STATE=${OUT%/}/state
PORT=3003
mkdir -p "$WORK"

kill_port() {
  local pid
  pid=$(ss -ltnp 2>/dev/null | grep ":$1 " | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2 || true)
  [[ -n "$pid" ]] && kill "$pid" && while kill -0 "$pid" 2>/dev/null; do sleep 0.2; done
  return 0
}
stop() { kill_port $PORT; }
start() {
  cd "$WORK/app"
  # No SMTP. The OAuth apps are made up, so the sign-in page shows its buttons; nobody clicks them, so nothing leaves
  # the machine (an issuer is asked only on a sign-in).
  NUXT_DATA_DIR=$DATA NUXT_PUBLIC_SSH_PORT=2225 NUXT_BASE_URL=http://localhost:$PORT NUXT_SMTP_URL= \
    NUXT_OAUTH_GITHUB_ID=tour NUXT_OAUTH_GITHUB_SECRET=tour NUXT_OAUTH_GOOGLE_ID=tour NUXT_OAUTH_GOOGLE_SECRET=tour \
    NUXT_OAUTH_OIDC_ISSUER=https://sso.acme.test NUXT_OAUTH_OIDC_ID=tour NUXT_OAUTH_OIDC_SECRET=tour NUXT_OAUTH_OIDC_NAME='Acme SSO' \
    PORT=$PORT HOST=127.0.0.1 NODE_ENV=production setsid nohup node .output/server/index.mjs >> "$WORK/server.log" 2>&1 < /dev/null &
  for _ in $(seq 100); do curl -sf -o /dev/null http://127.0.0.1:$PORT/api/health && return 0; sleep 0.2; done
  echo "server did not start" >&2; tail -20 "$WORK/server.log" >&2; exit 1
}
build() {
  stop
  rm -rf "$WORK/app" && mkdir -p "$WORK/app"
  tar -C "$REPO" --exclude=./node_modules --exclude=./.nuxt --exclude=./.nuxt-demo --exclude=./.output --exclude=./data \
    --exclude=./data-demo --exclude=./.git --exclude=./.env --exclude=./scripts/demo-video/.work -cf - . | tar -C "$WORK/app" -xf -
  ln -s "$REPO/node_modules" "$WORK/app/node_modules"
  (cd "$WORK/app" && ./node_modules/.bin/nuxt build > "$WORK/build.log" 2>&1) || { tail -30 "$WORK/build.log" >&2; exit 1; }
}
reset() {
  stop
  rm -rf "$DATA" "$STATE" && mkdir -p "$STATE"
  # From the repo itself: the seed clones its .git as acme/kova.
  (cd "$REPO" && NUXT_DATA_DIR=$DATA node scripts/seed.ts --reset > /dev/null)
  : > "$WORK/server.log"
  start
}

case "${1:-}" in
  record)
    [[ "${2:-}" == nobuild ]] || build
    reset
    # The last run's clips and films; the trailers stay.
    rm -f "$OUT"[0-9]*.mp4 "$OUT"kova-tour*.mp4
    node "$DIR/tour.mjs"
    stop ;;
  pretty) shift; node "$DIR/pretty.mjs" "$@" ;;
  trailer) shift; node "$DIR/trailer.mjs" "$@" ;;
  build) build ;;
  reset) reset ;;
  save)
    mkdir -p "$WORK/ckpt"
    tar -C "$WORK" -cf "$WORK/ckpt/$2.tar" data "${STATE#"$WORK"/}" ;;
  load)
    stop
    rm -rf "$DATA" "$STATE"
    tar -C "$WORK" -xf "$WORK/ckpt/$2.tar"
    start ;;
  restart) stop; start ;;
  stop) stop ;;
  *) sed -n 2,16p "$0"; exit 1 ;;
esac
