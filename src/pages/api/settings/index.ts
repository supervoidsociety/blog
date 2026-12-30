import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import { getDb, getUserByLogin, listSessionsForUser, updateUser } from '../../../lib/cms';

export const prerender = false;

/** Own account + own sessions, for /admin/settings. */
export const GET: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);
	const user = await getUserByLogin(auth.user.login);
	if (!user) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
	const sessions = await listSessionsForUser(auth.user.login);
	return jsonResponse({
		profile: {
			login: user.login,
			name: user.name,
			avatarUrl: user.avatarUrl,
			bio: user.bio,
			role: user.role,
			status: user.status,
		},
		sessions: sessions.map((session) => ({
			id: session.id,
			createdAt: session.createdAt,
			lastSeenAt: session.lastSeenAt,
			expiresAt: session.expiresAt,
			userAgent: session.userAgent,
			ip: session.ip,
			current: session.id === auth.user.sessionId,
		})),
	});
};

/** Update own display name + bio only. Role/login/status cannot change here. */
export const PUT: APIRoute = async ({ request }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return jsonResponse({ error: 'Data tidak valid.' }, 400);

	const name = typeof body.name === 'string' ? body.name.trim() : '';
	if (!name) return jsonResponse({ error: 'Nama tampil wajib diisi.' }, 400);
	if (name.length > 80) return jsonResponse({ error: 'Nama tampil maksimal 80 karakter.' }, 400);
	const bio = typeof body.bio === 'string' ? body.bio.trim() : '';
	if (bio.length > 300) return jsonResponse({ error: 'Bio maksimal 300 karakter.' }, 400);

	const user = await updateUser(auth.user.login, { name, bio });
	if (!user) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
	return jsonResponse({
		profile: {
			login: user.login,
			name: user.name,
			avatarUrl: user.avatarUrl,
			bio: user.bio,
			role: user.role,
			status: user.status,
		},
	});
};
