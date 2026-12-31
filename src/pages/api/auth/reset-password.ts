import type { APIRoute } from 'astro';
import { jsonResponse, sameOrigin } from '../../../lib/auth';
import {
	consumeEmailToken,
	deleteAllSessions,
	getDb,
	getUserByLogin,
	updateUser,
} from '../../../lib/cms';
import { hashPassword, passwordError } from '../../../lib/password';

export const prerender = false;

/**
 * Set a new password from an emailed reset link. The token is single
 * use, every existing session ends, and following the link also proves
 * the mailbox, so the email counts as verified.
 */
export const POST: APIRoute = async ({ request }) => {
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const token = typeof body?.token === 'string' ? body.token : '';
	const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
	const weak = passwordError(newPassword);
	if (weak) return jsonResponse({ error: weak }, 400);
	if (!token) return jsonResponse({ error: 'This reset link is not valid.' }, 400);

	const consumed = await consumeEmailToken(token, 'reset');
	if (!consumed) {
		return jsonResponse(
			{ error: 'This reset link has expired or was already used. Ask for a new one.' },
			400,
		);
	}

	const account = await getUserByLogin(consumed.login);
	const user = await updateUser(consumed.login, {
		passwordHash: await hashPassword(newPassword),
		...(account && account.email.toLowerCase() === consumed.email.toLowerCase()
			? { emailVerifiedAt: new Date().toISOString() }
			: {}),
	});
	if (!user) return jsonResponse({ error: 'User not found.' }, 404);
	await deleteAllSessions(consumed.login).catch(() => 0);
	return jsonResponse({ ok: true });
};
