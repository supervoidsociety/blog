// MCP tools for Hengker's Blog: what a connected agent may do with the
// account that approved it. Permissions mirror the CMS exactly - authors
// touch only their own stories, editors and admins everything, readers
// no stories at all, and the profile is always the approving user's
// own. Scope checks happen before a tool runs; tools/list only
// advertises what the grant allows, and role checks run regardless.

import { Marked } from 'marked';
import { mathDisplayHtml, mathInlineHtml } from './math';
import {
	contentText,
	createPost,
	deletePost,
	getPostById,
	listAllPosts,
	sanitizeHtml,
	updatePost,
	updateUser,
	validatePostInput,
	type Post,
} from './cms';
import type { AgentAuth } from './oauth';
import type { McpScope } from './scopes';

export interface McpTool {
	name: string;
	title: string;
	description: string;
	scope: McpScope;
	inputSchema: Record<string, unknown>;
	annotations: Record<string, boolean>;
}

const storyStatusSchema = {
	type: 'string',
	enum: ['draft', 'published'],
	description: 'draft keeps the story private in the dashboard; published makes it live on the blog.',
};

const markdownNote =
	'Content is Markdown. Supported: paragraphs, ## and ### headings, bold, italic, links, images by URL, lists, blockquotes, horizontal rules, fenced code blocks with a language, and LaTeX math ($...$ inline, $$...$$ on its own lines for display). Tables and raw HTML are not kept.';

export const MCP_TOOLS: McpTool[] = [
	{
		name: 'get_profile',
		title: 'Get profile',
		description: 'Get the connected account: display name, bio, avatar, role, and public profile URL.',
		scope: 'profile:read',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, openWorldHint: false },
	},
	{
		name: 'update_profile',
		title: 'Update profile',
		description: 'Update the connected account\'s display name and/or bio. Only the fields you pass change.',
		scope: 'profile:write',
		inputSchema: {
			type: 'object',
			properties: {
				name: { type: 'string', maxLength: 80, description: 'Display name shown on stories and the profile page.' },
				bio: { type: 'string', maxLength: 300, description: 'Short bio shown on the public profile page.' },
			},
			additionalProperties: false,
		},
		annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
	},
	{
		name: 'list_stories',
		title: 'List stories',
		description:
			'List stories the connected account can manage, newest first. Authors see only their own; editors and admins see everyone\'s. Returns summaries without full content; use get_story for the body.',
		scope: 'stories:read',
		inputSchema: {
			type: 'object',
			properties: {
				status: { type: 'string', enum: ['all', 'draft', 'published'], description: 'Filter by status. Defaults to all.' },
				query: { type: 'string', description: 'Only stories whose title or content contains this text.' },
				limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum stories to return. Defaults to 20.' },
			},
			additionalProperties: false,
		},
		annotations: { readOnlyHint: true, openWorldHint: false },
	},
	{
		name: 'get_story',
		title: 'Get story',
		description: 'Get one story with its full content (HTML and plain text), by id or slug.',
		scope: 'stories:read',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'Story id from list_stories or create_story.' },
				slug: { type: 'string', description: 'Story slug, the last part of its public URL.' },
			},
			additionalProperties: false,
		},
		annotations: { readOnlyHint: true, openWorldHint: false },
	},
	{
		name: 'create_story',
		title: 'Create story',
		description: `Create a new story as the connected account. Defaults to a draft; publish only when the user asks to publish. ${markdownNote}`,
		scope: 'stories:write',
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string', maxLength: 200 },
				content_markdown: { type: 'string', description: 'Story body in Markdown.' },
				status: storyStatusSchema,
			},
			required: ['title', 'content_markdown'],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
	},
	{
		name: 'update_story',
		title: 'Update story',
		description: `Update a story by id. Only the fields you pass change; passing content_markdown replaces the whole body, so read the story first when editing part of it. The slug never changes. ${markdownNote}`,
		scope: 'stories:write',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				title: { type: 'string', maxLength: 200 },
				content_markdown: { type: 'string', description: 'New story body in Markdown, replacing the old one.' },
				status: storyStatusSchema,
			},
			required: ['id'],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
	},
	{
		name: 'delete_story',
		title: 'Delete story',
		description: 'Permanently delete a story by id. There is no undo; confirm with the user first.',
		scope: 'stories:write',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string' } },
			required: ['id'],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
	},
];

export function toolsForScopes(scopes: McpScope[]): McpTool[] {
	return MCP_TOOLS.filter((tool) => scopes.includes(tool.scope));
}

class ToolError extends Error {}

