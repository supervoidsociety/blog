// Server-side CMS core: D1 access, sanitising, and shared types.
// Only import this from on-demand (prerender = false) routes.

import { env } from 'cloudflare:workers';
import { highlightCodeBlocks } from './codeHighlight';
import { hasMath, MATH_DISPLAY_CLASS, MATH_INLINE_CLASS, renderMath } from './math';

export { hasMath, highlightCodeBlocks, renderMath };

/**
 * Stored article HTML ready to read: code blocks highlighted and LaTeX
 * math rendered with KaTeX, both server-side so readers need no
 * JavaScript. Used by the public article page and the dashboard
 * editor's server-rendered preview.
 */
export function renderArticleHtml(contentHtml: string): string {
	return renderMath(highlightCodeBlocks(contentHtml));
}

export interface CmsEnv {
	DB?: D1Database;
	GITHUB_CLIENT_ID?: string;
	GITHUB_CLIENT_SECRET?: string;
	SESSION_SECRET?: string;
	/** Resend API key + sender, set by Mark as dashboard secrets. */
	RESEND_API_KEY?: string;
	EMAIL_FROM?: string;
	/** Turnstile keys, set by Mark as dashboard secrets. */
	TURNSTILE_SITE_KEY?: string;
	TURNSTILE_SECRET_KEY?: string;
}

export const cmsEnv = env as unknown as CmsEnv;

export type PostStatus = 'draft' | 'published';
/** Writers manage stories; readers comment, love, and bookmark. */
export type UserRole = 'admin' | 'editor' | 'author' | 'reader';
export type UserStatus = 'invited' | 'active' | 'disabled';

export function isWriterRole(role: UserRole): boolean {
	return role === 'admin' || role === 'editor' || role === 'author';
}

export interface BlogUser {
	login: string;
	githubId: number | null;
	name: string;
	/** '' for password accounts with no photo; UI shows an initial. */
	avatarUrl: string;
	bio: string;
	role: UserRole;
	status: UserStatus;
	createdBy: string;
	createdAt: string;
	lastLoginAt: string | null;
	/** Only ever serialized to the account owner and admins. */
	email: string;
	hasPassword: boolean;
	emailVerified: boolean;
}

interface UserRow {
	github_login: string;
	github_id: number | null;
	display_name: string;
	avatar_url: string;
	bio: string;
	role: UserRole;
	status: UserStatus;
	created_by: string;
	created_at: string;
	last_login_at: string | null;
	email: string | null;
	password_hash: string | null;
	email_verified_at: string | null;
}

const rowToUser = (row: UserRow): BlogUser => ({
	login: row.github_login,
	githubId: row.github_id,
	name: row.display_name || row.github_login,
	// The github.com/<login>.png fallback only makes sense for accounts
	// actually linked to GitHub; a password account whose username happens
	// to match a GitHub login must not borrow that person's photo.
	avatarUrl:
		row.avatar_url || (row.github_id ? `https://github.com/${row.github_login}.png` : ''),
	bio: row.bio ?? '',
	role: row.role,
	status: row.status,
	createdBy: row.created_by ?? '',
	createdAt: row.created_at,
	lastLoginAt: row.last_login_at,
	email: row.email ?? '',
	hasPassword: Boolean(row.password_hash),
	emailVerified: Boolean(row.email_verified_at),
});

/**
 * The account owner's own profile payload (Settings). This is the one
 * place email is serialized outside the admin users API; the password
 * hash itself never leaves the server.
 */
export function selfProfile(user: BlogUser) {
	return {
		login: user.login,
		name: user.name,
		avatarUrl: user.avatarUrl,
		bio: user.bio,
		role: user.role,
		status: user.status,
		email: user.email,
		hasPassword: user.hasPassword,
		emailVerified: user.emailVerified,
		hasGithub: user.githubId !== null,
	};
}

export interface Post {
	id: string;
	slug: string;
	title: string;
	/** Derived from the content, never entered by hand. */
	excerpt: string;
	/** First image inside the content, or '' when there is none. */
	imageUrl: string;
	contentHtml: string;
	contentJson: string | null;
	status: PostStatus;
	pubDate: string;
	createdAt: string;
	updatedAt: string;
	authorLogin: string;
	/** Author display identity, joined from users; '' when unknown. */
	authorName: string;
	authorAvatarUrl: string;
}

interface PostRow {
	id: string;
	slug: string;
	title: string;
	content_html: string;
	content_json: string | null;
	status: PostStatus;
	pub_date: string;
	created_at: string;
	updated_at: string;
	author_login: string;
	author_name?: string | null;
	author_avatar_url?: string | null;
	author_github_id?: number | null;
	// Legacy columns (description, cover_url, tags) may still exist in the
	// database; they are intentionally not read. Articles are title +
	// content only - everything else is derived from the content.
}

function decodeEntities(text: string): string {
	const fromCode = (code: number) =>
		code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
	return text
		.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
			fromCode(Number.parseInt(hex, 16)),
		)
		.replace(/&#(\d+);/g, (_, dec: string) => fromCode(Number(dec)))
		.replace(/&nbsp;/gi, ' ')
		.replace(/&quot;/gi, '"')
		.replace(/&#39;|&apos;/gi, "'")
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&amp;/gi, '&');
}

/** Plain text of an article body, for excerpts and search. Math reads
 *  as its LaTeX source with delimiters ($...$ inline, $$...$$ display),
 *  the same form authors and MCP Markdown write. */
export function contentText(contentHtml: string): string {
	return decodeEntities(
		contentHtml
			.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
			.replace(
				new RegExp(`<div class="${MATH_DISPLAY_CLASS}">([\\s\\S]*?)</div>`, 'g'),
				' $$$$$1$$$$ ',
			)
			.replace(
				new RegExp(`<span class="${MATH_INLINE_CLASS}">([\\s\\S]*?)</span>`, 'g'),
				'$$$1$$',
			)
			.replace(/<\/(p|h2|h3|h4|li|blockquote|pre|hr|div)>|<br\s*\/?>/gi, ' ')
			// Inline tags vanish without a space so a partly-bolded word
			// stays one word in excerpts and search.
			.replace(/<[^>]*>/g, ''),
	)
		.replace(/\s+/g, ' ')
		.trim();
}


/** Feed/SEO subtitle, derived from the first words of the content.
 *  Code blocks, display math, and image captions never leak into the
 *  excerpt; inline math stays as its $...$ source. */
