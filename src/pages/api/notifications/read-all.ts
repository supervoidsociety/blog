import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import { getDb, markAllNotificationsRead } from '../../../lib/cms';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	const marked = await markAllNotificationsRead(auth.user.login);
	return jsonResponse({ ok: true, marked });
};
