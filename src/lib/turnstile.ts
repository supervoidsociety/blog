// Cloudflare Turnstile on the sign-in and create-account forms.
// Mark sets TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY as Worker
// secrets in the Cloudflare dashboard (widget hostname
// blog.hengker.tech). Until both exist, no widget renders and the
// server skips verification, so deploys work before setup.

import { cmsEnv } from './cms';

export function turnstileConfigured(): boolean {
	return Boolean(cmsEnv.TURNSTILE_SITE_KEY && cmsEnv.TURNSTILE_SECRET_KEY);
}

export function turnstileSiteKey(): string | null {
	return turnstileConfigured() ? (cmsEnv.TURNSTILE_SITE_KEY as string) : null;
}

/** True when Turnstile is off, or the token passes siteverify. */
export async function verifyTurnstile(
	token: unknown,
	request: Request,
): Promise<boolean> {
	if (!turnstileConfigured()) return true;
	if (typeof token !== 'string' || !token) return false;
	try {
		const body = new URLSearchParams({
			secret: cmsEnv.TURNSTILE_SECRET_KEY as string,
			response: token,
		});
		const ip = request.headers.get('cf-connecting-ip');
		if (ip) body.set('remoteip', ip);
		const response = await fetch(
			'https://challenges.cloudflare.com/turnstile/v0/siteverify',
			{ method: 'POST', body },
		);
		if (!response.ok) return false;
		const data = (await response.json()) as { success?: boolean };
		return data.success === true;
	} catch (error) {
		console.error('turnstile verification failed', error);
		return false;
	}
}
