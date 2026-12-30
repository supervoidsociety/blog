import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import { createPost, getDb, listAllPosts, validatePostInput } from '../../../lib/cms';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);
	// Authors only ever see their own stories.
	const posts =
		auth.user.role === 'author' ? await listAllPosts(auth.user.login) : await listAllPosts();
	return jsonResponse({ posts });
};

export const POST: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);

	const body = await request.json().catch(() => null);
	const validated = validatePostInput(body);
	if ('error' in validated) return jsonResponse({ error: validated.error }, 400);

	try {
		const post = await createPost(validated.input, auth.user.login);
		return jsonResponse({ post }, 201);
	} catch (error) {
		if (error instanceof Error && /unique/i.test(error.message)) {
			return jsonResponse({ error: `Slug “${validated.input.slug}” sudah dipakai artikel lain.` }, 409);
		}
		return jsonResponse({ error: 'Artikel gagal disimpan. Coba lagi.' }, 500);
	}
};
