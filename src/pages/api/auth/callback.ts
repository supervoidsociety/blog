import type { APIRoute } from 'astro';
import {
	authConfigured,
	clearReturnToCookie,
	clearStateCookie,
	createSessionCookie,
	defaultLanding,
	readReturnToCookie,
	readStateCookie,
} from '../../../lib/auth';
import { cmsEnv, createUser, getUserByLogin, recordLogin, type UserRole } from '../../../lib/cms';

export const prerender = false;

function backToAdmin(
	request: Request,
	error?: string,
	cookies: string[] = [],
	account?: string,
	role?: UserRole,
): Response {
	// A successful sign-in may owe the user a return trip (MCP consent
	// page, an article); otherwise writers land in the newsroom and
	// readers on the feed. A failure returns to the sign-in page with
	// the return trip intact when there was one.
	const returnTo = readReturnToCookie(request);
	const destination = error
		? returnTo
			? '/sign-in'
			: '/dashboard'
		: (returnTo ?? defaultLanding(role ?? 'reader'));
	const url = new URL(destination, request.url);
	if (error) url.searchParams.set('error', error);
	if (error && returnTo) url.searchParams.set('return_to', returnTo);
	// Name the rejected account on the login screen so a wrong-account
	// sign-in is obvious instead of a mystery. GitHub logins only.
	if (account && /^[A-Za-z0-9-]{1,39}$/.test(account)) {
		url.searchParams.set('account', account);
	}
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
	// Roles live in the users table (/dashboard/users), not in env.
	// A database failure here must not masquerade as "account not on the
	// user list" - that sent the admin hunting for a wrong account when
	// D1 hiccuped during the MCP deploy (2026-12-31).
	let blogUser;
	try {
		blogUser = await getUserByLogin(user.login);
	} catch (error) {
		console.error('auth callback user lookup failed', error);
		return backToAdmin(request, 'login-failed', [clearStateCookie()]);
	}
	if (blogUser?.status === 'disabled') {
		return backToAdmin(request, 'account-not-allowed', [clearStateCookie()], user.login);
	}
	if (
		blogUser &&
		blogUser.githubId !== null &&
		user.id !== undefined &&
		blogUser.githubId !== user.id
	) {
		// The username changed hands on GitHub since this account linked.
		return backToAdmin(request, 'account-not-allowed', [clearStateCookie()], user.login);
	}
	if (blogUser && blogUser.githubId === null && (blogUser.hasPassword || blogUser.email)) {
		// A password account already owns this username. GitHub sign-in
		// must not walk into it; that account signs in with its password.
		return backToAdmin(request, 'username-taken', [clearStateCookie()], user.login);
	}
	if (!blogUser) {
		// New GitHub accounts join as readers; an admin can promote them
		// on the Users page.
		try {
			blogUser = await createUser({
				login: user.login,
				githubId: user.id ?? null,
				name: user.name ?? user.login,
				avatarUrl: user.avatar_url ?? '',
				role: 'reader',
				status: 'active',
				createdBy: 'github',
			});
		} catch (error) {
			console.error('auth callback reader creation failed', error);
			return backToAdmin(request, 'login-failed', [clearStateCookie()]);
		}
	}
	await recordLogin(blogUser.login, {
		githubId: user.id ?? null,
		name: user.name ?? user.login,
		avatarUrl: user.avatar_url ?? '',
	}).catch(() => null);

	let session: string;
	try {
		session = await createSessionCookie(blogUser.login, request);
	} catch (error) {
		console.error('auth callback session creation failed', error);
		return backToAdmin(request, 'login-failed', [clearStateCookie()]);
	}
	return backToAdmin(
		request,
		undefined,
		[session, clearStateCookie(), clearReturnToCookie()],
		undefined,
		blogUser.role,
	);
};
