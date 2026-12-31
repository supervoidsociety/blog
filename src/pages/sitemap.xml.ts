import type { APIRoute } from 'astro';
import { listPublishedPosts, listUsers } from '../lib/cms';

export const prerender = false;

const escapeXml = (value: string) =>
	value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');

interface SitemapEntry {
	loc: string;
	lastmod?: string;
	changefreq?: string;
	priority?: string;
}

/**
 * Dynamic sitemap: articles and author profiles live in D1, so the
 * static build-time sitemap could never list them.
 */
export const GET: APIRoute = async ({ site }) => {
	const base = site ?? new URL('https://blog.hengker.tech');
	const [posts, users] = await Promise.all([
		listPublishedPosts(),
		listUsers().catch(() => []),
	]);

	const entries: SitemapEntry[] = [
		{ loc: new URL('/', base).toString(), changefreq: 'daily', priority: '1.0' },
		...posts.map((post) => ({
			loc: new URL(`/posts/${post.slug}/`, base).toString(),
			lastmod: (post.updatedAt || post.pubDate).slice(0, 10),
			changefreq: 'monthly',
			priority: '0.8',
		})),
		// Reader profiles stay out of the sitemap; writers only.
		...users
			.filter((user) => user.role !== 'reader')
			.map((user) => ({
				loc: new URL(`/users/${user.login}/`, base).toString(),
				changefreq: 'weekly',
				priority: '0.6',
			})),
	];

	const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
	.map(
		(entry) => `	<url>
		<loc>${escapeXml(entry.loc)}</loc>${
			entry.lastmod ? `\n		<lastmod>${entry.lastmod}</lastmod>` : ''
		}${
			entry.changefreq ? `\n		<changefreq>${entry.changefreq}</changefreq>` : ''
		}${entry.priority ? `\n		<priority>${entry.priority}</priority>` : ''}
	</url>`,
	)
	.join('\n')}
</urlset>
`;

	return new Response(body, {
		headers: { 'Content-Type': 'application/xml; charset=utf-8' },
	});
};
