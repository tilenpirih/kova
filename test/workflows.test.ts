import type { Workflow } from '../server/utils/workflows.ts'
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { parse } from 'yaml'
import { afterNeeds, cronMatches, filterPattern, HEAD_START_MS, matrixCombinations, parseWorkflow, pickJob, planJobs, runSettings, runsOn, schedules } from '../server/utils/workflows.ts'

const wf = (text: string) => parseWorkflow(text, '.github/workflows/ci.yml') as Workflow

it('triggers: events, branch and tag filters, paths, pull request types', () => {
  const w = wf(`
on:
  push:
    branches: [main, 'release/**', '!release/old']
    paths-ignore: ['docs/**']
  pull_request:
    branches: [main]
jobs: { a: { runs-on: ubuntu-latest, steps: [{ run: echo }] } }`)
  assert.equal(runsOn(w, { event: 'push', ref: 'refs/heads/main' }), true)
  assert.equal(runsOn(w, { event: 'push', ref: 'refs/heads/release/1/x' }), true)
  assert.equal(runsOn(w, { event: 'push', ref: 'refs/heads/release/old' }), false)
  assert.equal(runsOn(w, { event: 'push', ref: 'refs/heads/feature' }), false)
  assert.equal(runsOn(w, { event: 'push', ref: 'refs/tags/v1' }), false, 'branch filters only: no tags')
  assert.equal(runsOn(w, { event: 'push', ref: 'refs/heads/main', paths: ['docs/a.md'] }), false)
  assert.equal(runsOn(w, { event: 'push', ref: 'refs/heads/main', paths: ['docs/a.md', 'src/x.ts'] }), true)
  assert.equal(runsOn(w, { event: 'pull_request', ref: 'refs/heads/main', action: 'synchronize' }), true)
  assert.equal(runsOn(w, { event: 'pull_request', ref: 'refs/heads/main', action: 'closed' }), false)
  assert.equal(runsOn(w, { event: 'workflow_dispatch', ref: 'refs/heads/main' }), false)
  const simple = wf('on: [push, workflow_dispatch]\njobs: { a: { runs-on: x } }')
  assert.equal(runsOn(simple, { event: 'push', ref: 'refs/tags/v1' }), true)
  assert.equal(runsOn(simple, { event: 'workflow_dispatch', ref: 'refs/heads/main' }), true)
  assert.equal(filterPattern('*.js').test('a/b.js'), false)
  assert.equal(filterPattern('**.js').test('a/b.js'), true)
  assert.equal((parseWorkflow('on: push', 'x.yml') as { error: string }).error, 'No jobs')
})

it('matrix: combinations, exclude, include extends or adds', () => {
  assert.deepEqual(matrixCombinations({ os: ['a', 'b'], node: [18, 20], exclude: [{ os: 'b', node: 18 }] }), [{ os: 'a', node: 18 }, { os: 'a', node: 20 }, { os: 'b', node: 20 }])
  assert.deepEqual(matrixCombinations({ fruit: ['apple', 'pear'], include: [{ color: 'green' }, { fruit: 'apple', shape: 'round' }, { fruit: 'banana' }] }), [
    { fruit: 'apple', color: 'green', shape: 'round' },
    { fruit: 'pear', color: 'green' },
    { fruit: 'banana' },
  ])
  assert.deepEqual(matrixCombinations(undefined), [{}])
})