export function excerptOf(contentHtml: string, maxLength = 160): string {
	const prose = contentHtml
		.replace(/<pre\b[\s\S]*?<\/pre\s*>/gi, ' ')
		.replace(new RegExp(`<div class="${MATH_DISPLAY_CLASS}">[\\s\\S]*?</div>`, 'g'), ' ')
		.replace(/<figure\b[\s\S]*?<\/figure\s*>/gi, ' ');
	const text = contentText(prose);
	if (text.length <= maxLength) return text;
	const cut = text.slice(0, maxLength);
	const lastSpace = cut.lastIndexOf(' ');
	return (lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd();
}

/** First image inside the content; used as feed thumbnail and og:image. */
export function firstImageOf(contentHtml: string): string {
	const match = contentHtml.match(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
	return decodeEntities(match?.[1] ?? match?.[2] ?? '');
}

const rowToPost = (row: PostRow): Post => ({
	id: row.id,
	slug: row.slug,
	title: row.title,
	excerpt: excerptOf(row.content_html),
	imageUrl: firstImageOf(row.content_html),
	contentHtml: row.content_html,
	contentJson: row.content_json,
	status: row.status,
	pubDate: row.pub_date,
	createdAt: row.created_at,
	updatedAt: row.updated_at,
	authorLogin: row.author_login,
	authorName: row.author_name ?? '',
	authorAvatarUrl:
		row.author_avatar_url ||
		(row.author_github_id && row.author_login
			? `https://github.com/${row.author_login}.png`
			: ''),
});

export const SCHEMA_SQL = `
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
	password_hash TEXT,
	email_verified_at TEXT
);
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
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_idx
	ON users (lower(email)) WHERE email IS NOT NULL AND email != '';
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
CREATE TABLE IF NOT EXISTS notification_prefs (
	user_login TEXT PRIMARY KEY,
	email_mentions INTEGER NOT NULL DEFAULT 1,
	email_replies INTEGER NOT NULL DEFAULT 1,
	email_comments INTEGER NOT NULL DEFAULT 1,
	email_loves INTEGER NOT NULL DEFAULT 0,
	browser_enabled INTEGER NOT NULL DEFAULT 0,
	updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS rate_limits (
	key TEXT PRIMARY KEY,
	window_start TEXT NOT NULL,
	count INTEGER NOT NULL DEFAULT 0
);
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
`;

let schemaReady: Promise<void> | null = null;

export function getDb(): D1Database | null {
	return cmsEnv.DB ?? null;
}

/**
 * The reader role (2026-12-31) widened the users.role CHECK and added
 * email/password_hash. SQLite cannot alter a CHECK in place, so an
 * existing pre-reader users table is rebuilt in one D1 batch (atomic):
 * create the new shape, copy every row, swap names. Detection reads the
 * table's own SQL from sqlite_master plus its columns, so this is a
 * no-op on fresh installs and after the first successful rebuild. If
 * two isolates race the rebuild on a cold start, the loser fails its
 * batch and the query retry loop re-runs ensureSchema against the
 * already-migrated table.
 */
async function migrateUsersTable(db: D1Database): Promise<void> {
	const table = await db
		.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
		.first<{ sql: string }>();
	if (!table) return; // Fresh install: SCHEMA_SQL creates the new shape.
	const columns = await db
		.prepare('PRAGMA table_info(users)')
		.all<{ name: string }>();
	const names = new Set((columns.results ?? []).map((column) => column.name));
	const needsRebuild =
		!table.sql.includes("'reader'") || !names.has('email') || !names.has('password_hash');
	if (!needsRebuild) return;
	const emailSelect = names.has('email') ? 'email' : 'NULL';
	const passwordSelect = names.has('password_hash') ? 'password_hash' : 'NULL';
	await db.batch([
		db.prepare(
			`CREATE TABLE users_new (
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
			)`,
		),
		db.prepare(
			`INSERT INTO users_new
			 (github_login, github_id, display_name, avatar_url, bio, role, status,
			  created_by, created_at, last_login_at, email, password_hash)
			 SELECT github_login, github_id, display_name, avatar_url, bio, role, status,
			  created_by, created_at, last_login_at, ${emailSelect}, ${passwordSelect}
			 FROM users`,
		),
		db.prepare('DROP TABLE users'),
		db.prepare('ALTER TABLE users_new RENAME TO users'),
	]);
}

/**
 * email_verified_at arrived after the reader migration. Existing
 * accounts are grandfathered as verified (their email predates
 * verification); only emails set from now on start unverified.
 */
async function ensureEmailVerifiedColumn(db: D1Database): Promise<void> {
	const columns = await db.prepare('PRAGMA table_info(users)').all<{ name: string }>();
	const names = new Set((columns.results ?? []).map((column) => column.name));
	if (names.has('email_verified_at')) return;
	try {
		await db.batch([
			db.prepare('ALTER TABLE users ADD COLUMN email_verified_at TEXT'),
			db.prepare(
				`UPDATE users SET email_verified_at = created_at
				 WHERE email IS NOT NULL AND email != ''`,
			),
		]);
	} catch (error) {
		// Another isolate added the column first (and backfilled it);
		// that is success, not a 500.
		const retry = await db.prepare('PRAGMA table_info(users)').all<{ name: string }>();
		const retryNames = new Set((retry.results ?? []).map((column) => column.name));
		if (!retryNames.has('email_verified_at')) throw error;
	}
}

async function ensureSchema(db: D1Database): Promise<void> {
	if (!schemaReady) {
		schemaReady = (async () => {
			// Migrate before SCHEMA_SQL: its email index references a
			// column the old table does not have yet.
			await migrateUsersTable(db);
			await db.exec(SCHEMA_SQL.replace(/\n/g, ' '));
			await ensureEmailVerifiedColumn(db);
			// Seed the first admin only when nobody exists yet, so removing a
			// user later never resurrects them on the next cold start.
			const count = await db
				.prepare('SELECT COUNT(*) AS n FROM users')
				.first<{ n: number }>();
			if (!count || count.n === 0) {
				await db
					.prepare(
						`INSERT OR IGNORE INTO users
						 (github_login, display_name, avatar_url, role, status, created_by, created_at)
						 VALUES ('supervoidsociety', 'Supervoid Society',
						 'https://github.com/supervoidsociety.png', 'admin', 'active', 'seed', ?)`,
					)
					.bind(new Date().toISOString())
					.run();
			}
		})().catch((error) => {
			schemaReady = null;
			throw error;
		});
	}
	return schemaReady;
}

export { ensureSchema };

/**
 * Read-only D1 query with retries. A transient D1 failure must never
 * reach readers disguised as an empty feed, a missing story, a logout,
 * or a rejected login - exactly the cluster Mark hit on 2026-12-31
 * while requests from another network succeeded. Callers let the final
 * failure throw instead of masking it as "nothing there".
 */
async function query<T>(db: D1Database, sql: string, ...params: unknown[]): Promise<T[]> {
	let lastError: unknown;
	for (let attempt = 0; attempt < 3; attempt += 1) {
		try {
			await ensureSchema(db);
			const result = await db
				.prepare(sql)
				.bind(...params)
				.all<T>();
			return result.results ?? [];
		} catch (error) {
			lastError = error;
			console.error(`D1 query failed (attempt ${attempt + 1}/3)`, error);
			if (attempt < 2) {
				await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 150 : 400));
			}
		}
	}
	throw lastError;
}

const POST_SELECT = `SELECT posts.*, u.display_name AS author_name, u.avatar_url AS author_avatar_url,
	u.github_id AS author_github_id
	FROM posts LEFT JOIN users u ON lower(u.github_login) = lower(posts.author_login)`;

export async function listPublishedPosts(): Promise<Post[]> {
	const db = getDb();
	if (!db) return [];
	// No catch-to-empty: a database outage is a 500, not an empty feed.
	const rows = await query<PostRow>(
		db,
		`${POST_SELECT} WHERE posts.status = 'published' AND posts.pub_date <= ?
		 ORDER BY posts.pub_date DESC, posts.created_at DESC`,
		new Date().toISOString(),
	);
	return rows.map(rowToPost);
}

export async function listAllPosts(authorLogin?: string): Promise<Post[]> {
	const db = getDb();
	if (!db) return [];
	const rows = authorLogin
		? await query<PostRow>(
				db,
				`${POST_SELECT} WHERE lower(posts.author_login) = lower(?) ORDER BY posts.updated_at DESC, posts.created_at DESC`,
				authorLogin,
			)
		: await query<PostRow>(
				db,
				`${POST_SELECT} ORDER BY posts.updated_at DESC, posts.created_at DESC`,
			);
	return rows.map(rowToPost);
}

