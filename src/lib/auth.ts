// Sign-in (GitHub OAuth or username/email + password) with a signed
// session cookie. Who may use the CMS lives in the D1 `users` table
// (managed at /dashboard/users), never in env.
// The cookie carries the login plus a random session token whose hash is a
// row in the D1 `sessions` table (see /dashboard/settings). Role, status, and
// the session row are re-read from the database on every request so
// revoking access or a session takes effect immediately.

import {
	cmsEnv,
	createSessionRecord,
	deleteSessionByHash,
	getSessionByHash,
	getUserByLogin,
	isWriterRole,
	touchSession,
	type UserRole,
} from './cms';

export { isWriterRole };

export interface SessionUser {
	login: string;
	name: string;
	avatarUrl: string;
	bio: string;
	role: UserRole;
	email: string;
	emailVerified: boolean;
	/** Public id of the current session row. Never send this to clients. */
	sessionId: string;
}

const SESSION_COOKIE = 'hengker_session';
const STATE_COOKIE = 'hengker_oauth_state';
const RETURN_TO_COOKIE = 'hengker_return_to';
const SESSION_DAYS = 7;

export function authConfigured(): boolean {
	return Boolean(cmsEnv.GITHUB_CLIENT_ID && cmsEnv.GITHUB_CLIENT_SECRET && cmsEnv.SESSION_SECRET);
}