it('a workflow that is too much, or could never end, says so instead of running', () => {
  const error = (jobs: string) => (parseWorkflow(`on: push\njobs: ${jobs}`, 'x.yml') as { error?: string }).error
  const ten = '[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]'
  const lists = (names: string) => `{ a: { strategy: { matrix: { ${[...names].map(n => `${n}: ${ten}`).join(', ')} } } } }`
  assert.equal(error(lists('xy')), undefined)
  // Ten billion of them, had they been counted by making them.
  assert.match(error(lists('abcdefghij'))!, /^a: a matrix makes 256 jobs at most/)
  assert.match(error(lists('xyz'))!, /256/)
  assert.match(error(`{ a: { strategy: { matrix: { ${Array.from({ length: 5000 }, (_, i) => `k${i}: [1]`).join(', ')} } } } }`)!, /256/)
  assert.match(error(`{ ${Array.from({ length: 1001 }, (_, i) => `j${i}: {}`).join(', ')} }`)!, /^Too many jobs: 1001/)
  assert.equal(error('{ a: { needs: b }, b: { needs: [c, gone] }, c: {} }'), undefined)
  assert.equal(error('{ a: { needs: b }, b: { needs: a }, c: {}, d: { needs: [a, c] } }'), 'Jobs that need each other: a, b, d')
  assert.match((parseWorkflow(null, 'x.yml') as { error: string }).error, /too big/)
})

it('jobs: one per combination, each a workflow of its own; needs; after a failed need', () => {
  const jobs = planJobs(wf(`
name: CI
on: push
env: { A: '1' }
jobs:
  test:
    runs-on: \${{ matrix.os }}
    strategy: { matrix: { os: [ubuntu-latest, debian] } }
    steps: [{ run: npm test }]
  deploy:
    needs: [test, nothing]
    if: always()
    runs-on: [self-hosted]
    steps: [{ uses: actions/checkout@v4 }]`))
  assert.deepEqual(jobs.map(j => [j.key, j.name, j.runsOn, j.needs]), [
    ['test', 'test (ubuntu-latest)', ['ubuntu-latest'], []],
    ['test', 'test (debian)', ['debian'], []],
    ['deploy', 'deploy', ['self-hosted'], ['test']],
  ])
  const payload = parse(jobs[1]!.payload)
  assert.deepEqual(Object.keys(payload.jobs), ['test'])
  assert.deepEqual(payload.jobs.test.strategy.matrix, { os: ['debian'] })
  assert.equal(payload.env.A, '1')
  assert.equal(afterNeeds('', ['success', 'success']), 'waiting')
  assert.equal(afterNeeds('', ['success', 'failure']), 'skipped')
  assert.equal(afterNeeds(jobs[2]!.condition, ['failure']), 'waiting')
})

it('runner priority: an idle runner ranked higher gets a head start on the jobs it could take, then anyone may', () => {
  const now = Date.parse('2026-12-01T10:00:00Z')
  const job = (id: number, runsOn: string[], waited: number) => ({ id, runsOn: JSON.stringify(runsOn), waitingSince: new Date(now - waited).toISOString() })
  const jobs = [job(1, ['ubuntu-latest'], 1000), job(2, ['gpu'], 1000), job(3, ['ubuntu-latest'], 1000)]
  const mine = new Set(['ubuntu-latest', 'gpu'])
  // No one ranked higher: the oldest it can take.
  assert.equal(pickJob(jobs, mine, [])?.id, 1)
  // A fast idle ubuntu runner ranked higher: this one leaves it the ubuntu jobs, takes what only it can.
  assert.equal(pickJob(jobs, mine, [new Set(['ubuntu-latest'])], now)?.id, 2)
  assert.equal(pickJob([jobs[0]!, jobs[2]!], mine, [new Set(['ubuntu-latest'])], now), undefined)
  // Past the head start, it's anyone's.
  assert.equal(pickJob([job(4, ['ubuntu-latest'], HEAD_START_MS + 1)], mine, [new Set(['ubuntu-latest'])], now)?.id, 4)
  // Labels still decide first.
  assert.equal(pickJob([job(5, ['windows'], 0)], mine, [], now), undefined)
})

