import type { Ask, Site, Task } from './site.ts'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { commit, git, settled, startRunner, startSite, until } from './site.ts'

// CI with a stand-in runner: what starts a run, what waits for what, and what a fork's job is never given.

let site: Site
let ann: Ask, cat: Ask
let runner: Awaited<ReturnType<typeof startRunner>>

before(async () => {
  site = await startSite()
  ann = await site.person('ann')
  cat = await site.person('cat')
  runner = await startRunner(site, ann)
})
after(() => site.stop())

/** `${{ … }}`, which a template literal can't hold. */
const x = (expression: string) => `$` + `{{ ${expression} }}`
const JOB = 'runs-on: e2e\n    steps:\n      - run: echo hi\n'

/** A new repository of ann's with these workflows. */
async function repo(name: string, workflows: Record<string, string>) {
  await ann('POST', '/api/repos', { owner: 'ann', name, private: false, readme: true })
  await commit(ann, `ann/${name}`, 'main', Object.fromEntries(Object.entries(workflows).map(([file, text]) => [`.github/workflows/${file}.yml`, text])))
  const R = `/api/repos/ann/${name}`
  return {
    R,
    path: `ann/${name}`,
    runs: async () => (await ann('GET', `${R}/actions/runs`)).runs as { number: number, title: string, status: string }[],
    run: (n: number) => ann('GET', `${R}/actions/runs/${n}`),
    /** "Run workflow": the new run's number. */
    go: async (file: string, inputs = {}) => (await ann('POST', `${R}/actions/dispatch`, { workflow: `.github/workflows/${file}.yml`, branch: 'main', inputs })).number as number,
    act: (n: number, action: string) => ann('POST', `${R}/actions/runs/${n}`, { action }),
  }
}
type Repo = Awaited<ReturnType<typeof repo>>
const jobs = async (r: Repo, n: number) => (await r.run(n)).jobs.map((j: { queued: number, status: string }) => j.queued ? 'queued' : j.status).join()

test('one run of a concurrency group at a time; the newest takes the waiting one\'s place', async () => {
  const r = await repo('groups', { deploy: `on:\n  workflow_dispatch:\n    inputs:\n      to: { default: staging }\nrun-name: Deploy to ${x('inputs.to')}\nconcurrency: deploy-${x('inputs.to')}\njobs:\n  go:\n    ${JOB}` })
  const [one, two] = [await r.go('deploy', { to: 'prod' }), await r.go('deploy', { to: 'prod' })]
  assert.equal((await r.run(one)).title, 'Deploy to prod')
  const task = await runner.take()
  assert.equal((await r.run(two)).waitsFor, one)
  assert.ok(await runner.idle())
  const three = await r.go('deploy', { to: 'prod' })
  assert.equal((await r.run(two)).status, 'cancelled')
  assert.equal((await r.run(two)).replacedBy, three)
  const other = await r.go('deploy', { to: 'staging' })
  assert.equal((await r.run(other)).queued, 0)
  await runner.finish(await runner.take())
  await runner.finish(task, 'failure')
  await runner.finish(await runner.take())
  await until(async () => (await r.run(three)).status === 'success', 'the third run done')
  assert.ok(await runner.idle())
})

test('cancel-in-progress ends the running one, and its runner is told', async () => {
  const r = await repo('cancels', { ci: `on: push\nconcurrency:\n  group: ${x('github.ref')}\n  cancel-in-progress: ${x('github.ref != \'refs/heads/main\'')}\njobs:\n  go:\n    ${JOB}` })
  await runner.finish(await runner.take())
  await commit(ann, r.path, 'work', { a: '1' }, 'main')
  const task = await runner.take()
  await commit(ann, r.path, 'work', { a: '2' })
  const [newer, older] = await until(async () => {
    const all = await r.runs()
    return all.length === 3 && all[1]!.status === 'cancelled' ? all : undefined
  }, 'the older run cancelled')
  assert.equal((await r.run(older!.number)).replacedBy, newer!.number)
  assert.equal((await runner.finish(task) as { state: { result: number } }).state.result, 3)
  await runner.finish(await runner.take())
  assert.equal((await r.run(older!.number)).status, 'cancelled')
})

test('a job\'s own group holds only that job', async () => {
  const r = await repo('jobs', { ship: `on: workflow_dispatch\njobs:\n  test:\n    ${JOB}  deploy:\n    needs: test\n    concurrency: production\n    ${JOB}` })
  const [one, two] = [await r.go('ship'), await r.go('ship')]
  // Oldest first: the first run's test and deploy, then the second's test.
  await runner.finish(await runner.take())
  const deploy = await runner.take()
  await runner.finish(await runner.take())
  assert.deepEqual([await jobs(r, one), await jobs(r, two)], ['success,running', 'success,queued'])
  assert.ok(await runner.idle())
  await runner.finish(deploy)
  assert.equal(await jobs(r, two), 'success,waiting')
  await runner.finish(await runner.take())
})