export async function searchPublishedPosts(term: string): Promise<Post[]> {
	const posts = await listPublishedPosts();
	const needle = term.trim().toLowerCase();
	if (!needle) return posts;
	return posts.filter((post) =>
		`${post.title} ${post.excerpt} ${post.authorLogin} ${contentText(post.contentHtml)}`
			.toLowerCase()
			.includes(needle),
	);
}

export async function getPublishedPostBySlug(slug: string): Promise<Post | null> {
	const db = getDb();
	if (!db) return null;
	// No catch-to-null: a database outage is a 500, not "Story not found."
	const rows = await query<PostRow>(
		db,
		`${POST_SELECT} WHERE posts.slug = ? AND posts.status = 'published' AND posts.pub_date <= ? LIMIT 1`,
		slug,
		new Date().toISOString(),
	);
	return rows[0] ? rowToPost(rows[0]) : null;
}

export async function getPostById(id: string): Promise<Post | null> {
	const db = getDb();
	if (!db) return null;
	const rows = await query<PostRow>(db, `${POST_SELECT} WHERE posts.id = ? LIMIT 1`, id);
	return rows[0] ? rowToPost(rows[0]) : null;
}

/** Engagement (comments/love/bookmark) only ever targets live stories. */
export async function getPublishedPostById(id: string): Promise<Post | null> {
	const db = getDb();
	if (!db) return null;
	const rows = await query<PostRow>(
		db,
		`${POST_SELECT} WHERE posts.id = ? AND posts.status = 'published' AND posts.pub_date <= ? LIMIT 1`,
		id,
		new Date().toISOString(),
	);
	return rows[0] ? rowToPost(rows[0]) : null;
}

/** What the editor sends: title + content (+ status). Nothing else. */
export interface PostInput {
	title: string;
	contentHtml: string;
	contentJson: string | null;
	status: PostStatus;
}

async function uniqueSlug(db: D1Database, title: string): Promise<string> {
	const base = slugify(title) || 'story';
	const rows = await query<{ slug: string }>(
		db,
		'SELECT slug FROM posts WHERE slug = ? OR slug LIKE ?',
		base,
		`${base}-%`,
	);
	const taken = new Set(rows.map((r) => r.slug));
	if (!taken.has(base)) return base;
	for (let n = 2; ; n += 1) {
		const candidate = `${base}-${n}`;
		if (!taken.has(candidate)) return candidate;
	}
}