function base64UrlEncode(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(value: string): Uint8Array {
	const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
	const binary = atob(padded);
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmac(secret: string, data: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign'],
	);
	const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
	return base64UrlEncode(new Uint8Array(signature));
}

function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

/** SHA-256 hex of the session token; only this hash is stored in D1. */
export async function hashSessionToken(token: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Start a new session: create the D1 row (hashed token, UA, IP, expiry) and
 * return the signed cookie carrying the raw token.
 */
export async function createSessionCookie(login: string, request: Request): Promise<string> {
	const token = randomToken();
	const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
	await createSessionRecord({
		idHash: await hashSessionToken(token),
		userLogin: login,
		userAgent: (request.headers.get('user-agent') ?? '').slice(0, 300),
		ip: request.headers.get('cf-connecting-ip') ?? '',
		expiresAt: expiresAt.toISOString(),
	});
	const payload = {
		login,
		sid: token,
		exp: Math.floor(expiresAt.getTime() / 1000),
	};
	const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
	const signature = await hmac(cmsEnv.SESSION_SECRET!, encoded);
	const value = `${encoded}.${signature}`;
	return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 24 * 60 * 60}`;
}

export function clearSessionCookie(): string {
	return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function readCookie(request: Request, name: string): string | null {
	const header = request.headers.get('cookie');
	if (!header) return null;
	for (const part of header.split(';')) {
		const [key, ...rest] = part.trim().split('=');
		if (key === name) return rest.join('=');
	}
	return null;
}

interface SessionPayload {
	login: string;
	sid: string;
}

async function readSessionPayload(request: Request): Promise<SessionPayload | null> {
	if (!cmsEnv.SESSION_SECRET) return null;
	const value = readCookie(request, SESSION_COOKIE);
	if (!value) return null;
	const [encoded, signature] = value.split('.');
	if (!encoded || !signature) return null;
	const expected = await hmac(cmsEnv.SESSION_SECRET, encoded);
	if (!timingSafeEqual(signature, expected)) return null;
	try {
		const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded))) as {
			login?: string;
			sid?: string;
			exp: number;
		};
		// Cookies issued before server-side sessions have no sid and are
		// invalid; those users simply sign in once more.
		if (!payload.login || !payload.sid) return null;
		if (payload.exp < Math.floor(Date.now() / 1000)) return null;
		return { login: payload.login, sid: payload.sid };
	} catch {
		return null;
	}
}

export async function getSessionUser(request: Request): Promise<SessionUser | null> {
	const payload = await readSessionPayload(request);
	if (!payload) return null;
	const idHash = await hashSessionToken(payload.sid);
	const session = await getSessionByHash(idHash).catch((error) => {
		// A database failure here looks like a logout to the user; at
		// least leave evidence in the Worker logs (2026-12-31 cluster).
		console.error('session lookup failed', error);
		return null;
	});
	if (!session) return null;
	if (session.userLogin.toLowerCase() !== payload.login.toLowerCase()) return null;
	if (new Date(session.expiresAt).getTime() <= Date.now()) {
		await deleteSessionByHash(idHash).catch(() => false);
		return null;
	}
	const user = await getUserByLogin(payload.login).catch((error) => {
		console.error('session user lookup failed', error);
		return null;
	});
	if (!user || user.status === 'disabled') return null;
	// Throttled in SQL; most requests write nothing.
	await touchSession(idHash).catch(() => undefined);
	return {
		login: user.login,
		name: user.name,
		avatarUrl: user.avatarUrl,
		bio: user.bio,
		role: user.role,
		email: user.email,
		emailVerified: user.emailVerified,
		sessionId: session.id,
	};
}

/** Logout: delete the current session row so the cookie dies with it. */
export async function deleteCurrentSession(request: Request): Promise<void> {
	const payload = await readSessionPayload(request);
	if (!payload) return;
	await deleteSessionByHash(await hashSessionToken(payload.sid)).catch(() => false);
}

export function createStateCookie(state: string): string {
	return `${STATE_COOKIE}=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

export function readStateCookie(request: Request): string | null {
	return readCookie(request, STATE_COOKIE);
}

export function clearStateCookie(): string {
	return `${STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/**
 * Where to land after GitHub sign-in (e.g. back on an MCP consent page).
 * Only local paths are ever honoured, so this cannot become an open
 * redirect no matter who sets the cookie.
 */
export function safeReturnTo(value: string | null | undefined): string | null {
	if (!value || value.length > 2000) return null;
	if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null;
	if (/[\u0000-\u001f\u007f]/.test(value)) return null;
	return value;
}

export function createReturnToCookie(returnTo: string): string {
	return `${RETURN_TO_COOKIE}=${encodeURIComponent(returnTo)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

export function readReturnToCookie(request: Request): string | null {
	const value = readCookie(request, RETURN_TO_COOKIE);
	if (!value) return null;
	try {
		return safeReturnTo(decodeURIComponent(value));
	} catch {
		return null;
	}
}

export function clearReturnToCookie(): string {
	return `${RETURN_TO_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function randomToken(): string {
	return base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
}

/** Reject cross-site mutations even though the cookie is SameSite=Lax. */
export function sameOrigin(request: Request): boolean {
	const origin = request.headers.get('origin');
	if (!origin) return true;
	try {
		return new URL(origin).host === new URL(request.url).host;
	} catch {
		return false;
	}
}

export function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
	});
}

/** API guard: authenticated user, optionally restricted to roles. */
export async function requireUser(
	request: Request,
	roles?: UserRole[],
): Promise<{ ok: true; user: SessionUser } | { ok: false; error: Response }> {
	const user = await getSessionUser(request);
	if (!user) return { ok: false, error: jsonResponse({ error: 'Sign in first.' }, 401) };
	if (roles && !roles.includes(user.role)) {
		return {
			ok: false,
			error: jsonResponse({ error: 'Your role does not have access to this action.' }, 403),
		};
	}
	return { ok: true, user };
}

/** Editors and admins manage everything, authors only their own posts,
 *  readers nothing. */
export function canManagePost(user: SessionUser, authorLogin: string): boolean {
	if (user.role === 'admin' || user.role === 'editor') return true;
	if (user.role === 'author') {
		return user.login.toLowerCase() === authorLogin.toLowerCase();
	}
	return false;
}

/** Where an account lands after sign-in when no return_to was given. */
export function defaultLanding(role: UserRole): string {
	return isWriterRole(role) ? '/dashboard' : '/';
}
