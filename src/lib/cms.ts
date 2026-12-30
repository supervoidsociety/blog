// Server-side CMS core: D1 access, sanitising, and shared types.
// Only import this from on-demand (prerender = false) routes.

import { env } from 'cloudflare:workers';

export interface CmsEnv {
	DB?: D1Database;
	GITHUB_CLIENT_ID?: string;
	GITHUB_CLIENT_SECRET?: string;
	SESSION_SECRET?: string;
}

export const cmsEnv = env as unknown as CmsEnv;

export type PostStatus = 'draft' | 'published';
export type UserRole = 'admin' | 'editor' | 'author';
export type UserStatus = 'invited' | 'active' | 'disabled';

export interface BlogUser {
	login: string;
	githubId: number | null;
	name: string;
	avatarUrl: string;
	bio: string;
	role: UserRole;
	status: UserStatus;
	createdBy: string;
	createdAt: string;
	lastLoginAt: string | null;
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
}

const rowToUser = (row: UserRow): BlogUser => ({
	login: row.github_login,
	githubId: row.github_id,
	name: row.display_name || row.github_login,
	avatarUrl: row.avatar_url || `https://github.com/${row.github_login}.png`,
	bio: row.bio ?? '',
	role: row.role,
	status: row.status,
	createdBy: row.created_by ?? '',
	createdAt: row.created_at,
	lastLoginAt: row.last_login_at,
});

export interface Post {
	id: string;
	slug: string;
	title: string;
	description: string;
	contentHtml: string;
	contentJson: string | null;
	status: PostStatus;
	pubDate: string;
	createdAt: string;
	updatedAt: string;
	authorLogin: string;
	coverUrl: string;
	tags: string[];
	readingMinutes: number;
}

interface PostRow {
	id: string;
	slug: string;
	title: string;
	description: string;
	content_html: string;
	content_json: string | null;
	status: PostStatus;
	pub_date: string;
	created_at: string;
	updated_at: string;
	author_login: string;
	cover_url: string | null;
	tags: string | null;
}

export function readingMinutes(contentHtml: string): number {
	const text = contentHtml.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');
	const words = text.trim() ? text.trim().split(/\s+/).length : 0;
	return Math.max(1, Math.round(words / 200));
}

export function parseTags(raw: string | null | undefined): string[] {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (Array.isArray(parsed)) return parsed.filter((t): t is string => typeof t === 'string');
	} catch {
		/* fall through to comma list */
	}
	return raw.split(',').map((t) => t.trim()).filter(Boolean);
}

