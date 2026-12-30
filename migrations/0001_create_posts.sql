CREATE TABLE IF NOT EXISTS posts (
	id TEXT PRIMARY KEY,
	slug TEXT NOT NULL UNIQUE,
	title TEXT NOT NULL,
	description TEXT NOT NULL DEFAULT '',
	content_html TEXT NOT NULL DEFAULT '',
	content_json TEXT,
	status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
	pub_date TEXT NOT NULL,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	author_login TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS posts_status_pub_date_idx
	ON posts (status, pub_date DESC);
