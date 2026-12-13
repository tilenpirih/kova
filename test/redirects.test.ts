import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'

const work = mkdtempSync(join(tmpdir(), 'redirects-test-'))
after(() => rmSync(work, { recursive: true, force: true }))
// repo.ts uses Nitro's auto-imports: db.ts's helpers and the runtime config, given here.
Object.assign(globalThis, { useRuntimeConfig: () => ({ dataDir: work }) })
const db = await import('../server/utils/db.ts')
Object.assign(globalThis, db)
const { addRedirect, findRepo, findRepoOrMoved } = await import('../server/utils/repo.ts')

it('a renamed or transferred repo answers at its old address until a repo or subgroup takes it', () => {
  const acme = db.insert('INSERT INTO users (kind, name) VALUES (\'org\', \'acme\')')
  db.insert('INSERT INTO users (name) VALUES (\'alice\')')
  const id = db.insert('INSERT INTO repos (owner_id, name) VALUES (?, \'site\')', acme)
  // What transfer.post.ts does: the row moves, its address before is remembered.
  const move = (owner: string, name: string) => {
    const from = db.one<{ owner: string, name: string }>('SELECT o.name AS owner, r.name FROM repos r JOIN users o ON o.id = r.owner_id WHERE r.id = ?', id)!
    db.run('UPDATE repos SET owner_id = (SELECT id FROM users WHERE name = ?), name = ? WHERE id = ?', owner, name, id)
    addRedirect(id, from, { owner, name })
  }

  move('acme', 'web')
  move('alice', 'homepage')
  // Every earlier address, in any case, leads to where it is now; findRepo (is the name taken?) doesn't follow.
  for (const [owner, name] of [['acme', 'site'], ['ACME', 'Web'], ['alice', 'homepage']] as const)
    assert.deepEqual([findRepoOrMoved(owner, name)?.owner, findRepoOrMoved(owner, name)?.name], ['alice', 'homepage'])
  assert.equal(findRepo('acme', 'site'), undefined)

  // Back to an old name: no redirect to itself, and the address it left leads to it.
  move('acme', 'web')
  assert.equal(db.one('SELECT 1 FROM repo_redirects WHERE owner = \'acme\' AND name = \'web\''), undefined)
  assert.equal(findRepoOrMoved('alice', 'homepage')?.name, 'web')

  // A new repo or a subgroup at an old address wins.
  const other = db.insert('INSERT INTO repos (owner_id, name) VALUES (?, \'site\')', acme)
  assert.equal(findRepoOrMoved('acme', 'site')?.id, other)
  db.run('DELETE FROM repos WHERE id = ?', other)
  assert.equal(findRepoOrMoved('acme', 'site')?.id, id)
  db.insert('INSERT INTO users (kind, name, parent_id) VALUES (\'org\', \'acme/site\', ?)', acme)
  assert.equal(findRepoOrMoved('acme', 'site'), undefined)

  // Deleted, its addresses go with it.
  db.run('DELETE FROM repos WHERE id = ?', id)
  assert.equal(db.one<{ n: number }>('SELECT count(*) AS n FROM repo_redirects')?.n, 0)
})
