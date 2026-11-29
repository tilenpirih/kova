// The schema, one step per entry; never edit a step that has shipped, add one. db.ts applies the ones the database
// hasn't had yet (PRAGMA user_version counts them), each in a transaction.

const NOW = `(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))`

export const MIGRATIONS = [
  // 1: accounts, organizations, repositories, the site's settings.
  `
  -- Users and organizations share one namespace (/<name>), as on GitHub and Gitea: one table, two kinds.
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT 'user' CHECK (kind IN ('user', 'org')),
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    full_name TEXT NOT NULL DEFAULT '',
    email TEXT UNIQUE COLLATE NOCASE,
    password_hash TEXT,
    is_admin INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    totp_secret TEXT,
    totp_enabled_at TEXT,
    totp_last_step INTEGER,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  -- The cookie holds a random token; only its SHA-256 is stored.
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX sessions_user ON sessions (user_id);
  CREATE TABLE org_members (
    org_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
    PRIMARY KEY (org_id, user_id)
  );
  CREATE INDEX org_members_user ON org_members (user_id);
  CREATE TABLE repos (
    id INTEGER PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT '',
    private INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    pushed_at TEXT,
    UNIQUE (owner_id, name)
  );
  CREATE TABLE collaborators (
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('read', 'write', 'admin')),
    PRIMARY KEY (repo_id, user_id)
  );
  CREATE INDEX collaborators_user ON collaborators (user_id);
  -- Personal access tokens, for git over HTTP and API clients. Stored as SHA-256.
  CREATE TABLE tokens (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    last_used_at TEXT
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
]
