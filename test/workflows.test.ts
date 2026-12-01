import type { Workflow } from '../server/utils/workflows.ts'
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { parse } from 'yaml'
import { afterNeeds, globToRegExp, HEAD_START_MS, matrixCombinations, parseWorkflow, pickJob, planJobs, runsOn } from '../server/utils/workflows.ts'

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
  assert.equal(globToRegExp('*.js').test('a/b.js'), false)
  assert.equal(globToRegExp('**.js').test('a/b.js'), true)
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
