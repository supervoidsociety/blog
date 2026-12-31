import type { APIRoute } from 'astro';
import { jsonResponse, requireUser } from '../../../lib/auth';
import { countUnreadNotifications, getDb, listNotifications } from '../../../lib/cms';

export const prerender = false;

/** Own notifications, newest first, with the unread count. */
export const GET: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	const [notifications, unread] = await Promise.all([
		listNotifications(auth.user.login),
		countUnreadNotifications(auth.user.login),
	]);
	return jsonResponse({ notifications, unread });
};
