-- Browser sessions for sign-in monitoring and revocation (/admin/settings).
-- The session cookie carries a random token; only its SHA-256 hash is
-- stored (id_hash). The app also applies this automatically on cold start
-- (see ensureSchema in src/lib/cms.ts), so a plain git push deploys it;
-- this file is the record of the change.

CREATE TABLE IF NOT EXISTS sessions (
	id TEXT PRIMARY KEY,
	id_hash TEXT NOT NULL UNIQUE,
	user_login TEXT NOT NULL,
	created_at TEXT NOT NULL,
	last_seen_at TEXT NOT NULL,
	expires_at TEXT NOT NULL,
	user_agent TEXT NOT NULL DEFAULT '',
	ip TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS sessions_user_login_idx
	ON sessions (user_login, last_seen_at DESC);