const rowToPost = (row: PostRow): Post => ({
	id: row.id,
	slug: row.slug,
	title: row.title,
	description: row.description,
	contentHtml: row.content_html,
	contentJson: row.content_json,
	status: row.status,
	pubDate: row.pub_date,
	createdAt: row.created_at,
	updatedAt: row.updated_at,
	authorLogin: row.author_login,
	coverUrl: row.cover_url ?? '',
	tags: parseTags(row.tags),
	readingMinutes: readingMinutes(row.content_html),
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
	author_login TEXT NOT NULL DEFAULT '',
	cover_url TEXT NOT NULL DEFAULT '',
	tags TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS posts_status_pub_date_idx
	ON posts (status, pub_date DESC);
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
`;

let schemaReady: Promise<void> | null = null;

export function getDb(): D1Database | null {
	return cmsEnv.DB ?? null;
}

async function ensureSchema(db: D1Database): Promise<void> {
	if (!schemaReady) {
		schemaReady = (async () => {
			await db.exec(SCHEMA_SQL.replace(/\n/g, ' '));
			// Columns added after the first release: add them to existing tables.
			const columns = await db
				.prepare('PRAGMA table_info(posts)')
				.all<{ name: string }>();
			const names = new Set((columns.results ?? []).map((c) => c.name));
			if (!names.has('cover_url')) {
				await db.exec("ALTER TABLE posts ADD COLUMN cover_url TEXT NOT NULL DEFAULT ''");
			}
			if (!names.has('tags')) {
				await db.exec("ALTER TABLE posts ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'");
			}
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

async function query<T>(db: D1Database, sql: string, ...params: unknown[]): Promise<T[]> {
	await ensureSchema(db);
	const result = await db
		.prepare(sql)
		.bind(...params)
		.all<T>();
	return result.results ?? [];
}

export async function listPublishedPosts(): Promise<Post[]> {
	const db = getDb();
	if (!db) return [];
	try {
		const rows = await query<PostRow>(
			db,
			`SELECT * FROM posts WHERE status = 'published' AND pub_date <= ?
			 ORDER BY pub_date DESC, created_at DESC`,
			new Date().toISOString(),
		);
		return rows.map(rowToPost);
	} catch {
		return [];
	}
}

export async function listAllPosts(authorLogin?: string): Promise<Post[]> {
	const db = getDb();
	if (!db) return [];
	const rows = authorLogin
		? await query<PostRow>(
				db,
				'SELECT * FROM posts WHERE lower(author_login) = lower(?) ORDER BY updated_at DESC, created_at DESC',
				authorLogin,
			)
		: await query<PostRow>(
				db,
				'SELECT * FROM posts ORDER BY updated_at DESC, created_at DESC',
			);
	return rows.map(rowToPost);
}

export async function searchPublishedPosts(term: string): Promise<Post[]> {
	const posts = await listPublishedPosts();
	const needle = term.trim().toLowerCase();
	if (!needle) return posts;
	return posts.filter((post) =>
		`${post.title} ${post.description} ${post.tags.join(' ')} ${post.authorLogin}`
			.toLowerCase()
			.includes(needle),
	);
}

export async function listPostsByTag(tag: string): Promise<Post[]> {
	const posts = await listPublishedPosts();
	return posts.filter((post) => post.tags.includes(tag));
}

export function allTags(posts: Post[]): { tag: string; count: number }[] {
	const counts = new Map<string, number>();
	for (const post of posts) {
		for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
	}
	return [...counts.entries()]
		.map(([tag, count]) => ({ tag, count }))
		.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export async function getPublishedPostBySlug(slug: string): Promise<Post | null> {
	const db = getDb();
	if (!db) return null;
	try {
		const rows = await query<PostRow>(
			db,
			`SELECT * FROM posts WHERE slug = ? AND status = 'published' AND pub_date <= ? LIMIT 1`,
			slug,
			new Date().toISOString(),
		);
		return rows[0] ? rowToPost(rows[0]) : null;
	} catch {
		return null;
	}
}

export async function getPostById(id: string): Promise<Post | null> {
	const db = getDb();
	if (!db) return null;
	const rows = await query<PostRow>(db, 'SELECT * FROM posts WHERE id = ? LIMIT 1', id);
	return rows[0] ? rowToPost(rows[0]) : null;
}

export interface PostInput {
	slug: string;
	title: string;
	description: string;
	contentHtml: string;
	contentJson: string | null;
	status: PostStatus;
	pubDate: string;
	coverUrl: string;
	tags: string[];
}

export async function createPost(input: PostInput, authorLogin: string): Promise<Post> {
	const db = getDb();
	if (!db) throw new Error('Database belum terhubung.');
	await ensureSchema(db);
	const now = new Date().toISOString();
	const post: Post = {
		id: crypto.randomUUID(),
		...input,
		createdAt: now,
		updatedAt: now,
		authorLogin,
		readingMinutes: readingMinutes(input.contentHtml),
	};
	await db
		.prepare(
			`INSERT INTO posts
			 (id, slug, title, description, content_html, content_json, status, pub_date, created_at, updated_at, author_login, cover_url, tags)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			post.id,
			post.slug,
			post.title,
			post.description,
			post.contentHtml,
			post.contentJson,
			post.status,
			post.pubDate,
			post.createdAt,
			post.updatedAt,
			post.authorLogin,
			post.coverUrl,
			JSON.stringify(post.tags),
		)
		.run();
	return post;
}

export async function updatePost(id: string, input: PostInput): Promise<Post | null> {
	const db = getDb();
	if (!db) throw new Error('Database belum terhubung.');
	await ensureSchema(db);
	const now = new Date().toISOString();
	const result = await db
		.prepare(
			`UPDATE posts SET slug = ?, title = ?, description = ?, content_html = ?,
			 content_json = ?, status = ?, pub_date = ?, updated_at = ?,
			 cover_url = ?, tags = ?
			 WHERE id = ?`,
		)
		.bind(
			input.slug,
			input.title,
			input.description,
			input.contentHtml,
			input.contentJson,
			input.status,
			input.pubDate,
			now,
			input.coverUrl,
			JSON.stringify(input.tags),
			id,
		)
		.run();
	if (!result.meta.changes) return null;
	return getPostById(id);
}

