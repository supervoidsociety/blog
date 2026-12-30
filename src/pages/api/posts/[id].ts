import type { APIRoute } from 'astro';
import { getSessionUser, jsonResponse, sameOrigin } from '../../../lib/auth';
import { deletePost, getDb, getPostById, updatePost, validatePostInput } from '../../../lib/cms';

export const prerender = false;

async function requireAdmin(
	request: Request,
): Promise<{ ok: true; user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>> } | { ok: false; error: Response }> {
	const user = await getSessionUser(request);
	if (!user) return { ok: false, error: jsonResponse({ error: 'Login dulu dengan GitHub.' }, 401) };
	if (!getDb()) return { ok: false, error: jsonResponse({ error: 'Database belum terhubung.' }, 503) };
	return { ok: true, user };
}

export const GET: APIRoute = async ({ request, params }) => {
	const auth = await requireAdmin(request);
	if (!auth.ok) return auth.error;
	const post = params.id ? await getPostById(params.id) : null;
	if (!post) return jsonResponse({ error: 'Artikel tidak ditemukan.' }, 404);
	return jsonResponse({ post });
};

export const PUT: APIRoute = async ({ request, params }) => {
	const auth = await requireAdmin(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);

	const body = await request.json().catch(() => null);
	const validated = validatePostInput(body);
	if ('error' in validated) return jsonResponse({ error: validated.error }, 400);

	try {
		const post = params.id ? await updatePost(params.id, validated.input) : null;
		if (!post) return jsonResponse({ error: 'Artikel tidak ditemukan.' }, 404);
		return jsonResponse({ post });
	} catch (error) {
		if (error instanceof Error && /unique/i.test(error.message)) {
			return jsonResponse({ error: `Slug “${validated.input.slug}” sudah dipakai artikel lain.` }, 409);
		}
		return jsonResponse({ error: 'Artikel gagal disimpan. Coba lagi.' }, 500);
	}
};

export const DELETE: APIRoute = async ({ request, params }) => {
	const auth = await requireAdmin(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	const deleted = params.id ? await deletePost(params.id) : false;
	if (!deleted) return jsonResponse({ error: 'Artikel tidak ditemukan.' }, 404);
	return jsonResponse({ ok: true });
};
