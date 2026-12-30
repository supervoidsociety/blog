import rss from '@astrojs/rss';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { listPublishedPosts } from '../lib/cms';

export const prerender = false;

export async function GET(context) {
	const posts = await listPublishedPosts();
	return rss({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		site: context.site,
		items: posts.map((post) => ({
			title: post.title,
			description: post.description,
			pubDate: new Date(post.pubDate),
			link: `/blog/${post.slug}/`,
		})),
	});
}
