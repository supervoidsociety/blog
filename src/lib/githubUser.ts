// GitHub profile lookup for adding a user.
//
// The lookup is authenticated with the OAuth app credentials (HTTP Basic),
// which raises GitHub's API rate limit well above the unauthenticated
// 60/hour per egress IP. That unauthenticated limit is what broke add-user
// in production: Cloudflare egress IPs are shared, so GitHub answered 403.
//
// Even so, a rate limit or network failure must never block adding a user.
// On 403/429/5xx/unreachable we fall back to an invited user built from the
// username alone; the OAuth callback backfills name/avatar/githubId from
// the authenticated profile on first login (see recordLogin in cms.ts).
// Only a definitive 404 means the account does not exist.

export interface GitHubProfile {
	login: string;
	githubId: number | null;
	name: string;
	avatarUrl: string;
	/** True when the profile came from GitHub, false for the fallback. */
	verified: boolean;
}

export type GitHubLookup =
	| { kind: 'found'; profile: GitHubProfile }
	| { kind: 'fallback'; profile: GitHubProfile }
	| { kind: 'not-found' };

function fallbackProfile(login: string): GitHubProfile {
	return {
		login,
		githubId: null,
		name: login,
		avatarUrl: `https://github.com/${login}.png`,
		verified: false,
	};
}

export async function lookupGitHubUser(
	login: string,
	credentials: { clientId?: string; clientSecret?: string },
	fetchFn: typeof fetch = fetch,
): Promise<GitHubLookup> {
	const headers: Record<string, string> = {
		accept: 'application/vnd.github+json',
		'user-agent': 'hengker-blog-cms',
	};
	if (credentials.clientId && credentials.clientSecret) {
		headers.authorization = `Basic ${btoa(
			`${credentials.clientId}:${credentials.clientSecret}`,
		)}`;
	}

	let response: Response;
	try {
		response = await fetchFn(`https://api.github.com/users/${encodeURIComponent(login)}`, {
			headers,
		});
	} catch {
		return { kind: 'fallback', profile: fallbackProfile(login) };
	}

	if (response.status === 404) return { kind: 'not-found' };
	if (!response.ok) {
		// 403/429 rate limit, 5xx, anything else: never block the invite.
		return { kind: 'fallback', profile: fallbackProfile(login) };
	}

	const gh = (await response.json().catch(() => ({}))) as {
		id?: number;
		login?: string;
		name?: string;
		avatar_url?: string;
	};
	if (!gh.login) return { kind: 'fallback', profile: fallbackProfile(login) };

	return {
		kind: 'found',
		profile: {
			login: gh.login,
			githubId: gh.id ?? null,
			name: gh.name ?? gh.login,
			avatarUrl: gh.avatar_url ?? `https://github.com/${gh.login}.png`,
			verified: true,
		},
	};
}
