// OAuth 2.1 authorization server for the MCP endpoint (/mcp).
//
// The blog is both the authorization server and the resource server:
// agents (Claude, ChatGPT, Cursor, ...) register dynamically (RFC 7591),
// send the user to /oauth/authorize to sign in with GitHub and approve
// scopes (PKCE S256 required), then call /mcp with a bearer token.
// Discovery lives in src/pages/.well-known/ (RFC 8414 + RFC 9728).
//
// Tokens are opaque and only their SHA-256 hashes are stored in D1, so
// revoking a connection in Settings takes effect on the next request and
// a database leak does not leak usable tokens. Each approval is a token
// "family": one access token (1h) plus a rotating refresh token (90d).

import { hashSessionToken, randomToken } from './auth';
import { ensureSchema, getDb, getUserByLogin, type BlogUser } from './cms';
import { isMcpScope, MCP_SCOPES, type McpScope } from './scopes';

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60;
const CODE_TTL_SECONDS = 10 * 60;

export function canonicalResource(origin: string): string {
	return `${origin}/mcp`;
}

/** Accept the canonical resource URI, with or without a trailing slash. */
function normalizeResource(value: string | null, origin: string): string | null {
	if (!value) return canonicalResource(origin);
	const trimmed = value.replace(/\/+$/, '');
	if (trimmed === canonicalResource(origin) || trimmed === origin) {
		return canonicalResource(origin);
	}
	return null;
}

export interface OAuthClient {
	clientId: string;
	clientName: string;
	clientUri: string;
	logoUri: string;
	redirectUris: string[];
	grantTypes: string[];
	responseTypes: string[];
	tokenEndpointAuthMethod: string;
	hasSecret: boolean;
	scope: string;
	createdAt: string;
}

interface ClientRow {
	client_id: string;
	client_name: string;
	client_uri: string;
	logo_uri: string;
	redirect_uris: string;
	grant_types: string;
	response_types: string;
	token_endpoint_auth_method: string;
	client_secret_hash: string | null;
	scope: string;
	created_at: string;
}

function parseJsonArray(value: string): string[] {
	try {
		const parsed = JSON.parse(value) as unknown;
		return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
	} catch {
		return [];
	}
}

const rowToClient = (row: ClientRow): OAuthClient => ({
	clientId: row.client_id,
	clientName: row.client_name || 'An agent',
	clientUri: row.client_uri ?? '',
	logoUri: row.logo_uri ?? '',
	redirectUris: parseJsonArray(row.redirect_uris),
	grantTypes: parseJsonArray(row.grant_types),
	responseTypes: parseJsonArray(row.response_types),
	tokenEndpointAuthMethod: row.token_endpoint_auth_method || 'none',
	hasSecret: Boolean(row.client_secret_hash),
	scope: row.scope ?? '',
	createdAt: row.created_at,
});

async function db(): Promise<D1Database> {
	const database = getDb();
	if (!database) throw new Error('Database is not connected.');
	await ensureSchema(database);
	return database;
}

export async function getClient(clientId: string): Promise<OAuthClient | null> {
	if (!clientId || clientId.length > 200) return null;
	const database = await db();
	const row = await database
		.prepare('SELECT * FROM oauth_clients WHERE client_id = ? LIMIT 1')
		.bind(clientId)
		.first<ClientRow>();
	return row ? rowToClient(row) : null;
}

// ------------------------------------------------------------ registration ---

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Redirect URIs an agent may register: https anywhere, http only on
 * loopback (native apps), or a private-use scheme (com.example.app:/...).
 * Fragments are never allowed (RFC 6749).
 */
export function isRegistrableRedirectUri(value: string): boolean {
	if (value.length > 2000) return false;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	if (url.hash) return false;
	if (url.protocol === 'https:') return true;
	if (url.protocol === 'http:') return LOOPBACK_HOSTS.has(url.hostname);
	if (['javascript:', 'data:', 'file:', 'vbscript:', 'blob:'].includes(url.protocol)) return false;
	return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol);
}

/**
 * Exact match against the registered URIs, except that loopback redirects
 * may use any port (RFC 8252) because native apps listen on a free port.
 */
