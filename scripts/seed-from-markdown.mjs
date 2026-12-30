// One-off migration helper: turns the original Markdown posts in
// src/content/blog/ into INSERT statements for the CMS database.
// Usage: node scripts/seed-from-markdown.mjs > migrations/0002_seed_posts.sql

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { marked } from 'marked';

const contentDir = path.join(process.cwd(), 'src/content/blog');
const files = (await readdir(contentDir)).filter((file) => /\.(md|mdx)$/.test(file)).sort();

const sqlString = (value) => `'${String(value).replace(/'/g, "''")}'`;

for (const file of files) {
	const raw = await readFile(path.join(contentDir, file), 'utf8');
	const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
	if (!match) continue;
	const [, frontmatter, body] = match;
	const field = (name) => {
		const line = frontmatter.split('\n').find((entry) => entry.startsWith(`${name}:`));
		return line ? line.slice(name.length + 1).trim().replace(/^'|'$/g, '') : '';
	};
	const slug = file.replace(/\.(md|mdx)$/, '');
	const title = field('title') || slug;
	const description = field('description');
	const pubDate = new Date(field('pubDate') || Date.now()).toISOString();
	// MDX component imports do not survive as HTML; drop them.
	const markdown = body
		.replace(/^import .*$/gm, '')
		.replace(/<HeaderLink[^>]*>([\s\S]*?)<\/HeaderLink>/g, '$1');
	const html = await marked.parse(markdown);
	const now = new Date().toISOString();
	console.log(
		`INSERT OR IGNORE INTO posts (id, slug, title, description, content_html, content_json, status, pub_date, created_at, updated_at, author_login) VALUES (${[
			sqlString(`seed-${slug}`),
			sqlString(slug),
			sqlString(title),
			sqlString(description),
			sqlString(html.trim()),
			'NULL',
			sqlString('published'),
			sqlString(pubDate),
			sqlString(now),
			sqlString(now),
			sqlString('supervoidsociety'),
		].join(', ')});`,
	);
}
