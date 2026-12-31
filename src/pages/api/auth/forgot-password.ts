import type { APIRoute } from 'astro';
import { jsonResponse, sameOrigin } from '../../../lib/auth';
import {
	getCredentialsByIdentifier,
	getDb,
	rateLimitBlocked,
	recordRateLimitHit,
} from '../../../lib/cms';
import { emailConfigured, sendPasswordResetEmail } from '../../../lib/email';

export const prerender = false;

const RESET_LIMIT = 5;
const RESET_WINDOW_MS = 60 * 60 * 1000;

/**
 * Ask for a password reset link. The answer is always the same whether
 * or not the email belongs to an account, so this cannot be used to
 * probe which addresses are registered.
 */
export const POST: APIRoute = async ({ request }) => {
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const email = typeof body?.email === 'string' ? body.email.trim() : '';
	if (!email) return jsonResponse({ error: 'Enter your email address.' }, 400);

	const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
	const rateKey = `forgot-password:${email.toLowerCase()}:${ip}`;
	const blocked = await rateLimitBlocked(rateKey, RESET_LIMIT, RESET_WINDOW_MS);
	if (!blocked) {
		await recordRateLimitHit(rateKey, RESET_WINDOW_MS).catch(() => undefined);
		if (emailConfigured() && email.includes('@')) {
			const credentials = await getCredentialsByIdentifier(email).catch(() => null);
			const user = credentials?.user;
			if (user && user.status !== 'disabled' && user.email.toLowerCase() === email.toLowerCase()) {
				await sendPasswordResetEmail(new URL(request.url).origin, user).catch((error) => {
					console.error('password reset email failed', error);
				});
			}
		}
	}
	return jsonResponse({ ok: true });
};
