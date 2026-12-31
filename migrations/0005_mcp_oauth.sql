-- MCP + OAuth 2.1: agents connect to /mcp acting as a blog user.
-- Clients register dynamically (RFC 7591), users approve scopes at
-- /oauth/authorize (PKCE S256), and only SHA-256 hashes of authorization
-- codes and tokens are stored. Each approval is a token family (access
-- 1h + rotating refresh 90d) listed and revocable in Settings.
-- The app also applies this automatically on cold start (see ensureSchema
-- in src/lib/cms.ts), so a plain git push deploys it; this file is the
-- record of the change.

CREATE TABLE IF NOT EXISTS oauth_clients (
	client_id TEXT PRIMARY KEY,
	client_name TEXT NOT NULL DEFAULT '',
	client_uri TEXT NOT NULL DEFAULT '',
	logo_uri TEXT NOT NULL DEFAULT '',
	redirect_uris TEXT NOT NULL DEFAULT '[]',
	grant_types TEXT NOT NULL DEFAULT '["authorization_code","refresh_token"]',
	response_types TEXT NOT NULL DEFAULT '["code"]',
	token_endpoint_auth_method TEXT NOT NULL DEFAULT 'none',
	client_secret_hash TEXT,
	scope TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_authorization_codes (
	code_hash TEXT PRIMARY KEY,
	client_id TEXT NOT NULL,
	user_login TEXT NOT NULL,
	redirect_uri TEXT NOT NULL,
	scope TEXT NOT NULL DEFAULT '',
	resource TEXT NOT NULL DEFAULT '',
	code_challenge TEXT NOT NULL,
	created_at TEXT NOT NULL,
	expires_at TEXT NOT NULL,
	used_at TEXT
);

CREATE TABLE IF NOT EXISTS oauth_tokens (
	id TEXT PRIMARY KEY,
	token_hash TEXT NOT NULL UNIQUE,
	kind TEXT NOT NULL CHECK (kind IN ('access', 'refresh')),
	family_id TEXT NOT NULL,
	client_id TEXT NOT NULL,
	user_login TEXT NOT NULL,
	scope TEXT NOT NULL DEFAULT '',
	resource TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	expires_at TEXT NOT NULL,
	last_used_at TEXT,
	revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS oauth_tokens_family_idx
	ON oauth_tokens (family_id);

CREATE INDEX IF NOT EXISTS oauth_tokens_user_idx
	ON oauth_tokens (user_login, created_at DESC);
