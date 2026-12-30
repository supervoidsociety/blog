import type { APIRoute } from 'astro';
import { authConfigured, getSessionUser, jsonResponse } from '../../../lib/auth';
import { getDb } from '../../../lib/cms';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const sessionUser = await getSessionUser(request);
	// sessionId is server-side bookkeeping; never expose it to clients.
	const user = sessionUser
		? {
				login: sessionUser.login,
				name: sessionUser.name,
				avatarUrl: sessionUser.avatarUrl,
				bio: sessionUser.bio,
				role: sessionUser.role,
			}
		: null;
	return jsonResponse({
		user,
		configured: authConfigured(),
		database: Boolean(getDb()),
	});
};