test('jobs that wait for a runner nobody has are in no one\'s way', async () => {
  const r = await repo('macs', {
    macs: `on: workflow_dispatch\njobs:\n  go:\n    strategy:\n      matrix:\n        a: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]\n        b: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\n    ${JOB.replace('e2e', '[e2e, macos]')}`,
    ci: `on: workflow_dispatch\njobs:\n  go:\n    ${JOB}`,
  })
  const macs = await r.go('macs')
  const waiting = (await r.run(macs)).jobs
  assert.deepEqual([waiting.length, waiting[0].runners], [110, 'none'])
  const ci = await r.go('ci')
  await runner.finish(await runner.take())
  await until(async () => (await r.run(ci)).status === 'success', 'the job after them done')
  assert.ok(await runner.idle())
  await r.act(macs, 'cancel')
})

test('releases, and pull requests ready or closed, start what asks for them', async () => {
  const r = await repo('events', {
    release: `on: {release: {types: [published]}}\nrun-name: ${x('github.event.action')} ${x('github.ref')}\njobs:\n  go:\n    ${JOB}`,
    pull: `on: {pull_request: {types: [closed, ready_for_review], paths: ['*.txt']}}\nrun-name: ${x('github.event.action')} ${x('github.event.pull_request.merged')}\njobs:\n  go:\n    ${JOB}`,
  })
  const started: string[] = []
  const starts = async (title: string) => {
    started.unshift(title)
    await until(async () => (await r.runs())[0]?.title === title, title)
    assert.deepEqual((await r.runs()).map(run => run.title), started)
    await runner.finish(await runner.take())
  }
  const { id } = await ann('POST', `${r.R}/releases`, { tag: 'v1', title: 'One', draft: true })
  await settled()
  assert.equal((await r.runs()).length, 0, 'a draft starts nothing')
  await ann('POST', `${r.R}/releases`, { id, tag: 'v1', title: 'One' })
  await starts('published refs/tags/v1')
  await commit(ann, r.path, 'work', { 'a.txt': 'a' }, 'main')
  const { number } = await ann('POST', `${r.R}/pulls`, { title: 'Work', head: 'work', base: 'main', draft: true })
  await ann('PATCH', `${r.R}/pulls/${number}`, { draft: false })
  await starts('ready_for_review false')
  await ann('POST', `${r.R}/pulls/${number}/merge`, { method: 'squash' })
  await starts('closed true')
})

