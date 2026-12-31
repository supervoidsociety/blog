import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import {
	DEFAULT_NOTIFICATION_PREFS,
	getDb,
	getNotificationPrefs,
	saveNotificationPrefs,
	type NotificationPrefs,
} from '../../../lib/cms';

export const prerender = false;

/** Notification preferences: email per type, plus browser alerts. */
export const GET: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	const prefs = await getNotificationPrefs(auth.user.login);
	return jsonResponse({ prefs });
};

export const POST: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return jsonResponse({ error: 'Invalid data.' }, 400);
	const prefs: NotificationPrefs = {
		emailMentions: body.emailMentions === true,
		emailReplies: body.emailReplies === true,
		emailComments: body.emailComments === true,
		emailLoves: body.emailLoves === true,
		browserEnabled: body.browserEnabled === true,
	};
	await saveNotificationPrefs(auth.user.login, prefs);
	return jsonResponse({ prefs: { ...DEFAULT_NOTIFICATION_PREFS, ...prefs } });
};
