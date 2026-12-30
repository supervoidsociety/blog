import type { APIRoute } from 'astro';
import {
	clearSessionCookie,
	deleteCurrentSession,
	jsonResponse,
	sameOrigin,
} from '../../../lib/auth';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	await deleteCurrentSession(request);
	return new Response(JSON.stringify({ ok: true }), {
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'cache-control': 'no-store',
			'set-cookie': clearSessionCookie(),
		},
	});
};
