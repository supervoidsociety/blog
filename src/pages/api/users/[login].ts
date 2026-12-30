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

const ROLES: UserRole[] = ['admin', 'editor', 'author'];
const STATUSES: UserStatus[] = ['invited', 'active', 'disabled'];

async function guardLastAdmin(targetLogin: string): Promise<Response | null> {
	const target = await getUserByLogin(targetLogin);
	if (target?.role === 'admin' && target.status !== 'disabled') {
		if ((await countActiveAdmins()) <= 1) {
			return jsonResponse(
				{ error: 'Admin terakhir tidak bisa dihapus, dinonaktifkan, atau diturunkan perannya.' },
				409,
			);
		}
	}
	return null;
}

export const PUT: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request, ['admin']);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);
	const login = params.login ?? '';
	const target = await getUserByLogin(login);
	if (!target) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return jsonResponse({ error: 'Data tidak valid.' }, 400);
	const patch: UserPatch = {};
	if (typeof body.name === 'string') {
		patch.name = body.name.trim().slice(0, 80);
		if (!patch.name) return jsonResponse({ error: 'Nama tampil wajib diisi.' }, 400);
	}
	if (typeof body.bio === 'string') patch.bio = body.bio.trim().slice(0, 300);
	if (typeof body.role === 'string') {
		if (!ROLES.includes(body.role as UserRole)) {
			return jsonResponse({ error: 'Peran tidak valid.' }, 400);
		}
		patch.role = body.role as UserRole;
	}
	if (typeof body.status === 'string') {
		if (!STATUSES.includes(body.status as UserStatus)) {
			return jsonResponse({ error: 'Status tidak valid.' }, 400);
		}
		patch.status = body.status as UserStatus;
	}

	const isSelf = auth.user.login.toLowerCase() === target.login.toLowerCase();
	const demoting = patch.role !== undefined && patch.role !== 'admin' && target.role === 'admin';
	const disabling = patch.status === 'disabled' && target.status !== 'disabled';
	if (isSelf && (demoting || disabling)) {
		return jsonResponse(
			{ error: 'Kamu tidak bisa menurunkan peran atau menonaktifkan akunmu sendiri.' },
			409,
		);
	}
	if (demoting || disabling) {
		const guard = await guardLastAdmin(target.login);
		if (guard) return guard;
	}

	const user = await updateUser(target.login, patch);
	if (!user) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
	return jsonResponse({ user: publicUser(user) });
};

export const DELETE: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request, ['admin']);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);
	const login = params.login ?? '';
	const target = await getUserByLogin(login);
	if (!target) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
	if (auth.user.login.toLowerCase() === target.login.toLowerCase()) {
		return jsonResponse({ error: 'Kamu tidak bisa menghapus akunmu sendiri.' }, 409);
	}
	const guard = await guardLastAdmin(target.login);
	if (guard) return guard;
	// Posts and bylines stay; only CMS access is removed.
	const deleted = await deleteUser(target.login);
	if (!deleted) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
	return jsonResponse({ ok: true });
};
