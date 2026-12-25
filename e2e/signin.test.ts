import type { AddressInfo } from 'node:net'
import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { text } from 'node:stream/consumers'
import { after, before, test } from 'node:test'
import { totpCode } from '../server/utils/totp.ts'
import { git, startSite } from './site.ts'

// Signing in on the built server: with an account elsewhere (a stand-in OpenID Connect provider), and with a code from
// an app, someone's own wish or the site's.

let site: Site
let ann: Ask
let elsewhere: Awaited<ReturnType<typeof startProvider>>

before(async () => {
  elsewhere = await startProvider()
  site = await startSite({ NUXT_OAUTH_OIDC_ISSUER: elsewhere.issuer, NUXT_OAUTH_OIDC_ID: 'kova', NUXT_OAUTH_OIDC_SECRET: 'hush', NUXT_OAUTH_OIDC_NAME: 'Work' })
  ann = await site.person('ann')
  // An admin's visit tells the server its own address: where the provider sends people back to.
  await ann('GET', '/api/me')
})
after(async () => {
  await site?.stop()
  elsewhere?.stop()
})

/** An OpenID Connect provider where whoever comes is `who`, signed in already. */
async function startProvider() {
  let who: Record<string, unknown> = {}
  const codes = new Map<string, { challenge: string, who: object }>()
  const server = createServer(async (req, res) => {
    const issuer = `http://${req.headers.host}`
    const url = new URL(req.url!, issuer)
    const json = (data: object, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
    if (url.pathname === '/.well-known/openid-configuration')
      return json({ authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, userinfo_endpoint: `${issuer}/me` })
    if (url.pathname === '/authorize') {
      const code = `code-${codes.size}`
      codes.set(code, { challenge: url.searchParams.get('code_challenge')!, who })
      return res.writeHead(302, { location: `${url.searchParams.get('redirect_uri')}?code=${code}&state=${url.searchParams.get('state')}` }).end()
    }
    if (url.pathname === '/token') {
      const body = new URLSearchParams(await text(req))
      const given = codes.get(body.get('code')!)
      const fits = given?.challenge === createHash('sha256').update(body.get('code_verifier')!).digest('base64url')
      return fits && body.get('client_secret') === 'hush' ? json({ access_token: body.get('code') }) : json({ error: 'invalid_grant' }, 400)
    }
    const code = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
    json(codes.get(code!)?.who ?? {}, codes.has(code!) ? 200 : 401)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  return { issuer: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, is: (someone: object) => who = { ...someone }, stop: () => server.close() }
}

/** A browser as far as signing in goes: it keeps cookies and follows where it's sent, up to a page. */
function browser() {
  const cookies = new Map<string, string>()
  const go = async (path: string, init: { method?: string, body?: object } = {}) => {
    const r = await fetch(new URL(path, site.base), {
      method: init.method,
      body: init.body && JSON.stringify(init.body),
      redirect: 'manual',
      headers: { 'cookie': [...cookies].map(c => c.join('=')).join('; '), 'origin': site.base, 'content-type': 'application/json' },
    })
    for (const line of r.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!
      if (value)
        cookies.set(name!, value)
      else
        cookies.delete(name!)
    }
    return r
  }
  return {
    go,
    /** Through the provider and back: where they end up. */
    async signIn(query = '') {
      let at = `/api/auth/oauth/oidc${query}`
      for (let i = 0; i < 5; i++) {
        const r = await go(at)
        if (r.status !== 302)
          return `${r.status} ${at}`
        at = r.headers.get('location')!
        if (at.startsWith('/') && !at.startsWith('/api/'))
          return decodeURIComponent(at)
      }
    },
    me: async () => (await go('/api/me')).json() as Promise<{ name: string, email: string } | null>,
  }
}

test('an account elsewhere signs in the account it made here, and never one that only has its email address', async () => {
  const at = browser()
  elsewhere.is({ sub: 'u1', email: 'luka@work.example', preferred_username: 'luka.žagar@work.example', name: 'Luka Žagar' })
  assert.equal(await at.signIn('?next=/explore'), '/explore')
  assert.equal((await at.me())!.name, 'luka.zagar')
  // Another name and address there since: still them.
  elsewhere.is({ sub: 'u1', email: 'other@work.example', preferred_username: 'other' })
  const later = browser()
  assert.equal(await later.signIn('?next=//evil.example'), '/')
  assert.equal((await later.me())!.name, 'luka.zagar')

  const refused = async (who: object, why: RegExp) => {
    elsewhere.is(who)
    const b = browser()
    assert.match(await b.signIn() ?? '', why)
    assert.equal((await b.go('/api/me')).status, 401)
  }
  await refused({ sub: 'u2', email: 'ANN@example.com' }, /^\/login\?error=An account with your email address exists/)
  await refused({ sub: 'u3', email: 'new@work.example', email_verified: false }, /has no verified email address/)
  await refused({ email: 'nobody@work.example' }, /didn't say who you are/)

  // Someone else's way back, opened in a browser that never set out: not signed in as them.
  elsewhere.is({ sub: 'u1' })
  const set = await browser().go('/api/auth/oauth/oidc')
  const back = (await fetch(set.headers.get('location')!, { redirect: 'manual' })).headers.get('location')!
  const other = browser()
  assert.match(decodeURIComponent((await other.go(back)).headers.get('location')!), /^\/login\?error=That sign-in expired/)
})

test('it\'s connected to an account by whoever gave its password within the hour', async () => {
  await site.person('kim')
  const at = browser()
  const signIn = () => at.go('/api/auth/login', { method: 'POST', body: { login: 'kim', password: 'e2e-password' } })
  await signIn()
  elsewhere.is({ sub: 'kim', email: 'kim@work.example', preferred_username: 'k' })
  db(`UPDATE sessions SET confirmed_at = '2026-01-01T00:00:00Z' WHERE user_id = (SELECT id FROM users WHERE name = 'kim')`)
  assert.match(await at.signIn('?link=1') ?? '', /^\/settings\?tab=security&error=Type your password again/)
  assert.ok((await at.go('/api/me/confirm', { method: 'POST', body: { password: 'e2e-password' } })).ok)
  assert.equal(await at.signIn('?link=1'), '/settings?tab=security')

  const later = browser()
  await later.signIn()
  assert.equal((await later.me())!.name, 'kim')
  // Someone else's already: not theirs too.
  elsewhere.is({ sub: 'u1' })
  assert.match(await at.signIn('?link=1') ?? '', /is connected to someone else here/)
})

const step = () => Math.floor(Date.now() / 30_000)
/** Turns it on for someone, as an app that scanned the code would; `at`: which of the three codes that count now. */
async function turnOn(who: Ask, at = -1) {
  const { secret } = await who('GET', '/api/me/totp')
  await assert.rejects(who('POST', '/api/me/totp', { code: totpCode(secret, step() + 10) }), { status: 400 })
  await who('POST', '/api/me/totp', { code: totpCode(secret, step() + at) })
  return secret as string
}
const signIn = (login: string, code?: string) => site.anyone('POST', '/api/auth/login', { login, password: 'e2e-password', code })
/** What this database says, changed behind the server's back: nothing here can wait for an hour. */
function db(sql: string) {
  const data = new DatabaseSync(join(site.dir, 'data/app.db'))
  data.exec(`PRAGMA busy_timeout = 5000; ${sql}`)
  data.close()
}

test('two-factor sign-in takes a code from the app, each of them once, and git then takes a token', async () => {
  await ann('POST', '/api/repos', { owner: 'ann', name: 'secret', private: true, readme: true })
  const remote = (secret: string) => `${site.base.replace('//', `//ann:${secret}@`)}/ann/secret.git`
  await git(['ls-remote', remote('e2e-password')])

  const secret = await turnOn(ann)
  assert.deepEqual(await ann('GET', '/api/me/totp'), { enabled: true })
  assert.deepEqual(await signIn('ann'), { needsCode: true })
  await assert.rejects(signIn('ann', '000000x'), { status: 401 })
  const code = totpCode(secret, step() + 1)
  await signIn('ann', code)
  await assert.rejects(signIn('ann', code), { status: 401 })

  await assert.rejects(git(['ls-remote', remote('e2e-password')]))
  await git(['ls-remote', remote((await ann('POST', '/api/me/tokens', { name: 'git' })).token)])
})

test('a site that asks two-factor sign-in of everyone opens to someone once it\'s set up', async () => {
  const ben = await site.person('ben')
  await assert.rejects(ben('PUT', '/api/admin/general', { twoFactor: 'everyone' }), { status: 403 })
  await ann('PUT', '/api/admin/general', { twoFactor: 'everyone' })

  // Signed in, and no one: his own settings to read, setting it up and signing out are all there is.
  assert.equal((await ben('GET', '/api/me')).name, 'ben')
  await assert.rejects(ben('POST', '/api/repos', { owner: 'ben', name: 'mine' }), { status: 401 })
  await assert.rejects(ben('PATCH', '/api/me', { fullName: 'Ben' }), { status: 401 })
  await assert.rejects(ben('POST', '/api/me/tokens', { name: 'around it' }), { status: 401 })

  // Signed in days ago, he gives his password first: that has to be open to him too.
  db(`UPDATE sessions SET confirmed_at = '2026-01-01T00:00:00Z' WHERE user_id = (SELECT id FROM users WHERE name = 'ben')`)
  await assert.rejects(ben('POST', '/api/me/totp', { code: '123456' }), { status: 403 })
  await ben('POST', '/api/me/confirm', { password: 'e2e-password' })
  await turnOn(ben)
  await ben('POST', '/api/repos', { owner: 'ben', name: 'mine' })
  await assert.rejects(ben('DELETE', '/api/me/totp', { password: 'e2e-password' }), { status: 403 })

  await ann('PUT', '/api/admin/general', { twoFactor: 'optional' })
  await assert.rejects(ben('DELETE', '/api/me/totp', { password: 'a guess at it' }), { status: 400 })
  await ben('DELETE', '/api/me/totp', { password: 'e2e-password' })
  await signIn('ben')
})
