import type { APIRoute } from 'astro';
import {
	authConfigured,
	createReturnToCookie,
	createStateCookie,
	randomToken,
	safeReturnTo,
} from '../../../lib/auth';
import { cmsEnv } from '../../../lib/cms';

export const prerender = false;

export const GET: APIRoute = ({ request, redirect }) => {
	if (!authConfigured()) {
		const returnTo = safeReturnTo(new URL(request.url).searchParams.get('return_to'));
		const target = new URL('/sign-in', request.url);
		target.searchParams.set('error', 'not-configured');
		if (returnTo) target.searchParams.set('return_to', returnTo);
		return redirect(target.pathname + target.search);
	}
	const state = randomToken();
	const callback = new URL('/api/auth/callback', request.url);
	const authorize = new URL('https://github.com/login/oauth/authorize');
	authorize.searchParams.set('client_id', cmsEnv.GITHUB_CLIENT_ID!);
	authorize.searchParams.set('redirect_uri', callback.toString());
	authorize.searchParams.set('scope', 'read:user');
	authorize.searchParams.set('state', state);
	authorize.searchParams.set('allow_signup', 'false');

	const headers = new Headers({
		location: authorize.toString(),
		'cache-control': 'no-store',
	});
	headers.append('set-cookie', createStateCookie(state));
	// e.g. an MCP consent page sending the user to sign in first.
	const returnTo = safeReturnTo(new URL(request.url).searchParams.get('return_to'));
	if (returnTo) headers.append('set-cookie', createReturnToCookie(returnTo));
	return new Response(null, { status: 302, headers });
};
