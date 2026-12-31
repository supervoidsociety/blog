import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../../lib/auth';
import { emailConfigured } from '../../../../lib/email';
import {
	createComment,
	getCommentById,
	getDb,
	getPublishedPostById,
	rateLimitBlocked,
	recordRateLimitHit,
} from '../../../../lib/cms';
import { notify } from '../../../../lib/notifications';

export const prerender = false;

const COMMENT_LIMIT = 30;
const COMMENT_WINDOW_MS = 60 * 60 * 1000;

/** Post a plain-text comment (or reply) on a live story. Any role. */
export const POST: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	// An unverified email can read, love, and bookmark, but joining
	// the comments waits until the address is confirmed.
	if (auth.user.email && !auth.user.emailVerified && emailConfigured()) {
		return jsonResponse(
			{ error: 'Verify your email before commenting. The link is in your inbox, or resend it from Settings.' },
			403,
		);
	}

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

	// Notify: mentioned accounts first, then the parent comment's
	// author (reply), then the story's author (new comment). One
	// notification per person, most specific type wins.
	const actor = {
		login: auth.user.login,
		name: auth.user.name,
		avatarUrl: auth.user.avatarUrl,
	};
	const notified = new Set<string>([auth.user.login.toLowerCase()]);
	const notifyOnce = async (
		userLogin: string,
		type: 'mention' | 'reply' | 'comment',
	) => {
		const key = userLogin.toLowerCase();
		if (notified.has(key)) return;
		notified.add(key);
		await notify({
			origin: new URL(request.url).origin,
			userLogin,
			type,
			actor,
			post: { id: post.id, slug: post.slug, title: post.title },
			commentId: comment.id,
		}).catch((error) => console.error('notification failed', error));
	};
	for (const mention of comment.mentions) await notifyOnce(mention, 'mention');
	if (comment.parentId) {
		const parent = await getCommentById(comment.parentId).catch(() => null);
		if (parent) await notifyOnce(parent.authorLogin, 'reply');
	}
	await notifyOnce(post.authorLogin, 'comment');

	return jsonResponse({ comment }, 201);
};
