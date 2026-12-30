import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../lib/auth';
import {
	cmsEnv,
	createUser,
	getDb,
	getUserByLogin,
	listUsers,
	type UserRole,
} from '../../../lib/cms';
import { lookupGitHubUser } from '../../../lib/githubUser';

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

	// Look the account up on GitHub (authenticated with the OAuth app
	// credentials). A rate limit or network failure never blocks the
	// invite: lookupGitHubUser falls back to the username alone and the
	// profile is backfilled on first login. Only a definitive 404 fails.
	const lookup = await lookupGitHubUser(rawLogin, {
		clientId: cmsEnv.GITHUB_CLIENT_ID,
		clientSecret: cmsEnv.GITHUB_CLIENT_SECRET,
	});
	if (lookup.kind === 'not-found') {
		return jsonResponse({ error: `Akun GitHub @${rawLogin} tidak ditemukan.` }, 404);
	}
	const profile = lookup.profile;
	if (profile.login.toLowerCase() !== rawLogin.toLowerCase() && (await getUserByLogin(profile.login))) {
		return jsonResponse({ error: `@${profile.login} sudah ada di daftar pengguna.` }, 409);
	}

	try {
		const user = await createUser({
			login: profile.login,
			githubId: profile.githubId,
			name: profile.name,
			avatarUrl: profile.avatarUrl,
			role,
			createdBy: auth.user.login,
		});
		return jsonResponse({ user: publicUser(user) }, 201);
	} catch (error) {
		if (error instanceof Error && /unique/i.test(error.message)) {
			return jsonResponse({ error: `@${profile.login} sudah ada di daftar pengguna.` }, 409);
		}
		return jsonResponse({ error: 'Pengguna gagal ditambahkan. Coba lagi.' }, 500);
	}
};
