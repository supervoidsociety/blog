// Remote MCP server (Streamable HTTP, stateless) for Hengker's Blog.
// Agents connect with the OAuth flow in src/lib/oauth.ts and then call
// tools that act as the approving blog user (src/lib/mcp.ts).
// No server-initiated stream: GET is 405, every POST answers with JSON.

import type { APIRoute } from 'astro';
import { CORS_HEADERS, corsPreflight } from '../lib/http';
import { callTool, ToolError, toolsForScopes } from '../lib/mcp';
import { authenticateBearer, canonicalResource } from '../lib/oauth';
import { MCP_SCOPES } from '../lib/scopes';

export const prerender = false;

const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const LATEST_PROTOCOL = SUPPORTED_PROTOCOLS[0];

interface JsonRpcRequest {
	jsonrpc?: string;
	id?: string | number | null;
	method?: string;
	params?: Record<string, unknown>;
}

function rpcResult(id: string | number | null, result: unknown): Response {
	return new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), {
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS_HEADERS },
	});
}

function rpcError(
	id: string | number | null,
	code: number,
	message: string,
	status = 200,
): Response {
	return new Response(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS_HEADERS },
	});
}

function unauthorized(origin: string): Response {
	const metadata = `${origin}/.well-known/oauth-protected-resource/mcp`;
	return new Response(
		JSON.stringify({
			jsonrpc: '2.0',
			id: null,
			error: { code: -32001, message: 'Unauthorized. Connect this MCP server with OAuth first.' },
		}),
		{
			status: 401,
			headers: {
				'content-type': 'application/json',
				'cache-control': 'no-store',
				'www-authenticate': `Bearer resource_metadata="${metadata}", scope="${MCP_SCOPES.join(' ')}"`,
				...CORS_HEADERS,
			},
		},
	);
}

export const OPTIONS: APIRoute = () => corsPreflight();

export const GET: APIRoute = () =>
	new Response(null, { status: 405, headers: { allow: 'POST, OPTIONS', ...CORS_HEADERS } });

export const DELETE: APIRoute = () =>
	// Stateless server: there is no session to terminate.
	new Response(null, { status: 405, headers: { allow: 'POST, OPTIONS', ...CORS_HEADERS } });

export const POST: APIRoute = async ({ request }) => {
	const origin = new URL(request.url).origin;

	// DNS-rebinding guard: a browser Origin must be this site itself.
	const originHeader = request.headers.get('origin');
	if (originHeader && originHeader !== origin) {
		return rpcError(null, -32000, 'Origin not allowed.', 403);
	}
	const protocolHeader = request.headers.get('mcp-protocol-version');
	if (protocolHeader && !SUPPORTED_PROTOCOLS.includes(protocolHeader)) {
		return rpcError(null, -32600, `Unsupported MCP-Protocol-Version: ${protocolHeader}`, 400);
	}

	const auth = await authenticateBearer(request);
	if (!auth) return unauthorized(origin);

	const body = (await request.json().catch(() => null)) as JsonRpcRequest | JsonRpcRequest[] | null;
	if (!body || typeof body !== 'object') {
		return rpcError(null, -32700, 'Parse error.', 400);
	}
	const messages = Array.isArray(body) ? body : [body];
	const responses: Response[] = [];

	for (const message of messages) {
		const id = message.id ?? null;
		const method = message.method ?? '';
		const params = message.params ?? {};

		// Notifications and responses need no reply.
		if (id === null || method.startsWith('notifications/')) continue;

		switch (method) {
			case 'initialize': {
				const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
				responses.push(
					rpcResult(id, {
						protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : LATEST_PROTOCOL,
						capabilities: { tools: { listChanged: false } },
						serverInfo: { name: 'hengkers-blog', title: "Hengker's Blog", version: '1.0.0' },
						instructions:
							`You are connected to ${auth.user.name}'s account on Hengker's Blog (${canonicalResource(origin)}). ` +
							'Create stories as drafts unless the user asks to publish. Confirm before deleting.',
					}),
				);
				break;
			}
			case 'ping':
				responses.push(rpcResult(id, {}));
				break;
			case 'tools/list':
				responses.push(
					rpcResult(id, {
						tools: toolsForScopes(auth.scopes).map(({ scope: _scope, ...tool }) => tool),
					}),
				);
				break;
			case 'tools/call': {
				const name = typeof params.name === 'string' ? params.name : '';
				try {
					const { structured } = await callTool(name, params.arguments, auth, origin);
					responses.push(
						rpcResult(id, {
							content: [{ type: 'text', text: JSON.stringify(structured, null, 2) }],
							structuredContent: structured,
							isError: false,
						}),
					);
				} catch (error) {
					const text =
						error instanceof ToolError
							? error.message
							: 'The tool failed. Try again.';
					if (!(error instanceof ToolError)) console.error('MCP tool failed', name, error);
					responses.push(
						rpcResult(id, {
							content: [{ type: 'text', text }],
							isError: true,
						}),
					);
				}
				break;
			}
			case 'prompts/list':
				responses.push(rpcResult(id, { prompts: [] }));
				break;
			case 'resources/list':
				responses.push(rpcResult(id, { resources: [] }));
				break;
			case 'resources/templates/list':
				responses.push(rpcResult(id, { resourceTemplates: [] }));
				break;
			default:
				responses.push(rpcError(id, -32601, `Method not found: ${method}`));
		}
	}

	if (responses.length === 0) {
		return new Response(null, { status: 202, headers: CORS_HEADERS });
	}
	if (responses.length === 1) return responses[0];

	// Batch (pre-2025-06-18 clients): merge the JSON-RPC replies.
	const merged = await Promise.all(responses.map((response) => response.json()));
	return new Response(JSON.stringify(merged), {
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS_HEADERS },
	});
};
