// Server-side CMS core: D1 access, sanitising, and shared types.
// Only import this from on-demand (prerender = false) routes.

import { env } from 'cloudflare:workers';

export interface CmsEnv {
	DB?: D1Database;
	GITHUB_CLIENT_ID?: string;
	GITHUB_CLIENT_SECRET?: string;
	SESSION_SECRET?: string;
	ALLOWED_GITHUB_LOGINS?: string;
}

export const cmsEnv = env as unknown as CmsEnv;

export type PostStatus = 'draft' | 'published';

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
`;

let schemaReady: Promise<void> | null = null;

export function getDb(): D1Database | null {
	return cmsEnv.DB ?? null;
}

async function ensureSchema(db: D1Database): Promise<void> {
	if (!schemaReady) {
		schemaReady = db
			.exec(SCHEMA_SQL.replace(/\n/g, ' '))
			.then(() => undefined)
			.catch((error) => {
				schemaReady = null;
				throw error;
			});
	}
	return schemaReady;
}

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

export async function listAllPosts(): Promise<Post[]> {
	const db = getDb();
	if (!db) return [];
	const rows = await query<PostRow>(
		db,
		'SELECT * FROM posts ORDER BY updated_at DESC, created_at DESC',
	);
	return rows.map(rowToPost);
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
	};
	await db
		.prepare(
			`INSERT INTO posts
			 (id, slug, title, description, content_html, content_json, status, pub_date, created_at, updated_at, author_login)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
			 content_json = ?, status = ?, pub_date = ?, updated_at = ?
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
 * Allowlist sanitiser for editor HTML. The only author is the allowlisted
 * GitHub account, but stored HTML is rendered on public pages, so nothing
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

	return {
		input: {
			slug,
			title,
			description,
			contentHtml: sanitizeHtml(contentHtml),
			contentJson,
			status,
			pubDate,
		},
	};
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
