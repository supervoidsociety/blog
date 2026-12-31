// Dynamic Client Registration (RFC 7591) for MCP agents.
import type { APIRoute } from 'astro';
import { corsPreflight, jsonWithCors, withCors } from '../../lib/http';
import { oauthError, registerClient } from '../../lib/oauth';

export const prerender = false;

export const OPTIONS: APIRoute = () => corsPreflight();

export const POST: APIRoute = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return withCors(oauthError('invalid_client_metadata', 'Request body must be JSON.'));
	try {
		const result = await registerClient(body);
		if ('error' in result) return withCors(oauthError(result.error, result.errorDescription));
		const { client, clientSecret } = result;
		return jsonWithCors(
			{
				client_id: client.clientId,
				client_id_issued_at: Math.floor(new Date(client.createdAt).getTime() / 1000),
				...(clientSecret
					? { client_secret: clientSecret, client_secret_expires_at: 0 }
					: {}),
				client_name: client.clientName,
				client_uri: client.clientUri || undefined,
				logo_uri: client.logoUri || undefined,
				redirect_uris: client.redirectUris,
				grant_types: client.grantTypes,
				response_types: client.responseTypes,
				token_endpoint_auth_method: client.tokenEndpointAuthMethod,
				scope: client.scope || undefined,
			},
			201,
		);
	} catch (error) {
		console.error('OAuth registration failed', error);
		return withCors(oauthError('server_error', 'Registration failed. Try again.', 500));
	}
};
