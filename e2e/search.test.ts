import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { commit, startSite } from './site.ts'

// Code search over every repository: only what the one who asks can see, some at a time.

let site: Site
let ann: Ask, ben: Ask
interface Found { repos: { owner: string, name: string, files: { path: string, matches: { line: number, text: string }[] }[] }[], searched: number, total: number, next?: number }

before(async () => {
  site = await startSite()
  ann = await site.person('ann')
  // The first one is the site's admin, who sees everything.
  ben = await site.person('ben')
  await ann('POST', '/api/orgs', { name: 'acme' })
  await ann('POST', '/api/orgs', { name: 'infra', parent: 'acme' })
  for (const [owner, name, hidden] of [['ann', 'open', false], ['acme', 'secret', true], ['acme/infra', 'tools', false]] as const) {
    await ann('POST', '/api/repos', { owner, name, private: hidden, readme: true })
    await commit(ann, `${encodeURIComponent(owner)}/${name}`, 'main', { 'src/a.ts': 'one\nfetchEverything()\n', 'notes.md': 'about fetcheverything\n' })
  }
  await ann('POST', '/api/repos', { owner: 'ann', name: 'empty', private: false })
})
after(() => site.stop())

const names = (found: Found) => found.repos.map(r => `${r.owner}/${r.name}`).sort()
const search = (who: Ask, query: string) => who('GET', `/api/explore/code?${query}`) as Promise<Found>

test('code is found in the repositories one can see, forks left out', async () => {
  await ben('POST', '/api/repos/ann/open/forks', { owner: 'ben', name: 'open' })
  const all = await search(ann, 'q=fetchEverything')
  assert.deepEqual(names(all), ['acme/infra/tools', 'acme/secret', 'ann/open'])
  assert.equal(all.searched, all.total)
  assert.deepEqual(all.repos[0]!.files.find(f => f.path === 'src/a.ts')!.matches, [{ line: 2, text: 'fetchEverything()' }])
  assert.deepEqual(names(await search(ben, 'q=fetchEverything')), ['acme/infra/tools', 'ann/open'])
  assert.deepEqual(names(await search(ben, 'q=fetchEverything&owner=acme')), ['acme/infra/tools'])
  await assert.rejects(site.anyone('GET', '/api/explore/code?q=fetchEverything'), { status: 401 })
})

test('path: words say where, and next goes on from there', async () => {
  const only = await search(ann, `q=${encodeURIComponent('fetchEverything path:*.md')}`)
  assert.deepEqual(only.repos.flatMap(r => r.files.map(f => f.path)), ['notes.md', 'notes.md', 'notes.md'])
  const rest = await search(ann, 'q=fetchEverything&from=1')
  assert.equal(rest.repos.length <= 3 && rest.searched === rest.total, true)
  assert.deepEqual((await search(ann, 'q=fetchEverything&from=99')).repos, [])
  assert.deepEqual((await search(ann, 'q=x')).repos, [])
  const { files } = await ann('GET', `/api/repos/ann/open/search?q=${encodeURIComponent('fetchEverything path:SRC/')}`)
  assert.deepEqual(files.map((f: { path: string }) => f.path), ['src/a.ts'])
})
