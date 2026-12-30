import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from '@astrojs/cloudflare/entrypoints/server' with { type: 'cf-worker' };

export default defineConfig({
	worker: {
		name: 'blog',
		compatibilityDate: '2026-12-17',
		compatibilityFlags: ['global_fetch_strictly_public'],
		entrypoint,
		env: {
			ASSETS: bindings.assets(),
			// Article storage for the CMS (see migrations/).
			DB: bindings.d1({ name: 'blog-cms' }),
			// Astro session KV namespace (blog-session), provisioned on first deploy.
			SESSION: bindings.kv({ id: 'c51017bcb6b04bc7b3a4d61268374e0f' }),
			// GitHub OAuth App credentials + session signing key.
			// Values live as Worker secrets, never in this repo.
			GITHUB_CLIENT_ID: bindings.secret(),
			GITHUB_CLIENT_SECRET: bindings.secret(),
			SESSION_SECRET: bindings.secret(),
			// Comma-separated GitHub logins allowed into /admin.
			ALLOWED_GITHUB_LOGINS: bindings.text('supervoidsociety'),
		},
		observability: {
			enabled: true,
		},
	},
});
