import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import {
	countActiveAdmins,
	deleteUser,
	getDb,
	getUserByLogin,
	updateUser,
	type UserPatch,
	type UserRole,
	type UserStatus,
} from '../../../lib/cms';

export const prerender = false;

/** lastLoginAt stays in the database; it is not surfaced in the UI or API. */
function publicUser<T extends { lastLoginAt: string | null }>(user: T) {
	const { lastLoginAt: _lastLoginAt, ...rest } = user;
	return rest;
}

const ROLES: UserRole[] = ['admin', 'editor', 'author', 'reader'];
// Admins can only restrict or restore access; 'invited' is set at creation.
const STATUSES: UserStatus[] = ['active', 'disabled'];

async function guardLastAdmin(targetLogin: string): Promise<Response | null> {
	const target = await getUserByLogin(targetLogin);
	if (target?.role === 'admin' && target.status !== 'disabled') {
		if ((await countActiveAdmins()) <= 1) {
			return jsonResponse(
				{ error: 'The last admin cannot be deleted, disabled, or demoted.' },
				409,
			);
		}
	}
	return null;
}

export const PUT: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request, ['admin']);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	const login = params.login ?? '';
	const target = await getUserByLogin(login);
	if (!target) return jsonResponse({ error: 'User not found.' }, 404);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return jsonResponse({ error: 'Invalid data.' }, 400);
	// Admins manage role and access only. Display name and bio belong to
	// the account owner (their Settings), so they are never read here.
	const patch: UserPatch = {};
	if (typeof body.role === 'string') {
		if (!ROLES.includes(body.role as UserRole)) {
			return jsonResponse({ error: 'Invalid role.' }, 400);
		}
		patch.role = body.role as UserRole;
	}
	if (typeof body.status === 'string') {
		if (!STATUSES.includes(body.status as UserStatus)) {
			return jsonResponse({ error: 'Invalid status.' }, 400);
		}
		patch.status = body.status as UserStatus;
	}

	if (patch.role === undefined && patch.status === undefined) {
		return jsonResponse({ error: 'Nothing to update.' }, 400);
	}

	const isSelf = auth.user.login.toLowerCase() === target.login.toLowerCase();
	const demoting = patch.role !== undefined && patch.role !== 'admin' && target.role === 'admin';
	const disabling = patch.status === 'disabled' && target.status !== 'disabled';
	if (isSelf && (demoting || disabling)) {
		return jsonResponse(
			{ error: 'You cannot demote or disable your own account.' },
			409,
		);
	}
	if (demoting || disabling) {
		const guard = await guardLastAdmin(target.login);
		if (guard) return guard;
	}

	const user = await updateUser(target.login, patch);
	if (!user) return jsonResponse({ error: 'User not found.' }, 404);
	return jsonResponse({ user: publicUser(user) });
};

export const DELETE: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request, ['admin']);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	const login = params.login ?? '';
	const target = await getUserByLogin(login);
	if (!target) return jsonResponse({ error: 'User not found.' }, 404);
	if (auth.user.login.toLowerCase() === target.login.toLowerCase()) {
		return jsonResponse({ error: 'You cannot delete your own account.' }, 409);
	}
	const guard = await guardLastAdmin(target.login);
	if (guard) return guard;
	// The account is deleted; posts, comments, and bylines stay.
	const deleted = await deleteUser(target.login);
	if (!deleted) return jsonResponse({ error: 'User not found.' }, 404);
	return jsonResponse({ ok: true });
};
