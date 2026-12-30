-- Cover image + tags on posts, and the users table that replaces the old
-- ALLOWED_GITHUB_LOGINS env allowlist. The app also applies this
-- automatically on cold start (see ensureSchema in src/lib/cms.ts), so a
-- plain git push deploys it; this file is the record of the change.
-- Note: the ALTER TABLE statements fail harmlessly if the columns already
-- exist (fresh databases get them from CREATE TABLE in cms.ts).

ALTER TABLE posts ADD COLUMN cover_url TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS users (
	github_login TEXT PRIMARY KEY,
	github_id INTEGER,
	display_name TEXT NOT NULL DEFAULT '',
	avatar_url TEXT NOT NULL DEFAULT '',
	bio TEXT NOT NULL DEFAULT '',
	role TEXT NOT NULL DEFAULT 'author' CHECK (role IN ('admin', 'editor', 'author')),
	status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'disabled')),
	created_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	last_login_at TEXT
);

INSERT OR IGNORE INTO users
	(github_login, display_name, avatar_url, role, status, created_by, created_at)
VALUES
	('supervoidsociety', 'Supervoid Society', 'https://github.com/supervoidsociety.png',
	 'admin', 'active', 'seed', '2026-12-31T00:00:00.000Z');
