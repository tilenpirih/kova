import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { takeTurns } from '../server/utils/turns.ts'

/** Works that end when told to, and which of them have begun. */
function works(inTurn: ReturnType<typeof takeTurns>, count: number) {
  const begun: number[] = []
  const end: (() => void)[] = []
  const all = Array.from({ length: count }, (_, i) => inTurn(async () => {
    begun.push(i)
    await new Promise<void>(done => end[i] = done)
    return i
  }))
  return { begun, end, all }
}

test('so many at once, the rest in the order they came', async () => {
  const { begun, end, all } = works(takeTurns(2, () => 1), 5)
  await sleep(1)
  assert.deepEqual(begun, [0, 1])
  end[1]!()
  await sleep(1)
  assert.deepEqual(begun, [0, 1, 2])
  end[0]!()
  end[2]!()
  await sleep(1)
  end[3]!()
  end[4]!()
  assert.deepEqual(await Promise.all(all), [0, 1, 2, 3, 4])
})

test('one that fails gives its place on', async () => {
  const inTurn = takeTurns(1, () => 1)
  const failed = inTurn(() => Promise.reject(new Error('no')))
  const next = inTurn(async () => 'yes')
  await assert.rejects(failed, /no/)
  assert.equal(await next, 'yes')
})

test('while the thread is idle more go in, and their places don\'t stay', async () => {
  let busy = 0
  const inTurn = takeTurns(1, () => busy)
  const { begun, end, all } = works(inTurn, 3)
  await sleep(700)
  assert.deepEqual(begun, [0, 1, 2])
  busy = 1
  end.forEach(done => done())
  await Promise.all(all)
  const after = works(inTurn, 2)
  await sleep(300)
  assert.deepEqual(after.begun, [0])
  after.end[0]!()
  await sleep(1)
  after.end[1]!()
  await Promise.all(after.all)
})
