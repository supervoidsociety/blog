// GitHub OAuth sign-in with a signed, stateless session cookie.
// Only GitHub logins in ALLOWED_GITHUB_LOGINS may use the CMS.

import { cmsEnv } from './cms';

export interface SessionUser {
	login: string;
	name: string;
	avatarUrl: string;
}

const SESSION_COOKIE = 'hengker_session';
const STATE_COOKIE = 'hengker_oauth_state';
const SESSION_DAYS = 7;

export function allowedLogins(): string[] {
	return (cmsEnv.ALLOWED_GITHUB_LOGINS ?? 'supervoidsociety')
		.split(',')
		.map((login) => login.trim().toLowerCase())
		.filter(Boolean);
}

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

export async function createSessionCookie(user: SessionUser): Promise<string> {
	const payload = {
		...user,
		exp: Math.floor(Date.now() / 1000) + SESSION_DAYS * 24 * 60 * 60,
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

export async function getSessionUser(request: Request): Promise<SessionUser | null> {
	if (!cmsEnv.SESSION_SECRET) return null;
	const value = readCookie(request, SESSION_COOKIE);
	if (!value) return null;
	const [encoded, signature] = value.split('.');
	if (!encoded || !signature) return null;
	const expected = await hmac(cmsEnv.SESSION_SECRET, encoded);
	if (!timingSafeEqual(signature, expected)) return null;
	try {
		const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded))) as SessionUser & {
			exp: number;
		};
		if (!payload.login || payload.exp < Math.floor(Date.now() / 1000)) return null;
		if (!allowedLogins().includes(payload.login.toLowerCase())) return null;
		return { login: payload.login, name: payload.name ?? payload.login, avatarUrl: payload.avatarUrl ?? '' };
	} catch {
		return null;
	}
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