export async function createPost(input: PostInput, authorLogin: string): Promise<Post> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	const now = new Date().toISOString();
	// Slug is derived from the title and made unique; retry a few times in
	// case two posts with the same title land at the same moment.
	for (let attempt = 0; attempt < 5; attempt += 1) {
		const slug = await uniqueSlug(db, input.title);
		try {
			const id = crypto.randomUUID();
			await db
				.prepare(
					`INSERT INTO posts
					 (id, slug, title, content_html, content_json, status, pub_date, created_at, updated_at, author_login)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					id,
					slug,
					input.title,
					input.contentHtml,
					input.contentJson,
					input.status,
					now,
					now,
					now,
					authorLogin,
				)
				.run();
			const post = await getPostById(id);
			if (!post) throw new Error('Story could not be saved.');
			return post;
		} catch (error) {
			if (attempt < 4 && error instanceof Error && /unique/i.test(error.message)) continue;
			throw error;
		}
	}
	throw new Error('Story could not be saved.');
}

export async function updatePost(
	id: string,
	input: PostInput,
	existing: Post,
): Promise<Post | null> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	const now = new Date().toISOString();
	// Slug never changes on edit, so existing URLs keep working. The publish
	// date is set when a draft is published and preserved after that.
	const pubDate =
		existing.status === 'draft' && input.status === 'published' ? now : existing.pubDate;
	const result = await db
		.prepare(
			`UPDATE posts SET title = ?, content_html = ?, content_json = ?,
			 status = ?, pub_date = ?, updated_at = ?
			 WHERE id = ?`,
		)
		.bind(input.title, input.contentHtml, input.contentJson, input.status, pubDate, now, id)
		.run();
	if (!result.meta.changes) return null;
	return getPostById(id);
}

export async function deletePost(id: string): Promise<boolean> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	// Engagement dies with the story.
	await db.batch([
		db.prepare('DELETE FROM comments WHERE post_id = ?').bind(id),
		db.prepare('DELETE FROM post_loves WHERE post_id = ?').bind(id),
		db.prepare('DELETE FROM bookmarks WHERE post_id = ?').bind(id),
		db.prepare('DELETE FROM notifications WHERE post_id = ?').bind(id),
	]);
	const result = await db.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
	return Boolean(result.meta.changes);
}

export function slugify(value: string): string {
	return value
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 120)
		.replace(/-+$/g, '');
}

const ALLOWED_TAGS = new Set([
	'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'a', 'ul', 'ol', 'li',
	'blockquote', 'h2', 'h3', 'h4', 'pre', 'code', 'hr', 'img',
	'figure', 'figcaption',
	// Math storage only: span/div survive solely as the exact math
	// elements below, never with author-chosen classes or attributes.
	'span', 'div',
]);

function escapeAttr(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

function safeUrl(value: string, allowMailto = false): string | null {
	const trimmed = value.trim();
	if (/^(\/|#)/.test(trimmed)) return trimmed;
	if (allowMailto && /^mailto:[^\s]+$/i.test(trimmed)) return trimmed;
	try {
		const url = new URL(trimmed);
		if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
	} catch {
		return null;
	}
	return null;
}

/**
 * Allowlist sanitiser for editor HTML. Authors are trusted accounts from
 * the users table, but stored HTML is rendered on public pages, so nothing
 * outside the editor's own vocabulary survives.
 */
export function sanitizeHtml(html: string): string {
	const withoutBlocks = html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<(script|style|iframe|object|embed|form|svg|math)\b[\s\S]*?<\/\1\s*>/gi, '')
		.replace(/<(script|style|iframe|object|embed|form|svg|math)\b[^>]*\/?>/gi, '');

	// Open math elements, so a stray </span> or </div> from dropped
	// markup never survives and math never nests inside math.
	const mathStack: string[] = [];

	const sanitised = withoutBlocks.replace(
		/<\/?([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g,
		(match, rawTag: string, rawAttrs: string) => {
			const tag = rawTag.toLowerCase();
			if (!ALLOWED_TAGS.has(tag)) return '';
			if (match.startsWith('</')) {
				if (tag === 'span' || tag === 'div') {
					if (mathStack[mathStack.length - 1] !== tag) return '';
					mathStack.pop();
				}
				return `</${tag}>`;
			}
			if (tag === 'br' || tag === 'hr') return `<${tag}>`;

			const attrs = new Map<string, string>();
			for (const attrMatch of rawAttrs.matchAll(
				/([a-zA-Z-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
			)) {
				attrs.set(attrMatch[1].toLowerCase(), attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '');
			}

			if (tag === 'span' || tag === 'div') {
				// Only the two math storage elements survive, with exactly
				// their class and no other attributes; every other span/div
				// is unwrapped. The LaTeX source is the element's text.
				const mathClass = tag === 'span' ? MATH_INLINE_CLASS : MATH_DISPLAY_CLASS;
				if ((attrs.get('class') ?? '').trim() !== mathClass) return '';
				if (mathStack.length > 0) return '';
				if (match.endsWith('/>')) return `<${tag} class="${mathClass}"></${tag}>`;
				mathStack.push(tag);
				return `<${tag} class="${mathClass}">`;
			}
			if (tag === 'a') {
				const href = attrs.get('href') ? safeUrl(attrs.get('href')!, true) : null;
				if (!href) return '<a>';
				const external = /^https?:\/\//i.test(href);
				return `<a href="${escapeAttr(href)}"${external ? ' rel="noopener noreferrer"' : ''}>`;
			}
			if (tag === 'img') {
				const src = attrs.get('src') ? safeUrl(attrs.get('src')!) : null;
				if (!src) return '';
				const alt = escapeAttr(attrs.get('alt') ?? '');
				return `<img src="${escapeAttr(src)}" alt="${alt}" loading="lazy">`;
			}
			if (tag === 'code') {
				// Keep only the code-block language class; highlight spans are
				// generated server-side at render time, never stored.
				const language = (attrs.get('class') ?? '').match(
					/\blanguage-([a-zA-Z0-9-]+)\b/,
				)?.[1];
				return language ? `<code class="language-${language.toLowerCase()}">` : '<code>';
			}
			return `<${tag}>`;
		},
	);

	// Close any math element the author left unclosed.
	return sanitised + mathStack.reverse().map((tag) => `</${tag}>`).join('');
}

export function validatePostInput(body: unknown): { input: PostInput } | { error: string } {
	if (!body || typeof body !== 'object') return { error: 'Invalid story data.' };
	const data = body as Record<string, unknown>;

	const title = typeof data.title === 'string' ? data.title.trim() : '';
	if (!title) return { error: 'Title is required.' };
	if (title.length > 200) return { error: 'Title must be at most 200 characters.' };

	const contentHtml = typeof data.contentHtml === 'string' ? data.contentHtml : '';
	if (contentHtml.length > 500_000) return { error: 'Story content is too long.' };

	let contentJson: string | null = null;
	if (typeof data.contentJson === 'string' && data.contentJson.length <= 500_000) {
		contentJson = data.contentJson;
	}

	const status: PostStatus = data.status === 'published' ? 'published' : 'draft';

	return {
		input: {
			title,
			contentHtml: sanitizeHtml(contentHtml),
			contentJson,
			status,
		},
	};
}

// ---------------------------------------------------------------- users ---

export async function listUsers(): Promise<BlogUser[]> {
	const db = getDb();
	if (!db) return [];
	const rows = await query<UserRow>(
		db,
		`SELECT * FROM users ORDER BY
		 CASE role WHEN 'admin' THEN 0 WHEN 'editor' THEN 1 WHEN 'author' THEN 2 ELSE 3 END,
		 lower(github_login)`,
	);
	return rows.map(rowToUser);
}

export async function getUserByLogin(login: string): Promise<BlogUser | null> {
	const db = getDb();
	if (!db) return null;
	const rows = await query<UserRow>(
		db,
		'SELECT * FROM users WHERE lower(github_login) = lower(?) LIMIT 1',
		login,
	);
	return rows[0] ? rowToUser(rows[0]) : null;
}

/** Map of login (lowercase) -> user, for public bylines. */
export async function getUsersByLogin(): Promise<Map<string, BlogUser>> {
	const users = await listUsers().catch(() => [] as BlogUser[]);
	return new Map(users.map((user) => [user.login.toLowerCase(), user]));
}

export interface NewUser {
	login: string;
	githubId: number | null;
	name: string;
	avatarUrl: string;
	role: UserRole;
	createdBy: string;
	/** Defaults to 'invited' (admin-added GitHub users). */
	status?: UserStatus;
	email?: string;
	passwordHash?: string;
	emailVerifiedAt?: string | null;
}

export async function createUser(input: NewUser): Promise<BlogUser> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	await db
		.prepare(
			`INSERT INTO users
			 (github_login, github_id, display_name, avatar_url, bio, role, status, created_by, created_at, email, password_hash, email_verified_at)
			 VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			input.login,
			input.githubId,
			input.name,
			input.avatarUrl,
			input.role,
			input.status ?? 'invited',
			input.createdBy,
			new Date().toISOString(),
			input.email ? input.email : null,
			input.passwordHash ?? null,
			input.emailVerifiedAt ?? null,
		)
		.run();
	const user = await getUserByLogin(input.login);
	if (!user) throw new Error('User could not be created.');
	return user;
}

/**
 * Username-or-email lookup for password sign-in, with the stored hash.
 * Server-only: the hash must never be serialized into a response.
 */
export async function getCredentialsByIdentifier(
	identifier: string,
): Promise<{ user: BlogUser; passwordHash: string | null } | null> {
	const db = getDb();
	if (!db) return null;
	const rows = await query<UserRow>(
		db,
		`SELECT * FROM users
		 WHERE lower(github_login) = lower(?)
		    OR (email IS NOT NULL AND email != '' AND lower(email) = lower(?))
		 LIMIT 1`,
		identifier,
		identifier,
	);
	return rows[0] ? { user: rowToUser(rows[0]), passwordHash: rows[0].password_hash } : null;
}

/** Stored password hash for one account, or null. Server-only. */
export async function getPasswordHash(login: string): Promise<string | null> {
	const db = getDb();
	if (!db) return null;
	const rows = await query<{ password_hash: string | null }>(
		db,
		'SELECT password_hash FROM users WHERE lower(github_login) = lower(?) LIMIT 1',
		login,
	);
	return rows[0]?.password_hash ?? null;
}

export async function emailTaken(email: string, exceptLogin?: string): Promise<boolean> {
	const db = getDb();
	if (!db) return false;
	const rows = exceptLogin
		? await query<{ n: number }>(
				db,
				`SELECT COUNT(*) AS n FROM users
				 WHERE email IS NOT NULL AND email != '' AND lower(email) = lower(?)
				   AND lower(github_login) != lower(?)`,
				email,
				exceptLogin,
			)
		: await query<{ n: number }>(
				db,
				`SELECT COUNT(*) AS n FROM users
				 WHERE email IS NOT NULL AND email != '' AND lower(email) = lower(?)`,
				email,
			);
	return (rows[0]?.n ?? 0) > 0;
}

export interface UserPatch {
	name?: string;
	bio?: string;
	role?: UserRole;
	status?: UserStatus;
	/** '' clears the email (stored as NULL). */
	email?: string;
	passwordHash?: string;
	emailVerifiedAt?: string | null;
}

export async function updateUser(login: string, patch: UserPatch): Promise<BlogUser | null> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	const sets: string[] = [];
	const params: unknown[] = [];
	if (patch.name !== undefined) { sets.push('display_name = ?'); params.push(patch.name); }
	if (patch.bio !== undefined) { sets.push('bio = ?'); params.push(patch.bio); }
	if (patch.role !== undefined) { sets.push('role = ?'); params.push(patch.role); }
	if (patch.status !== undefined) { sets.push('status = ?'); params.push(patch.status); }
	if (patch.email !== undefined) { sets.push('email = ?'); params.push(patch.email || null); }
	if (patch.passwordHash !== undefined) { sets.push('password_hash = ?'); params.push(patch.passwordHash); }
	if (patch.emailVerifiedAt !== undefined) { sets.push('email_verified_at = ?'); params.push(patch.emailVerifiedAt); }
	if (sets.length === 0) return getUserByLogin(login);
	const result = await db
		.prepare(`UPDATE users SET ${sets.join(', ')} WHERE lower(github_login) = lower(?)`)
		.bind(...params, login)
		.run();
	if (!result.meta.changes) return null;
	return getUserByLogin(login);
}