function canManage(auth: AgentAuth, post: Post): boolean {
	if (auth.user.role === 'admin' || auth.user.role === 'editor') return true;
	if (auth.user.role === 'author') {
		return auth.user.login.toLowerCase() === post.authorLogin.toLowerCase();
	}
	return false;
}

async function manageablePosts(auth: AgentAuth): Promise<Post[]> {
	// Readers manage no stories, whatever scopes were granted.
	if (auth.user.role === 'reader') return [];
	return auth.user.role === 'author' ? listAllPosts(auth.user.login) : listAllPosts();
}

function storySummary(post: Post, origin: string) {
	return {
		id: post.id,
		slug: post.slug,
		title: post.title,
		excerpt: post.excerpt,
		status: post.status,
		url: post.status === 'published' ? `${origin}/posts/${post.slug}/` : `${origin}/dashboard/edit/${post.id}`,
		author: { name: post.authorName || post.authorLogin, login: post.authorLogin },
		publishedAt: post.status === 'published' ? post.pubDate : null,
		createdAt: post.createdAt,
		updatedAt: post.updatedAt,
	};
}

// LaTeX math in Markdown: $$...$$ is a display block, $...$ is inline.
// Both land in the same storage form the editor writes (see math.ts).
// The inline rules follow the usual TeX-in-Markdown guards so prices in
// prose stay prose: the opening $ is not followed by a space, the
// closing $ is not preceded by one and not followed by a digit, so
// "$5 and $10" never becomes a formula. Code spans and fenced blocks
// are tokenised by marked itself and never reach these tokenizers.
interface MathToken {
	type: string;
	raw: string;
	latex: string;
}

const markdownParser = new Marked({
	extensions: [
		{
			name: 'mathDisplay',
			level: 'block',
			start(src: string) {
				const index = src.indexOf('$$');
				return index === -1 ? undefined : index;
			},
			tokenizer(src: string) {
				const match = /^\$\$([\s\S]+?)\$\$/.exec(src);
				if (!match || !match[1].trim()) return undefined;
				return { type: 'mathDisplay', raw: match[0], latex: match[1].trim() } as MathToken;
			},
			renderer(token) {
				return mathDisplayHtml((token as MathToken).latex);
			},
		},
		{
			name: 'mathInline',
			level: 'inline',
			start(src: string) {
				const index = src.indexOf('$');
				return index === -1 ? undefined : index;
			},
			tokenizer(src: string) {
				// $$...$$ that reaches the inline lexer (inside a heading or
				// emphasis, say) renders inline rather than breaking the block.
				const display = /^\$\$([\s\S]+?)\$\$/.exec(src);
				if (display && display[1].trim()) {
					return { type: 'mathInline', raw: display[0], latex: display[1].trim() } as MathToken;
				}
				const match = /^\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(src);
				if (!match || !match[1].trim()) return undefined;
				return { type: 'mathInline', raw: match[0], latex: match[1].trim() } as MathToken;
			},
			renderer(token) {
				return mathInlineHtml((token as MathToken).latex);
			},
		},
	],
});

export function markdownToHtml(markdown: string): string {
	const html = markdownParser.parse(markdown, { async: false }) as string;
	return sanitizeHtml(html);
}

function requireString(args: Record<string, unknown>, key: string): string {
	const value = args[key];
	if (typeof value !== 'string' || !value.trim()) throw new ToolError(`${key} is required.`);
	return value;
}

function optionalStatus(args: Record<string, unknown>): 'draft' | 'published' | undefined {
	const value = args.status;
	if (value === undefined) return undefined;
	if (value !== 'draft' && value !== 'published') {
		throw new ToolError('status must be "draft" or "published".');
	}
	return value;
}

async function loadManageable(auth: AgentAuth, id: string): Promise<Post> {
	const post = await getPostById(id);
	if (!post) throw new ToolError('Story not found.');
	if (!canManage(auth, post)) throw new ToolError('You can only manage your own stories.');
	return post;
}

