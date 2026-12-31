// MCP OAuth scopes. Pure data, shared by the server (src/lib/oauth.ts),
// the consent page, and the Settings UI.

export const MCP_SCOPES = [
	'stories:read',
	'stories:write',
	'profile:read',
	'profile:write',
] as const;

export type McpScope = (typeof MCP_SCOPES)[number];

export const SCOPE_INFO: Record<McpScope, { label: string; description: string }> = {
	'stories:read': {
		label: 'Read stories',
		description: 'See your drafts and published stories',
	},
	'stories:write': {
		label: 'Write stories',
		description: 'Create, edit, publish, and delete stories',
	},
	'profile:read': {
		label: 'Read profile',
		description: 'See your name, bio, and role',
	},
	'profile:write': {
		label: 'Edit profile',
		description: 'Change your display name and bio',
	},
};

export function isMcpScope(value: string): value is McpScope {
	return (MCP_SCOPES as readonly string[]).includes(value);
}
