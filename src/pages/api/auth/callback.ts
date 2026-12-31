import type { APIRoute } from 'astro';
import {
	authConfigured,
	clearReturnToCookie,
	clearStateCookie,
	createSessionCookie,
	readReturnToCookie,
	readStateCookie,
} from '../../../lib/auth';
import { cmsEnv, getUserByLogin, recordLogin } from '../../../lib/cms';

export const prerender = false;

function backToAdmin(request: Request, error?: string, cookies: string[] = []): Response {
	// A successful sign-in may owe the user a return trip (MCP consent page).
	const returnTo = error ? null : readReturnToCookie(request);
	const url = new URL(returnTo ?? '/dashboard', request.url);
	if (error) url.searchParams.set('error', error);
	const headers = new Headers({ location: url.toString(), 'cache-control': 'no-store' });
	for (const cookie of cookies) headers.append('set-cookie', cookie);
	return new Response(null, { status: 302, headers });
}

export const GET: APIRoute = async ({ request }) => {
	if (!authConfigured()) return backToAdmin(request, 'not-configured');

	const url = new URL(request.url);
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const expectedState = readStateCookie(request);
	if (!code || !state || !expectedState || state !== expectedState) {
		return backToAdmin(request, 'invalid-state', [clearStateCookie()]);
	}

	const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
		method: 'POST',
		headers: { accept: 'application/json', 'content-type': 'application/json' },
		body: JSON.stringify({
			client_id: cmsEnv.GITHUB_CLIENT_ID,
			client_secret: cmsEnv.GITHUB_CLIENT_SECRET,
			code,
			redirect_uri: new URL('/api/auth/callback', request.url).toString(),
		}),
	});
	const tokenData = (await tokenResponse.json().catch(() => ({}))) as { access_token?: string };
	if (!tokenResponse.ok || !tokenData.access_token) {
		return backToAdmin(request, 'login-failed', [clearStateCookie()]);
	}

	const userResponse = await fetch('https://api.github.com/user', {
		headers: {
			accept: 'application/vnd.github+json',
			authorization: `Bearer ${tokenData.access_token}`,
			'user-agent': 'hengker-blog-cms',
		},
	});
	const user = (await userResponse.json().catch(() => ({}))) as {
		id?: number;
		login?: string;
		name?: string;
		avatar_url?: string;
	};
	if (!userResponse.ok || !user.login) {
		return backToAdmin(request, 'login-failed', [clearStateCookie()]);
	}
	// Access is managed in the users table (/dashboard/users), not in env.
	const blogUser = await getUserByLogin(user.login).catch(() => null);
	if (!blogUser || blogUser.status === 'disabled') {
		return backToAdmin(request, 'account-not-allowed', [clearStateCookie()]);
	}
	await recordLogin(blogUser.login, {
		githubId: user.id ?? null,
		name: user.name ?? user.login,
		avatarUrl: user.avatar_url ?? '',
	}).catch(() => null);

	const session = await createSessionCookie(blogUser.login, request);
	return backToAdmin(request, undefined, [session, clearStateCookie(), clearReturnToCookie()]);
};
