// Shared CMS types. Kept free of TipTap imports so the app shell and the
// server-rendered first paint never pull the editor chunk in.

export interface Article {
	id: string;
	slug: string;
	title: string;
	excerpt: string;
	imageUrl: string;
	contentHtml: string;
	/** Server-rendered preview (highlighted code, rendered math) for the
	 *  editor's first paint only. contentHtml stays the storage form the
	 *  editor parses and saves; never send the preview back. */
	contentHtmlPreview?: string;
	contentJson: string | null;
	status: 'draft' | 'published';
	pubDate: string;
	createdAt: string;
	updatedAt: string;
	authorLogin: string;
	authorName: string;
	authorAvatarUrl: string;
}

export interface CmsUser {
	login: string;
	name: string;
	avatarUrl: string;
	bio: string;
	role: 'admin' | 'editor' | 'author' | 'reader';
}

export interface CmsBlogUser {
	login: string;
	githubId: number | null;
	name: string;
	avatarUrl: string;
	bio: string;
	role: 'admin' | 'editor' | 'author' | 'reader';
	status: 'invited' | 'active' | 'disabled';
	createdBy: string;
	createdAt: string;
	/** Admin users surface only. */
	email: string;
	hasPassword: boolean;
}

export interface CmsProfile {
	login: string;
	name: string;
	avatarUrl: string;
	bio: string;
	role: 'admin' | 'editor' | 'author' | 'reader';
	status: 'invited' | 'active' | 'disabled';
	email: string;
	hasPassword: boolean;
	hasGithub: boolean;
	emailVerified: boolean;
}

export interface CmsAgentConnection {
	id: string;
	clientName: string;
	clientUri: string;
	scopes: string[];
	createdAt: string;
	lastUsedAt: string | null;
	expiresAt: string;
}

export interface CmsSessionInfo {
	id: string;
	createdAt: string;
	lastSeenAt: string;
	expiresAt: string;
	userAgent: string;
	ip: string;
	current: boolean;
}

/**
 * Everything the admin page resolved on the server for the first paint.
 * Null fields mean "not fetched server-side" and the client falls back to
 * the API (with a skeleton while it loads).
 */
export interface CmsInitialData {
	path: string;
	/** OAuth error code from ?error=, login screen only. */
	loginError: string | null;
	/** GitHub login rejected by ?error=account-not-allowed, when known. */
	loginErrorAccount: string | null;
	/** True when arriving with ?deleted=1 after deleting a story. */
	deletedNotice: boolean;
	/** True when arriving with ?saved=1 after first save in the editor. */
	savedNotice: boolean;
	user: CmsUser | null;
	configured: boolean;
	database: boolean;
	posts: Article[] | null;
	users: CmsBlogUser[] | null;
	/** Single user for /dashboard/users/<login>, null when not fetched. */
	editedUser: CmsBlogUser | null;
	userError: string | null;
	/** Success notice on the users list after add/edit/delete. */
	usersNotice: string | null;
	profile: CmsProfile | null;
	sessions: CmsSessionInfo[] | null;
	agents: CmsAgentConnection[] | null;
	/** Absolute MCP endpoint URL, for the Settings copy box. */
	mcpUrl: string;
	article: Article | null;
	articleError: string | null;
}
