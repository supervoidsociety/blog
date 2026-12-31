import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import {
	emailTaken,
	getDb,
	getPasswordHash,
	getUserByLogin,
	selfProfile,
	updateUser,
} from '../../../lib/cms';
import { emailConfigured, sendVerificationEmail } from '../../../lib/email';
import { isValidEmail, verifyPassword } from '../../../lib/password';

export const prerender = false;

/**
 * Set or change the account email, on its own (separate from the
 * password form). Changing it needs the current password when the
 * account has one, and the new address starts unverified with a
 * verification email on its way.
 */
export const POST: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return jsonResponse({ error: 'Invalid data.' }, 400);
	const email = typeof body.email === 'string' ? body.email.trim() : '';
	const currentPassword =
		typeof body.currentPassword === 'string' ? body.currentPassword : '';
	if (!isValidEmail(email)) return jsonResponse({ error: 'Enter a valid email address.' }, 400);

	const me = await getUserByLogin(auth.user.login);
	if (!me) return jsonResponse({ error: 'User not found.' }, 404);
	const unchanged = me.email.toLowerCase() === email.toLowerCase();
	if (unchanged && me.emailVerified) {
		return jsonResponse({ profile: selfProfile(me), verificationSent: false });
	}

	if (me.hasPassword) {
		const hash = await getPasswordHash(me.login);
		if (!currentPassword || !(await verifyPassword(currentPassword, hash))) {
			return jsonResponse({ error: 'Current password is incorrect.' }, 401);
		}
	}
	if (await emailTaken(email, me.login)) {
		return jsonResponse({ error: 'That email is already used by another account.' }, 409);
	}

	const configured = emailConfigured();
	let user;
	try {
		user = await updateUser(me.login, {
			email,
			// Without a mail sender there is nothing to verify against;
			// the address counts as verified until Resend is set up.
			emailVerifiedAt: configured ? null : new Date().toISOString(),
		});
	} catch (error) {
		if (error instanceof Error && /unique/i.test(error.message)) {
			return jsonResponse({ error: 'That email is already used by another account.' }, 409);
		}
		throw error;
	}
	if (!user) return jsonResponse({ error: 'User not found.' }, 404);

	let verificationSent = false;
	if (configured) {
		try {
			await sendVerificationEmail(new URL(request.url).origin, user);
			verificationSent = true;
		} catch (error) {
			console.error('verification email failed', error);
		}
	}
	const fresh = (await getUserByLogin(me.login)) ?? user;
	return jsonResponse({ profile: selfProfile(fresh), verificationSent });
};
