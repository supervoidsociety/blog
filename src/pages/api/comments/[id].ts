import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import {
	deleteComment,
	getCommentById,
	getDb,
	getPostById,
	parseMentions,
	updateComment,
} from '../../../lib/cms';
import { notify } from '../../../lib/notifications';

export const prerender = false;

/** Edit own comment. */
export const PUT: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const comment = params.id ? await getCommentById(params.id) : null;
	if (!comment || comment.deleted) return jsonResponse({ error: 'Comment not found.' }, 404);
	if (comment.authorLogin.toLowerCase() !== auth.user.login.toLowerCase()) {
		return jsonResponse({ error: 'You can only edit your own comments.' }, 403);
	}

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const text = typeof body?.body === 'string' ? body.body.trim() : '';
	if (!text) return jsonResponse({ error: 'Write a comment first.' }, 400);
	if (text.length > 2000) {
		return jsonResponse({ error: 'Comments must be at most 2000 characters.' }, 400);
	}

	const before = new Set(parseMentions(comment.body));
	const updated = await updateComment(comment.id, text);
	if (!updated) return jsonResponse({ error: 'Comment not found.' }, 404);
	updated.mentions = parseMentions(updated.body);
	const post = await getPostById(comment.postId).catch(() => null);
	if (post) {
		for (const mention of updated.mentions) {
			if (before.has(mention)) continue;
			await notify({
			origin: new URL(request.url).origin,
				userLogin: mention,
				type: 'mention',
				actor: {
					login: auth.user.login,
					name: auth.user.name,
					avatarUrl: auth.user.avatarUrl,
				},
				post: { id: post.id, slug: post.slug, title: post.title },
				commentId: updated.id,
			}).catch((error) => console.error('notification failed', error));
		}
	}
	return jsonResponse({ comment: updated });
};

/**
 * Delete a comment: its author, an admin/editor, or the story's author
 * moderating their own story.
 */
export const DELETE: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const comment = params.id ? await getCommentById(params.id) : null;
	if (!comment || comment.deleted) return jsonResponse({ error: 'Comment not found.' }, 404);

	const own = comment.authorLogin.toLowerCase() === auth.user.login.toLowerCase();
	const moderator = auth.user.role === 'admin' || auth.user.role === 'editor';
	let storyAuthor = false;
	if (!own && !moderator) {
		const post = await getPostById(comment.postId);
		storyAuthor = post?.authorLogin.toLowerCase() === auth.user.login.toLowerCase();
	}
	if (!own && !moderator && !storyAuthor) {
		return jsonResponse({ error: 'You cannot delete this comment.' }, 403);
	}

	const deleted = await deleteComment(comment.id);
	if (!deleted) return jsonResponse({ error: 'Comment not found.' }, 404);
	return jsonResponse({ ok: true });
};
