import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../../lib/auth';
import { getDb, getPublishedPostById, setLove } from '../../../../lib/cms';
import { notify } from '../../../../lib/notifications';

export const prerender = false;

/** Love or unlove a live story. Any role. */
export const POST: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const post = params.id ? await getPublishedPostById(params.id) : null;
	if (!post) return jsonResponse({ error: 'Story not found.' }, 404);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (typeof body?.loved !== 'boolean') return jsonResponse({ error: 'Invalid data.' }, 400);

	const loveCount = await setLove(post.id, auth.user.login, body.loved);
	if (body.loved) {
		await notify({
			origin: new URL(request.url).origin,
			userLogin: post.authorLogin,
			type: 'love',
			actor: {
				login: auth.user.login,
				name: auth.user.name,
				avatarUrl: auth.user.avatarUrl,
			},
			post: { id: post.id, slug: post.slug, title: post.title },
		}).catch((error) => console.error('notification failed', error));
	}
	return jsonResponse({ loved: body.loved, loveCount });
};
