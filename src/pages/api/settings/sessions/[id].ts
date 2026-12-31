import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../../lib/auth';
import { deleteSessionForUser, getDb } from '../../../../lib/cms';

export const prerender = false;

/** Revoke one of your own sessions. The current session uses logout. */
export const DELETE: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	const id = params.id ?? '';
	if (id === auth.user.sessionId) {
		return jsonResponse(
			{ error: 'This is your current session. Use the Sign out button to end it.' },
			409,
		);
	}
	const deleted = await deleteSessionForUser(id, auth.user.login);
	if (!deleted) return jsonResponse({ error: 'Session not found.' }, 404);
	return jsonResponse({ ok: true });
};
