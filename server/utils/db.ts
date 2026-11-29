import type { SQLInputValue, StatementSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS } from '../db/migrations.ts'

// SQLite through Node's own node:sqlite: no ORM, no native module, no query engine in memory. Queries are plain SQL
// with ? parameters; columns come back as written, so alias snake_case ones (full_name AS fullName).

/** Brings a database up to the newest schema. */
export function migrate(db: DatabaseSync) {
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN')
    try {
      db.exec(MIGRATIONS[i]!)
      db.exec(`PRAGMA user_version = ${i + 1}`)
      db.exec('COMMIT')
    }
    catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
}

export function openDb(file: string) {
  const db = new DatabaseSync(file)
  // WAL: readers don't wait for a writer. NORMAL is safe with WAL (a power cut can lose the last commit, not corrupt).
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000')
  migrate(db)
  return db
}

// One connection per process, kept across dev reloads; statements prepared once.
const state = globalThis as unknown as { db?: DatabaseSync, statements?: Map<string, StatementSync>, migrations?: number }

function database() {
  if (!state.db) {
    const dir = useRuntimeConfig().dataDir
    mkdirSync(dir, { recursive: true })
    state.db = openDb(join(dir, 'app.db'))
    state.statements = new Map()
  }
  // A migration added while the dev server runs.
  else if (state.migrations !== MIGRATIONS.length) {
    migrate(state.db)
  }
  state.migrations = MIGRATIONS.length
  return state.db
}

function statement(sql: string) {
  const db = database()
  let prepared = state.statements!.get(sql)
  if (!prepared)
    state.statements!.set(sql, prepared = db.prepare(sql))
  return prepared
}

export const one = <T>(sql: string, ...params: SQLInputValue[]) => statement(sql).get(...params) as T | undefined
export const all = <T>(sql: string, ...params: SQLInputValue[]) => statement(sql).all(...params) as T[]
export const run = (sql: string, ...params: SQLInputValue[]) => statement(sql).run(...params)
/** The new row's id from an INSERT. */
export const insert = (sql: string, ...params: SQLInputValue[]) => Number(run(sql, ...params).lastInsertRowid)

/** Runs `fn` in one transaction: all of it or none. Inside another one, it's part of that. */
export function transaction<T>(fn: () => T): T {
  const db = database()
  if (db.isTransaction)
    return fn()
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  }
  catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z')