test('a fork\'s run waits for someone who can write, and gets no secrets then', async () => {
  const r = await repo('forked', { ci: `on: pull_request\njobs:\n  go:\n    ${JOB}`, deploy: `on: workflow_dispatch\nconcurrency: production\njobs:\n  go:\n    ${JOB}` })
  for (const [name, secret] of [['TOP', true], ['HOST', false]])
    await ann('POST', `${r.R}/actions/secrets`, { name, value: 'x', secret })
  const deploying = await r.go('deploy')
  const deploy = await runner.take()
  assert.ok(deploy.secrets.TOP && deploy.vars.HOST)

  // Its workflow asks for the group ann's deploys use, and to end what runs in it.
  await cat('POST', `${r.R}/forks`, { owner: 'cat' })
  await commit(cat, 'cat/forked', 'idea', { '.github/workflows/ci.yml': `on: pull_request\nconcurrency:\n  group: production\n  cancel-in-progress: true\njobs:\n  go:\n    ${JOB}` }, 'main')
  const { number } = await cat('POST', `${r.R}/pulls`, { title: 'Idea', head: 'cat:idea', base: 'main' })
  const held = async (who: Ask) => (await who('GET', `${r.R}/issues/${number}`)).pullDetail.heldRuns[0]?.number as number | undefined
  const first = await until(() => held(ann), 'the held run')
  assert.ok(await runner.idle())
  await assert.rejects(cat('POST', `${r.R}/actions/runs/${first}`, { action: 'approve' }), { status: 403 })

  // Another push: that one waits instead, and the one looked at before can't be let go any more.
  await commit(cat, 'cat/forked', 'idea', { b: 'b' })
  const second = await until(async () => {
    const n = await held(ann)
    return n !== first ? n : undefined
  }, 'the second held run')
  await assert.rejects(r.act(first, 'approve'), { status: 409 })
  await r.act(second, 'approve')
  const check = (task: Task) => assert.deepEqual([Object.keys(task.secrets).filter(k => !k.endsWith('_TOKEN')), Object.keys(task.vars)], [[], []])
  const task = await runner.take()
  check(task)
  assert.equal((await r.run(deploying)).status, 'running', 'the deploy goes on')

  // Its token reads, no more.
  const dir = join(site.dir, 'fork')
  await git(['clone', '-q', `${site.base.replace('://', `://x:${task.secrets.GITHUB_TOKEN}@`)}/ann/forked.git`, dir])
  writeFileSync(join(dir, 'x'), 'x')
  await git(['add', '-A'], { cwd: dir })
  await git(['commit', '-qm', 'x'], { cwd: dir })
  await assert.rejects(git(['push', 'origin', 'HEAD:main'], { cwd: dir }), /403/)
  await runner.finish(task)
  await runner.finish(deploy)

  await r.act(second, 'rerun')
  const again = await runner.take()
  check(again)
  await runner.finish(again)
})

test('artifacts: filled by several steps and jobs (v3), or one zip (v4)', async () => {
  const r = await repo('kept', { ci: `on: workflow_dispatch\njobs:\n  one:\n    ${JOB}  two:\n    ${JOB}` })
  const n = await r.go('ci')
  const [one, two] = [await runner.take(), await runner.take()]
  const ask = async (task: Task, path: string, init: RequestInit = {}) => {
    const answer = await fetch(path.startsWith('http') ? path : `${site.base}${path}`, { ...init, headers: { 'authorization': `Bearer ${task.runtime}`, 'content-type': 'application/json', ...init.headers } })
    assert.ok(answer.ok, `${init.method ?? 'GET'} ${path}: ${answer.status} ${answer.statusText}`)
    return answer
  }
  const { run } = JSON.parse(Buffer.from(one.runtime.split('.')[1]!, 'base64url').toString())
  const V3 = `/api/actions_pipeline/_apis/pipelines/workflows/${run}/artifacts`
  const upload = async (task: Task, name: string, files: Record<string, string>) => {
    const { fileContainerResourceUrl } = await (await ask(task, V3, { method: 'POST', body: JSON.stringify({ Type: 'actions_storage', Name: name }) })).json()
    for (const [path, text] of Object.entries(files)) {
      // As the toolkit: in two chunks, the larger gzipped as a whole first.
      const body = path.endsWith('.gz') ? gzipSync(text) : Buffer.from(text)
      const half = Math.ceil(body.length / 2)
      for (const [from, to] of [[0, half], [half, body.length]] as const) {
        await ask(task, `${fileContainerResourceUrl}?itemPath=${encodeURIComponent(`${name}/${path}`)}`, {
          method: 'PUT',
          body: body.subarray(from, to),
          headers: { 'content-range': `bytes ${from}-${to - 1}/${body.length}`, ...(path.endsWith('.gz') && { 'content-encoding': 'gzip' }) },
        })
      }
    }
    await ask(task, `${V3}?artifactName=${name}`, { method: 'PATCH', body: '{}' })
  }
  // The same name at the same moment, then another step of a job whose upload was done.
  await Promise.all([upload(one, 'dist', { 'a.txt': 'from one' }), upload(two, 'dist', { 'sub/b.gz': 'from two, packed' })])
  await upload(one, 'dist', { 'c.txt': 'a second step' })
  const list = await (await ask(two, V3)).json()
  assert.deepEqual(list.value.map((a: { name: string, size: number }) => [a.name, a.size]), [['dist', 'from one'.length + 'from two, packed'.length + 'a second step'.length]])
  const { value: files } = await (await ask(two, list.value[0].url)).json()
  assert.deepEqual(files.map((f: { path: string }) => f.path), ['dist/a.txt', 'dist/c.txt', 'dist/sub/b.gz'])
  assert.equal(await (await ask(two, files[2].contentLocation)).text(), 'from two, packed')

  const v4 = async (task: Task, method: string, body: object) => (await ask(task, `/twirp/github.actions.results.api.v1.ArtifactService/${method}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })).json()
  const { signedUploadUrl } = await v4(one, 'CreateArtifact', { name: 'logs', version: 4 })
  for (const [id, part] of [['MQ==', 'not really '], ['Mg==', 'a zip']])
    await ask(one, `${signedUploadUrl}&comp=block&blockid=${encodeURIComponent(id!)}`, { method: 'PUT', body: part })
  await ask(one, `${signedUploadUrl}&comp=blocklist`, { method: 'PUT', body: '<BlockList><Latest>MQ==</Latest><Latest>Mg==</Latest></BlockList>' })
  await v4(one, 'FinalizeArtifact', { name: 'logs', size: '16' })
  await assert.rejects(v4(two, 'CreateArtifact', { name: 'logs', version: 4 }), /409/)
  const { signedUrl } = await v4(two, 'GetSignedArtifactURL', { name: 'logs' })
  assert.equal(await (await fetch(signedUrl)).text(), 'not really a zip')

  // On the run's page, and gone for a job that ended.
  const kept = (await r.run(n)).artifacts as { id: number, name: string }[]
  assert.deepEqual(kept.map(a => a.name), ['dist', 'logs'])
  const zip = Buffer.from(await (await fetch(`${site.base}${r.R}/actions/artifacts/${kept[0]!.id}`)).arrayBuffer())
  assert.ok(['a.txt', 'c.txt', 'sub/b.gz', 'from two, packed'].every(text => zip.includes(text)))
  await runner.finish(one)
  await runner.finish(two)
  await assert.rejects(ask(one, V3), /401/)
})