export async function callTool(
	name: string,
	rawArgs: unknown,
	auth: AgentAuth,
	origin: string,
): Promise<{ structured: Record<string, unknown>; isError?: boolean }> {
	const tool = MCP_TOOLS.find((candidate) => candidate.name === name);
	if (!tool) throw new ToolError(`Unknown tool: ${name}`);
	if (!auth.scopes.includes(tool.scope)) {
		throw new ToolError(`This connection was not granted the ${tool.scope} scope.`);
	}
	const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as Record<string, unknown>;

	switch (name) {
		case 'get_profile': {
			const { user } = auth;
			return {
				structured: {
					login: user.login,
					name: user.name,
					bio: user.bio,
					avatarUrl: user.avatarUrl,
					role: user.role,
					profileUrl: `${origin}/users/${user.login}`,
				},
			};
		}

		case 'update_profile': {
			const patch: { name?: string; bio?: string } = {};
			if (args.name !== undefined) {
				if (typeof args.name !== 'string' || !args.name.trim()) throw new ToolError('name must not be empty.');
				if (args.name.trim().length > 80) throw new ToolError('name must be at most 80 characters.');
				patch.name = args.name.trim();
			}
			if (args.bio !== undefined) {
				if (typeof args.bio !== 'string') throw new ToolError('bio must be a string.');
				if (args.bio.trim().length > 300) throw new ToolError('bio must be at most 300 characters.');
				patch.bio = args.bio.trim();
			}
			if (patch.name === undefined && patch.bio === undefined) {
				throw new ToolError('Pass name and/or bio to update.');
			}
			const user = await updateUser(auth.user.login, patch);
			if (!user) throw new ToolError('User not found.');
			return {
				structured: {
					login: user.login,
					name: user.name,
					bio: user.bio,
					avatarUrl: user.avatarUrl,
					role: user.role,
					profileUrl: `${origin}/users/${user.login}`,
				},
			};
		}

		case 'list_stories': {
			const status = args.status ?? 'all';
			if (!['all', 'draft', 'published'].includes(status as string)) {
				throw new ToolError('status must be "all", "draft", or "published".');
			}
			const limit =
				typeof args.limit === 'number' && Number.isFinite(args.limit)
					? Math.min(50, Math.max(1, Math.floor(args.limit)))
					: 20;
			const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
			let posts = await manageablePosts(auth);
			if (status !== 'all') posts = posts.filter((post) => post.status === status);
			if (query) {
				posts = posts.filter((post) =>
					`${post.title} ${contentText(post.contentHtml)}`.toLowerCase().includes(query),
				);
			}
			return {
				structured: {
					stories: posts.slice(0, limit).map((post) => storySummary(post, origin)),
					total: posts.length,
				},
			};
		}

		case 'get_story': {
			const id = typeof args.id === 'string' ? args.id : '';
			const slug = typeof args.slug === 'string' ? args.slug : '';
			if (!id && !slug) throw new ToolError('Pass id or slug.');
			const post = id
				? await loadManageable(auth, id)
				: (await manageablePosts(auth)).find((candidate) => candidate.slug === slug);
			if (!post) throw new ToolError('Story not found.');
			return {
				structured: {
					...storySummary(post, origin),
					contentHtml: post.contentHtml,
					contentText: contentText(post.contentHtml),
				},
			};
		}

		case 'create_story': {
			if (auth.user.role === 'reader') {
				throw new ToolError('Reader accounts cannot create stories.');
			}
			const title = requireString(args, 'title');
			const markdown = requireString(args, 'content_markdown');
			const validated = validatePostInput({
				title,
				contentHtml: markdownToHtml(markdown),
				contentJson: null,
				status: optionalStatus(args) ?? 'draft',
			});
			if ('error' in validated) throw new ToolError(validated.error);
			const post = await createPost(validated.input, auth.user.login);
			return { structured: storySummary(post, origin) };
		}

		case 'update_story': {
			const existing = await loadManageable(auth, requireString(args, 'id'));
			const hasTitle = args.title !== undefined;
			const hasContent = args.content_markdown !== undefined;
			const status = optionalStatus(args);
			if (!hasTitle && !hasContent && status === undefined) {
				throw new ToolError('Pass title, content_markdown, and/or status to update.');
			}
			const validated = validatePostInput({
				title: hasTitle ? requireString(args, 'title') : existing.title,
				contentHtml: hasContent
					? markdownToHtml(requireString(args, 'content_markdown'))
					: existing.contentHtml,
				// New Markdown invalidates the editor document; the editor
				// falls back to the HTML until the story is next saved there.
				contentJson: hasContent ? null : existing.contentJson,
				status: status ?? existing.status,
			});
			if ('error' in validated) throw new ToolError(validated.error);
			const post = await updatePost(existing.id, validated.input, existing);
			if (!post) throw new ToolError('Story not found.');
			return { structured: storySummary(post, origin) };
		}

		case 'delete_story': {
			const existing = await loadManageable(auth, requireString(args, 'id'));
			await deletePost(existing.id);
			return { structured: { deleted: true, id: existing.id, title: existing.title } };
		}

		default:
			throw new ToolError(`Unknown tool: ${name}`);
	}
}

export { ToolError };
