import type { APIRoute } from 'astro';
import { canManagePost, jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import { deletePost, getDb, getPostById, updatePost, validatePostInput } from '../../../lib/cms';

export const prerender = false;

async function loadManageablePost(request: Request, id: string | undefined) {
	const auth = await requireUser(request);
	if (!auth.ok) return auth;
	if (!getDb()) {
		return { ok: false as const, error: jsonResponse({ error: 'Database belum terhubung.' }, 503) };
	}
	const post = id ? await getPostById(id) : null;
	if (!post) {
		return { ok: false as const, error: jsonResponse({ error: 'Artikel tidak ditemukan.' }, 404) };
	}
	if (!canManagePost(auth.user, post.authorLogin)) {
		return {
			ok: false as const,
			error: jsonResponse({ error: 'Kamu hanya bisa mengelola artikelmu sendiri.' }, 403),
		};
	}
	return { ok: true as const, user: auth.user, post };
}

export const GET: APIRoute = async ({ request, params }) => {
	const loaded = await loadManageablePost(request, params.id);
	if (!loaded.ok) return loaded.error;
	return jsonResponse({ post: loaded.post });
};

export const PUT: APIRoute = async ({ request, params }) => {
	const loaded = await loadManageablePost(request, params.id);
	if (!loaded.ok) return loaded.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);

	const body = await request.json().catch(() => null);
	const validated = validatePostInput(body);
	if ('error' in validated) return jsonResponse({ error: validated.error }, 400);

	try {
		const post = await updatePost(loaded.post.id, validated.input);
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
	const loaded = await loadManageablePost(request, params.id);
	if (!loaded.ok) return loaded.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	const deleted = await deletePost(loaded.post.id);
	if (!deleted) return jsonResponse({ error: 'Artikel tidak ditemukan.' }, 404);
	return jsonResponse({ ok: true });
};
