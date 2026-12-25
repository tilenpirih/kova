import type { RouteRecordRaw } from 'vue-router'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'
import { createRouterMatcher } from 'vue-router'
import options from '../app/router.options.ts'
import { jobSecrets } from '../server/utils/ciSecrets.ts'
import { openDb } from '../server/utils/db.ts'
import { groupRoute, OWNER_WORDS, REPO_WORDS, reservedInGroup } from '../shared/utils/groups.ts'

it('reserves every word a repo\'s pages, and an owner\'s API, start with', () => {
  const words = (dir: string) => readdirSync(dir).map(f => f.split('.')[0]!).filter(w => !w.startsWith('[') && w !== 'index')
  for (const w of words('app/pages/[owner]/[repo]'))
    assert.ok(REPO_WORDS.includes(w), `${w} isn't in REPO_WORDS`)
  for (const w of words('server/api/owners/[owner]'))
    assert.ok(OWNER_WORDS.includes(w), `${w} isn't in OWNER_WORDS`)
  // The code page's and the aliases' (/pull/12), any case.
  for (const w of ['tree', 'blob', 'blame', 'Pull', 'tags'])
    assert.ok(reservedInGroup(w), w)
  // Server routes are found by name, not reserved: a subgroup may be called archive.
  for (const w of ['platform', 'archive', 'raw', 'uploads'])
    assert.ok(!reservedInGroup(w), w)
})

it('finds a subgroup before every server route of a repo', () => {
  const dir = 'server/routes/[owner]/[repo]'
  for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts'))) {
    const path = file.replace(/(?:\.(?:get|post|put|delete))?\.ts$/, '').replace(/\[\.\.\.\w+\]/g, 'a/b').replace(/\[\w+\]/g, 'a')
    assert.equal(groupRoute(`/acme/platform/api/${path}`, names => names.find(n => n === 'acme/platform')), `/acme%2Fplatform/api/${path}`, `${file} isn't in SERVER_ROUTE`)
  }
})

it('gives a subgroup\'s name one segment in API and server-route paths, and leaves pages and the rest alone', () => {
  const groups = new Set(['acme/platform', 'acme/platform/backend'])
  const isGroup = (names: string[]) => names.filter(n => groups.has(n)).sort((a, b) => b.length - a.length)[0]
  const cases: [string, string | undefined][] = [
    ['/api/repos/acme/platform/api/issues?state=open', '/api/repos/acme%2Fplatform/api/issues?state=open'],
    ['/api/repos/acme/platform/backend/svc', '/api/repos/acme%2Fplatform%2Fbackend/svc'],
    ['/api/repos/acme/platform', undefined], // acme's repo platform, if there were one: a 404
    ['/api/repos/acme/api/issues', undefined],
    ['/api/owners/acme/platform', '/api/owners/acme%2Fplatform'],
    ['/api/owners/acme/platform/members/bob', '/api/owners/acme%2Fplatform/members/bob'],
    ['/api/owners/acme/members/bob', undefined],
    ['/acme/platform/api/raw/main/a/b.txt', '/acme%2Fplatform/api/raw/main/a/b.txt'],
    ['/acme/platform/api/releases/download/v1/x.zip', '/acme%2Fplatform/api/releases/download/v1/x.zip'],
    ['/acme/platform/api.git/info/lfs/objects/batch', '/acme%2Fplatform/api.git/info/lfs/objects/batch'],
    ['/acme/platform/api.git/info/refs?service=git-upload-pack', undefined], // git's own middleware reads these
    ['/acme/platform/api/issues', undefined], // a page: the router reads it
    ['/acme/platform/api/blob/main/raw/x', undefined],
    ['/acme/api/raw/main/x', undefined],
    ['/api/issues', undefined],
    ['/_nuxt/app.js', undefined],
  ]
  for (const [path, want] of cases)
    assert.equal(groupRoute(path, isGroup), want, path)
})