export async function deleteUser(login: string): Promise<boolean> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	await db.prepare('DELETE FROM sessions WHERE lower(user_login) = lower(?)').bind(login).run();
	// Connected agents die with the account.
	await db.prepare('DELETE FROM oauth_tokens WHERE lower(user_login) = lower(?)').bind(login).run();
	await db
		.prepare('DELETE FROM oauth_authorization_codes WHERE lower(user_login) = lower(?)')
		.bind(login)
		.run();
	// Loves and bookmarks go; comments stay with their snapshot byline,
	// the same way the user's stories stay published.
	await db.prepare('DELETE FROM email_tokens WHERE lower(user_login) = lower(?)').bind(login).run();
	await db.prepare('DELETE FROM notifications WHERE lower(user_login) = lower(?)').bind(login).run();
	await db.prepare('DELETE FROM notification_prefs WHERE lower(user_login) = lower(?)').bind(login).run();
	await db.prepare('DELETE FROM post_loves WHERE lower(user_login) = lower(?)').bind(login).run();
	await db.prepare('DELETE FROM bookmarks WHERE lower(user_login) = lower(?)').bind(login).run();
	const result = await db
		.prepare('DELETE FROM users WHERE lower(github_login) = lower(?)')
		.bind(login)
		.run();
	return Boolean(result.meta.changes);
}

export async function countActiveAdmins(): Promise<number> {
	const db = getDb();
	if (!db) return 0;
	const rows = await query<{ n: number }>(
		db,
		"SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status != 'disabled'",
	);
	return rows[0]?.n ?? 0;
}

/** First login flips invited -> active and refreshes GitHub profile fields. */
export async function recordLogin(
	login: string,
	profile: { githubId: number | null; name: string; avatarUrl: string },
): Promise<BlogUser | null> {
	const db = getDb();
	if (!db) return null;
	await ensureSchema(db);
	await db
		.prepare(
			`UPDATE users SET status = 'active', last_login_at = ?,
			 github_id = COALESCE(?, github_id),
			 display_name = CASE WHEN display_name = '' OR lower(display_name) = lower(github_login)
				THEN ? ELSE display_name END,
			 avatar_url = CASE WHEN ? != '' THEN ? ELSE avatar_url END
			 WHERE lower(github_login) = lower(?)`,
		)
		.bind(
			new Date().toISOString(),
			profile.githubId,
			profile.name,
			profile.avatarUrl,
			profile.avatarUrl,
			login,
		)
		.run();
	return getUserByLogin(login);
}

/** Password sign-in: flip invited -> active and stamp the login. */
export async function recordPasswordLogin(login: string): Promise<BlogUser | null> {
	const db = getDb();
	if (!db) return null;
	await ensureSchema(db);
	await db
		.prepare(
			`UPDATE users SET status = 'active', last_login_at = ?
			 WHERE lower(github_login) = lower(?)`,
		)
		.bind(new Date().toISOString(), login)
		.run();
	return getUserByLogin(login);
}

// ----------------------------------------------------------- engagement ---

export interface Comment {
	id: string;
	postId: string;
	parentId: string | null;
	/** Plain text; '' on a removed placeholder. */
	body: string;
	authorLogin: string;
	authorName: string;
	authorAvatarUrl: string;
	createdAt: string;
	updatedAt: string;
	deleted: boolean;
	/** Validated @username mentions in the body (existing accounts). */
	mentions: string[];
	replies: Comment[];
}

interface CommentRow {
	id: string;
	post_id: string;
	user_login: string;
	parent_id: string | null;
	body: string;
	author_name: string;
	author_avatar_url: string;
	created_at: string;
	updated_at: string;
	deleted_at: string | null;
	// Current identity joined from users; null once the account is gone,
	// when the snapshot above takes over.
	current_name?: string | null;
	current_avatar_url?: string | null;
	current_github_id?: number | null;
}

const COMMENT_SELECT = `SELECT comments.*, u.display_name AS current_name,
	u.avatar_url AS current_avatar_url, u.github_id AS current_github_id
	FROM comments LEFT JOIN users u ON lower(u.github_login) = lower(comments.user_login)`;

const rowToComment = (row: CommentRow): Comment => ({
	id: row.id,
	postId: row.post_id,
	parentId: row.parent_id,
	body: row.deleted_at ? '' : row.body,
	authorLogin: row.user_login,
	authorName: row.current_name || row.author_name || row.user_login,
	authorAvatarUrl:
		row.current_avatar_url ||
		(row.current_github_id ? `https://github.com/${row.user_login}.png` : '') ||
		row.author_avatar_url ||
		'',
	createdAt: row.created_at,
	updatedAt: row.updated_at,
	deleted: Boolean(row.deleted_at),
	mentions: [],
	replies: [],
});

/** @username tokens in plain text (not emails: @ must start a word). */
export function parseMentions(body: string): string[] {
	const found = new Set<string>();
	for (const match of body.matchAll(/(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9][a-zA-Z0-9_-]{2,29})/g)) {
		found.add(match[1].toLowerCase());
	}
	return [...found];
}

/**
 * Threaded comments in conversation order (oldest first, replies oldest
 * first under their parent; one reply level). A removed comment stays
 * as a placeholder only while it still has replies.
 */
export async function listComments(postId: string): Promise<Comment[]> {
	const db = getDb();
	if (!db) return [];
	const rows = await query<CommentRow>(
		db,
		`${COMMENT_SELECT} WHERE comments.post_id = ? ORDER BY comments.created_at ASC, comments.rowid ASC`,
		postId,
	);
	const topLevel: Comment[] = [];
	const byId = new Map<string, Comment>();
	for (const row of rows) {
		const comment = rowToComment(row);
		byId.set(comment.id, comment);
		if (!comment.parentId) topLevel.push(comment);
	}
	for (const row of rows) {
		if (!row.parent_id) continue;
		const parent = byId.get(row.parent_id);
		const reply = byId.get(row.id);
		if (parent && reply && !reply.deleted) parent.replies.push(reply);
	}
	const visible = topLevel.filter(
		(comment) => !comment.deleted || comment.replies.length > 0,
	);
	// A mention only links (and notifies) when the account exists.
	const candidates = new Set<string>();
	const collect = (comment: Comment) => {
		if (!comment.deleted) {
			for (const mention of parseMentions(comment.body)) candidates.add(mention);
		}
		comment.replies.forEach(collect);
	};
	visible.forEach(collect);
	if (candidates.size > 0) {
		const list = [...candidates];
		const placeholders = list.map(() => '?').join(', ');
		const known = await query<{ github_login: string }>(
			db,
			`SELECT github_login FROM users WHERE lower(github_login) IN (${placeholders})`,
			...list,
		);
		const knownSet = new Set(known.map((row) => row.github_login.toLowerCase()));
		const attach = (comment: Comment) => {
			comment.mentions = parseMentions(comment.body).filter((mention) =>
				knownSet.has(mention),
			);
			comment.replies.forEach(attach);
		};
		visible.forEach(attach);
	}
	return visible;
}

export async function getCommentById(id: string): Promise<Comment | null> {
	const db = getDb();
	if (!db) return null;
	const rows = await query<CommentRow>(db, `${COMMENT_SELECT} WHERE comments.id = ? LIMIT 1`, id);
	return rows[0] ? rowToComment(rows[0]) : null;
}

/**
 * Create a comment. Replying to a reply attaches to its top-level
 * parent, keeping one reply level. Returns null when the parent does
 * not belong to this post. The byline is snapshotted so comments keep
 * their author name/photo even if the account is later removed.
 */
