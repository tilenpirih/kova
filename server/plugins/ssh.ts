import type { Buffer } from 'node:buffer'
import type { SessionUser } from '#shared/types/site'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ssh2 from 'ssh2'

// git over SSH in this process: keys from the database, the same access rules as HTTP. Only git-upload-pack and
// git-receive-pack run; anything else (a shell, another command) gets a friendly no. NUXT_PUBLIC_SSH_PORT=0 turns it off.

// One key in 256 that ssh2 made came out a byte short (patches/ssh2.patch has the fix), and the site couldn't start with
// it. Nobody ever connected to such a key, so it's made again; one unreadable for another reason still says so.
function isShort(file: string) {
  const key = ssh2.utils.parseKey(readFileSync(file))
  return key instanceof Error && key.message === 'Malformed OpenSSH private key'
}

/** DATA_DIR/ssh_host_ed25519_key, made on the first start: clients remember it, so it must stay the same. */
function hostKey(dataDir: string) {
  const file = join(dataDir, 'ssh_host_ed25519_key')
  if (!existsSync(file) || isShort(file)) {
    mkdirSync(dataDir, { recursive: true })
    writeFileSync(file, ssh2.utils.generateKeyPairSync('ed25519').private, { mode: 0o600 })
  }
  return readFileSync(file)
}

function refuse(stream: ssh2.ServerChannel, message: string) {
  stream.stderr.write(`${message}\n`)
  stream.exit(1)
  stream.end()
}

export default defineNitroPlugin(nitro => {
  const config = useRuntimeConfig()
  const port = Number(config.public.sshPort)
  if (!port)
    return
  const server = new ssh2.Server({ hostKeys: [hostKey(config.dataDir)] }, client => {
    let user: SessionUser | undefined

    // Public keys only. The first round asks whether a key would do; the second proves it with a signature.
    client.on('authentication', ctx => {
      if (ctx.method !== 'publickey')
        return ctx.reject(['publickey'])
      const row = one<{ id: number, userId: number, publicKey: string }>(
        'SELECT id, user_id AS userId, public_key AS publicKey FROM ssh_keys WHERE fingerprint = ?',
        fingerprint(ctx.key.data),
      )
      if (!row)
        return ctx.reject(['publickey'])
      if (ctx.signature) {
        if (parseStoredKey(row.publicKey).verify(ctx.blob!, ctx.signature, ctx.hashAlgo) !== true)
          return ctx.reject(['publickey'])
        user = userById(row.userId)
        // A turned-off account's keys open nothing.
        if (!user)
          return ctx.reject(['publickey'])
        run('UPDATE ssh_keys SET last_used_at = ? WHERE id = ?', now(), row.id)
      }
      ctx.accept()
    })

    client.on('ready', () => client.on('session', acceptSession => {
      const session = acceptSession()
      // git asks for protocol v2 through the environment (ssh's SendEnv).
      let protocol = ''
      session.on('env', (accept, _reject, info) => {
        if (info.key === 'GIT_PROTOCOL')
          protocol = info.val
        accept?.()
      })
      session.on('pty', accept => accept?.())
      session.on('shell', accept => refuse(accept(), `Hi ${user?.name}! You're signed in, but ${getSite().name} has no shell: clone, fetch and push work.`))
      session.on('exec', async (accept, _reject, info) => {
        const stream = accept()
        // git-lfs: an address and a token for its HTTP API (server/routes/[owner]/[repo]/info/lfs).
        const lfs = parseLfsCommand(info.command)
        if (lfs) {
          const repo = findRepoOrMoved(lfs.owner, lfs.name)
          const access = repo && accessTo(repo, user)
          if (!hasAccess(access, lfs.upload ? 'write' : 'read'))
            return refuse(stream, access ? 'You can\'t push to this repository.' : 'Repository not found.')
          stream.write(`${JSON.stringify({ href: `${siteUrl()}/${repo!.owner}/${repo!.name}.git/info/lfs`, header: { Authorization: `LFS ${lfsToken(user!.id, repo!.id, lfs.upload)}` }, expires_in: LFS_TOKEN_SECONDS })}\n`)
          stream.exit(0)
          return stream.end()
        }
        const command = parseSshCommand(info.command)
        if (!command)
          return refuse(stream, 'Only git clone, fetch and push are served here.')
        const push = command.service === 'git-receive-pack'
        // The repo, or its wiki (owner/name.wiki): same access, no branch protection or push events.
        const target = findGitRepo(command.owner, command.name) ?? (push ? await makeByPush(undefined, user, command.owner, command.name).catch(() => undefined) : undefined)
        const repo = target?.repo
        const access = repo && accessTo(repo, user)
        if (!hasAccess(access, push ? 'write' : 'read'))
          return refuse(stream, access ? 'You can\'t push to this repository.' : 'Repository not found.')
        if (target!.wiki && !existsSync(target!.dir))
          return refuse(stream, 'This wiki has no pages yet: make the first one in the browser.')
        if (push && !target!.wiki && repo!.mirrorUrl)
          return refuse(stream, `A mirror of ${repo!.mirrorUrl}: push there.`)
        const dir = target!.dir
        const v2 = !push && /version=2/.test(protocol)
        // A push goes through the branch protection hook.
        const hook = push && !target!.wiki ? receivePackHook(config.dataDir, repo!, access!, user) : undefined
        const child = spawn('git', [...(hook?.args ?? ['-c', 'uploadpack.allowFilter=true']), command.service.slice(4), dir], {
          env: { ...gitEnv, ...hook?.env, ...(v2 && { GIT_PROTOCOL: 'version=2' }) },
        })
        // git that never started, or stopped reading (a refused push): its exit says so.
        child.on('error', () => refuse(stream, 'Git didn\'t start: try again.'))
        child.stdin.on('error', () => {})
        stream.pipe(child.stdin)
        // Not ended with git's output: the exit status has to go first, or the client sees a dropped connection.
        child.stdout.pipe(stream, { end: false })
        child.stderr.on('data', (chunk: Buffer) => stream.stderr.write(chunk))
        child.on('close', code => {
          if (hook && code === 0)
            afterPush(dir, repo!, user?.id ?? null, hook.pushed)
          stream.exit(code ?? 1)
          stream.end()
        })
        // The client went away: stop git too.
        stream.on('close', () => child.exitCode === null && child.kill())
      })
    }))
    // Dropped connections and scanners knocking: not worth a stack trace.
    client.on('error', () => {})
  })
  server.on('error', (error: Error) => console.warn(`[ssh] not listening on port ${port}: ${error.message}`))
  // No address: IPv6 as well as IPv4, or IPv4 alone where there's no other.
  server.listen(port, () => console.info(`[ssh] git over SSH on port ${port}`))
  nitro.hooks.hook('close', () => server.close())
})