it('schedule: cron in UTC, ranges, steps, lists, names; day of month or weekday when both are given', () => {
  const at = (iso: string) => new Date(iso)
  // 2026-12-14 is a Monday.
  assert.ok(cronMatches('30 5 * * 1-5', at('2026-12-14T05:30:00Z')))
  assert.ok(!cronMatches('30 5 * * 1-5', at('2026-12-13T05:30:00Z')), 'Sunday')
  assert.ok(!cronMatches('30 5 * * 1-5', at('2026-12-14T05:31:00Z')))
  assert.ok(cronMatches('*/15 * * * *', at('2026-12-14T07:45:00Z')))
  assert.ok(!cronMatches('*/15 * * * *', at('2026-12-14T07:50:00Z')))
  assert.ok(cronMatches('0 0 1,15 * *', at('2026-12-15T00:00:00Z')))
  assert.ok(cronMatches('0 9 * dec mon', at('2026-12-14T09:00:00Z')))
  assert.ok(cronMatches('0 9 * * 7', at('2026-12-13T09:00:00Z')), '7 is Sunday too')
  assert.ok(cronMatches('0 9-17/4 * * *', at('2026-12-14T13:00:00Z')))
  assert.ok(!cronMatches('0 9-17/4 * * *', at('2026-12-14T15:00:00Z')))
  // Both restricted: either one (the 1st, or any Monday); a */ step doesn't restrict.
  assert.ok(cronMatches('0 0 1 * 1', at('2026-12-14T00:00:00Z')))
  assert.ok(!cronMatches('0 0 */2 * 1', at('2026-12-15T00:00:00Z')))
  for (const bad of ['* * * *', '60 * * * *', '* * * * 8', 'a b c d e', '*/0 * * * *', '5-1 * * * *'])
    assert.ok(!cronMatches(bad, at('2026-12-14T00:00:00Z')), bad)

  const nightly = parseWorkflow('on:\n  schedule:\n    - cron: "0 3 * * *"\n  push:\njobs: { a: { runs-on: x, steps: [] } }', 'n.yml') as Workflow
  assert.deepEqual(schedules(nightly), ['0 3 * * *'])
  assert.ok(runsOn(nightly, { event: 'schedule', ref: 'refs/heads/main', at: at('2026-12-14T03:00:00Z') }))
  assert.ok(!runsOn(nightly, { event: 'schedule', ref: 'refs/heads/main', at: at('2026-12-14T04:00:00Z') }))
  const pushOnly = parseWorkflow('on: push\njobs: { a: { runs-on: x, steps: [] } }', 'p.yml') as Workflow
  assert.ok(!runsOn(pushOnly, { event: 'schedule', ref: 'refs/heads/main', at: at('2026-12-14T03:00:00Z') }))
})

it('a run\'s title and concurrency group, their expressions worked out', () => {
  const settings = (yaml: string) => runSettings(parseWorkflow(`${yaml}\non: push\njobs: {a: {runs-on: x}}`, 'w.yml') as Workflow, { github: { ref: 'refs/heads/main', workflow: 'CI' }, inputs: {}, vars: {} })
  const e = (source: string) => `$` + `{{ ${source} }}`
  assert.deepEqual(settings(''), { title: '', group: '', cancels: false })
  assert.deepEqual(settings(`run-name: Build ${e('github.ref')}\nconcurrency: pages`), { title: 'Build refs/heads/main', group: 'pages', cancels: false })
  assert.deepEqual(settings(`concurrency:\n  group: ${e('github.workflow')}-${e('github.head_ref || github.ref')}\n  cancel-in-progress: true`), { title: '', group: 'CI-refs/heads/main', cancels: true })
  assert.equal(settings(`concurrency:\n  group: x\n  cancel-in-progress: ${e(`github.ref != 'refs/heads/main'`)}`).cancels, false)
  assert.throws(() => settings(`concurrency: ${e('matrix.os')}`))
})

it('a release runs a workflow once, whichever of its types it asks for', () => {
  const on = (types: string) => parseWorkflow(`on: {release: ${types}}\njobs: {a: {runs-on: x}}`, 'w.yml') as Workflow
  const out = (types: string, action = 'released') => runsOn(on(types), { event: 'release', ref: 'refs/tags/v1', action })
  assert.ok(out('null') && out('{types: [published]}') && out('{types: created}') && out('{types: [released, published]}'))
  assert.ok(!out('{types: [prereleased]}') && out('{types: [prereleased]}', 'prereleased') && !out('{types: [deleted]}'))
  assert.ok(!runsOn(on('null'), { event: 'push', ref: 'refs/tags/v1' }))
})