export async function createComment(input: {
	postId: string;
	parentId?: string | null;
	body: string;
	author: { login: string; name: string; avatarUrl: string };
}): Promise<Comment | null> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	let parentId: string | null = null;
	if (input.parentId) {
		const parent = await getCommentById(input.parentId);
		if (!parent || parent.postId !== input.postId) return null;
		parentId = parent.parentId ?? parent.id;
	}
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	await db
		.prepare(
			`INSERT INTO comments
			 (id, post_id, user_login, parent_id, body, author_name, author_avatar_url, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			id,
			input.postId,
			input.author.login,
			parentId,
			input.body,
			input.author.name,
			input.author.avatarUrl,
			now,
			now,
		)
		.run();
	const created = await getCommentById(id);
	if (created) {
		const candidates = parseMentions(created.body);
		if (candidates.length > 0) {
			const placeholders = candidates.map(() => '?').join(', ');
			const known = await query<{ github_login: string }>(
				db,
				`SELECT github_login FROM users WHERE lower(github_login) IN (${placeholders})`,
				...candidates,
			);
			const knownSet = new Set(known.map((row) => row.github_login.toLowerCase()));
			created.mentions = candidates.filter((mention) => knownSet.has(mention));
		}
	}
	return created;
}

export async function updateComment(id: string, body: string): Promise<Comment | null> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	const result = await db
		.prepare('UPDATE comments SET body = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
		.bind(body, new Date().toISOString(), id)
		.run();
	if (!result.meta.changes) return null;
	return getCommentById(id);
}

/** Soft delete: the body is cleared, replies keep their thread. */
export async function deleteComment(id: string): Promise<boolean> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	const result = await db
		.prepare("UPDATE comments SET body = '', deleted_at = ? WHERE id = ? AND deleted_at IS NULL")
		.bind(new Date().toISOString(), id)
		.run();
	return Boolean(result.meta.changes);
}

export interface Engagement {
	loveCount: number;
	commentCount: number;
	lovedByMe: boolean;
	bookmarkedByMe: boolean;
}

const emptyEngagement = (): Engagement => ({
	loveCount: 0,
	commentCount: 0,
	lovedByMe: false,
	bookmarkedByMe: false,
});

export async function getEngagement(postId: string, userLogin?: string): Promise<Engagement> {
	const map = await getEngagementForPosts([postId], userLogin);
	return map.get(postId) ?? emptyEngagement();
}

export async function getEngagementForPosts(
	postIds: string[],
	userLogin?: string,
): Promise<Map<string, Engagement>> {
	const result = new Map<string, Engagement>();
	for (const id of postIds) result.set(id, emptyEngagement());
	const db = getDb();
	if (!db || postIds.length === 0) return result;
	const placeholders = postIds.map(() => '?').join(', ');
	const [loves, comments, myLoves, myBookmarks] = await Promise.all([
		query<{ post_id: string; n: number }>(
			db,
			`SELECT post_id, COUNT(*) AS n FROM post_loves WHERE post_id IN (${placeholders}) GROUP BY post_id`,
			...postIds,
		),
		query<{ post_id: string; n: number }>(
			db,
			`SELECT post_id, COUNT(*) AS n FROM comments
			 WHERE post_id IN (${placeholders}) AND deleted_at IS NULL GROUP BY post_id`,
			...postIds,
		),
		userLogin
			? query<{ post_id: string }>(
					db,
					`SELECT post_id FROM post_loves
					 WHERE post_id IN (${placeholders}) AND lower(user_login) = lower(?)`,
					...postIds,
					userLogin,
				)
			: Promise.resolve([] as { post_id: string }[]),
		userLogin
			? query<{ post_id: string }>(
					db,
					`SELECT post_id FROM bookmarks
					 WHERE post_id IN (${placeholders}) AND lower(user_login) = lower(?)`,
					...postIds,
					userLogin,
				)
			: Promise.resolve([] as { post_id: string }[]),
	]);
	for (const row of loves) {
		const entry = result.get(row.post_id);
		if (entry) entry.loveCount = row.n;
	}
	for (const row of comments) {
		const entry = result.get(row.post_id);
		if (entry) entry.commentCount = row.n;
	}
	for (const row of myLoves) {
		const entry = result.get(row.post_id);
		if (entry) entry.lovedByMe = true;
	}
	for (const row of myBookmarks) {
		const entry = result.get(row.post_id);
		if (entry) entry.bookmarkedByMe = true;
	}
	return result;
}

/** Toggle love; returns the new total. */
export async function setLove(postId: string, login: string, loved: boolean): Promise<number> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	if (loved) {
		await db
			.prepare(
				'INSERT OR IGNORE INTO post_loves (post_id, user_login, created_at) VALUES (?, ?, ?)',
			)
			.bind(postId, login, new Date().toISOString())
			.run();
	} else {
		await db
			.prepare('DELETE FROM post_loves WHERE post_id = ? AND lower(user_login) = lower(?)')
			.bind(postId, login)
			.run();
	}
	const rows = await query<{ n: number }>(
		db,
		'SELECT COUNT(*) AS n FROM post_loves WHERE post_id = ?',
		postId,
	);
	return rows[0]?.n ?? 0;
}

export async function setBookmark(
	postId: string,
	login: string,
	bookmarked: boolean,
): Promise<boolean> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	if (bookmarked) {
		await db
			.prepare(
				'INSERT OR IGNORE INTO bookmarks (post_id, user_login, created_at) VALUES (?, ?, ?)',
			)
			.bind(postId, login, new Date().toISOString())
			.run();
	} else {
		await db
			.prepare('DELETE FROM bookmarks WHERE post_id = ? AND lower(user_login) = lower(?)')
			.bind(postId, login)
			.run();
	}
	return bookmarked;
}

/** Bookmarked live stories, newest bookmark first. */
export async function listBookmarkedPosts(login: string): Promise<Post[]> {
	const db = getDb();
	if (!db) return [];
	const rows = await query<PostRow>(
		db,
		`${POST_SELECT}
		 JOIN bookmarks b ON b.post_id = posts.id
		 WHERE lower(b.user_login) = lower(?)
		   AND posts.status = 'published' AND posts.pub_date <= ?
		 ORDER BY b.created_at DESC, b.rowid DESC`,
		login,
		new Date().toISOString(),
	);
	return rows.map(rowToPost);
}


// ---------------------------------------------------------- notifications ---

export type NotificationType = 'mention' | 'reply' | 'comment' | 'love';

export interface BlogNotification {
	id: string;
	type: NotificationType;
	actorLogin: string;
	actorName: string;
	actorAvatarUrl: string;
	postId: string;
	postSlug: string;
	postTitle: string;
	commentId: string | null;
	createdAt: string;
	read: boolean;
}

interface NotificationRow {
	id: string;
	type: NotificationType;
	actor_login: string;
	actor_name: string;
	actor_avatar_url: string;
	post_id: string;
	post_slug: string;
	post_title: string;
	comment_id: string | null;
	created_at: string;
	read_at: string | null;
	current_name?: string | null;
	current_avatar_url?: string | null;
	current_github_id?: number | null;
}

const rowToNotification = (row: NotificationRow): BlogNotification => ({
	id: row.id,
	type: row.type,
	actorLogin: row.actor_login,
	actorName: row.current_name || row.actor_name || row.actor_login,
	actorAvatarUrl:
		row.current_avatar_url ||
		(row.current_github_id ? `https://github.com/${row.actor_login}.png` : '') ||
		row.actor_avatar_url ||
		'',
	postId: row.post_id,
	postSlug: row.post_slug,
	postTitle: row.post_title,
	commentId: row.comment_id,
	createdAt: row.created_at,
	read: Boolean(row.read_at),
});

/**
 * Notify one account. Self-notifications never happen; a repeated love
 * from the same person on the same story does not stack unread rows.
 */
