import type { APIRoute } from 'astro';
import { canManagePost, jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import { deletePost, getDb, getPostById, renderArticleHtml, updatePost, validatePostInput } from '../../../lib/cms';

export const prerender = false;

async function loadManageablePost(request: Request, id: string | undefined) {
	const auth = await requireUser(request);
	if (!auth.ok) return auth;
	if (!getDb()) {
		return { ok: false as const, error: jsonResponse({ error: 'Database is not connected.' }, 503) };
	}
	const post = id ? await getPostById(id) : null;
	if (!post) {
		return { ok: false as const, error: jsonResponse({ error: 'Story not found.' }, 404) };
	}
	if (!canManagePost(auth.user, post.authorLogin)) {
		return {
			ok: false as const,
			error: jsonResponse({ error: 'You can only manage your own stories.' }, 403),
		};
	}
	return { ok: true as const, user: auth.user, post };
}

export const GET: APIRoute = async ({ request, params }) => {
	const loaded = await loadManageablePost(request, params.id);
	if (!loaded.ok) return loaded.error;
	// contentHtmlPreview is the rendered form for the editor's first
	// paint; contentHtml stays the storage form (see types.ts).
	return jsonResponse({
		post: { ...loaded.post, contentHtmlPreview: renderArticleHtml(loaded.post.contentHtml) },
	});
};

export const PUT: APIRoute = async ({ request, params }) => {
	const loaded = await loadManageablePost(request, params.id);
	if (!loaded.ok) return loaded.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);

	const body = await request.json().catch(() => null);
	const validated = validatePostInput(body);
	if ('error' in validated) return jsonResponse({ error: validated.error }, 400);

	try {
		const post = await updatePost(loaded.post.id, validated.input, loaded.post);
		if (!post) return jsonResponse({ error: 'Story not found.' }, 404);
		return jsonResponse({ post });
	} catch {
		return jsonResponse({ error: 'Story could not be saved. Try again.' }, 500);
	}
};

export const DELETE: APIRoute = async ({ request, params }) => {
	const loaded = await loadManageablePost(request, params.id);
	if (!loaded.ok) return loaded.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	const deleted = await deletePost(loaded.post.id);
	if (!deleted) return jsonResponse({ error: 'Story not found.' }, 404);
	return jsonResponse({ ok: true });
};
