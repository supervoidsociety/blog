import rss from '@astrojs/rss';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { getUsersByLogin, listPublishedPosts } from '../lib/cms';

export const prerender = false;

export async function GET(context) {
	const posts = await listPublishedPosts();
	const users = await getUsersByLogin();
	return rss({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		site: context.site,
		items: posts.map((post) => ({
			title: post.title,
			description: post.excerpt,
			pubDate: new Date(post.pubDate),
			link: `/posts/${post.slug}/`,
			author: users.get(post.authorLogin.toLowerCase())?.name ?? post.authorLogin,
		})),
	});
}
