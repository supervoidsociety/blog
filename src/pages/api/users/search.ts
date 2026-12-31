import type { APIRoute } from 'astro';
import { jsonResponse, requireUser } from '../../../lib/auth';
import { getDb, searchUsersForMention } from '../../../lib/cms';

export const prerender = false;

/** Mention autocomplete. Login, name, avatar only; never email. */
export const GET: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	const q = new URL(request.url).searchParams.get('q') ?? '';
	if (!q.trim()) return jsonResponse({ users: [] });
	const users = await searchUsersForMention(q, auth.user.login);
	return jsonResponse({ users });
};
