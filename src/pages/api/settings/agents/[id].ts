import type { APIRoute } from 'astro';
import { jsonResponse, requireUser, sameOrigin } from '../../../../lib/auth';
import { getDb } from '../../../../lib/cms';
import { revokeAgentConnection } from '../../../../lib/oauth';

export const prerender = false;

/** Disconnect one of your own connected agents (MCP token family). */
export const DELETE: APIRoute = async ({ request, params }) => {
	const auth = await requireUser(request);
	if (!auth.ok) return auth.error;
	if (!sameOrigin(request)) return jsonResponse({ error: 'Request denied.' }, 403);
	if (!getDb()) return jsonResponse({ error: 'Database is not connected.' }, 503);
	const revoked = await revokeAgentConnection(params.id ?? '', auth.user.login);
	if (!revoked) return jsonResponse({ error: 'Agent not found.' }, 404);
	return jsonResponse({ ok: true });
};
