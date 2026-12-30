import type { APIRoute } from 'astro';
import { clearSessionCookie, jsonResponse, sameOrigin } from '../../../lib/auth';

export const prerender = false;

export const POST: APIRoute = ({ request }) => {
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	return new Response(JSON.stringify({ ok: true }), {
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'cache-control': 'no-store',
			'set-cookie': clearSessionCookie(),
		},
	});
};