export function redirectUriMatches(registered: string[], candidate: string): boolean {
	if (registered.includes(candidate)) return true;
	let url: URL;
	try {
		url = new URL(candidate);
	} catch {
		return false;
	}
	if (url.protocol !== 'http:' || !LOOPBACK_HOSTS.has(url.hostname)) return false;
	return registered.some((uri) => {
		try {
			const reg = new URL(uri);
			return (
				reg.protocol === 'http:' &&
				LOOPBACK_HOSTS.has(reg.hostname) &&
				reg.hostname === url.hostname &&
				reg.pathname === url.pathname &&
				reg.search === url.search
			);
		} catch {
			return false;
		}
	});
}

export interface RegistrationResult {
	client: OAuthClient;
	clientSecret?: string;
}

export async function registerClient(
	body: Record<string, unknown>,
): Promise<RegistrationResult | { error: string; errorDescription: string }> {
	const redirectUris = Array.isArray(body.redirect_uris)
		? body.redirect_uris.filter((v): v is string => typeof v === 'string')
		: [];
	if (redirectUris.length === 0 || redirectUris.length > 10) {
		return {
			error: 'invalid_redirect_uri',
			errorDescription: 'redirect_uris must contain between 1 and 10 URIs.',
		};
	}
	for (const uri of redirectUris) {
		if (!isRegistrableRedirectUri(uri)) {
			return { error: 'invalid_redirect_uri', errorDescription: `Redirect URI not allowed: ${uri}` };
		}
	}

	const grantTypes = Array.isArray(body.grant_types)
		? body.grant_types.filter((v): v is string => typeof v === 'string')
		: ['authorization_code', 'refresh_token'];
	if (!grantTypes.includes('authorization_code') || grantTypes.some((g) => !['authorization_code', 'refresh_token'].includes(g))) {
		return { error: 'invalid_client_metadata', errorDescription: 'Only authorization_code and refresh_token grants are supported.' };
	}
	const responseTypes = Array.isArray(body.response_types)
		? body.response_types.filter((v): v is string => typeof v === 'string')
		: ['code'];
	if (responseTypes.some((r) => r !== 'code')) {
		return { error: 'invalid_client_metadata', errorDescription: 'Only the code response type is supported.' };
	}

	const authMethod =
		typeof body.token_endpoint_auth_method === 'string' ? body.token_endpoint_auth_method : 'none';
	if (!['none', 'client_secret_post', 'client_secret_basic'].includes(authMethod)) {
		return { error: 'invalid_client_metadata', errorDescription: 'Unsupported token_endpoint_auth_method.' };
	}

	const requestedScope = typeof body.scope === 'string' ? body.scope : '';
	const scopes = requestedScope.split(/\s+/).filter(Boolean);
	if (scopes.some((scope) => !isMcpScope(scope))) {
		return { error: 'invalid_client_metadata', errorDescription: 'Unknown scope requested.' };
	}

	const cleanText = (value: unknown, max: number) =>
		typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';
	const cleanHttpsUri = (value: unknown) => {
		const text = cleanText(value, 2000);
		try {
			return new URL(text).protocol === 'https:' ? text : '';
		} catch {
			return '';
		}
	};

	const database = await db();
	// Opportunistic cleanup: registrations nobody ever used.
	await database
		.prepare(
			`DELETE FROM oauth_clients
			 WHERE created_at < ?
			 AND client_id NOT IN (SELECT client_id FROM oauth_tokens)
			 AND client_id NOT IN (SELECT client_id FROM oauth_authorization_codes)`,
		)
		.bind(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
		.run()
		.catch(() => undefined);

	const clientId = crypto.randomUUID();
	const clientSecret = authMethod === 'none' ? undefined : randomToken();
	const now = new Date().toISOString();
	await database
		.prepare(
			`INSERT INTO oauth_clients
			 (client_id, client_name, client_uri, logo_uri, redirect_uris, grant_types,
			  response_types, token_endpoint_auth_method, client_secret_hash, scope, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			clientId,
			cleanText(body.client_name, 120) || 'An agent',
			cleanHttpsUri(body.client_uri),
			cleanHttpsUri(body.logo_uri),
			JSON.stringify(redirectUris),
			JSON.stringify(grantTypes),
			JSON.stringify(responseTypes),
			authMethod,
			clientSecret ? await hashSessionToken(clientSecret) : null,
			scopes.join(' '),
			now,
		)
		.run();

	const client = await getClient(clientId);
	if (!client) throw new Error('Client could not be registered.');
	return { client, clientSecret };
}

// ------------------------------------------------------------- authorize ---

export interface AuthorizeRequest {
	client: OAuthClient;
	redirectUri: string;
	scopes: McpScope[];
	state: string | null;
	codeChallenge: string;
	resource: string;
}

export type AuthorizeValidation =
	| { ok: true; request: AuthorizeRequest }
	| {
			ok: false;
			error: string;
			errorDescription: string;
			/** Set only when it is safe to redirect the error back to the agent. */
			redirectUri?: string;
			state?: string | null;
	  };

export async function validateAuthorizeRequest(
	params: URLSearchParams,
	origin: string,
): Promise<AuthorizeValidation> {
	const state = params.get('state');
	const clientId = params.get('client_id') ?? '';
	const client = await getClient(clientId).catch(() => null);
	if (!client) {
		return { ok: false, error: 'invalid_client', errorDescription: 'Unknown client_id.' };
	}

	const requestedRedirect = params.get('redirect_uri');
	const redirectUri =
		requestedRedirect ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : null);
	if (!redirectUri || !redirectUriMatches(client.redirectUris, redirectUri)) {
		return {
			ok: false,
			error: 'invalid_request',
			errorDescription: 'redirect_uri does not match the registered URIs.',
		};
	}
	const fail = (error: string, errorDescription: string): AuthorizeValidation => ({
		ok: false,
		error,
		errorDescription,
		redirectUri,
		state,
	});

	if (params.get('response_type') !== 'code') {
		return fail('unsupported_response_type', 'Only response_type=code is supported.');
	}
	const codeChallenge = params.get('code_challenge') ?? '';
	if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
		return fail('invalid_request', 'A PKCE code_challenge is required.');
	}
	if ((params.get('code_challenge_method') ?? 'plain') !== 'S256') {
		return fail('invalid_request', 'Only the S256 code_challenge_method is supported.');
	}

	const scopeParam = params.get('scope');
	const requested = scopeParam ? scopeParam.split(/\s+/).filter(Boolean) : [...MCP_SCOPES];
	if (requested.length === 0 || requested.some((scope) => !isMcpScope(scope))) {
		return fail('invalid_scope', 'Unknown scope requested.');
	}
	const scopes = [...new Set(requested)] as McpScope[];

	const resource = normalizeResource(params.get('resource'), origin);
	if (!resource) {
		return fail('invalid_target', 'The resource parameter does not identify this MCP server.');
	}

	return { ok: true, request: { client, redirectUri, scopes, state, codeChallenge, resource } };
}

export function authorizeRedirect(
	redirectUri: string,
	params: Record<string, string | null | undefined>,
): string {
	const url = new URL(redirectUri);
	for (const [key, value] of Object.entries(params)) {
		if (value) url.searchParams.set(key, value);
	}
	return url.toString();
}

export async function createAuthorizationCode(
	request: AuthorizeRequest,
	grantedScopes: McpScope[],
	userLogin: string,
): Promise<string> {
	const database = await db();
	const code = randomToken();
	const now = new Date();
	await database
		.prepare('DELETE FROM oauth_authorization_codes WHERE expires_at <= ?')
		.bind(now.toISOString())
		.run()
		.catch(() => undefined);
	await database
		.prepare(
			`INSERT INTO oauth_authorization_codes
			 (code_hash, client_id, user_login, redirect_uri, scope, resource,
			  code_challenge, created_at, expires_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			await hashSessionToken(code),
			request.client.clientId,
			userLogin,
			request.redirectUri,
			grantedScopes.join(' '),
			request.resource,
			request.codeChallenge,
			now.toISOString(),
			new Date(now.getTime() + CODE_TTL_SECONDS * 1000).toISOString(),
		)
		.run();
	return code;
}

// ----------------------------------------------------------------- tokens ---

interface TokenPair {
	accessToken: string;
	refreshToken: string;
	scope: string;
}

async function issueTokenPair(input: {
	familyId: string;
	clientId: string;
	userLogin: string;
	scopes: McpScope[];
	resource: string;
}): Promise<TokenPair> {
	const database = await db();
	const now = new Date();
	const accessToken = `hbk_${randomToken()}`;
	const refreshToken = `hbr_${randomToken()}`;
	const insert = database.prepare(
		`INSERT INTO oauth_tokens
		 (id, token_hash, kind, family_id, client_id, user_login, scope, resource,
		  created_at, expires_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	);
	await database.batch([
		insert.bind(
			crypto.randomUUID(),
			await hashSessionToken(accessToken),
			'access',
			input.familyId,
			input.clientId,
			input.userLogin,
			input.scopes.join(' '),
			input.resource,
			now.toISOString(),
			new Date(now.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000).toISOString(),
		),
		insert.bind(
			crypto.randomUUID(),
			await hashSessionToken(refreshToken),
			'refresh',
			input.familyId,
			input.clientId,
			input.userLogin,
			input.scopes.join(' '),
			input.resource,
			now.toISOString(),
			new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString(),
		),
	]);
	return { accessToken, refreshToken, scope: input.scopes.join(' ') };
}

interface CodeRow {
	client_id: string;
	user_login: string;
	redirect_uri: string;
	scope: string;
	resource: string;
	code_challenge: string;
	expires_at: string;
	used_at: string | null;
}

interface TokenRow {
	id: string;
	kind: 'access' | 'refresh';
	family_id: string;
	client_id: string;
	user_login: string;
	scope: string;
	resource: string;
	created_at: string;
	expires_at: string;
	revoked_at: string | null;
}

function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

async function pkceMatches(verifier: string, challenge: string): Promise<boolean> {
	if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
	const encoded = btoa(String.fromCharCode(...new Uint8Array(digest)))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/g, '');
	return timingSafeEqual(encoded, challenge);
}

/**
 * Authenticate the client on token/revoke requests. Public clients
 * (auth method "none", the MCP norm) identify with client_id only and
 * rely on PKCE; confidential clients must present their secret.
 */
async function authenticateClient(
	request: Request,
	params: URLSearchParams,
): Promise<{ client: OAuthClient } | { error: string; errorDescription: string; status: number }> {
	let clientId = params.get('client_id') ?? '';
	let clientSecret = params.get('client_secret') ?? '';
	const basic = request.headers.get('authorization')?.match(/^Basic\s+(.+)$/i);
	if (basic) {
		try {
			const decoded = atob(basic[1]);
			const separator = decoded.indexOf(':');
			if (separator > 0) {
				clientId = decodeURIComponent(decoded.slice(0, separator));
				clientSecret = decodeURIComponent(decoded.slice(separator + 1));
			}
		} catch {
			// Fall through to the invalid_client error below.
		}
	}
	const client = await getClient(clientId).catch(() => null);
	if (!client) {
		return { error: 'invalid_client', errorDescription: 'Unknown client_id.', status: 401 };
	}
	if (client.hasSecret) {
		const database = await db();
		const row = await database
			.prepare('SELECT client_secret_hash FROM oauth_clients WHERE client_id = ? LIMIT 1')
			.bind(client.clientId)
			.first<{ client_secret_hash: string | null }>();
		const presented = clientSecret ? await hashSessionToken(clientSecret) : '';
		if (!row?.client_secret_hash || !timingSafeEqual(presented, row.client_secret_hash)) {
			return { error: 'invalid_client', errorDescription: 'Client authentication failed.', status: 401 };
		}
	}
	return { client };
}

export function oauthError(error: string, errorDescription: string, status = 400): Response {
	return new Response(JSON.stringify({ error, error_description: errorDescription }), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
	});
}

function tokenResponse(pair: TokenPair): Response {
	return new Response(
		JSON.stringify({
			access_token: pair.accessToken,
			token_type: 'Bearer',
			expires_in: ACCESS_TOKEN_TTL_SECONDS,
			refresh_token: pair.refreshToken,
			scope: pair.scope,
		}),
		{ headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } },
	);
}

async function readParams(request: Request): Promise<URLSearchParams> {
	const contentType = request.headers.get('content-type') ?? '';
	if (contentType.includes('application/json')) {
		const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
		const params = new URLSearchParams();
		for (const [key, value] of Object.entries(body)) {
			if (typeof value === 'string') params.set(key, value);
		}
		return params;
	}
	return new URLSearchParams(await request.text().catch(() => ''));
}

export async function handleTokenRequest(request: Request): Promise<Response> {
	const origin = new URL(request.url).origin;
	const params = await readParams(request);
	const auth = await authenticateClient(request, params);
	if ('error' in auth) return oauthError(auth.error, auth.errorDescription, auth.status);
	const { client } = auth;
	const database = await db();
	const grantType = params.get('grant_type');

	if (grantType === 'authorization_code') {
		const code = params.get('code') ?? '';
		const codeHash = await hashSessionToken(code);
		const row = await database
			.prepare('SELECT * FROM oauth_authorization_codes WHERE code_hash = ? LIMIT 1')
			.bind(codeHash)
			.first<CodeRow>();
		if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
			return oauthError('invalid_grant', 'The authorization code is invalid or expired.');
		}
		if (row.client_id !== client.clientId) {
			return oauthError('invalid_grant', 'The authorization code was issued to another client.');
		}
		const redirectUri = params.get('redirect_uri');
		if (!redirectUri || redirectUri !== row.redirect_uri) {
			// Loopback ports may differ between authorize and token calls in
			// some native clients; the registered-URI check already ran.
			if (!redirectUri || !redirectUriMatches(client.redirectUris, redirectUri)) {
				return oauthError('invalid_grant', 'redirect_uri does not match the authorization request.');
			}
		}
		const resource = normalizeResource(params.get('resource'), origin);
		if (!resource || resource !== row.resource) {
			return oauthError('invalid_target', 'The resource parameter does not match the authorization request.');
		}
		if (!(await pkceMatches(params.get('code_verifier') ?? '', row.code_challenge))) {
			return oauthError('invalid_grant', 'PKCE verification failed.');
		}
		// Single use, claimed atomically so a replayed code loses the race.
		const claimed = await database
			.prepare(
				'UPDATE oauth_authorization_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL',
			)
			.bind(new Date().toISOString(), codeHash)
			.run();
		if (!claimed.meta.changes) {
			return oauthError('invalid_grant', 'The authorization code has already been used.');
		}
		const user = await getUserByLogin(row.user_login).catch(() => null);
		if (!user || user.status === 'disabled') {
			return oauthError('invalid_grant', 'The account is no longer active.');
		}
		const pair = await issueTokenPair({
			familyId: crypto.randomUUID(),
			clientId: client.clientId,
			userLogin: row.user_login,
			scopes: row.scope.split(/\s+/).filter(isMcpScope),
			resource: row.resource,
		});
		return tokenResponse(pair);
	}

	if (grantType === 'refresh_token') {
		const presented = params.get('refresh_token') ?? '';
		const tokenHash = await hashSessionToken(presented);
		const row = await database
			.prepare("SELECT * FROM oauth_tokens WHERE token_hash = ? AND kind = 'refresh' LIMIT 1")
			.bind(tokenHash)
			.first<TokenRow>();
		if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
			return oauthError('invalid_grant', 'The refresh token is invalid or expired.');
		}
		if (row.client_id !== client.clientId) {
			return oauthError('invalid_grant', 'The refresh token was issued to another client.');
		}
		const resource = normalizeResource(params.get('resource'), origin);
		if (!resource || resource !== row.resource) {
			return oauthError('invalid_target', 'The resource parameter does not match the original grant.');
		}
		let scopes = row.scope.split(/\s+/).filter(isMcpScope);
		const scopeParam = params.get('scope');
		if (scopeParam) {
			const requested = scopeParam.split(/\s+/).filter(Boolean);
			if (requested.some((scope) => !isMcpScope(scope) || !scopes.includes(scope as McpScope))) {
				return oauthError('invalid_scope', 'Requested scope exceeds the original grant.');
			}
			scopes = [...new Set(requested)] as McpScope[];
		}
		const user = await getUserByLogin(row.user_login).catch(() => null);
		if (!user || user.status === 'disabled') {
			return oauthError('invalid_grant', 'The account is no longer active.');
		}
		// Rotate: the presented refresh token dies with this exchange.
		const rotated = await database
			.prepare(
				'UPDATE oauth_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL',
			)
			.bind(new Date().toISOString(), tokenHash)
			.run();
		if (!rotated.meta.changes) {
			return oauthError('invalid_grant', 'The refresh token has already been used.');
		}
		const pair = await issueTokenPair({
			familyId: row.family_id,
			clientId: client.clientId,
			userLogin: row.user_login,
			scopes,
			resource: row.resource,
		});
		return tokenResponse(pair);
	}

	return oauthError('unsupported_grant_type', 'Only authorization_code and refresh_token grants are supported.');
}

export async function handleRevokeRequest(request: Request): Promise<Response> {
	const params = await readParams(request);
	const auth = await authenticateClient(request, params);
	if ('error' in auth) return oauthError(auth.error, auth.errorDescription, auth.status);
	const presented = params.get('token') ?? '';
	if (presented) {
		const database = await db();
		const row = await database
			.prepare('SELECT family_id, client_id FROM oauth_tokens WHERE token_hash = ? LIMIT 1')
			.bind(await hashSessionToken(presented))
			.first<{ family_id: string; client_id: string }>();
		if (row && row.client_id === auth.client.clientId) {
			await database
				.prepare('UPDATE oauth_tokens SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL')
				.bind(new Date().toISOString(), row.family_id)
				.run();
		}
	}
	// RFC 7009: success even when the token was unknown.
	return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } });
}

// ------------------------------------------------------------- bearer auth ---

export interface AgentAuth {
	user: BlogUser;
	scopes: McpScope[];
	clientId: string;
	clientName: string;
	familyId: string;
}

/** Resolve an MCP bearer token to the blog user it acts for. */
export async function authenticateBearer(request: Request): Promise<AgentAuth | null> {
	const header = request.headers.get('authorization') ?? '';
	const match = header.match(/^Bearer\s+(.+)$/i);
	if (!match) return null;
	let database: D1Database;
	try {
		database = await db();
	} catch {
		return null;
	}
	const tokenHash = await hashSessionToken(match[1].trim());
	const row = await database
		.prepare(
			`SELECT t.*, c.client_name FROM oauth_tokens t
			 JOIN oauth_clients c ON c.client_id = t.client_id
			 WHERE t.token_hash = ? AND t.kind = 'access' LIMIT 1`,
		)
		.bind(tokenHash)
		.first<TokenRow & { client_name: string }>()
		.catch(() => null);
	if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) return null;
	const user = await getUserByLogin(row.user_login).catch(() => null);
	if (!user || user.status === 'disabled') return null;
	// Throttled last-used stamp for the Settings list.
	const now = new Date();
	await database
		.prepare(
			'UPDATE oauth_tokens SET last_used_at = ? WHERE token_hash = ? AND (last_used_at IS NULL OR last_used_at < ?)',
		)
		.bind(now.toISOString(), tokenHash, new Date(now.getTime() - 5 * 60 * 1000).toISOString())
		.run()
		.catch(() => undefined);
	return {
		user,
		scopes: row.scope.split(/\s+/).filter(isMcpScope),
		clientId: row.client_id,
		clientName: row.client_name || 'An agent',
		familyId: row.family_id,
	};
}

// ------------------------------------------------------ settings: agents ---

export interface AgentConnection {
	id: string;
	clientName: string;
	clientUri: string;
	scopes: McpScope[];
	createdAt: string;
	lastUsedAt: string | null;
	expiresAt: string;
}

/** One row per approved agent (token family) for /dashboard/settings. */
export async function listAgentConnections(userLogin: string): Promise<AgentConnection[]> {
	const database = await db();
	const rows = await database
		.prepare(
			`SELECT t.family_id AS id, c.client_name, c.client_uri,
			 (SELECT scope FROM oauth_tokens
			  WHERE family_id = t.family_id AND revoked_at IS NULL
			  ORDER BY rowid DESC LIMIT 1) AS scope,
			 MIN(t.created_at) AS created_at,
			 MAX(t.last_used_at) AS last_used_at,
			 MAX(CASE WHEN t.kind = 'refresh' THEN t.expires_at END) AS expires_at
			 FROM oauth_tokens t
			 JOIN oauth_clients c ON c.client_id = t.client_id
			 WHERE lower(t.user_login) = lower(?) AND t.revoked_at IS NULL
			 GROUP BY t.family_id
			 HAVING expires_at > ?
			 ORDER BY created_at DESC`,
		)
		.bind(userLogin, new Date().toISOString())
		.all<{
			id: string;
			client_name: string;
			client_uri: string;
			scope: string;
			created_at: string;
			last_used_at: string | null;
			expires_at: string;
		}>();
	return (rows.results ?? []).map((row) => ({
		id: row.id,
		clientName: row.client_name || 'An agent',
		clientUri: row.client_uri ?? '',
		scopes: (row.scope ?? '').split(/\s+/).filter(isMcpScope),
		createdAt: row.created_at,
		lastUsedAt: row.last_used_at,
		expiresAt: row.expires_at,
	}));
}

/** Disconnect one of the user's own agents; its tokens die immediately. */
export async function revokeAgentConnection(familyId: string, userLogin: string): Promise<boolean> {
	const database = await db();
	const result = await database
		.prepare(
			`UPDATE oauth_tokens SET revoked_at = ?
			 WHERE family_id = ? AND lower(user_login) = lower(?) AND revoked_at IS NULL`,
		)
		.bind(new Date().toISOString(), familyId, userLogin)
		.run();
	return Boolean(result.meta.changes);
}
