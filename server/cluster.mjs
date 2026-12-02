// Kova on every core: KOVA_WORKERS=4 node .output/server/cluster.mjs (the image starts this). Each worker is the whole
// server; node:cluster's primary hands them connections in turn and starts another when one stops. Without
// KOVA_WORKERS (or with 1) this is just the server, in this process. Copied beside the build by nuxt.config.ts.
//
// The first worker leads (server/utils/cluster.ts): it starts alone, so the database's schema, the SSH host key and
// what a restart cut off are done once before the others start, and only it runs the timers. All of them sign
// short-lived tokens with one key (server/utils/sign.ts).
import cluster from 'node:cluster'
import { randomBytes } from 'node:crypto'
import process from 'node:process'

const workers = Number(process.env.KOVA_WORKERS) || 1

if (cluster.isPrimary && workers > 1) {
  const key = randomBytes(32).toString('base64url')
  // What each worker was started with, so the one that replaces it starts the same way (the lead stays the lead).
  const envs = new Map()
  const listening = new Set()
  let stopping = false
  // A worker has started once it listens on Nitro's port (or socket); its SSH server listens before that.
  const port = Number(process.env.NITRO_PORT || process.env.PORT) || 3000

  const start = (env, started) => {
    const worker = cluster.fork({ ...env, KOVA_KEY: key })
    envs.set(worker.id, env)
    worker.on('listening', function http(address) {
      if (address.port !== port && address.addressType !== -1)
        return
      worker.off('listening', http)
      listening.add(worker.id)
      started?.()
    })
  }

  cluster.on('exit', (worker, code, signal) => {
    if (stopping)
      return
    // One that stopped before it listened (a newer Kova's database, a port taken) would only do it again.
    if (!listening.has(worker.id)) {
      console.error(`[cluster] a worker stopped while starting (${signal ?? code}): stopping`)
      stopping = true
      process.exitCode = code || 1
      for (const other of Object.values(cluster.workers))
        other?.kill()
      return
    }
    console.warn(`[cluster] worker ${worker.process.pid} stopped (${signal ?? code}): starting another`)
    start({ ...envs.get(worker.id), KOVA_RESTART: '1' })
  })

  // Nitro runs the plugins (the schema, the SSH host key …) before it listens: the rest start once the lead has.
  start({ KOVA_LEAD: '1' }, () => {
    for (let i = 1; i < workers; i++)
      start({})
  })
  console.warn(`[cluster] ${workers} workers`)

  // docker stop (SIGTERM, through tini) or Ctrl-C: each worker finishes what it's serving (Nitro's own shutdown).
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => {
      stopping = true
      for (const worker of Object.values(cluster.workers))
        worker?.process.kill(signal)
    })
  }
}
else {
  // The key out of the environment before the server loads: git and its hooks get a copy of that (gitEnv).
  globalThis.kovaKey = process.env.KOVA_KEY
  delete process.env.KOVA_KEY
  import('./index.mjs').catch(error => {
    console.error(error)
    process.exit(1)
  })
}
