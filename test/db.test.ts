import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, it } from 'node:test'
import { MIGRATIONS } from '../server/db/migrations.ts'
import { openDb } from '../server/utils/db.ts'
import { holds, holdsWords } from '../server/utils/search.ts'

const work = mkdtempSync(join(tmpdir(), 'db-test-'))
after(() => rmSync(work, { recursive: true, force: true }))
const version = (db: DatabaseSync) => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version

it('an upgrade copies the database first; a new one and an up-to-date one don\'t', () => {
  const file = join(work, 'app.db')
  // The database as the release before the last migration left it.
  const old = new DatabaseSync(file)
  for (const sql of MIGRATIONS.slice(0, -1))
    old.exec(sql)
  old.exec(`PRAGMA user_version = ${MIGRATIONS.length - 1}`)
  old.close()

  openDb(file).close()
  const backup = new DatabaseSync(`${file}.v${MIGRATIONS.length - 1}.bak`)
  assert.equal(version(backup), MIGRATIONS.length - 1)
  backup.close()
  openDb(file).close()
  assert.equal(existsSync(`${file}.v${MIGRATIONS.length}.bak`), false)
  openDb(join(work, 'new.db')).close()
  assert.equal(existsSync(join(work, 'new.db.v0.bak')), false)
})

it('refuses a database a newer version upgraded', () => {
  const file = join(work, 'newer.db')
  const db = openDb(file)
  db.exec(`PRAGMA user_version = ${MIGRATIONS.length + 1}`)
  db.close()
  assert.throws(() => openDb(file), /knows/)
})

it('a bot goes with the repo or organization it was for; a person\'s account stays', () => {
  const db = openDb(join(work, 'bots.db'))
  db.exec(`
    INSERT INTO users (id, kind, name) VALUES (1, 'user', 'ann'), (2, 'org', 'acme'), (3, 'user', 'site-deploy-bot'), (4, 'user', 'acme-ci-bot');
    INSERT INTO repos (id, owner_id, name) VALUES (1, 2, 'site');
    INSERT INTO bots (user_id, repo_id, role) VALUES (3, 1, 'write');
    INSERT INTO bots (user_id, org_id, role) VALUES (4, 2, 'write');
    INSERT INTO tokens (user_id, name, token_hash) VALUES (3, 'deploy', 'x'), (4, 'ci', 'y');
  `)
  const names = () => (db.prepare('SELECT name FROM users ORDER BY id').all() as { name: string }[]).map(u => u.name)
  db.exec('DELETE FROM repos WHERE id = 1')
  assert.deepEqual(names(), ['ann', 'acme', 'acme-ci-bot'])
  db.exec('DELETE FROM users WHERE id = 2')
  assert.deepEqual(names(), ['ann'])
  assert.equal(db.prepare('SELECT 1 FROM tokens').get(), undefined)
  db.close()
})

it('searches: words in any order and any case, in every alphabet, and what LIKE reads as a pattern as itself', () => {
  const db = openDb(join(work, 'search.db'))
  db.exec(`CREATE TABLE notes (text TEXT); INSERT INTO notes VALUES ('Čas za Žabe'), ('ČAS'), ('casual'), ('100% done'), ('a_b'), ('ПРИВЕТ, Ärger')`)
  const find = (query: string) => {
    const [sql, params] = holdsWords('text', query)
    return db.prepare(`SELECT text FROM notes WHERE ${sql}`).all(...params).map(n => n.text)
  }
  assert.deepEqual(find('čas'), ['Čas za Žabe', 'ČAS'])
  assert.deepEqual(find('žABE za'), ['Čas za Žabe'])
  assert.deepEqual(find('CAS'), ['casual'])
  assert.deepEqual(find('привет ärg'), ['ПРИВЕТ, Ärger'])
  assert.deepEqual([find('%'), find('_'), find('\\')], [['100% done'], ['a_b'], []])
  assert.equal(find('  ').length, 6)
  const [sql, params] = holds('text', 'ča', '')
  assert.equal(db.prepare(`SELECT count(*) AS n FROM notes WHERE ${sql}`).get(...params)!.n, 2)
  db.close()
})
