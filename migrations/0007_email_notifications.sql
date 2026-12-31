-- Email verification + password reset (Resend) and notifications.
-- The app applies this automatically on cold start (see ensureSchema
-- in src/lib/cms.ts), so a plain git push deploys it; this file is the
-- record of the change. Existing accounts are grandfathered as
-- verified when the column is added.

ALTER TABLE users ADD COLUMN email_verified_at TEXT;
UPDATE users SET email_verified_at = created_at
	WHERE email IS NOT NULL AND email != '';

CREATE TABLE IF NOT EXISTS email_tokens (
	token_hash TEXT PRIMARY KEY,
	user_login TEXT NOT NULL,
	purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
	email TEXT NOT NULL,
	created_at TEXT NOT NULL,
	expires_at TEXT NOT NULL,
	used_at TEXT
);
CREATE INDEX IF NOT EXISTS email_tokens_user_idx
	ON email_tokens (user_login, purpose);

CREATE TABLE IF NOT EXISTS notifications (
	id TEXT PRIMARY KEY,
	user_login TEXT NOT NULL,
	type TEXT NOT NULL CHECK (type IN ('mention', 'reply', 'comment', 'love')),
	actor_login TEXT NOT NULL,
	actor_name TEXT NOT NULL DEFAULT '',
	actor_avatar_url TEXT NOT NULL DEFAULT '',
	post_id TEXT NOT NULL,
	post_slug TEXT NOT NULL DEFAULT '',
	post_title TEXT NOT NULL DEFAULT '',
	comment_id TEXT,
	created_at TEXT NOT NULL,
	read_at TEXT
);
CREATE INDEX IF NOT EXISTS notifications_user_idx
	ON notifications (user_login, created_at DESC);