// Nuxt's routes for the repo pages, as it generates them from app/pages (the parent's children are relative).
const C = {}
const nuxtRoutes = [
  { path: '/', name: 'index' },
  { path: '/orgs/new', name: 'orgs-new' },
  { path: '/:owner()', name: 'owner' },
  {
    path: '/:owner()/:repo()',
    name: 'owner-repo',
    children: [
      { path: ':slug(.*)*', name: 'owner-repo-slug' },
      { path: 'issues', name: 'owner-repo-issues' },
      { path: 'issues/:number()', name: 'owner-repo-issues-number', alias: ['/:owner()/:repo()/pull/:number()'] },
      { path: 'settings', name: 'owner-repo-settings' },
      { path: 'branches', name: 'owner-repo-branches' },
      { path: 'tags', name: 'owner-repo-tags' },
      { path: 'commits/:spec(.*)*', name: 'owner-repo-commits-spec' },
      { path: 'wiki/:page(.*)*', name: 'owner-repo-wiki-page' },
    ],
  },
].map(function component(r): RouteRecordRaw {
  return { ...r, component: C, ...('children' in r && { children: r.children.map(component) }) } as RouteRecordRaw
})

it('reads the owner, a subgroup\'s whole path, out of a page\'s URL', () => {
  const matcher = createRouterMatcher((options.routes as (r: RouteRecordRaw[]) => RouteRecordRaw[])(nuxtRoutes), {})
  const at = (path: string) => {
    const r = matcher.resolve({ path }, { path: '/', name: undefined, params: {}, matched: [], meta: {} })
    return [r.name, r.params.owner, r.params.repo, [r.params.kind, r.params.spec ?? r.params.number].flat().filter(Boolean).join('/')]
  }
  const cases: [string, unknown[]][] = [
    ['/acme', ['owner', 'acme', undefined, '']],
    ['/acme/api', ['owner-repo-home', 'acme', 'api', '']],
    // A subgroup's page is its parent's would-be repo; app/pages/[owner]/[repo].vue shows the subgroup.
    ['/acme/platform', ['owner-repo-home', 'acme', 'platform', '']],
    ['/acme/platform/api', ['owner-repo-home', 'acme/platform', 'api', '']],
    ['/acme/platform/backend/svc', ['owner-repo-home', 'acme/platform/backend', 'svc', '']],
    // Named like a server route (archive downloads): a subgroup like any other.
    ['/acme/clients/archive/old-site/issues', ['owner-repo-issues', 'acme/clients/archive', 'old-site', '']],
    ['/acme/platform/api/issues', ['owner-repo-issues', 'acme/platform', 'api', '']],
    ['/acme/platform/api/pull/3', ['owner-repo-issues-number', 'acme/platform', 'api', '3']],
    ['/acme/platform/api/tags', ['owner-repo-tags', 'acme/platform', 'api', '']],
    ['/acme/platform/api/tree/main/src/a.ts', ['owner-repo-slug', 'acme/platform', 'api', 'tree/main/src/a.ts']],
    ['/acme/platform/api/commits/feature/x', ['owner-repo-commits-spec', 'acme/platform', 'api', 'feature/x']],
    // Paths and branches named like pages stay paths and branches.
    ['/acme/api/blob/main/issues/x', ['owner-repo-slug', 'acme', 'api', 'blob/main/issues/x']],
    ['/acme/api/tree/settings', ['owner-repo-slug', 'acme', 'api', 'tree/settings']],
    ['/acme/api/tree/main/src/settings', ['owner-repo-slug', 'acme', 'api', 'tree/main/src/settings']],
    ['/acme/x/tree/tree/y', ['owner-repo-slug', 'acme', 'x', 'tree/tree/y']],
    // A top-level repo may still be named like a page.
    ['/acme/wiki', ['owner-repo-home', 'acme', 'wiki', '']],
    ['/acme/wiki/wiki/Home', ['owner-repo-wiki-page', 'acme', 'wiki', '']],
    ['/orgs/new', ['orgs-new', undefined, undefined, '']],
    // An API path without a handler isn't a repo's page (which would fetch a longer one).
    ['/api/owners/acme/platform/x', [undefined, undefined, undefined, '']],
  ]
  for (const [path, want] of cases)
    assert.deepEqual(at(path), want, path)
})

const work = mkdtempSync(join(tmpdir(), 'groups-test-'))
after(() => rmSync(work, { recursive: true, force: true }))