export async function createNotification(input: {
	userLogin: string;
	type: NotificationType;
	actor: { login: string; name: string; avatarUrl: string };
	post: { id: string; slug: string; title: string };
	commentId?: string | null;
}): Promise<void> {
	if (input.userLogin.toLowerCase() === input.actor.login.toLowerCase()) return;
	const db = getDb();
	if (!db) return;
	await ensureSchema(db);
	if (input.type === 'love') {
		const existing = await query<{ id: string }>(
			db,
			`SELECT id FROM notifications
			 WHERE lower(user_login) = lower(?) AND type = 'love'
			   AND lower(actor_login) = lower(?) AND post_id = ? AND read_at IS NULL
			 LIMIT 1`,
			input.userLogin,
			input.actor.login,
			input.post.id,
		);
		if (existing.length > 0) return;
	}
	await db
		.prepare(
			`INSERT INTO notifications
			 (id, user_login, type, actor_login, actor_name, actor_avatar_url,
			  post_id, post_slug, post_title, comment_id, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			crypto.randomUUID(),
			input.userLogin,
			input.type,
			input.actor.login,
			input.actor.name,
			input.actor.avatarUrl,
			input.post.id,
			input.post.slug,
			input.post.title,
			input.commentId ?? null,
			new Date().toISOString(),
		)
		.run();
}

export async function listNotifications(
	userLogin: string,
	limit = 50,
): Promise<BlogNotification[]> {
	const db = getDb();
	if (!db) return [];
	const rows = await query<NotificationRow>(
		db,
		`SELECT notifications.*, u.display_name AS current_name,
			u.avatar_url AS current_avatar_url, u.github_id AS current_github_id
		 FROM notifications
		 LEFT JOIN users u ON lower(u.github_login) = lower(notifications.actor_login)
		 WHERE lower(notifications.user_login) = lower(?)
		 ORDER BY notifications.created_at DESC, notifications.rowid DESC
		 LIMIT ?`,
		userLogin,
		limit,
	);
	return rows.map(rowToNotification);
}

export async function countUnreadNotifications(userLogin: string): Promise<number> {
	const db = getDb();
	if (!db) return 0;
	const rows = await query<{ n: number }>(
		db,
		'SELECT COUNT(*) AS n FROM notifications WHERE lower(user_login) = lower(?) AND read_at IS NULL',
		userLogin,
	);
	return rows[0]?.n ?? 0;
}

export async function markNotificationRead(id: string, userLogin: string): Promise<boolean> {
	const db = getDb();
	if (!db) return false;
	await ensureSchema(db);
	const result = await db
		.prepare(
			'UPDATE notifications SET read_at = ? WHERE id = ? AND lower(user_login) = lower(?) AND read_at IS NULL',
		)
		.bind(new Date().toISOString(), id, userLogin)
		.run();
	return Boolean(result.meta.changes);
}

export async function markAllNotificationsRead(userLogin: string): Promise<number> {
	const db = getDb();
	if (!db) return 0;
	await ensureSchema(db);
	const result = await db
		.prepare(
			'UPDATE notifications SET read_at = ? WHERE lower(user_login) = lower(?) AND read_at IS NULL',
		)
		.bind(new Date().toISOString(), userLogin)
		.run();
	return result.meta.changes ?? 0;
}

/** Mention autocomplete: accounts matching a username/name prefix. */
export async function searchUsersForMention(
	term: string,
	exceptLogin: string,
): Promise<{ login: string; name: string; avatarUrl: string }[]> {
	const db = getDb();
	if (!db) return [];
	const needle = term.trim().toLowerCase().replace(/[%_]/g, '');
	const rows = await query<UserRow>(
		db,
		`SELECT * FROM users
		 WHERE status != 'disabled' AND lower(github_login) != lower(?)
		   AND (lower(github_login) LIKE ? OR lower(display_name) LIKE ?)
		 ORDER BY lower(github_login) LIMIT 8`,
		exceptLogin,
		`${needle}%`,
		`%${needle}%`,
	);
	return rows.map((row) => {
		const user = rowToUser(row);
		return { login: user.login, name: user.name, avatarUrl: user.avatarUrl };
	});
}


export interface NotificationPrefs {
	emailMentions: boolean;
	emailReplies: boolean;
	emailComments: boolean;
	emailLoves: boolean;
	browserEnabled: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
	emailMentions: true,
	emailReplies: true,
	emailComments: true,
	emailLoves: false,
	browserEnabled: false,
};

interface NotificationPrefsRow {
	email_mentions: number;
	email_replies: number;
	email_comments: number;
	email_loves: number;
	browser_enabled: number;
}

export async function getNotificationPrefs(userLogin: string): Promise<NotificationPrefs> {
	const db = getDb();
	if (!db) return { ...DEFAULT_NOTIFICATION_PREFS };
	const rows = await query<NotificationPrefsRow>(
		db,
		'SELECT * FROM notification_prefs WHERE lower(user_login) = lower(?) LIMIT 1',
		userLogin,
	);
	const row = rows[0];
	if (!row) return { ...DEFAULT_NOTIFICATION_PREFS };
	return {
		emailMentions: Boolean(row.email_mentions),
		emailReplies: Boolean(row.email_replies),
		emailComments: Boolean(row.email_comments),
		emailLoves: Boolean(row.email_loves),
		browserEnabled: Boolean(row.browser_enabled),
	};
}

export async function saveNotificationPrefs(
	userLogin: string,
	prefs: NotificationPrefs,
): Promise<NotificationPrefs> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	await db
		.prepare(
			`INSERT INTO notification_prefs
			 (user_login, email_mentions, email_replies, email_comments, email_loves, browser_enabled, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(user_login) DO UPDATE SET
				email_mentions = excluded.email_mentions,
				email_replies = excluded.email_replies,
				email_comments = excluded.email_comments,
				email_loves = excluded.email_loves,
				browser_enabled = excluded.browser_enabled,
				updated_at = excluded.updated_at`,
		)
		.bind(
			userLogin,
			prefs.emailMentions ? 1 : 0,
			prefs.emailReplies ? 1 : 0,
			prefs.emailComments ? 1 : 0,
			prefs.emailLoves ? 1 : 0,
			prefs.browserEnabled ? 1 : 0,
			new Date().toISOString(),
		)
		.run();
	return prefs;
}

// ----------------------------------------------------------- rate limits ---

/**
 * Fixed-window throttling in D1 (login failures, registrations,
 * comments). Deliberately simple: a window starts at the first hit and
 * the count resets when it expires. Concurrent hits can overshoot by a
 * little; that is fine for abuse damping, not a security boundary.
 */
export async function rateLimitBlocked(
	key: string,
	limit: number,
	windowMs: number,
): Promise<boolean> {
	const db = getDb();
	if (!db) return false;
	const rows = await query<{ window_start: string; count: number }>(
		db,
		'SELECT window_start, count FROM rate_limits WHERE key = ? LIMIT 1',
		key,
	);
	const row = rows[0];
	if (!row) return false;
	if (Date.now() - new Date(row.window_start).getTime() >= windowMs) return false;
	return row.count >= limit;
}

export async function recordRateLimitHit(key: string, windowMs: number): Promise<void> {
	const db = getDb();
	if (!db) return;
	await ensureSchema(db);
	const now = new Date();
	const rows = await query<{ window_start: string; count: number }>(
		db,
		'SELECT window_start, count FROM rate_limits WHERE key = ? LIMIT 1',
		key,
	);
	const row = rows[0];
	if (!row || now.getTime() - new Date(row.window_start).getTime() >= windowMs) {
		await db
			.prepare(
				`INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
				 ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1`,
			)
			.bind(key, now.toISOString())
			.run();
		return;
	}
	await db.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(key).run();
}

export async function clearRateLimit(key: string): Promise<void> {
	const db = getDb();
	if (!db) return;
	await ensureSchema(db);
	await db.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run();
}


// ---------------------------------------------------------- email tokens ---

export type EmailTokenPurpose = 'verify' | 'reset';

async function hashEmailToken(token: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * One live token per account+purpose: issuing a new link kills the old
 * ones. Only the SHA-256 hash is stored; the raw token goes in the email.
 */
export async function createEmailToken(input: {
	login: string;
	purpose: EmailTokenPurpose;
	email: string;
	ttlMs: number;
	rawToken: string;
}): Promise<void> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	const now = new Date();
	await db.batch([
		db
			.prepare('DELETE FROM email_tokens WHERE lower(user_login) = lower(?) AND purpose = ?')
			.bind(input.login, input.purpose),
		db
			.prepare(
				`INSERT INTO email_tokens
				 (token_hash, user_login, purpose, email, created_at, expires_at)
				 VALUES (?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				await hashEmailToken(input.rawToken),
				input.login,
				input.purpose,
				input.email,
				now.toISOString(),
				new Date(now.getTime() + input.ttlMs).toISOString(),
			),
	]);
}

