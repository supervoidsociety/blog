import type { APIRoute } from 'astro';
import { getSessionUser, jsonResponse, sameOrigin } from '../../../lib/auth';
import { createPost, getDb, listAllPosts, validatePostInput } from '../../../lib/cms';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const user = await getSessionUser(request);
	if (!user) return jsonResponse({ error: 'Login dulu dengan GitHub.' }, 401);
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);
	return jsonResponse({ posts: await listAllPosts() });
};

export const POST: APIRoute = async ({ request }) => {
	const user = await getSessionUser(request);
	if (!user) return jsonResponse({ error: 'Login dulu dengan GitHub.' }, 401);
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);

	const body = await request.json().catch(() => null);
	const validated = validatePostInput(body);
	if ('error' in validated) return jsonResponse({ error: validated.error }, 400);

	try {
		const post = await createPost(validated.input, user.login);
		return jsonResponse({ post }, 201);
	} catch (error) {
		if (error instanceof Error && /unique/i.test(error.message)) {
			return jsonResponse({ error: `Slug “${validated.input.slug}” sudah dipakai artikel lain.` }, 409);
		}
		return jsonResponse({ error: 'Artikel gagal disimpan. Coba lagi.' }, 500);
	}
};
