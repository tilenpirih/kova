import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluate, fill, isTrue } from '../server/utils/expressions.ts'

const contexts = {
  github: { 'ref': 'refs/heads/main', 'head_ref': '', 'workflow': 'CI', 'run_id': '12', 'event_name': 'push', 'event': { number: 7, pull_request: null, commits: [{ message: 'one' }, { message: 'two' }], labels: { a: { name: 'x' }, b: { name: 'Y' } } }, 'odd-name': 1 },
  inputs: { target: 'prod', dry: false },
}
const is = (source: string, value: unknown) => assert.deepEqual(evaluate(source, contexts), value, source)

test('expressions: what GitHub\'s come to', () => {
  is('github.ref', 'refs/heads/main')
  is('GitHub.REF', 'refs/heads/main')
  is(`github['run_id']`, '12')
  is('github.odd-name', 1)
  is('github.event.pull_request.number || github.ref', 'refs/heads/main')
  is('github.head_ref || github.run_id', '12')
  is(`github.ref == 'refs/heads/MAIN'`, true)
  is(`github.ref != 'refs/heads/main'`, false)
  is(`!inputs.dry && inputs.target == 'prod'`, true)
  is(`github.event_name == 'pull_request' && 'a' || 'b'`, 'b')
  is('github.event.commits[1].message', 'two')
  is('github.event.commits.*.message', ['one', 'two'])
  is(`contains(github.event.labels.*.name, 'y')`, true)
  is(`contains('Hello', 'ELL')`, true)
  is(`startsWith(github.ref, 'refs/heads/') && endsWith(github.ref, 'main')`, true)
  is(`format('{0}-{1}{{}}', 'a', github.event.number)`, 'a-7{}')
  is(`join(github.event.commits.*.message, '+')`, 'one+two')
  is(`fromJSON('{"a": [1, 2]}').a[1]`, 2)
  is(`'it''s'`, 'it\'s')
  is('1 < 2 && 2 >= 2 && 0x10 == 16 && -1.5 < 0', true)
  is(`null == 0 && '' == 0 && true == 1`, true)
  is(`'x' == 0`, false)
  is('(false || null) == null', true)
  is('github.nothing.at.all', null)
})

test('expressions: nothing of JavaScript\'s own, and errors where it\'s not an expression', () => {
  is('github.constructor', null)
  is('github.event.commits.length', null)
  is(`fromJSON('{}').__proto__`, null)
  for (const bad of ['', 'github.', '(1', '1 +', 'constructor()', 'constructor', 'secrets.key', 'success()', `'open`, 'a b', '&& 1', 'format(', `fromJSON('no')`, '('.repeat(4000)])
    assert.throws(() => evaluate(bad, contexts), bad.slice(0, 20))
  // Only what's needed is worked out.
  is(`true || fromJSON('no')`, true)
})

test('expressions: in a text', () => {
  assert.equal(fill('$' + '{{ github.workflow }}-$' + '{{ github.event.pull_request.number || github.ref }}', contexts), 'CI-refs/heads/main')
  assert.equal(fill('$' + `{{ format('}}{0}', 1) }} and }}`, contexts), '}1 and }}')
  assert.equal(fill('pages', contexts), 'pages')
  assert.equal(isTrue(true, contexts), true)
  assert.equal(isTrue('$' + `{{ github.event_name == 'push' }}`, contexts), true)
  assert.equal(isTrue('$' + `{{ startsWith(github.ref, 'refs/pull/') }}`, contexts), false)
  assert.equal(isTrue(undefined, contexts), false)
  const start = performance.now()
  fill(`$${'{{ '.repeat(1600)}`, contexts)
  fill(`$${'{{'.repeat(2400)}`, contexts)
  assert.ok(performance.now() - start < 1000)
})
