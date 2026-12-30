import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import {
	createUser,
	getDb,
	getUserByLogin,
	listUsers,
	type UserRole,
} from '../../../lib/cms';

export const prerender = false;

/** lastLoginAt stays in the database; it is not surfaced in the UI or API. */
function publicUser<T extends { lastLoginAt: string | null }>(user: T) {
	const { lastLoginAt: _lastLoginAt, ...rest } = user;
	return rest;
}

const ROLES: UserRole[] = ['admin', 'editor', 'author'];

export const GET: APIRoute = async ({ request }) => {
	const auth = await requireUser(request, ['admin']);
	if (!auth.ok) return auth.error;
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);
	return jsonResponse({ users: (await listUsers()).map(publicUser) });
};

export const POST: APIRoute = async ({ request }) => {
	const auth = await requireUser(request, ['admin']);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Permintaan ditolak.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database belum terhubung.' }, 503);

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const rawLogin = typeof body?.login === 'string' ? body.login.trim().replace(/^@/, '') : '';
	const role = (typeof body?.role === 'string' ? body.role : 'author') as UserRole;
	if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(rawLogin)) {
		return jsonResponse({ error: 'Username GitHub tidak valid.' }, 400);
	}
	if (!ROLES.includes(role)) return jsonResponse({ error: 'Peran tidak valid.' }, 400);
	if (await getUserByLogin(rawLogin)) {
		return jsonResponse({ error: `@${rawLogin} sudah ada di daftar pengguna.` }, 409);
	}

	// Validate against the public GitHub API and pull name/avatar/id.
	const ghResponse = await fetch(`https://api.github.com/users/${encodeURIComponent(rawLogin)}`, {
		headers: {
			accept: 'application/vnd.github+json',
			'user-agent': 'hengker-blog-cms',
		},
	}).catch(() => null);
	if (!ghResponse) {
		return jsonResponse({ error: 'GitHub tidak bisa dihubungi. Coba lagi sebentar lagi.' }, 502);
	}
	if (ghResponse.status === 404) {
		return jsonResponse({ error: `Akun GitHub @${rawLogin} tidak ditemukan.` }, 404);
	}
	if (!ghResponse.ok) {
		return jsonResponse({ error: `GitHub menolak permintaan (${ghResponse.status}). Coba lagi sebentar lagi.` }, 502);
	}
	const gh = (await ghResponse.json().catch(() => ({}))) as {
		id?: number;
		login?: string;
		name?: string;
		avatar_url?: string;
	};
	if (!gh.login) return jsonResponse({ error: 'Data GitHub tidak valid.' }, 502);
	if (await getUserByLogin(gh.login)) {
		return jsonResponse({ error: `@${gh.login} sudah ada di daftar pengguna.` }, 409);
	}

	try {
		const user = await createUser({
			login: gh.login,
			githubId: gh.id ?? null,
			name: gh.name ?? gh.login,
			avatarUrl: gh.avatar_url ?? `https://github.com/${gh.login}.png`,
			role,
			createdBy: auth.user.login,
		});
		return jsonResponse({ user: publicUser(user) }, 201);
	} catch (error) {
		if (error instanceof Error && /unique/i.test(error.message)) {
			return jsonResponse({ error: `@${gh.login} sudah ada di daftar pengguna.` }, 409);
		}
		return jsonResponse({ error: 'Pengguna gagal ditambahkan. Coba lagi.' }, 500);
	}
};
