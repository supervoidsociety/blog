import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import {
	deleteOtherSessions,
	getDb,
	getPasswordHash,
	getUserByLogin,
	selfProfile,
	updateUser,
} from '../../../lib/cms';
import { hashPassword, passwordError, verifyPassword } from '../../../lib/password';

export const prerender = false;

/**
 * Set or change the account password, on its own (the email lives in
 * /api/settings/email). Accounts that already have a password must
 * prove the current one; changing it ends every other session.
 */
export const POST: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return jsonResponse({ error: 'Invalid data.' }, 400);
	const currentPassword =
		typeof body.currentPassword === 'string' ? body.currentPassword : '';
	const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

	const weak = passwordError(newPassword);
	if (weak) return jsonResponse({ error: weak }, 400);

	const existingHash = await getPasswordHash(auth.user.login);
	if (existingHash) {
		if (!currentPassword || !(await verifyPassword(currentPassword, existingHash))) {
			return jsonResponse({ error: 'Current password is incorrect.' }, 401);
		}
	}
	const user = await updateUser(auth.user.login, {
		passwordHash: await hashPassword(newPassword),
	});
	if (!user) return jsonResponse({ error: 'User not found.' }, 404);

	// A new password should not leave old sessions signed in elsewhere.
	if (existingHash) {
		await deleteOtherSessions(auth.user.login, auth.user.sessionId).catch(() => 0);
	}
	const fresh = (await getUserByLogin(auth.user.login)) ?? user;
	return jsonResponse({ profile: selfProfile(fresh) });
};
