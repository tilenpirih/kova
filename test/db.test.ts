import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, it } from 'node:test'
import { MIGRATIONS } from '../server/db/migrations.ts'
import { openDb } from '../server/utils/db.ts'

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
