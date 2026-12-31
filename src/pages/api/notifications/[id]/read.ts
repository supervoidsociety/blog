import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../../lib/auth';
import { getDb, markNotificationRead } from '../../../../lib/cms';

export const prerender = false;

export const POST: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	if (params.id) await markNotificationRead(params.id, auth.user.login);
	return jsonResponse({ ok: true });
};
