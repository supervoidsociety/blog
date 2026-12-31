import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import { createPost, getDb, listAllPosts, validatePostInput } from '../../../lib/cms';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const auth = await requireUser(request, ['admin', 'editor', 'author']);
	if (!auth.ok) return auth.error;
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	// Authors only ever see their own stories.
	const posts =
		auth.user.role === 'author' ? await listAllPosts(auth.user.login) : await listAllPosts();
	return jsonResponse({ posts });
};

export const POST: APIRoute = async ({ request }) => {
	const auth = await requireUser(request, ['admin', 'editor', 'author']);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const body = await request.json().catch(() => null);
	const validated = validatePostInput(body);
	if ('error' in validated) return jsonResponse({ error: validated.error }, 400);

	try {
		const post = await createPost(validated.input, auth.user.login);
		return jsonResponse({ post }, 201);
	} catch {
		return jsonResponse({ error: 'Story could not be saved. Try again.' }, 500);
	}
};
