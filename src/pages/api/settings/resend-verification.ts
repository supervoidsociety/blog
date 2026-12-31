import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import {
	getDb,
	getUserByLogin,
	rateLimitBlocked,
	recordRateLimitHit,
} from '../../../lib/cms';
import { emailConfigured, sendVerificationEmail } from '../../../lib/email';

export const prerender = false;

const RESEND_LIMIT = 3;
const RESEND_WINDOW_MS = 60 * 60 * 1000;

/** Send a fresh verification link to the account's email. */
export const POST: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	if (!emailConfigured()) {
		return jsonResponse({ error: 'Email sending is not set up on the server yet.' }, 503);
	}

	const me = await getUserByLogin(auth.user.login);
	if (!me) return jsonResponse({ error: 'User not found.' }, 404);
	if (!me.email) return jsonResponse({ error: 'Add an email address first.' }, 400);
	if (me.emailVerified) return jsonResponse({ error: 'Your email is already verified.' }, 400);

	const rateKey = `resend-verification:${me.login.toLowerCase()}`;
	if (await rateLimitBlocked(rateKey, RESEND_LIMIT, RESEND_WINDOW_MS)) {
		return jsonResponse(
			{ error: 'Too many verification emails. Wait an hour and try again.' },
			429,
		);
	}
	await recordRateLimitHit(rateKey, RESEND_WINDOW_MS).catch(() => undefined);

	try {
		await sendVerificationEmail(new URL(request.url).origin, me);
	} catch (error) {
		console.error('verification email failed', error);
		return jsonResponse({ error: 'The verification email could not be sent. Try again.' }, 502);
	}
	return jsonResponse({ ok: true });
};
