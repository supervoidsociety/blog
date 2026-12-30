import type { APIRoute } from 'astro';
import { authConfigured, getSessionUser, jsonResponse } from '../../../lib/auth';
import { getDb } from '../../../lib/cms';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const user = await getSessionUser(request);
	return jsonResponse({
		user,
		configured: authConfigured(),
		database: Boolean(getDb()),
	});
};
