import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../../lib/auth';
import {
	createComment,
	getDb,
	getPublishedPostById,
	rateLimitBlocked,
	recordRateLimitHit,
} from '../../../../lib/cms';

export const prerender = false;

const COMMENT_LIMIT = 30;
const COMMENT_WINDOW_MS = 60 * 60 * 1000;

/** Post a plain-text comment (or reply) on a live story. Any role. */
export const POST: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const post = params.id ? await getPublishedPostById(params.id) : null;
	if (!post) return jsonResponse({ error: 'Story not found.' }, 404);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const text = typeof body?.body === 'string' ? body.body.trim() : '';
	if (!text) return jsonResponse({ error: 'Write a comment first.' }, 400);
	if (text.length > 2000) {
		return jsonResponse({ error: 'Comments must be at most 2000 characters.' }, 400);
	}
	const parentId = typeof body?.parentId === 'string' && body.parentId ? body.parentId : null;

	const rateKey = `comment:${auth.user.login.toLowerCase()}`;
	if (await rateLimitBlocked(rateKey, COMMENT_LIMIT, COMMENT_WINDOW_MS)) {
		return jsonResponse({ error: 'You are commenting too fast. Try again later.' }, 429);
	}
	await recordRateLimitHit(rateKey, COMMENT_WINDOW_MS);

	const comment = await createComment({
		postId: post.id,
		parentId,
		body: text,
		author: {
			login: auth.user.login,
			name: auth.user.name,
			avatarUrl: auth.user.avatarUrl,
		},
	});
	if (!comment) return jsonResponse({ error: 'That comment could not be replied to.' }, 400);
	return jsonResponse({ comment }, 201);
};
