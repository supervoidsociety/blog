import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../../lib/auth';
import { getDb, getPublishedPostById, setBookmark } from '../../../../lib/cms';

export const prerender = false;

/** Bookmark or unbookmark a live story. Any role. */
export const POST: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const post = params.id ? await getPublishedPostById(params.id) : null;
	if (!post) return jsonResponse({ error: 'Story not found.' }, 404);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (typeof body?.bookmarked !== 'boolean') {
		return jsonResponse({ error: 'Invalid data.' }, 400);
	}

	const bookmarked = await setBookmark(post.id, auth.user.login, body.bookmarked);
	return jsonResponse({ bookmarked });
};
