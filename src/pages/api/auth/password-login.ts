import type { APIRoute } from 'astro';
import { createSessionCookie, jsonResponse, sameOrigin } from '../../../lib/auth';
import {
	clearRateLimit,
	cmsEnv,
	getCredentialsByIdentifier,
	getDb,
	rateLimitBlocked,
	recordPasswordLogin,
	recordRateLimitHit,
} from '../../../lib/cms';
import { verifyDummyPassword, verifyPassword } from '../../../lib/password';
import { verifyTurnstile } from '../../../lib/turnstile';

export const prerender = false;

const FAILURE_LIMIT = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const GENERIC_ERROR = 'Username, email, or password is incorrect.';

/** Sign in with username or email plus password. */
export const POST: APIRoute = async ({ request }) => {
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	if (!cmsEnv.SESSION_SECRET) {
		return jsonResponse({ error: 'Sign-in is not configured on the server.' }, 503);
	}

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!(await verifyTurnstile(body?.turnstileToken, request))) {
		return jsonResponse(
			{ error: 'Complete the verification challenge and try again.' },
			400,
		);
	}
	const identifier = typeof body?.identifier === 'string' ? body.identifier.trim() : '';
	const password = typeof body?.password === 'string' ? body.password : '';
	if (!identifier || !password) return jsonResponse({ error: GENERIC_ERROR }, 401);

	const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
	const rateKey = `password-login:${identifier.toLowerCase()}:${ip}`;
	if (await rateLimitBlocked(rateKey, FAILURE_LIMIT, FAILURE_WINDOW_MS)) {
		return jsonResponse(
			{ error: 'Too many failed sign-in attempts. Wait 15 minutes and try again.' },
			429,
		);
	}

	// A database failure throws (500) rather than posing as a wrong
	// password; only real credential failures get the generic answer.
	const credentials = await getCredentialsByIdentifier(identifier);
	// Unknown identifier, GitHub-only account, disabled account, and a
	// wrong password all answer the same way, in the same time.
	let ok = false;
	if (credentials?.passwordHash) {
		ok = await verifyPassword(password, credentials.passwordHash);
	} else {
		await verifyDummyPassword(password);
	}
	if (!credentials || !ok || credentials.user.status === 'disabled') {
		await recordRateLimitHit(rateKey, FAILURE_WINDOW_MS).catch(() => undefined);
		return jsonResponse({ error: GENERIC_ERROR }, 401);
	}

	await clearRateLimit(rateKey).catch(() => undefined);
	const user = (await recordPasswordLogin(credentials.user.login)) ?? credentials.user;
	const session = await createSessionCookie(user.login, request);
	return new Response(
		JSON.stringify({
			user: {
				login: user.login,
				name: user.name,
				avatarUrl: user.avatarUrl,
				bio: user.bio,
				role: user.role,
			},
		}),
		{
			headers: {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'set-cookie': session,
			},
		},
	);
};
