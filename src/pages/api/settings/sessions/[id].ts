import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../../lib/auth';
import { deleteSessionForUser, getDb } from '../../../../lib/cms';

export const prerender = false;

/** Revoke one of your own sessions. The current session uses logout. */
export const DELETE: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);
	const id = params.id ?? '';
	if (id === auth.user.sessionId) {
		return jsonResponse(
			{ error: 'Ini sesi yang sedang kamu pakai. Gunakan tombol Keluar untuk mengakhirinya.' },
			409,
		);
	}
	const deleted = await deleteSessionForUser(id, auth.user.login);
	if (!deleted) return jsonResponse({ error: 'Sesi tidak ditemukan.' }, 404);
	return jsonResponse({ ok: true });
};
