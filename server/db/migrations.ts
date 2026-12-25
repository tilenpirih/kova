// The schema, one step per entry; never edit a step that has shipped, add one. db.ts applies the ones the database
// hasn't had yet (PRAGMA user_version counts them), each in a transaction.

const NOW = `(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))`

/** Owners and organization members watch the repos there (migration 12; the seed after it fills a database). */
export const WATCH_BACKFILL = `
  INSERT OR IGNORE INTO watches (user_id, repo_id) SELECT r.owner_id, r.id FROM repos r JOIN users u ON u.id = r.owner_id WHERE u.kind = 'user';
  INSERT OR IGNORE INTO watches (user_id, repo_id) SELECT m.user_id, r.id FROM repos r JOIN org_members m ON m.org_id = r.owner_id;
`

/** The activity feed from issues, comments and releases already there (migration 13, and the seed). */
export const ACTIVITY_BACKFILL = `
  INSERT INTO activity (repo_id, actor_id, kind, issue_id, created_at)
    SELECT i.repo_id, i.author_id, CASE WHEN p.issue_id IS NULL THEN 'issue_opened' ELSE 'pull_opened' END, i.id, i.created_at
    FROM issues i LEFT JOIN pull_requests p ON p.issue_id = i.id;
  INSERT INTO activity (repo_id, actor_id, kind, issue_id, data, created_at)
    SELECT i.repo_id, c.author_id,
      CASE c.kind
        WHEN 'comment' THEN 'comment'
        WHEN 'merged' THEN 'pull_merged'
        WHEN 'closed' THEN CASE WHEN p.issue_id IS NULL THEN 'issue_closed' ELSE 'pull_closed' END
        WHEN 'reopened' THEN CASE WHEN p.issue_id IS NULL THEN 'issue_reopened' ELSE 'pull_reopened' END
        ELSE 'review'
      END,
      i.id, json_object('comment', c.id, 'review', c.kind), c.created_at
    FROM comments c JOIN issues i ON i.id = c.issue_id LEFT JOIN pull_requests p ON p.issue_id = i.id;
  INSERT INTO activity (repo_id, actor_id, kind, data, created_at)
    SELECT repo_id, author_id, 'release', json_object('tag', tag, 'title', title), created_at FROM releases WHERE draft = 0;
`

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

  // 2: issues with labels, milestones, comments, a kanban board, and time tracking.
  `
  CREATE TABLE labels (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE,
    color TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    UNIQUE (repo_id, name)
  );
  CREATE TABLE milestones (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    due_on TEXT,
    closed_at TEXT
  );
  -- The board's columns, left to right. The last one is "done": an issue moved there is closed.
  CREATE TABLE board_columns (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL
  );
  CREATE TABLE issues (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    number INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    author_id INTEGER REFERENCES users ON DELETE SET NULL,
    assignee_id INTEGER REFERENCES users ON DELETE SET NULL,
    milestone_id INTEGER REFERENCES milestones ON DELETE SET NULL,
    column_id INTEGER REFERENCES board_columns ON DELETE SET NULL,
    -- Order within its board column.
    position REAL NOT NULL DEFAULT 0,
    estimate_minutes INTEGER,
    closed_at TEXT,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    updated_at TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (repo_id, number)
  );
  CREATE INDEX issues_open ON issues (repo_id, closed_at);
  CREATE TABLE issue_labels (
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    label_id INTEGER NOT NULL REFERENCES labels ON DELETE CASCADE,
    PRIMARY KEY (issue_id, label_id)
  );
  CREATE INDEX issue_labels_label ON issue_labels (label_id);
  CREATE TABLE comments (
    id INTEGER PRIMARY KEY,
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    author_id INTEGER REFERENCES users ON DELETE SET NULL,
    body TEXT NOT NULL,
    -- 'comment', or what happened: 'closed', 'reopened'.
    kind TEXT NOT NULL DEFAULT 'comment',
    created_at TEXT NOT NULL DEFAULT ${NOW},
    updated_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX comments_issue ON comments (issue_id);
  -- Who worked how long on which issue, and when. A running stopwatch is an entry with no seconds yet: one per person.
  -- Users with tracked time can't be deleted (no ON DELETE): the company's records stay whole.
  CREATE TABLE time_entries (
    id INTEGER PRIMARY KEY,
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users,
    started_at TEXT NOT NULL,
    seconds INTEGER,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX time_entries_issue ON time_entries (issue_id);
  CREATE INDEX time_entries_user ON time_entries (user_id, started_at);
  CREATE UNIQUE INDEX time_entries_running ON time_entries (user_id) WHERE seconds IS NULL;
  `,

  // 3: how each person sees dates and times (null: the browser's zone, the defaults), and what each session is.
  `
  ALTER TABLE users ADD COLUMN timezone TEXT;
  ALTER TABLE users ADD COLUMN date_format TEXT;
  ALTER TABLE users ADD COLUMN time_format TEXT;
  ALTER TABLE sessions ADD COLUMN created_at TEXT;
  ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;
  ALTER TABLE sessions ADD COLUMN user_agent TEXT NOT NULL DEFAULT '';
  ALTER TABLE sessions ADD COLUMN ip TEXT NOT NULL DEFAULT '';
  `,

  // 4: several people on one issue (issues.assignee_id is superseded; SQLite can't drop a column a key points at), and
  // profile pictures (the version of the uploaded one, which its URL carries).
  `
  CREATE TABLE issue_assignees (
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    PRIMARY KEY (issue_id, user_id)
  );
  CREATE INDEX issue_assignees_user ON issue_assignees (user_id);
  INSERT INTO issue_assignees (issue_id, user_id) SELECT id, assignee_id FROM issues WHERE assignee_id IS NOT NULL;
  UPDATE issues SET assignee_id = NULL;
  ALTER TABLE users ADD COLUMN avatar TEXT;
  `,

  // 5: SSH keys for git over SSH (server/plugins/ssh.ts). A key signs in one account only, found by its fingerprint.
  `
  CREATE TABLE ssh_keys (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    name TEXT NOT NULL,
    -- As in authorized_keys: "<type> <base64>", without the comment.
    public_key TEXT NOT NULL,
    -- SHA256:<base64>, as ssh-keygen -l prints it.
    fingerprint TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    last_used_at TEXT
  );
  CREATE INDEX ssh_keys_user ON ssh_keys (user_id);
  `,

  // 6: pull requests and protected branches. A pull request is an issue with a row here (one numbering, and its
  // comments, labels, people and tracked time work as an issue's); reviews are comments of kind 'approved' or
  // 'changes_requested', and merging leaves one of kind 'merged'.
  `
  CREATE TABLE pull_requests (
    issue_id INTEGER PRIMARY KEY REFERENCES issues ON DELETE CASCADE,
    -- Branches of the same repo.
    head TEXT NOT NULL,
    base TEXT NOT NULL,
    draft INTEGER NOT NULL DEFAULT 0,
    -- Once merged, what it was: the head and merge base then (the branches move on), the result, who and when.
    head_sha TEXT,
    merge_base TEXT,
    merge_sha TEXT,
    merged_at TEXT,
    merged_by INTEGER REFERENCES users ON DELETE SET NULL
  );
  -- As GitLab's protected branches: who may push (no one: only through pull requests), who may merge, approvals
  -- needed, force-push and deletion. A pattern is a branch name or has * in it (release/*).
  CREATE TABLE protected_branches (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    pattern TEXT NOT NULL,
    push_level TEXT NOT NULL DEFAULT 'none' CHECK (push_level IN ('none', 'write', 'admin')),
    merge_level TEXT NOT NULL DEFAULT 'write' CHECK (merge_level IN ('write', 'admin')),
    required_approvals INTEGER NOT NULL DEFAULT 0,
    allow_force_push INTEGER NOT NULL DEFAULT 0,
    allow_deletion INTEGER NOT NULL DEFAULT 0,
    UNIQUE (repo_id, pattern)
  );
  `,

  // 7: comments on a line of a pull request's diff: the file, the line, which side (deletions: the old file), and the
  // head commit then, so a comment on code that has changed since shows as outdated.
  `
  ALTER TABLE comments ADD COLUMN path TEXT;
  ALTER TABLE comments ADD COLUMN line INTEGER;
  ALTER TABLE comments ADD COLUMN side TEXT;
  ALTER TABLE comments ADD COLUMN commit_sha TEXT;
  `,

  // 8: stars, topics (lowercase, space-separated) and archiving (read-only for everyone until unarchived).
  `
  CREATE TABLE stars (
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (user_id, repo_id)
  );
  CREATE INDEX stars_repo ON stars (repo_id);
  ALTER TABLE repos ADD COLUMN topics TEXT NOT NULL DEFAULT '';
  ALTER TABLE repos ADD COLUMN archived_at TEXT;
  `,

  // 9: releases: a tag with notes and files. The files are DATA_DIR/uploads/repos/<repo id>/releases/<asset id>.
  `
  CREATE TABLE releases (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    tag TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    draft INTEGER NOT NULL DEFAULT 0,
    prerelease INTEGER NOT NULL DEFAULT 0,
    author_id INTEGER REFERENCES users ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (repo_id, tag)
  );
  CREATE TABLE release_assets (
    id INTEGER PRIMARY KEY,
    release_id INTEGER NOT NULL REFERENCES releases ON DELETE CASCADE,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    downloads INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (release_id, name)
  );
  `,

  // 10: webhooks (events space-separated: push issues issue_comment pull_request) and their last deliveries.
  `
  CREATE TABLE webhooks (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    url TEXT NOT NULL,
    secret TEXT NOT NULL DEFAULT '',
    events TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX webhooks_repo ON webhooks (repo_id);
  CREATE TABLE webhook_deliveries (
    id INTEGER PRIMARY KEY,
    webhook_id INTEGER NOT NULL REFERENCES webhooks ON DELETE CASCADE,
    guid TEXT NOT NULL,
    event TEXT NOT NULL,
    payload TEXT NOT NULL,
    -- The answer's HTTP status; NULL: none (refused, timed out).
    status INTEGER,
    response TEXT NOT NULL DEFAULT '',
    duration_ms INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX webhook_deliveries_hook ON webhook_deliveries (webhook_id, id);
  `,

  // 11: commit statuses from an outside CI (the latest per commit and context), and checks a protected branch needs.
  `
  CREATE TABLE commit_statuses (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    sha TEXT NOT NULL,
    context TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('pending', 'success', 'failure', 'error')),
    description TEXT NOT NULL DEFAULT '',
    target_url TEXT NOT NULL DEFAULT '',
    creator_id INTEGER REFERENCES users ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    updated_at TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (repo_id, sha, context)
  );
  -- A JSON array of contexts that must be 'success' on a pull request's head before it merges.
  ALTER TABLE protected_branches ADD COLUMN required_checks TEXT NOT NULL DEFAULT '[]';
  `,

  // 12: what happened (the activity feed), who watches a repo, and notifications: one per person and issue or pull
  // request, unread again whenever something new happens in it. Owners and organization members watch what's there.
  `
  CREATE TABLE activity (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    actor_id INTEGER REFERENCES users ON DELETE SET NULL,
    -- push, issue_opened, issue_closed, issue_reopened, pull_opened, pull_merged, pull_closed, pull_reopened,
    -- comment, review, assigned, release
    kind TEXT NOT NULL,
    issue_id INTEGER REFERENCES issues ON DELETE CASCADE,
    -- JSON: a push's ref, commits and count; a comment's id; a release's tag.
    data TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX activity_repo ON activity (repo_id, id);
  CREATE INDEX activity_actor ON activity (actor_id, id);
  CREATE TABLE watches (
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (user_id, repo_id)
  );
  CREATE INDEX watches_repo ON watches (repo_id);
  ${WATCH_BACKFILL}
  CREATE TABLE notifications (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    -- Why it reached them: mention, assigned, author, participating, watching.
    reason TEXT NOT NULL,
    activity_id INTEGER REFERENCES activity ON DELETE SET NULL,
    read_at TEXT,
    updated_at TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (user_id, issue_id)
  );
  CREATE INDEX notifications_user ON notifications (user_id, updated_at);
  `,

  // 13: the activity feed from what happened before it existed: issues and pull requests opened, comments, reviews,
  // closes, merges and releases.
  `
  ${ACTIVITY_BACKFILL}
  CREATE INDEX activity_time ON activity (created_at);
  `,

  // 14: review threads marked resolved (a thread: the line comments on one line of one side of one file), and files
  // someone marked viewed in a pull request, at which version of the file (its blob, from the diff).
  `
  CREATE TABLE resolved_threads (
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    path TEXT NOT NULL,
    side TEXT NOT NULL,
    line INTEGER NOT NULL,
    user_id INTEGER REFERENCES users ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (issue_id, path, side, line)
  );
  CREATE TABLE pull_views (
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    path TEXT NOT NULL,
    blob TEXT NOT NULL,
    PRIMARY KEY (user_id, issue_id, path)
  );
  `,

  // 15: a webhook's format: GitHub's JSON, or a chat message for Slack (and Mattermost, Rocket.Chat) or Discord.
  `
  ALTER TABLE webhooks ADD COLUMN format TEXT NOT NULL DEFAULT 'github' CHECK (format IN ('github', 'slack', 'discord'));
  `,

  // 16: pull mirrors: a repo kept a copy of another's branches and tags, fetched on a schedule; read-only here.
  `
  ALTER TABLE repos ADD COLUMN mirror_url TEXT;
  ALTER TABLE repos ADD COLUMN mirror_synced_at TEXT;
  ALTER TABLE repos ADD COLUMN mirror_error TEXT;
  `,

  // 17: whether someone wants their notifications by email too (when the server has SMTP).
  `
  ALTER TABLE users ADD COLUMN email_notifications INTEGER NOT NULL DEFAULT 1;
  `,

  // 18: comments on a line of a commit's diff (a pull request's are in comments, with its issue).
  `
  CREATE TABLE commit_comments (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    sha TEXT NOT NULL,
    path TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('additions', 'deletions')),
    line INTEGER NOT NULL,
    author_id INTEGER REFERENCES users ON DELETE SET NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX commit_comments_commit ON commit_comments (repo_id, sha);
  `,

  // 19: accounts elsewhere that sign someone in (server/utils/oauth.ts): the provider ('github', or an OpenID issuer)
  // and their id there; login: what the provider calls them, to recognise it in Settings.
  `
  CREATE TABLE user_identities (
    provider TEXT NOT NULL,
    subject TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    login TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (provider, subject)
  );
  CREATE INDEX user_identities_user ON user_identities (user_id);
  `,

  // 20: line comments in a review not sent yet: only their author sees them, until the review goes out with them.
  `
  ALTER TABLE comments ADD COLUMN pending INTEGER NOT NULL DEFAULT 0;
  `,

  // 21: when a comment's author last changed its text.
  `
  ALTER TABLE comments ADD COLUMN edited_at TEXT;
  `,

  // 22: notifications about a commit too (comments on its lines): its repo and SHA instead of an issue. SQLite can't
  // drop a NOT NULL, so the table is made again.
  `
  CREATE TABLE notifications_new (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    issue_id INTEGER REFERENCES issues ON DELETE CASCADE,
    repo_id INTEGER REFERENCES repos ON DELETE CASCADE,
    sha TEXT,
    reason TEXT NOT NULL,
    activity_id INTEGER REFERENCES activity ON DELETE SET NULL,
    read_at TEXT,
    updated_at TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (user_id, issue_id),
    UNIQUE (user_id, repo_id, sha),
    CHECK ((issue_id IS NULL) != (sha IS NULL))
  );
  INSERT INTO notifications_new (id, user_id, issue_id, reason, activity_id, read_at, updated_at)
    SELECT id, user_id, issue_id, reason, activity_id, read_at, updated_at FROM notifications;
  DROP TABLE notifications;
  ALTER TABLE notifications_new RENAME TO notifications;
  CREATE INDEX notifications_user ON notifications (user_id, updated_at);
  `,

  // 23: someone's own theme (shared/themes.ts), over the site's.
  `
  ALTER TABLE users ADD COLUMN theme TEXT;
  `,

  // 24: links an admin (or "forgot password") sends by email: an invite to make an account with that address, or a
  // new password for an account. One use, a few days; only the token's SHA-256 is kept. And accounts turned off
  // (someone left): no sign-in of any kind, their work and tracked time kept.
  `
  CREATE TABLE user_links (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('invite', 'reset')),
    token_hash TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL COLLATE NOCASE,
    user_id INTEGER REFERENCES users ON DELETE CASCADE,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER REFERENCES users ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    expires_at TEXT NOT NULL,
    used_at TEXT
  );
  ALTER TABLE users ADD COLUMN disabled_at TEXT;
  `,

  // 25: push mirrors: another server (GitHub, GitLab …) that gets this repo's branches and tags whenever they move.
  // The password or token is kept as given (it has to be sent): the settings say to use one that can push only there.
  // synced_at: the last try; error: what went wrong then, NULL when it worked.
  `
  CREATE TABLE push_mirrors (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    url TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    password TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT ${NOW},
    synced_at TEXT,
    error TEXT
  );
  CREATE INDEX push_mirrors_repo ON push_mirrors (repo_id);
  `,

  // 26: a maintain role between write and admin (GitLab's Maintainer: protected branches, webhooks, mirrors and CI,
  // not who has access nor the repo itself), so collaborators and protected branches are made again (SQLite can't
  // change a CHECK). An organization's base role for its members (none, read or write; write was the rule until now),
  // and teams in organizations, as Gitea's: members, a role, and every repo of the organization or the ones chosen.
  // repo_access: every role anyone has in a repo, from any of those, for accessTo and the lists' SQL alike.
  `
  CREATE TABLE collaborators_new (
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('read', 'write', 'maintain', 'admin')),
    PRIMARY KEY (repo_id, user_id)
  );
  INSERT INTO collaborators_new SELECT repo_id, user_id, role FROM collaborators;
  DROP TABLE collaborators;
  ALTER TABLE collaborators_new RENAME TO collaborators;
  CREATE INDEX collaborators_user ON collaborators (user_id);

  CREATE TABLE protected_branches_new (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    pattern TEXT NOT NULL,
    push_level TEXT NOT NULL DEFAULT 'none' CHECK (push_level IN ('none', 'write', 'maintain', 'admin')),
    merge_level TEXT NOT NULL DEFAULT 'write' CHECK (merge_level IN ('write', 'maintain', 'admin')),
    required_approvals INTEGER NOT NULL DEFAULT 0,
    allow_force_push INTEGER NOT NULL DEFAULT 0,
    allow_deletion INTEGER NOT NULL DEFAULT 0,
    required_checks TEXT NOT NULL DEFAULT '[]',
    UNIQUE (repo_id, pattern)
  );
  INSERT INTO protected_branches_new SELECT id, repo_id, pattern, push_level, merge_level, required_approvals, allow_force_push, allow_deletion, required_checks FROM protected_branches;
  DROP TABLE protected_branches;
  ALTER TABLE protected_branches_new RENAME TO protected_branches;

  ALTER TABLE users ADD COLUMN base_role TEXT NOT NULL DEFAULT 'write' CHECK (base_role IN ('none', 'read', 'write'));

  CREATE TABLE teams (
    id INTEGER PRIMARY KEY,
    org_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'write' CHECK (role IN ('read', 'write', 'maintain', 'admin')),
    all_repos INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (org_id, name)
  );
  CREATE TABLE team_members (
    team_id INTEGER NOT NULL REFERENCES teams ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    PRIMARY KEY (team_id, user_id)
  );
  CREATE INDEX team_members_user ON team_members (user_id);
  CREATE TABLE team_repos (
    team_id INTEGER NOT NULL REFERENCES teams ON DELETE CASCADE,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    PRIMARY KEY (team_id, repo_id)
  );
  CREATE INDEX team_repos_repo ON team_repos (repo_id);

  CREATE VIEW repo_access (repo_id, user_id, role) AS
    SELECT id, owner_id, 'admin' FROM repos
    UNION ALL
    SELECT r.id, m.user_id, CASE m.role WHEN 'owner' THEN 'admin' ELSE o.base_role END
      FROM repos r JOIN users o ON o.id = r.owner_id JOIN org_members m ON m.org_id = r.owner_id
      WHERE m.role = 'owner' OR o.base_role != 'none'
    UNION ALL
    SELECT repo_id, user_id, role FROM collaborators
    UNION ALL
    SELECT tr.repo_id, tm.user_id, t.role FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN team_repos tr ON tr.team_id = t.id
      WHERE t.all_repos = 0
    UNION ALL
    SELECT r.id, tm.user_id, t.role FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN repos r ON r.owner_id = t.org_id
      WHERE t.all_repos = 1;
  `,
  // 27: CI (server/utils/actions.ts): runners that registered (act_runner, Forgejo's runner; their token's SHA-256),
  // workflow runs (one per workflow an event started: its file, the event and its JSON, the commit) and their jobs (a
  // matrix job once per combination; the job's id is the runner's task id, token_hash its token for cloning), and
  // secrets and variables per repo (`secret` 0: a variable, shown in the settings; values kept as given).
  `
  CREATE TABLE action_runners (
    id INTEGER PRIMARY KEY,
    uuid TEXT NOT NULL UNIQUE,
    token_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    labels TEXT NOT NULL DEFAULT '[]',
    version TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT ${NOW},
    seen_at TEXT
  );
  CREATE TABLE action_runs (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    number INTEGER NOT NULL,
    workflow TEXT NOT NULL,
    name TEXT NOT NULL,
    event TEXT NOT NULL,
    ref TEXT NOT NULL,
    sha TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    actor_id INTEGER REFERENCES users ON DELETE SET NULL,
    issue_id INTEGER REFERENCES issues ON DELETE SET NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'running', 'success', 'failure', 'cancelled', 'skipped')),
    created_at TEXT NOT NULL DEFAULT ${NOW},
    started_at TEXT,
    stopped_at TEXT,
    UNIQUE (repo_id, number)
  );
  CREATE TABLE action_jobs (
    id INTEGER PRIMARY KEY,
    run_id INTEGER NOT NULL REFERENCES action_runs ON DELETE CASCADE,
    key TEXT NOT NULL,
    name TEXT NOT NULL,
    needs TEXT NOT NULL DEFAULT '[]',
    runs_on TEXT NOT NULL DEFAULT '[]',
    condition TEXT NOT NULL DEFAULT '',
    payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'blocked' CHECK (status IN ('blocked', 'waiting', 'running', 'success', 'failure', 'cancelled', 'skipped')),
    runner_id INTEGER REFERENCES action_runners ON DELETE SET NULL,
    token_hash TEXT UNIQUE,
    steps TEXT NOT NULL DEFAULT '[]',
    outputs TEXT NOT NULL DEFAULT '{}',
    log_lines INTEGER NOT NULL DEFAULT 0,
    started_at TEXT,
    stopped_at TEXT,
    updated_at TEXT
  );
  CREATE INDEX action_runs_repo ON action_runs (repo_id, id);
  CREATE INDEX action_jobs_run ON action_jobs (run_id);
  CREATE INDEX action_jobs_status ON action_jobs (status);
  CREATE TABLE action_secrets (
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    secret INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (repo_id, secret, name)
  );
  `,

  // 28: subgroups (shared/utils/groups.ts): an organization inside another, named by its whole path (acme/platform).
  // org_tree pairs every organization with itself and each one above it. Through it, an organization's members and
  // owners have their roles in the repos of every subgroup below it too, each with the base role of the one they're
  // in, and a team with all repos has the subgroups' as well.
  `
  ALTER TABLE users ADD COLUMN parent_id INTEGER REFERENCES users;
  CREATE INDEX users_parent ON users (parent_id);

  CREATE VIEW org_tree (org_id, ancestor_id) AS
    WITH RECURSIVE up (org_id, ancestor_id) AS (
      SELECT id, id FROM users WHERE kind = 'org'
      UNION ALL
      SELECT up.org_id, u.parent_id FROM up JOIN users u ON u.id = up.ancestor_id WHERE u.parent_id IS NOT NULL
    )
    SELECT org_id, ancestor_id FROM up;

  DROP VIEW repo_access;
  CREATE VIEW repo_access (repo_id, user_id, role) AS
    SELECT id, owner_id, 'admin' FROM repos
    UNION ALL
    SELECT r.id, m.user_id, CASE m.role WHEN 'owner' THEN 'admin' ELSE o.base_role END
      FROM repos r JOIN org_tree t ON t.org_id = r.owner_id JOIN users o ON o.id = t.ancestor_id JOIN org_members m ON m.org_id = o.id
      WHERE m.role = 'owner' OR o.base_role != 'none'
    UNION ALL
    SELECT repo_id, user_id, role FROM collaborators
    UNION ALL
    SELECT tr.repo_id, tm.user_id, t.role FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN team_repos tr ON tr.team_id = t.id
      WHERE t.all_repos = 0
    UNION ALL
    SELECT r.id, tm.user_id, t.role FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN org_tree g ON g.ancestor_id = t.org_id
      JOIN repos r ON r.owner_id = g.org_id
      WHERE t.all_repos = 1;
  `,

  // 29: repos a user or organization pins to the top of its page (six at most), in their order.
  `
  CREATE TABLE pins (
    owner_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY (owner_id, repo_id)
  );
  `,

  // 30: a label that comes off when its issue closes ("in progress", "needs review"), whatever closed it.
  `
  ALTER TABLE labels ADD COLUMN remove_on_close INTEGER NOT NULL DEFAULT 0;
  CREATE TRIGGER issues_closed_labels AFTER UPDATE OF closed_at ON issues
    WHEN NEW.closed_at IS NOT NULL AND OLD.closed_at IS NULL
  BEGIN
    DELETE FROM issue_labels WHERE issue_id = NEW.id AND label_id IN (SELECT id FROM labels WHERE repo_id = NEW.repo_id AND remove_on_close = 1);
  END;
  `,

  // 31: someone's own say on an issue's notifications: subscribed (1) to one they'd otherwise not hear of, or muted (0)
  // one they would (an @mention or an assignment still reaches them).
  `
  CREATE TABLE issue_subscriptions (
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    subscribed INTEGER NOT NULL,
    PRIMARY KEY (user_id, issue_id)
  );
  `,
  // 32: confidential issues on any repo (GitLab's): seen only by its author, the people on it, and those who can write.
  `
  ALTER TABLE issues ADD COLUMN confidential INTEGER NOT NULL DEFAULT 0;
  `,

  // 33: an issue that comes back (GitLab's recurring issues): at repeat_at a copy opens, which carries the repeat on.
  `
  ALTER TABLE issues ADD COLUMN repeat TEXT CHECK (repeat IN ('daily', 'weekly', 'monthly'));
  ALTER TABLE issues ADD COLUMN repeat_at TEXT;
  CREATE INDEX issues_repeat ON issues (repeat_at) WHERE repeat_at IS NOT NULL;
  `,

  // 34: a review comment on several lines: from start_line to line (where its thread shows). Null: just the one.
  `
  ALTER TABLE comments ADD COLUMN start_line INTEGER;
  `,

  // 35: runner priority (GitLab #14976): a job waits a moment for an idle runner ranked higher before a lower one
  // takes it.
  `
  ALTER TABLE action_runners ADD COLUMN priority INTEGER NOT NULL DEFAULT 0;
  `,

  // 36: access tokens of an organization or a repo (Gitea #25900), as bots: an account of its own with one token, no
  // password or email, a role in the repo (or every repo of the organization and its subgroups), through repo_access.
  // Revoked, the account stays (turned off) so what it wrote keeps its author.
  `
  CREATE TABLE bots (
    user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    org_id INTEGER REFERENCES users ON DELETE CASCADE,
    repo_id INTEGER REFERENCES repos ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('read', 'write', 'maintain', 'admin')),
    created_by INTEGER REFERENCES users ON DELETE SET NULL,
    CHECK ((org_id IS NULL) != (repo_id IS NULL))
  );
  CREATE INDEX bots_org ON bots (org_id);
  CREATE INDEX bots_repo ON bots (repo_id);

  DROP VIEW repo_access;
  CREATE VIEW repo_access (repo_id, user_id, role) AS
    SELECT id, owner_id, 'admin' FROM repos
    UNION ALL
    SELECT r.id, m.user_id, CASE m.role WHEN 'owner' THEN 'admin' ELSE o.base_role END
      FROM repos r JOIN org_tree t ON t.org_id = r.owner_id JOIN users o ON o.id = t.ancestor_id JOIN org_members m ON m.org_id = o.id
      WHERE m.role = 'owner' OR o.base_role != 'none'
    UNION ALL
    SELECT repo_id, user_id, role FROM collaborators
    UNION ALL
    SELECT tr.repo_id, tm.user_id, t.role FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN team_repos tr ON tr.team_id = t.id
      WHERE t.all_repos = 0
    UNION ALL
    SELECT r.id, tm.user_id, t.role FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN org_tree g ON g.ancestor_id = t.org_id
      JOIN repos r ON r.owner_id = g.org_id
      WHERE t.all_repos = 1
    UNION ALL
    SELECT repo_id, user_id, role FROM bots WHERE repo_id IS NOT NULL
    UNION ALL
    SELECT r.id, b.user_id, b.role FROM bots b JOIN org_tree g ON g.ancestor_id = b.org_id JOIN repos r ON r.owner_id = g.org_id;
  `,

  // 37: browsers that get notifications as pushes (server/utils/push.ts): where to send them and the keys to encrypt
  // with. The server's own key pair is in settings (vapid).
  `
  CREATE TABLE push_subscriptions (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id);
  `,

  // 38: snippets (Gitea #16670, GitLab's): a few files of their own in a small git repo (DATA_DIR/snippets/<id>.git),
  // a user's or an organization's, public or private. `files`: their names, for lists.
  `
  CREATE TABLE snippets (
    id INTEGER PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    author_id INTEGER REFERENCES users ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    private INTEGER NOT NULL DEFAULT 0,
    files TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT ${NOW},
    updated_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX snippets_owner ON snippets (owner_id);
  `,

  // 39: migrations from another forge (server/utils/imports.ts): one repo each, from `url` (the server) and `source`
  // (owner/name there) to `name` under owner_id here; `options` JSON says what comes along. The token is never stored:
  // it stays in memory until the import has run. `step`: where it is (when done, what it brought); `warnings`: what
  // it left behind, a line each.
  `
  CREATE TABLE imports (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    owner_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    name TEXT NOT NULL,
    service TEXT NOT NULL CHECK (service IN ('github', 'gitlab', 'gitea')),
    url TEXT NOT NULL,
    source TEXT NOT NULL,
    options TEXT NOT NULL DEFAULT '{}',
    repo_id INTEGER REFERENCES repos ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
    step TEXT NOT NULL DEFAULT '',
    warnings TEXT NOT NULL DEFAULT '',
    error TEXT,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    finished_at TEXT
  );
  CREATE INDEX imports_user ON imports (user_id);
  `,

  // 40: rate limits (server/utils/rateLimit.ts) here instead of in memory, so the workers of server/cluster.mjs count
  // the same attempts. A fixed window per key; reset_at in milliseconds.
  `
  CREATE TABLE rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  CREATE INDEX rate_limits_reset ON rate_limits (reset_at);
  `,

  // 41: a resolved thread is also its head commit's (the comments' commit_sha; '' for imported ones their forge gave
  // none): keyed by the line alone, a new thread on the line number an outdated resolved one had started resolved.
  // The threads resolved until now stay resolved, on each commit their line's comments are on.
  `
  ALTER TABLE resolved_threads RENAME TO resolved_lines;
  CREATE TABLE resolved_threads (
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    path TEXT NOT NULL,
    side TEXT NOT NULL,
    line INTEGER NOT NULL,
    commit_sha TEXT NOT NULL,
    user_id INTEGER REFERENCES users ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (issue_id, path, side, line, commit_sha)
  );
  INSERT OR IGNORE INTO resolved_threads (issue_id, path, side, line, commit_sha, user_id, created_at)
    SELECT t.issue_id, t.path, t.side, t.line, coalesce(c.commit_sha, ''), t.user_id, t.created_at
    FROM resolved_lines t JOIN comments c ON c.issue_id = t.issue_id AND c.path = t.path AND c.side = t.side AND c.line = t.line;
  DROP TABLE resolved_lines;
  `,

  // 42: stopwatches stopped within a minute, from before they left nothing (time.ts stopTimer): they showed as 0m.
  // Entries added by hand are a minute at least.
  `
  DELETE FROM time_entries WHERE seconds < 60;
  `,

  // 43: a repo's earlier addresses (renamed, transferred, or its organization renamed or moved), so old links, clones
  // and remotes still reach it, as on GitHub. A repo of that name now wins over the redirect (repo.ts findRepoOrMoved).
  `
  CREATE TABLE repo_redirects (
    owner TEXT NOT NULL COLLATE NOCASE,
    name TEXT NOT NULL COLLATE NOCASE,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (owner, name)
  );
  CREATE INDEX repo_redirects_repo ON repo_redirects (repo_id);
  `,

  // 44: each person's language (i18n/i18n.locales.json codes); null follows the browser.
  `
  ALTER TABLE users ADD COLUMN locale TEXT;
  `,

  // 45: the audit log (server/utils/audit.ts): sign-ins and security changes, and what admins and owners change. The
  // names are kept beside the ids, so an entry still reads right once its account, repo or organization is gone.
  `
  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY,
    action TEXT NOT NULL,
    actor_id INTEGER REFERENCES users ON DELETE SET NULL,
    actor_name TEXT,
    target_type TEXT,
    target_id INTEGER,
    target_name TEXT,
    details TEXT NOT NULL DEFAULT '{}',
    ip TEXT,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX audit_log_actor ON audit_log (actor_id, id);
  CREATE INDEX audit_log_target ON audit_log (target_type, target_id, id);
  `,

  // 46: passkeys (WebAuthn, server/utils/passkeys.ts): a sign-in with no password, the device's PIN or fingerprint
  // standing in for the second factor. The public key as WebAuthn gives it (COSE), the counter to spot a cloned key.
  `
  CREATE TABLE passkeys (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    credential_id TEXT NOT NULL UNIQUE,
    public_key BLOB NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT NOT NULL DEFAULT '[]',
    name TEXT NOT NULL,
    backed_up INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    last_used_at TEXT
  );
  CREATE INDEX passkeys_user ON passkeys (user_id);
  `,

  // 47: the crons of each repo's default branch head (actions.ts refreshSchedules), kept as that branch moves, so the
  // scheduler reads one table each minute instead of every repo's refs.
  `
  CREATE TABLE action_schedules (
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    workflow TEXT NOT NULL,
    cron TEXT NOT NULL,
    branch TEXT NOT NULL,
    sha TEXT NOT NULL,
    PRIMARY KEY (repo_id, workflow, cron)
  );
  `,

  // 48: what CI jobs keep (actions/upload-artifact; server/utils/artifacts.ts): its files in uploads/repos/<id>/actions/
  // artifacts/<id>, a folder (v3) or one zip (v4). `done` once its upload finished; gone after expires_at.
  `
  CREATE TABLE action_artifacts (
    id INTEGER PRIMARY KEY,
    run_id INTEGER NOT NULL REFERENCES action_runs ON DELETE CASCADE,
    job_id INTEGER REFERENCES action_jobs ON DELETE SET NULL,
    name TEXT NOT NULL,
    version INTEGER NOT NULL,
    size INTEGER NOT NULL DEFAULT 0,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    expires_at TEXT NOT NULL,
    UNIQUE (run_id, name)
  );
  CREATE INDEX action_artifacts_expires ON action_artifacts (expires_at);
  `,

  // 49: forks (server/utils/forks.ts). fork_id: the repo it was copied from (null once that's gone). A pull request
  // from a fork: head is the fork's branch, head_repo_id the fork (null once it's deleted), head_owner its owner's name
  // then, so the pull request still reads "owner:branch" and is never taken for one of the upstream's own branches.
  `
  ALTER TABLE repos ADD COLUMN fork_id INTEGER REFERENCES repos ON DELETE SET NULL;
  CREATE INDEX repos_fork ON repos (fork_id);
  ALTER TABLE pull_requests ADD COLUMN head_repo_id INTEGER REFERENCES repos ON DELETE SET NULL;
  ALTER TABLE pull_requests ADD COLUMN head_owner TEXT;
  CREATE INDEX pull_requests_head_repo ON pull_requests (head_repo_id);
  `,

  // 50: a bot (an access token of a repo or organization) goes with what it was for: only its `bots` row did, and the
  // account left behind, its token still good, passed for a person. Those left so far are turned off, their tokens gone:
  // told by having no email, password or other sign-in, and a bot's name. And indexes for looking up by issue, author or milestone, which read whole tables.
  // base_sha: where a pull request's base was before it was merged, for reverting one whose commits were rebased.
  `
  CREATE TRIGGER bots_gone AFTER DELETE ON bots BEGIN
    DELETE FROM users WHERE id = OLD.user_id;
  END;
  UPDATE users SET disabled_at = ${NOW} WHERE kind = 'user' AND disabled_at IS NULL AND email IS NULL AND password_hash IS NULL
    AND email_notifications = 0 AND name LIKE '%-bot%' AND id NOT IN (SELECT user_id FROM bots) AND id NOT IN (SELECT user_id FROM user_identities);
  DELETE FROM tokens WHERE user_id IN (SELECT id FROM users WHERE kind = 'user' AND disabled_at IS NOT NULL AND email IS NULL AND password_hash IS NULL
    AND email_notifications = 0 AND name LIKE '%-bot%' AND id NOT IN (SELECT user_id FROM bots) AND id NOT IN (SELECT user_id FROM user_identities));
  ALTER TABLE pull_requests ADD COLUMN base_sha TEXT;
  CREATE INDEX issue_subscriptions_issue ON issue_subscriptions (issue_id);
  CREATE INDEX activity_issue ON activity (issue_id);
  CREATE INDEX issues_author ON issues (author_id);
  CREATE INDEX issues_milestone ON issues (milestone_id);
  CREATE INDEX comments_author ON comments (author_id);
  CREATE INDEX tokens_user ON tokens (user_id);
  CREATE INDEX notifications_issue ON notifications (issue_id);
  `,

  // 51: emoji on an issue's or pull request's own text (comment_id null) or on a comment (server/utils/reactions.ts).
  `
  CREATE TABLE reactions (
    id INTEGER PRIMARY KEY,
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    comment_id INTEGER REFERENCES comments ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE UNIQUE INDEX reactions_once ON reactions (issue_id, coalesce(comment_id, 0), user_id, emoji);
  CREATE INDEX reactions_comment ON reactions (comment_id);
  CREATE INDEX reactions_user ON reactions (user_id);
  `,

  // 52: people asked to review a pull request who haven't yet (server/utils/reviewers.ts); their review takes it off.
  `
  CREATE TABLE review_requests (
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    asked_by INTEGER REFERENCES users ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (issue_id, user_id)
  ) WITHOUT ROWID;
  CREATE INDEX review_requests_user ON review_requests (user_id);
  `,

  // 53: an index a repo's issue list, its counts and its people filter are answered from without reading the issues
  // themselves (with their texts): 45 ms → 7 ms for a count over 40 000, and the newest open ones come in order.
  `
  CREATE INDEX issues_list ON issues (repo_id, closed_at, number, confidential, author_id);
  DROP INDEX issues_open;
  `,

  // 54: CI secrets and variables of an organization, for every repo in it and its subgroups (action_secrets: a repo's).
  `
  CREATE TABLE org_secrets (
    org_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    secret INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (org_id, secret, name)
  );
  `,

  // 55: a pull request set to merge once it may (its method, who by, and the head they set it on); which issues and
  // pull requests mention an issue, for the lines in its thread.
  `
  ALTER TABLE pull_requests ADD COLUMN auto_merge TEXT;
  ALTER TABLE pull_requests ADD COLUMN auto_merge_by INTEGER REFERENCES users ON DELETE SET NULL;
  ALTER TABLE pull_requests ADD COLUMN auto_merge_sha TEXT;
  CREATE INDEX pull_requests_auto_merge ON pull_requests (issue_id) WHERE auto_merge IS NOT NULL;
  CREATE TABLE issue_mentions (
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    -- Where it's mentioned: in that one's text or comments.
    source_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    actor_id INTEGER REFERENCES users ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (issue_id, source_id)
  ) WITHOUT ROWID;
  CREATE INDEX issue_mentions_source ON issue_mentions (source_id);
  `,

  // 56: a repo new ones can start from, with its files and no history ("Use this template").
  `
  ALTER TABLE repos ADD COLUMN template INTEGER NOT NULL DEFAULT 0;
  `,

  // 57: addresses an admin chose, which may be on this network; anyone else's are checked at every connection
  // (server/utils/outbound.ts). Those already here stay as they were taken.
  `
  ALTER TABLE webhooks ADD COLUMN internal INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE push_mirrors ADD COLUMN internal INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE repos ADD COLUMN mirror_internal INTEGER NOT NULL DEFAULT 1;
  `,

  // 58: CI for pull requests from forks: no secrets and a token that only reads (untrusted), and held until someone who
  // can write lets it run, unless its author can.
  `
  ALTER TABLE action_runs ADD COLUMN untrusted INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE action_runs ADD COLUMN held INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX action_runs_held ON action_runs (issue_id) WHERE held = 1;
  `,

  // 59: what else a protected branch may ask of a pull request into it; an approval from before the last changes
  // (stale), which no longer counts where a rule says so.
  `
  ALTER TABLE protected_branches ADD COLUMN drop_approvals INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE protected_branches ADD COLUMN owners_approve INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE protected_branches ADD COLUMN threads_resolved INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE protected_branches ADD COLUMN up_to_date INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE comments ADD COLUMN stale INTEGER NOT NULL DEFAULT 0;
  `,

  // 60: tags only some may make, move or delete (v*), as releases are made from them.
  `
  CREATE TABLE protected_tags (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
    pattern TEXT NOT NULL,
    -- maintain, admin; none: no one, until the rule is gone.
    level TEXT NOT NULL,
    UNIQUE (repo_id, pattern)
  );
  `,

  // 61: an issue that waits for another one, here or in another repo.
  `
  CREATE TABLE issue_blockers (
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    blocked_by INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (issue_id, blocked_by)
  ) WITHOUT ROWID;
  CREATE INDEX issue_blockers_by ON issue_blockers (blocked_by);
  `,

  // 62: GPG keys, for signed commits (server/utils/openpgp.ts): the key someone pasted, and those in it that sign, each
  // found by the id a signature names. Two people may have the same one: whose commit it is, the address says.
  `
  CREATE TABLE gpg_keys (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    -- "Ann Lee <ann@acme.com>", from the key.
    name TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (user_id, fingerprint)
  );
  CREATE TABLE gpg_signing_keys (
    key_id TEXT NOT NULL,
    gpg_key INTEGER NOT NULL REFERENCES gpg_keys ON DELETE CASCADE,
    fingerprint TEXT NOT NULL,
    -- As a JSON Web Key.
    jwk TEXT NOT NULL,
    -- Unix seconds a signature has to be made between; NULL: it doesn't expire.
    valid_from INTEGER NOT NULL,
    valid_until INTEGER,
    PRIMARY KEY (key_id, gpg_key)
  ) WITHOUT ROWID;
  CREATE INDEX gpg_signing_keys_key ON gpg_signing_keys (gpg_key);
  `,

  // 63: what an approval was of (pulls.ts approvalOf), to tell whether the pull request still is that.
  `
  ALTER TABLE comments ADD COLUMN patch TEXT;
  `,

  // 64: a workflow's `concurrency`: the group its run is in, whether it stops the others of it (cancel-in-progress), or
  // waits for one (queued), and the number of the run that took its place.
  `
  ALTER TABLE action_runs ADD COLUMN concurrency TEXT COLLATE NOCASE;
  ALTER TABLE action_runs ADD COLUMN cancels INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE action_runs ADD COLUMN queued INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE action_runs ADD COLUMN replaced_by INTEGER;
  CREATE INDEX action_runs_group ON action_runs (repo_id, concurrency) WHERE concurrency IS NOT NULL AND stopped_at IS NULL;
  `,

  // 65: a job's own `concurrency`, as a run's.
  `
  ALTER TABLE action_jobs ADD COLUMN concurrency TEXT COLLATE NOCASE;
  ALTER TABLE action_jobs ADD COLUMN cancels INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE action_jobs ADD COLUMN queued INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE action_jobs ADD COLUMN replaced_by INTEGER;
  CREATE INDEX action_jobs_group ON action_jobs (concurrency) WHERE concurrency IS NOT NULL AND stopped_at IS NULL;
  `,

  // 66: whether a push mirror was sent all the repo's Git LFS files once: then only new commits are looked through.
  `
  ALTER TABLE push_mirrors ADD COLUMN lfs INTEGER NOT NULL DEFAULT 0;
  `,

  // 67: migrations from another Kova too: `service` made again without its list, which importSource (imports.ts) has.
  `
  CREATE TABLE imports_new (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    owner_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    name TEXT NOT NULL,
    service TEXT NOT NULL,
    url TEXT NOT NULL,
    source TEXT NOT NULL,
    options TEXT NOT NULL DEFAULT '{}',
    repo_id INTEGER REFERENCES repos ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
    step TEXT NOT NULL DEFAULT '',
    warnings TEXT NOT NULL DEFAULT '',
    error TEXT,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    finished_at TEXT
  );
  INSERT INTO imports_new SELECT id, user_id, owner_id, name, service, url, source, options, repo_id, status, step, warnings, error, created_at, finished_at FROM imports;
  DROP TABLE imports;
  ALTER TABLE imports_new RENAME TO imports;
  CREATE INDEX imports_user ON imports (user_id);
  `,

  // 68: an issue kept on top of the list, a conversation only those who can write go on with, and the highest number of
  // an issue that was deleted, so that no other gets it.
  `
  ALTER TABLE issues ADD COLUMN pinned_at TEXT;
  ALTER TABLE issues ADD COLUMN locked_at TEXT;
  CREATE INDEX issues_pinned ON issues (repo_id) WHERE pinned_at IS NOT NULL;
  ALTER TABLE repos ADD COLUMN last_number INTEGER NOT NULL DEFAULT 0;
  `,

  // 69: access tokens that may do less than whoever made them (TokenScope), and until when. Those here do everything,
  // for good, as before.
  `
  ALTER TABLE tokens ADD COLUMN scope TEXT NOT NULL DEFAULT 'all' CHECK (scope IN ('all', 'write', 'read'));
  ALTER TABLE tokens ADD COLUMN expires_at TEXT;
  `,

  // 70: how a repo merges its pull requests (the methods it allows, the first one offered first), and whether their
  // branches go once they're in.
  `
  ALTER TABLE repos ADD COLUMN merge_methods TEXT NOT NULL DEFAULT 'merge squash rebase';
  ALTER TABLE repos ADD COLUMN delete_merged INTEGER NOT NULL DEFAULT 0;
  `,

  // 71: the head each person last reviewed a pull request at, to show them only what changed since.
  `
  CREATE TABLE reviewed_heads (
    issue_id INTEGER NOT NULL REFERENCES issues ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    sha TEXT NOT NULL,
    PRIMARY KEY (issue_id, user_id)
  ) WITHOUT ROWID;
  `,

  // 72: that its owner was told an access token ends soon (warnOfTokens).
  `
  ALTER TABLE tokens ADD COLUMN warned_at TEXT;
  `,

  // 73: the day an issue is to be done by ('2026-12-31'), and the one its people were told is coming (remindDue).
  `
  ALTER TABLE issues ADD COLUMN due_on TEXT;
  ALTER TABLE issues ADD COLUMN due_told TEXT;
  CREATE INDEX issues_due ON issues (due_on) WHERE due_on IS NOT NULL AND closed_at IS NULL;
  `,

  // 74: when a repeat first came: one on the 31st goes back to it after a shorter month.
  `
  ALTER TABLE issues ADD COLUMN repeat_from TEXT;
  UPDATE issues SET repeat_from = repeat_at;
  `,

  // 75: the session a browser asked for pushes in: they end with it, or whoever sits there next reads them. (null:
  // from before this, until its person opens the site again.)
  `
  ALTER TABLE push_subscriptions ADD COLUMN session TEXT REFERENCES sessions (token_hash) ON DELETE CASCADE;
  CREATE INDEX push_subscriptions_session ON push_subscriptions (session);
  `,

  // 76: when a session's person last gave their password (requireConfirmed).
  `
  ALTER TABLE sessions ADD COLUMN confirmed_at TEXT;
  UPDATE sessions SET confirmed_at = created_at;
  `,

  // 77: webhooks of an organization too, for every repo in it (org_id instead of repo_id, which so may be empty now:
  // SQLite has that only in a new table). The deliveries go first: dropping the hooks would take them along.
  `
  CREATE TABLE hooks (
    id INTEGER PRIMARY KEY,
    repo_id INTEGER REFERENCES repos ON DELETE CASCADE,
    org_id INTEGER REFERENCES users ON DELETE CASCADE,
    url TEXT NOT NULL,
    secret TEXT NOT NULL DEFAULT '',
    events TEXT NOT NULL,
    format TEXT NOT NULL DEFAULT 'github' CHECK (format IN ('github', 'slack', 'discord')),
    active INTEGER NOT NULL DEFAULT 1,
    -- An admin chose its address: it may be on this network.
    internal INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    CHECK ((repo_id IS NULL) != (org_id IS NULL))
  );
  INSERT INTO hooks (id, repo_id, url, secret, events, format, active, internal, created_at)
    SELECT id, repo_id, url, secret, events, format, active, internal, created_at FROM webhooks;
  CREATE TABLE deliveries (
    id INTEGER PRIMARY KEY,
    webhook_id INTEGER NOT NULL REFERENCES hooks ON DELETE CASCADE,
    guid TEXT NOT NULL,
    event TEXT NOT NULL,
    payload TEXT NOT NULL,
    -- The answer's HTTP status; NULL: none (refused, timed out).
    status INTEGER,
    response TEXT NOT NULL DEFAULT '',
    duration_ms INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  INSERT INTO deliveries (id, webhook_id, guid, event, payload, status, response, duration_ms, created_at)
    SELECT id, webhook_id, guid, event, payload, status, response, duration_ms, created_at FROM webhook_deliveries;
  DROP TABLE webhook_deliveries;
  DROP TABLE webhooks;
  ALTER TABLE hooks RENAME TO webhooks;
  ALTER TABLE deliveries RENAME TO webhook_deliveries;
  CREATE INDEX webhooks_repo ON webhooks (repo_id) WHERE repo_id IS NOT NULL;
  CREATE INDEX webhooks_org ON webhooks (org_id) WHERE org_id IS NOT NULL;
  CREATE INDEX webhook_deliveries_hook ON webhook_deliveries (webhook_id, id);
  `,

  // 78: a group that moved to another organization left the old one's teams their access to its repos, and people it had
  // from there in its own teams (owners.ts leftBehind).
  `
  DELETE FROM team_repos AS x WHERE NOT EXISTS (SELECT 1 FROM teams t JOIN org_tree a ON a.ancestor_id = t.org_id
    JOIN repos r ON r.owner_id = a.org_id WHERE t.id = x.team_id AND r.id = x.repo_id);
  DELETE FROM team_members AS x WHERE NOT EXISTS (SELECT 1 FROM teams t JOIN org_tree a ON a.org_id = t.org_id
    JOIN org_members m ON m.org_id = a.ancestor_id WHERE t.id = x.team_id AND m.user_id = x.user_id);
  `,
]
