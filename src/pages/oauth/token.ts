// OAuth token endpoint: authorization_code (PKCE) and refresh_token.
import type { APIRoute } from 'astro';
import { corsPreflight, withCors } from '../../lib/http';
import { handleTokenRequest, oauthError } from '../../lib/oauth';

export const prerender = false;

export const OPTIONS: APIRoute = () => corsPreflight();

export const POST: APIRoute = async ({ request }) => {
	try {
		return withCors(await handleTokenRequest(request));
	} catch (error) {
		console.error('OAuth token request failed', error);
		return withCors(oauthError('server_error', 'Token request failed. Try again.', 500));
	}
};
