-- Reader role + engagement (2026-12-31): comments, loves, bookmarks,
-- and username/email + password accounts alongside GitHub OAuth.
-- The app applies this automatically on cold start (see ensureSchema /
-- migrateUsersTable in src/lib/cms.ts), so a plain git push deploys it;
-- this file is the record of the change.
--
-- SQLite cannot alter the users.role CHECK in place, so ensureSchema
-- rebuilds the users table in one atomic D1 batch when it detects the
-- pre-reader shape (role CHECK without 'reader', or missing
-- email/password_hash): create users_new with the shape below, copy
-- every row (email/password_hash start NULL), drop the old table,
-- rename. Fresh installs get the new shape directly from SCHEMA_SQL.
-- The statements below are that new shape plus the engagement tables;
-- running this file by hand against a pre-reader database still needs
-- the rebuild step described above.

CREATE TABLE IF NOT EXISTS users (
	github_login TEXT PRIMARY KEY,
	github_id INTEGER,
	display_name TEXT NOT NULL DEFAULT '',
	avatar_url TEXT NOT NULL DEFAULT '',
	bio TEXT NOT NULL DEFAULT '',
	role TEXT NOT NULL DEFAULT 'author' CHECK (role IN ('admin', 'editor', 'author', 'reader')),
	status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'disabled')),
	created_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	last_login_at TEXT,
	email TEXT,
	password_hash TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_idx
	ON users (lower(email)) WHERE email IS NOT NULL AND email != '';

-- Plain-text comments, one reply level (parent_id points at the
-- top-level comment). Byline fields are snapshots so a removed
-- account's comments keep their name/photo; deletes are soft
-- (body cleared, deleted_at set) so threads keep their shape.
CREATE TABLE IF NOT EXISTS comments (
	id TEXT PRIMARY KEY,
	post_id TEXT NOT NULL,
	user_login TEXT NOT NULL,
	parent_id TEXT,
	body TEXT NOT NULL DEFAULT '',
	author_name TEXT NOT NULL DEFAULT '',
	author_avatar_url TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS comments_post_idx
	ON comments (post_id, created_at);

CREATE TABLE IF NOT EXISTS post_loves (
	post_id TEXT NOT NULL,
	user_login TEXT NOT NULL,
	created_at TEXT NOT NULL,
	PRIMARY KEY (post_id, user_login)
);

CREATE TABLE IF NOT EXISTS bookmarks (
	post_id TEXT NOT NULL,
	user_login TEXT NOT NULL,
	created_at TEXT NOT NULL,
	PRIMARY KEY (post_id, user_login)
);
CREATE INDEX IF NOT EXISTS bookmarks_user_idx
	ON bookmarks (user_login, created_at DESC);

-- Fixed-window throttling for password sign-in failures,
-- registrations, and comments.
CREATE TABLE IF NOT EXISTS rate_limits (
	key TEXT PRIMARY KEY,
	window_start TEXT NOT NULL,
	count INTEGER NOT NULL DEFAULT 0
);
