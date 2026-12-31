// OAuth discovery documents for the MCP server (RFC 8414 + RFC 9728),
// served from src/pages/.well-known/.

import { canonicalResource } from './oauth';
import { MCP_SCOPES } from './scopes';

export function protectedResourceMetadata(origin: string) {
	return {
		resource: canonicalResource(origin),
		authorization_servers: [origin],
		scopes_supported: [...MCP_SCOPES],
		bearer_methods_supported: ['header'],
		resource_name: "Hengker's Blog",
	};
}

export function authorizationServerMetadata(origin: string) {
	return {
		issuer: origin,
		authorization_endpoint: `${origin}/oauth/authorize`,
		token_endpoint: `${origin}/oauth/token`,
		registration_endpoint: `${origin}/oauth/register`,
		revocation_endpoint: `${origin}/oauth/revoke`,
		scopes_supported: [...MCP_SCOPES],
		response_types_supported: ['code'],
		grant_types_supported: ['authorization_code', 'refresh_token'],
		code_challenge_methods_supported: ['S256'],
		token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
		revocation_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
	};
}