/** Consume a token exactly once; null when unknown, used, or expired. */
export async function consumeEmailToken(
	rawToken: string,
	purpose: EmailTokenPurpose,
): Promise<{ login: string; email: string } | null> {
	const db = getDb();
	if (!db || !rawToken) return null;
	const tokenHash = await hashEmailToken(rawToken);
	const rows = await query<{
		user_login: string;
		email: string;
		expires_at: string;
		used_at: string | null;
	}>(
		db,
		'SELECT user_login, email, expires_at, used_at FROM email_tokens WHERE token_hash = ? AND purpose = ? LIMIT 1',
		tokenHash,
		purpose,
	);
	const row = rows[0];
	if (!row || row.used_at) return null;
	if (new Date(row.expires_at).getTime() <= Date.now()) return null;
	const result = await db
		.prepare('UPDATE email_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL')
		.bind(new Date().toISOString(), tokenHash)
		.run();
	if (!result.meta.changes) return null;
	return { login: row.user_login, email: row.email };
}

export async function markEmailVerified(login: string, email: string): Promise<boolean> {
	const db = getDb();
	if (!db) return false;
	await ensureSchema(db);
	const result = await db
		.prepare(
			`UPDATE users SET email_verified_at = ?
			 WHERE lower(github_login) = lower(?) AND lower(email) = lower(?)`,
		)
		.bind(new Date().toISOString(), login, email)
		.run();
	return Boolean(result.meta.changes);
}

/** End every session of an account (password reset). */
export async function deleteAllSessions(login: string): Promise<number> {
	const db = getDb();
	if (!db) return 0;
	await ensureSchema(db);
	const result = await db
		.prepare('DELETE FROM sessions WHERE lower(user_login) = lower(?)')
		.bind(login)
		.run();
	return result.meta.changes ?? 0;
}

// ------------------------------------------------------------- sessions ---

/**
 * A signed-in browser session. The cookie carries a random token; only its
 * SHA-256 hash is stored here, so a database leak does not leak usable
 * cookies. `id` is a separate public identifier used by the settings UI.
 */
export interface SessionRecord {
	id: string;
	userLogin: string;
	createdAt: string;
	lastSeenAt: string;
	expiresAt: string;
	userAgent: string;
	ip: string;
}

interface SessionRow {
	id: string;
	id_hash: string;
	user_login: string;
	created_at: string;
	last_seen_at: string;
	expires_at: string;
	user_agent: string;
	ip: string;
}

const rowToSession = (row: SessionRow): SessionRecord => ({
	id: row.id,
	userLogin: row.user_login,
	createdAt: row.created_at,
	lastSeenAt: row.last_seen_at,
	expiresAt: row.expires_at,
	userAgent: row.user_agent ?? '',
	ip: row.ip ?? '',
});

export async function createSessionRecord(input: {
	idHash: string;
	userLogin: string;
	userAgent: string;
	ip: string;
	expiresAt: string;
}): Promise<SessionRecord> {
	const db = getDb();
	if (!db) throw new Error('Database is not connected.');
	await ensureSchema(db);
	const now = new Date().toISOString();
	// Opportunistic cleanup of expired sessions.
	await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run();
	const id = crypto.randomUUID();
	await db
		.prepare(
			`INSERT INTO sessions
			 (id, id_hash, user_login, created_at, last_seen_at, expires_at, user_agent, ip)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(id, input.idHash, input.userLogin, now, now, input.expiresAt, input.userAgent, input.ip)
		.run();
	return {
		id,
		userLogin: input.userLogin,
		createdAt: now,
		lastSeenAt: now,
		expiresAt: input.expiresAt,
		userAgent: input.userAgent,
		ip: input.ip,
	};
}

export async function getSessionByHash(idHash: string): Promise<SessionRecord | null> {
	const db = getDb();
	if (!db) return null;
	const rows = await query<SessionRow>(db, 'SELECT * FROM sessions WHERE id_hash = ? LIMIT 1', idHash);
	return rows[0] ? rowToSession(rows[0]) : null;
}

/** Refresh last_seen, throttled in SQL so most requests write nothing. */
export async function touchSession(idHash: string): Promise<void> {
	const db = getDb();
	if (!db) return;
	await ensureSchema(db);
	const now = new Date();
	const threshold = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
	await db
		.prepare('UPDATE sessions SET last_seen_at = ? WHERE id_hash = ? AND last_seen_at < ?')
		.bind(now.toISOString(), idHash, threshold)
		.run();
}

export async function deleteSessionByHash(idHash: string): Promise<boolean> {
	const db = getDb();
	if (!db) return false;
	await ensureSchema(db);
	const result = await db.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(idHash).run();
	return Boolean(result.meta.changes);
}

export async function listSessionsForUser(userLogin: string): Promise<SessionRecord[]> {
	const db = getDb();
	if (!db) return [];
	await ensureSchema(db);
	await db
		.prepare('DELETE FROM sessions WHERE expires_at <= ?')
		.bind(new Date().toISOString())
		.run();
	const rows = await query<SessionRow>(
		db,
		`SELECT * FROM sessions WHERE lower(user_login) = lower(?)
		 ORDER BY last_seen_at DESC, created_at DESC`,
		userLogin,
	);
	return rows.map(rowToSession);
}

/** Revoke one of the user's own sessions by its public id. */
export async function deleteSessionForUser(id: string, userLogin: string): Promise<boolean> {
	const db = getDb();
	if (!db) return false;
	await ensureSchema(db);
	const result = await db
		.prepare('DELETE FROM sessions WHERE id = ? AND lower(user_login) = lower(?)')
		.bind(id, userLogin)
		.run();
	return Boolean(result.meta.changes);
}

/** Revoke every session of the user except the current one. */
export async function deleteOtherSessions(userLogin: string, keepId: string): Promise<number> {
	const db = getDb();
	if (!db) return 0;
	await ensureSchema(db);
	const result = await db
		.prepare('DELETE FROM sessions WHERE lower(user_login) = lower(?) AND id != ?')
		.bind(userLogin, keepId)
		.run();
	return result.meta.changes ?? 0;
}

export function formatDateShort(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const now = new Date();
	const sameYear = date.getFullYear() === now.getFullYear();
	return new Intl.DateTimeFormat('en-US', {
		day: 'numeric',
		month: 'short',
		...(sameYear ? {} : { year: 'numeric' as const }),
		timeZone: 'Asia/Jakarta',
	}).format(date);
}

export function formatDateLong(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return new Intl.DateTimeFormat('en-US', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'Asia/Jakarta',
	}).format(date);
}
