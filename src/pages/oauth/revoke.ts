// OAuth token revocation (RFC 7009).
import type { APIRoute } from 'astro';
import { corsPreflight, withCors } from '../../lib/http';
import { handleRevokeRequest, oauthError } from '../../lib/oauth';

export const prerender = false;

export const OPTIONS: APIRoute = () => corsPreflight();

export const POST: APIRoute = async ({ request }) => {
	try {
		return withCors(await handleRevokeRequest(request));
	} catch (error) {
		console.error('OAuth revoke request failed', error);
		return withCors(oauthError('server_error', 'Revocation failed. Try again.', 500));
	}
};
