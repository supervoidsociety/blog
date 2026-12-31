import type { APIRoute } from 'astro';
import { createSessionCookie, jsonResponse, sameOrigin } from '../../../lib/auth';
import {
	cmsEnv,
	createUser,
	emailTaken,
	getDb,
	getUserByLogin,
	rateLimitBlocked,
	recordRateLimitHit,
} from '../../../lib/cms';
import { emailConfigured, sendVerificationEmail } from '../../../lib/email';
import { verifyTurnstile } from '../../../lib/turnstile';
import {
	hashPassword,
	isValidEmail,
	passwordError,
	RESERVED_USERNAMES,
	USERNAME_PATTERN,
} from '../../../lib/password';

export const prerender = false;

const REGISTER_LIMIT = 10;
const REGISTER_WINDOW_MS = 60 * 60 * 1000;

/** Create a reader account with username + email + password, signed in. */
export const POST: APIRoute = async ({ request }) => {
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	if (!cmsEnv.SESSION_SECRET) {
		return jsonResponse({ error: 'Sign-in is not configured on the server.' }, 503);
	}

	const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
	const rateKey = `register:${ip}`;
	if (await rateLimitBlocked(rateKey, REGISTER_LIMIT, REGISTER_WINDOW_MS)) {
		return jsonResponse(
			{ error: 'Too many accounts created from this connection. Try again later.' },
			429,
		);
	}
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return jsonResponse({ error: 'Invalid data.' }, 400);
	if (!(await verifyTurnstile(body.turnstileToken, request))) {
		return jsonResponse(
			{ error: 'Complete the verification challenge and try again.' },
			400,
		);
	}
	const name = typeof body.name === 'string' ? body.name.trim() : '';
	const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
	const email = typeof body.email === 'string' ? body.email.trim() : '';
	const password = typeof body.password === 'string' ? body.password : '';

	if (!name) return jsonResponse({ error: 'Name is required.' }, 400);
	if (name.length > 80) return jsonResponse({ error: 'Name must be at most 80 characters.' }, 400);
	if (!USERNAME_PATTERN.test(username)) {
		return jsonResponse(
			{
				error:
					'Username must be 3 to 30 characters: lowercase letters, numbers, hyphens, or underscores, starting with a letter or number.',
			},
			400,
		);
	}
	if (RESERVED_USERNAMES.has(username)) {
		return jsonResponse({ error: 'That username is not available.' }, 409);
	}
	if (!isValidEmail(email)) return jsonResponse({ error: 'Enter a valid email address.' }, 400);
	const weak = passwordError(password);
	if (weak) return jsonResponse({ error: weak }, 400);

	if (await getUserByLogin(username)) {
		return jsonResponse({ error: 'That username is already taken.' }, 409);
	}
	if (await emailTaken(email)) {
		return jsonResponse({ error: 'That email is already registered. Sign in instead.' }, 409);
	}

	let user;
	try {
		user = await createUser({
			login: username,
			githubId: null,
			name,
			avatarUrl: '',
			role: 'reader',
			status: 'active',
			createdBy: 'self',
			email,
			passwordHash: await hashPassword(password),
			// Without a mail sender there is nothing to verify against.
			emailVerifiedAt: emailConfigured() ? null : new Date().toISOString(),
		});
	} catch (error) {
		// Lost a race against the unique username/email indexes.
		if (error instanceof Error && /unique/i.test(error.message)) {
			return jsonResponse({ error: 'That username or email is already taken.' }, 409);
		}
		console.error('register failed', error);
		return jsonResponse({ error: 'Account could not be created. Try again.' }, 500);
	}

	await recordRateLimitHit(rateKey, REGISTER_WINDOW_MS).catch(() => undefined);
	let verificationSent = false;
	if (emailConfigured()) {
		try {
			await sendVerificationEmail(new URL(request.url).origin, user);
			verificationSent = true;
		} catch (error) {
			console.error('verification email failed', error);
		}
	}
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
			emailVerified: user.emailVerified,
			verificationSent,
		}),
		{
			status: 201,
			headers: {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'set-cookie': session,
			},
		},
	);
};