it('gives an organization\'s members, owners and all-repo teams their roles in its subgroups\' repos', () => {
  const db = openDb(join(work, 'app.db'))
  const id = (sql: string, ...p: (string | number | null)[]) => Number(db.prepare(sql).run(...p).lastInsertRowid)
  const user = (name: string) => id(`INSERT INTO users (name) VALUES (?)`, name)
  const org = (name: string, parent: number | null, baseRole = 'write') => id(`INSERT INTO users (kind, name, parent_id, base_role) VALUES ('org', ?, ?, ?)`, name, parent, baseRole)
  const [owner, member, sub, team, outsider] = ['olga', 'mo', 'sam', 'tess', 'otto'].map(user) as [number, number, number, number, number]
  const acme = org('acme', null, 'read')
  const platform = org('acme/platform', acme, 'write')
  const backend = org('acme/platform/backend', platform)
  db.prepare(`INSERT INTO org_members (org_id, user_id, role) VALUES (?, ?, 'owner'), (?, ?, 'member'), (?, ?, 'member')`).run(acme, owner, acme, member, platform, sub)
  const repo = id('INSERT INTO repos (owner_id, name) VALUES (?, ?)', backend, 'svc')
  const other = id('INSERT INTO repos (owner_id, name) VALUES (?, ?)', acme, 'site')
  const t = id(`INSERT INTO teams (org_id, name, role, all_repos) VALUES (?, 'ops', 'maintain', 1)`, acme)
  db.prepare('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)').run(t, team)

  const roles = (repoId: number, userId: number) => (db.prepare('SELECT role FROM repo_access WHERE repo_id = ? AND user_id = ?').all(repoId, userId) as { role: string }[]).map(r => r.role).sort()
  assert.deepEqual(roles(repo, owner), ['admin'])
  // acme's base role (read), two levels up; platform's members have platform's (write).
  assert.deepEqual(roles(repo, member), ['read'])
  assert.deepEqual(roles(repo, sub), ['write'])
  assert.deepEqual(roles(other, sub), [])
  assert.deepEqual(roles(repo, team), ['maintain'])
  assert.deepEqual(roles(repo, outsider), [])
  // Above, nothing comes down from below.
  assert.deepEqual((db.prepare('SELECT ancestor_id AS a FROM org_tree WHERE org_id = ? ORDER BY a').all(backend) as { a: number }[]).map(r => r.a), [acme, platform, backend])
  assert.deepEqual((db.prepare('SELECT ancestor_id AS a FROM org_tree WHERE org_id = ?').all(acme) as { a: number }[]).map(r => r.a), [acme])

  // CI secrets: the nearest organization's of a name, and the repo's own before any.
  const secret = (org: number, name: string, value: string, hidden = 1) => id('INSERT INTO org_secrets (org_id, name, value, secret) VALUES (?, ?, ?, ?)', org, name, value, hidden)
  secret(acme, 'A', 'acme')
  secret(acme, 'B', 'acme')
  secret(acme, 'C', 'acme')
  secret(platform, 'B', 'platform')
  secret(platform, 'C', 'platform')
  secret(acme, 'REGION', 'eu', 0)
  id('INSERT INTO action_secrets (repo_id, name, value, secret) VALUES (?, ?, ?, 1)', repo, 'C', 'repo')
  Object.assign(globalThis, { all: (sql: string, ...p: (string | number)[]) => db.prepare(sql).all(...p) })
  assert.deepEqual(jobSecrets(repo, true), { A: 'acme', B: 'platform', C: 'repo' })
  assert.deepEqual(jobSecrets(repo, false), { REGION: 'eu' })
  assert.deepEqual(jobSecrets(other, true), { A: 'acme', B: 'acme', C: 'acme' })
  db.close()
})

it('finds a subgroup named like a server route in that route\'s path', () => {
  const groups = new Set(['acme/clients', 'acme/clients/archive', 'acme/raw'])
  const isGroup = (names: string[]) => names.filter(n => groups.has(n)).sort((a, b) => b.length - a.length)[0]
  assert.equal(groupRoute('/acme/clients/archive/proj/raw/main/a.txt', isGroup), '/acme%2Fclients%2Farchive/proj/raw/main/a.txt')
  assert.equal(groupRoute('/acme/clients/raw/raw/main/a.txt', isGroup), '/acme%2Fclients/raw/raw/main/a.txt')
  assert.equal(groupRoute('/acme/raw/site/archive/main.zip', isGroup), '/acme%2Fraw/site/archive/main.zip')
  assert.equal(groupRoute('/acme/site/raw/main/a.txt', isGroup), undefined)
})
