import type { APIRoute } from 'astro';
import { authConfigured, createStateCookie, randomToken } from '../../../lib/auth';
import { cmsEnv } from '../../../lib/cms';

export const prerender = false;

export const GET: APIRoute = ({ request, redirect }) => {
	if (!authConfigured()) {
		return redirect('/admin?error=belum-dikonfigurasi');
	}
	const state = randomToken();
	const callback = new URL('/api/auth/callback', request.url);
	const authorize = new URL('https://github.com/login/oauth/authorize');
	authorize.searchParams.set('client_id', cmsEnv.GITHUB_CLIENT_ID!);
	authorize.searchParams.set('redirect_uri', callback.toString());
	authorize.searchParams.set('scope', 'read:user');
	authorize.searchParams.set('state', state);
	authorize.searchParams.set('allow_signup', 'false');

	return new Response(null, {
		status: 302,
		headers: {
			location: authorize.toString(),
			'set-cookie': createStateCookie(state),
			'cache-control': 'no-store',
		},
	});
};