export async function deletePost(id: string): Promise<boolean> {
	const db = getDb();
	if (!db) throw new Error('Database belum terhubung.');
	await ensureSchema(db);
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

	return withoutBlocks.replace(
		/<\/?([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g,
		(match, rawTag: string, rawAttrs: string) => {
			const tag = rawTag.toLowerCase();
			if (!ALLOWED_TAGS.has(tag)) return '';
			if (match.startsWith('</')) return `</${tag}>`;
			if (tag === 'br' || tag === 'hr') return `<${tag}>`;

			const attrs = new Map<string, string>();
			for (const attrMatch of rawAttrs.matchAll(
				/([a-zA-Z-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
			)) {
				attrs.set(attrMatch[1].toLowerCase(), attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '');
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
			return `<${tag}>`;
		},
	);
}

export function validatePostInput(body: unknown): { input: PostInput } | { error: string } {
	if (!body || typeof body !== 'object') return { error: 'Data artikel tidak valid.' };
	const data = body as Record<string, unknown>;

	const title = typeof data.title === 'string' ? data.title.trim() : '';
	if (!title) return { error: 'Judul wajib diisi.' };
	if (title.length > 200) return { error: 'Judul maksimal 200 karakter.' };

	const rawSlug = typeof data.slug === 'string' && data.slug.trim() ? data.slug : title;
	const slug = slugify(rawSlug);
	if (!slug) return { error: 'Slug tidak valid. Isi slug dengan huruf atau angka.' };

	const description = typeof data.description === 'string' ? data.description.trim() : '';
	if (description.length > 500) return { error: 'Deskripsi maksimal 500 karakter.' };

	const contentHtml = typeof data.contentHtml === 'string' ? data.contentHtml : '';
	if (contentHtml.length > 500_000) return { error: 'Isi artikel terlalu panjang.' };

	let contentJson: string | null = null;
	if (typeof data.contentJson === 'string' && data.contentJson.length <= 500_000) {
		contentJson = data.contentJson;
	}

	const status: PostStatus = data.status === 'published' ? 'published' : 'draft';

	let pubDate = new Date().toISOString();
	if (typeof data.pubDate === 'string' && data.pubDate) {
		const parsed = new Date(data.pubDate);
		if (Number.isNaN(parsed.getTime())) return { error: 'Tanggal terbit tidak valid.' };
		pubDate = parsed.toISOString();
	}

	let coverUrl = '';
	if (typeof data.coverUrl === 'string' && data.coverUrl.trim()) {
		const safe = safeUrl(data.coverUrl.trim());
		if (!safe || !/^https?:\/\//i.test(safe)) {
			return { error: 'URL gambar sampul harus berupa tautan http(s) yang valid.' };
		}
		coverUrl = safe;
	}

	const rawTags = Array.isArray(data.tags)
		? data.tags
		: typeof data.tags === 'string'
			? data.tags.split(',')
			: [];
	const tags = [
		...new Set(
			rawTags
				.filter((t): t is string => typeof t === 'string')
				.map((t) => slugify(t))
				.filter(Boolean),
		),
	].slice(0, 5);

	return {
		input: {
			slug,
			title,
			description,
			contentHtml: sanitizeHtml(contentHtml),
			contentJson,
			status,
			pubDate,
			coverUrl,
			tags,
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
		 CASE role WHEN 'admin' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END,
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

export async function getPrimaryAuthor(): Promise<BlogUser | null> {
	const users = await listUsers().catch(() => [] as BlogUser[]);
	return (
		users.find((u) => u.login.toLowerCase() === 'supervoidsociety') ??
		users.find((u) => u.role === 'admin') ??
		users[0] ??
		null
	);
}

export interface NewUser {
	login: string;
	githubId: number | null;
	name: string;
	avatarUrl: string;
	role: UserRole;
	createdBy: string;
}

export async function createUser(input: NewUser): Promise<BlogUser> {
	const db = getDb();
	if (!db) throw new Error('Database belum terhubung.');
	await ensureSchema(db);
	await db
		.prepare(
			`INSERT INTO users
			 (github_login, github_id, display_name, avatar_url, bio, role, status, created_by, created_at)
			 VALUES (?, ?, ?, ?, '', ?, 'invited', ?, ?)`,
		)
		.bind(
			input.login,
			input.githubId,
			input.name,
			input.avatarUrl,
			input.role,
			input.createdBy,
			new Date().toISOString(),
		)
		.run();
	const user = await getUserByLogin(input.login);
	if (!user) throw new Error('Pengguna gagal dibuat.');
	return user;
}

export interface UserPatch {
	name?: string;
	bio?: string;
	role?: UserRole;
	status?: UserStatus;
}

export async function updateUser(login: string, patch: UserPatch): Promise<BlogUser | null> {
	const db = getDb();
	if (!db) throw new Error('Database belum terhubung.');
	await ensureSchema(db);
	const sets: string[] = [];
	const params: unknown[] = [];
	if (patch.name !== undefined) { sets.push('display_name = ?'); params.push(patch.name); }
	if (patch.bio !== undefined) { sets.push('bio = ?'); params.push(patch.bio); }
	if (patch.role !== undefined) { sets.push('role = ?'); params.push(patch.role); }
	if (patch.status !== undefined) { sets.push('status = ?'); params.push(patch.status); }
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
	if (!db) throw new Error('Database belum terhubung.');
	await ensureSchema(db);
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
			 display_name = CASE WHEN display_name = '' THEN ? ELSE display_name END,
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

export function formatDateShortId(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const now = new Date();
	const sameYear = date.getFullYear() === now.getFullYear();
	return new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'short',
		...(sameYear ? {} : { year: 'numeric' as const }),
		timeZone: 'Asia/Jakarta',
	}).format(date);
}

export function formatDateId(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'Asia/Jakarta',
	}).format(date);
}
