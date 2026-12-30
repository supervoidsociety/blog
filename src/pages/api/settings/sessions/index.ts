import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../../lib/auth';
import { deleteOtherSessions, getDb } from '../../../../lib/cms';

export const prerender = false;

/** Sign out every other session, keeping the current one. */
export const DELETE: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);
	const revoked = await deleteOtherSessions(auth.user.login, auth.user.sessionId);
	return jsonResponse({ ok: true, revoked });
};
