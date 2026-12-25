import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import process from 'node:process'
import { after, before, test } from 'node:test'
import { startSite } from './site.ts'

// Who may do what where, against a second telling of the rules: organizations in one another, their base roles, teams,
// collaborators, and all of it changed at random, repositories and whole groups moved. After every step each person's
// role in each repository is what the rules here say, however it's asked. `KOVA_SEED=7` walks another way.

let site: Site
let root: Ask
const NAMES = ['ann', 'ben', 'cat', 'dan']
const people: Record<string, Ask> = {}

before(async () => {
  site = await startSite()
  root = await site.person('root')
  for (const name of NAMES)
    people[name] = await site.person(name)
})
after(() => site?.stop())

type Role = 'read' | 'write' | 'maintain' | 'admin'
const ROLES: Role[] = ['read', 'write', 'maintain', 'admin']
interface Org { name: string, parent?: Org, base: 'none' | 'read' | 'write', members: Map<string, 'owner' | 'member'> }
interface Repo { owner: Org | string, name: string, private: boolean, collaborators: Map<string, Role> }
interface Team { id: number, name: string, org: Org, role: Role, all: boolean, members: Set<string>, repos: Set<Repo> }

test('everyone\'s role in every repository is what the rules say, whatever happened before', async () => {
  let seed = Number(process.env.KOVA_SEED ?? 1)
  /** The same numbers every time (mulberry32), so a failure can be walked again. */
  const random = () => {
    seed = seed + 0x6D2B79F5 | 0
    let x = Math.imul(seed ^ seed >>> 15, 1 | seed)
    x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x
    return ((x ^ x >>> 14) >>> 0) / 4294967296
  }
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!
  const some = <T>(list: readonly T[]) => list.filter(() => random() < 0.4)

  const orgs: Org[] = []
  const repos: Repo[] = []
  let teams: Team[] = []
  const above = (org?: Org): Org[] => org ? [org, ...above(org.parent)] : []
  const inside = (org: Org) => orgs.filter(o => above(o).includes(org))
  const at = (owner: Org | string) => encodeURIComponent(typeof owner === 'string' ? owner : owner.name)
  const isIn = (name: string, org: Org) => above(org).some(o => o.members.has(name))

  function roleOf(name: string, repo: Repo): Role | undefined {
    const groups = typeof repo.owner === 'string' ? [] : above(repo.owner)
    const roles: (Role | 'none' | undefined)[] = [
      repo.owner === name ? 'admin' : undefined,
      repo.collaborators.get(name),
      ...groups.map(o => o.members.get(name) === 'owner' ? 'admin' : o.members.has(name) ? o.base : undefined),
      ...teams.filter(t => t.members.has(name) && (t.all ? groups.includes(t.org) : t.repos.has(repo))).map(t => t.role),
      repo.private ? undefined : 'read',
    ]
    return ROLES.findLast(role => roles.includes(role))
  }
  /** Whoever makes or brings a repository to an organization runs it there. */
  function keeps(name: string, repo: Repo) {
    if (typeof repo.owner !== 'string' && !above(repo.owner).some(o => o.members.get(name) === 'owner'))
      repo.collaborators.set(name, 'admin')
  }
  /** Teams take and keep only the organization's own people and repositories. */
  function tidy() {
    for (const t of teams) {
      t.members = new Set([...t.members].filter(name => isIn(name, t.org)))
      t.repos = new Set([...t.repos].filter(r => typeof r.owner !== 'string' && above(r.owner).includes(t.org)))
    }
  }

  let made = 0
  const steps: Record<string, () => Promise<unknown> | undefined> = {
    'an organization': async function () {
      const parent = orgs.length && random() < 0.6 ? pick(orgs) : undefined
      if (orgs.length > 7 || above(parent).length > 2)
        return
      const name = `o${++made}`
      const org: Org = { name: (await root('POST', '/api/orgs', { name, parent: parent?.name })).name, parent, base: 'write', members: new Map() }
      if (!parent)
        org.members.set('root', 'owner')
      orgs.push(org)
    },
    'a base role': async function () {
      const org = pick(orgs)
      org.base = pick(['none', 'read', 'write'])
      await root('PATCH', `/api/owners/${at(org)}`, { baseRole: org.base })
    },
    'a member': async function () {
      const [org, name, role] = [pick(orgs), pick(NAMES), pick(['owner', 'member', 'member'] as const)]
      await root('POST', `/api/owners/${at(org)}/members`, { name, role })
      org.members.set(name, role)
    },
    'a member gone': async function () {
      const org = pick(orgs)
      const name = pick(NAMES.filter(n => org.members.has(n)))
      if (!name)
        return
      await root('DELETE', `/api/owners/${at(org)}/members/${name}`)
      org.members.delete(name)
    },
    'a team': async function () {
      const org = pick(orgs)
      const old = teams.length > 5 ? pick(teams) : undefined
      const team: Team = { id: 0, name: old?.name ?? `t${++made}`, org: old?.org ?? org, role: pick(ROLES), all: random() < 0.3, members: new Set(some(NAMES)), repos: new Set() }
      const below = repos.filter(r => typeof r.owner !== 'string' && above(r.owner).includes(team.org))
      if (!team.all)
        team.repos = new Set(some(below))
      const { id } = await root('POST', `/api/owners/${at(team.org)}/teams`, {
        id: old?.id,
        name: team.name,
        role: team.role,
        allRepos: team.all,
        members: [...team.members],
        repos: [...team.repos].map(r => `${(r.owner as Org).name}/${r.name}`.slice(team.org.name.length + 1)),
      })
      teams = [...teams.filter(t => t !== old), { ...team, id }]
    },
    'a team gone': async function () {
      const team = pick(teams)
      if (!team || random() < 0.5)
        return
      await root('DELETE', `/api/owners/${at(team.org)}/teams/${team.id}`)
      teams = teams.filter(t => t !== team)
    },
    'a repository': async function () {
      if (repos.length > 8)
        return
      const name = pick(NAMES)
      const owner = random() < 0.3 ? name : pick(orgs)
      const repo: Repo = { owner, name: `r${++made}`, private: random() < 0.7, collaborators: new Map() }
      const may = typeof owner === 'string' || isIn(name, owner)
      const asked = people[name]!('POST', '/api/repos', { owner: typeof owner === 'string' ? owner : owner.name, name: repo.name, private: repo.private })
      if (!may)
        return void await assert.rejects(asked, { status: 403 })
      await asked
      keeps(name, repo)
      repos.push(repo)
    },
    'a collaborator': async function () {
      const [repo, name, role] = [pick(repos), pick(NAMES), pick(ROLES)]
      await root('POST', `/api/repos/${at(repo.owner)}/${repo.name}/collaborators`, { name, role })
      repo.collaborators.set(name, role)
    },
    'a collaborator gone': async function () {
      const repo = pick(repos)
      const name = pick([...repo.collaborators.keys()])
      if (!name)
        return
      await root('DELETE', `/api/repos/${at(repo.owner)}/${repo.name}/collaborators/${name}`)
      repo.collaborators.delete(name)
    },
    'a repository moved': async function () {
      const [repo, name] = [pick(repos), pick(NAMES)]
      const to = random() < 0.3 ? name : pick(orgs)
      const asked = people[name]!('POST', `/api/repos/${at(repo.owner)}/${repo.name}/transfer`, { owner: typeof to === 'string' ? to : to.name, name: repo.name })
      const role = roleOf(name, repo)
      if (role !== 'admin')
        return void await assert.rejects(asked, { status: role ? 403 : 404 })
      if (typeof to !== 'string' && repo.owner !== to && !isIn(name, to))
        return void await assert.rejects(asked, { status: 403 })
      await asked
      const moved = repo.owner !== to
      repo.owner = to
      if (moved)
        keeps(name, repo)
      tidy()
    },
    'a group moved': async function () {
      const org = pick(orgs.filter(o => o.parent) ?? [])
      const to = pick(orgs.filter(o => !org || !inside(org).includes(o)))
      if (!org || !to || above(to).length + Math.max(...inside(org).map(o => above(o).length - above(org).length + 1)) > 4)
        return
      const was = org.name
      const { name } = await root('POST', `/api/owners/${at(org)}/transfer`, { name: was.slice(was.lastIndexOf('/') + 1), parent: to.name })
      for (const o of inside(org))
        o.name = name + o.name.slice(was.length)
      org.parent = to
      tidy()
    },
  }

  await steps['an organization']!()
  await steps['a repository']!()
  while (repos.length < 2)
    await steps['a member']!().then(steps['a repository'])
  const walked: string[] = []
  for (let i = 0; i < 150; i++) {
    const [what, step] = pick(Object.entries(steps))
    await step()
    tidy()
    walked.push(what)
    // Three ways it's asked: one repository, the list of all, the list of those to push to.
    for (const name of NAMES) {
      const names = (list: Repo[]) => list.map(r => `${typeof r.owner === 'string' ? r.owner : r.owner.name}/${r.name}`).sort()
      const listed = async (query: string) => (await people[name]!('GET', `/api/repos${query}`) as { owner: string, name: string }[]).map(r => `${r.owner}/${r.name}`).sort()
      const said = `${name}, after ${walked.slice(-4).join(', ')} (step ${i})`
      assert.deepEqual(await listed(''), names(repos.filter(r => roleOf(name, r))), `seen by ${said}`)
      assert.deepEqual(await listed('?writable'), names(repos.filter(r => !['read', undefined].includes(roleOf(name, r)))), `writable for ${said}`)
      if (i % 5 === 4) {
        for (const repo of repos) {
          const role = await people[name]!('GET', `/api/repos/${at(repo.owner)}/${repo.name}`).then(r => r.access, (error: { status: number }) => error.status)
          assert.equal(role, roleOf(name, repo) ?? 404, `${names([repo])[0]} for ${said}`)
        }
      }
    }
  }
})
