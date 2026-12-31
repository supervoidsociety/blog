// Article engagement: the love/comment/bookmark bar under the byline
// and the comments section below the article. Two islands, kept in sync
// through a small window event so counts never disagree.
import { useEffect, useRef, useState } from 'react';
import Avatar from './Avatar';

export interface EngagementComment {
	id: string;
	postId: string;
	parentId: string | null;
	body: string;
	authorLogin: string;
	authorName: string;
	authorAvatarUrl: string;
	createdAt: string;
	updatedAt: string;
	deleted: boolean;
	mentions?: string[];
	replies: EngagementComment[];
}

export interface EngagementUser {
	login: string;
	name: string;
	avatarUrl: string;
	role: 'admin' | 'editor' | 'author' | 'reader';
}

export interface EngagementInitial {
	loveCount: number;
	commentCount: number;
	lovedByMe: boolean;
	bookmarkedByMe: boolean;
}

const SYNC_EVENT = 'hengker:engagement';

interface SyncDetail {
	postId: string;
	loveCount?: number;
	commentCount?: number;
}

function broadcast(detail: SyncDetail) {
	window.dispatchEvent(new CustomEvent<SyncDetail>(SYNC_EVENT, { detail }));
}

function useSync(postId: string, apply: (detail: SyncDetail) => void) {
	const applyRef = useRef(apply);
	applyRef.current = apply;
	useEffect(() => {
		const handler = (event: Event) => {
			const detail = (event as CustomEvent<SyncDetail>).detail;
			if (detail.postId === postId) applyRef.current(detail);
		};
		window.addEventListener(SYNC_EVENT, handler);
		return () => window.removeEventListener(SYNC_EVENT, handler);
	}, [postId]);
}

function HeartIcon({ filled }: { filled: boolean }) {
	return (
		<svg
			width="21"
			height="21"
			viewBox="0 0 24 24"
			fill={filled ? '#0c4a32' : 'none'}
			stroke={filled ? '#0c4a32' : 'currentColor'}
			strokeWidth="1.8"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
		</svg>
	);
}

function CommentIcon() {
	return (
		<svg
			width="21"
			height="21"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
		</svg>
	);
}

function BookmarkIcon({ filled }: { filled: boolean }) {
	return (
		<svg
			width="21"
			height="21"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path
				d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"
				fill={filled ? '#0c4a32' : 'none'}
			/>
		</svg>
	);
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, {
		...init,
		headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
	});
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? 'Request failed. Try again.');
	return data;
}

export function EngagementBar({
	postId,
	slug,
	initial,
	signedIn,
}: {
	postId: string;
	slug: string;
	initial: EngagementInitial;
	signedIn: boolean;
}) {
	const [loveCount, setLoveCount] = useState(initial.loveCount);
	const [commentCount, setCommentCount] = useState(initial.commentCount);
	const [loved, setLoved] = useState(initial.lovedByMe);
	const [bookmarked, setBookmarked] = useState(initial.bookmarkedByMe);
	const busy = useRef(false);

	useSync(postId, (detail) => {
		if (detail.commentCount !== undefined) setCommentCount(detail.commentCount);
		if (detail.loveCount !== undefined) setLoveCount(detail.loveCount);
	});

	const signIn = () => {
		window.location.assign(`/sign-in?return_to=${encodeURIComponent(`/posts/${slug}/`)}`);
	};

	const toggleLove = async () => {
		if (!signedIn) return signIn();
		if (busy.current) return;
		busy.current = true;
		const next = !loved;
		setLoved(next);
		setLoveCount((count) => count + (next ? 1 : -1));
		try {
			const data = await api<{ loved: boolean; loveCount: number }>(
				`/api/posts/${postId}/love`,
				{ method: 'POST', body: JSON.stringify({ loved: next }) },
			);
			setLoved(data.loved);
			setLoveCount(data.loveCount);
			broadcast({ postId, loveCount: data.loveCount });
		} catch {
			setLoved(!next);
			setLoveCount((count) => count + (next ? -1 : 1));
		} finally {
			busy.current = false;
		}
	};

	const toggleBookmark = async () => {
		if (!signedIn) return signIn();
		if (busy.current) return;
		busy.current = true;
		const next = !bookmarked;
		setBookmarked(next);
		try {
			const data = await api<{ bookmarked: boolean }>(`/api/posts/${postId}/bookmark`, {
				method: 'POST',
				body: JSON.stringify({ bookmarked: next }),
			});
			setBookmarked(data.bookmarked);
		} catch {
			setBookmarked(!next);
		} finally {
			busy.current = false;
		}
	};

	return (
		<div className="flex items-center gap-1 text-[#6f6a61]">
			<button
				type="button"
				onClick={() => void toggleLove()}
				aria-pressed={loved}
				aria-label={loved ? 'Remove love' : 'Love this story'}
				title={loved ? 'Remove love' : 'Love'}
				className={`flex min-h-11 items-center gap-1.5 rounded-full px-2 hover:bg-[#f1efe9] hover:text-[#1c1b18] ${
					loved ? 'text-[#0c4a32]' : ''
				}`}
			>
				<HeartIcon filled={loved} />
				<span className="font-mono text-[13px]">{loveCount}</span>
			</button>
			<a
				href="#comments"
				aria-label={`${commentCount} comments`}
				title="Comments"
				className="flex min-h-11 items-center gap-1.5 rounded-full px-2 hover:bg-[#f1efe9] hover:text-[#1c1b18]"
			>
				<CommentIcon />
				<span className="font-mono text-[13px]">{commentCount}</span>
			</a>
			<button
				type="button"
				onClick={() => void toggleBookmark()}
				aria-pressed={bookmarked}
				aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this story'}
				title={bookmarked ? 'Remove bookmark' : 'Bookmark'}
				className={`flex h-11 w-11 items-center justify-center rounded-full hover:bg-[#f1efe9] hover:text-[#1c1b18] ${
					bookmarked ? 'text-[#0c4a32]' : ''
				}`}
			>
				<BookmarkIcon filled={bookmarked} />
			</button>
		</div>
	);
}

// -------------------------------------------------------------- comments ---

function formatDate(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return new Intl.DateTimeFormat('en-US', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'Asia/Jakarta',
	}).format(date);
}

function countComments(comments: EngagementComment[]): number {
	return comments.reduce(
		(total, comment) =>
			total + (comment.deleted ? 0 : 1) + countComments(comment.replies),
		0,
	);
}

const textareaClass =
	'min-h-11 w-full rounded-lg border border-[#e3e0d6] bg-white px-3 py-2.5 text-[15px] leading-relaxed text-[#1c1b18] outline-none placeholder:text-[#b5b0a4]';


interface MentionCandidate {
	login: string;
	name: string;
	avatarUrl: string;
}

/**
 * Comment textarea with @mention autocomplete: typing @ opens account
 * suggestions, picking one inserts @username (which notifies them).
 */
function MentionTextarea({
	value,
	onChange,
	placeholder,
	autoFocus = false,
}: {
	value: string;
	onChange: (value: string) => void;
	placeholder: string;
	autoFocus?: boolean;
}) {
	const [candidates, setCandidates] = useState<MentionCandidate[]>([]);
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLTextAreaElement | null>(null);
	const requestId = useRef(0);

	const checkMention = (text: string, cursor: number) => {
		const before = text.slice(0, cursor);
		const match = before.match(/(?:^|\s)@([a-zA-Z0-9_-]*)$/);
		if (!match) {
			setOpen(false);
			return;
		}
		const term = match[1];
		const id = ++requestId.current;
		fetch(`/api/users/search?q=${encodeURIComponent(term || 'a')}`)
			.then((response) => response.json() as Promise<{ users?: MentionCandidate[] }>)
			.then((data) => {
				if (requestId.current !== id) return;
				const users = (data.users ?? []).filter((user) =>
					user.login.toLowerCase().startsWith(term.toLowerCase()),
				);
				setCandidates(users);
				setOpen(users.length > 0);
			})
			.catch(() => setOpen(false));
	};

	const pick = (candidate: MentionCandidate) => {
		const el = ref.current;
		const cursor = el?.selectionStart ?? value.length;
		const before = value.slice(0, cursor).replace(/@([a-zA-Z0-9_-]*)$/, `@${candidate.login} `);
		const next = before + value.slice(cursor);
		onChange(next);
		setOpen(false);
		requestAnimationFrame(() => {
			el?.focus();
			el?.setSelectionRange(before.length, before.length);
		});
	};

	return (
		<div className="relative">
			<textarea
				ref={ref}
				aria-label={placeholder}
				value={value}
				rows={3}
				maxLength={2000}
				placeholder={placeholder}
				autoFocus={autoFocus}
				onChange={(event) => {
					onChange(event.target.value);
					checkMention(event.target.value, event.target.selectionStart ?? 0);
				}}
				onBlur={() => setTimeout(() => setOpen(false), 150)}
				className={`${textareaClass} resize-y`}
			/>
			{open && (
				<ul
					aria-label="Mention an account"
					className="absolute left-0 top-[calc(100%+4px)] z-30 w-72 max-w-full overflow-hidden rounded-2xl border border-[#e3e0d6] bg-white py-1 shadow-lg"
				>
					{candidates.map((candidate) => (
						<li key={candidate.login}>
							<button
								type="button"
								onMouseDown={(event) => {
									event.preventDefault();
									pick(candidate);
								}}
								className="flex min-h-11 w-full items-center gap-3 px-3 text-left hover:bg-[#faf9f6]"
							>
								<Avatar name={candidate.name} avatarUrl={candidate.avatarUrl} size={28} />
								<span className="min-w-0">
									<span className="block break-words text-sm font-medium leading-tight text-[#1c1b18]">
										{candidate.name}
									</span>
									<span className="block font-mono text-[12px] text-[#6f6a61]">
										@{candidate.login}
									</span>
								</span>
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

/** Plain text with validated @mentions linked to profiles. */
function CommentBody({ comment }: { comment: EngagementComment }) {
	const mentions = new Set((comment.mentions ?? []).map((m) => m.toLowerCase()));
	const parts = comment.body.split(/(@[a-zA-Z0-9][a-zA-Z0-9_-]{2,29})/g);
	return (
		<p className="mt-2 whitespace-pre-wrap break-words text-[16px] leading-[1.65] text-[#1c1b18]">
			{parts.map((part, index) => {
				const login = part.startsWith('@') ? part.slice(1) : null;
				if (login && mentions.has(login.toLowerCase())) {
					return (
						<a
							key={index}
							href={`/users/${login}/`}
							className="font-medium text-[#0c4a32] hover:underline hover:underline-offset-4"
						>
							{part}
						</a>
					);
				}
				return <span key={index}>{part}</span>;
			})}
		</p>
	);
}

function Composer({
	user,
	placeholder,
	submitLabel,
	busy,
	onSubmit,
	onCancel,
	autoFocus = false,
}: {
	user: EngagementUser;
	placeholder: string;
	submitLabel: string;
	busy: boolean;
	onSubmit: (body: string) => Promise<boolean>;
	onCancel?: () => void;
	autoFocus?: boolean;
}) {
	const [body, setBody] = useState('');
	return (
		<div className="flex items-start gap-3">
			<Avatar name={user.name} avatarUrl={user.avatarUrl} size={36} />
			<div className="min-w-0 flex-1">
				<MentionTextarea
					value={body}
					onChange={setBody}
					placeholder={placeholder}
					autoFocus={autoFocus}
				/>
				<div className="mt-2 flex items-center justify-end gap-2">
					{onCancel && (
						<button
							type="button"
							onClick={onCancel}
							className="min-h-11 rounded-full px-4 text-sm font-medium text-[#1c1b18] hover:bg-[#f1efe9]"
						>
							Cancel
						</button>
					)}
					<button
						type="button"
						disabled={busy || !body.trim()}
						onClick={async () => {
							if (await onSubmit(body.trim())) setBody('');
						}}
						className="min-h-11 rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27] disabled:opacity-50"
					>
						{busy ? 'Posting…' : submitLabel}
					</button>
				</div>
			</div>
		</div>
	);
}

export function CommentsSection({
	postId,
	slug,
	authorLogin,
	initialComments,
	currentUser,
}: {
	postId: string;
	slug: string;
	authorLogin: string;
	initialComments: EngagementComment[];
	currentUser: EngagementUser | null;
}) {
	const [comments, setComments] = useState(initialComments);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [replyTo, setReplyTo] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [editBody, setEditBody] = useState('');

	const total = countComments(comments);
	const firstRender = useRef(true);
	useEffect(() => {
		if (firstRender.current) {
			firstRender.current = false;
			return;
		}
		broadcast({ postId, commentCount: total });
	}, [postId, total]);

	const run = async (action: () => Promise<void>): Promise<boolean> => {
		setBusy(true);
		setError(null);
		try {
			await action();
			return true;
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Request failed. Try again.');
			return false;
		} finally {
			setBusy(false);
		}
	};

	const postComment = (body: string, parentId: string | null) =>
		run(async () => {
			const data = await api<{ comment: EngagementComment }>(
				`/api/posts/${postId}/comments`,
				{ method: 'POST', body: JSON.stringify({ body, parentId }) },
			);
			setComments((current) => {
				if (!data.comment.parentId) return [...current, data.comment];
				return current.map((comment) =>
					comment.id === data.comment.parentId
						? { ...comment, replies: [...comment.replies, data.comment] }
						: comment,
				);
			});
			setReplyTo(null);
		});

	const saveEdit = (comment: EngagementComment) =>
		run(async () => {
			const data = await api<{ comment: EngagementComment }>(
				`/api/comments/${comment.id}`,
				{ method: 'PUT', body: JSON.stringify({ body: editBody.trim() }) },
			);
			const replace = (list: EngagementComment[]): EngagementComment[] =>
				list.map((item) =>
					item.id === data.comment.id
						? { ...data.comment, replies: item.replies }
						: { ...item, replies: replace(item.replies) },
				);
			setComments((current) => replace(current));
			setEditingId(null);
		});

	const removeComment = (comment: EngagementComment) => {
		if (!window.confirm('Delete this comment?')) return;
		void run(async () => {
			await api(`/api/comments/${comment.id}`, { method: 'DELETE' });
			setComments((current) =>
				current
					.map((item) => {
						if (item.id === comment.id) {
							// Placeholder only while replies remain.
							return item.replies.length > 0
								? { ...item, body: '', deleted: true }
								: null;
						}
						return {
							...item,
							replies: item.replies.filter((reply) => reply.id !== comment.id),
						};
					})
					.filter((item): item is EngagementComment => item !== null),
			);
		});
	};

	const canDelete = (comment: EngagementComment): boolean => {
		if (!currentUser) return false;
		if (comment.authorLogin.toLowerCase() === currentUser.login.toLowerCase()) return true;
		if (currentUser.role === 'admin' || currentUser.role === 'editor') return true;
		return authorLogin.toLowerCase() === currentUser.login.toLowerCase();
	};

	const renderComment = (comment: EngagementComment, topLevelId: string) => {
		if (comment.deleted) {
			return (
				<p className="py-1 italic text-[#6f6a61]">Comment removed.</p>
			);
		}
		const own =
			currentUser &&
			comment.authorLogin.toLowerCase() === currentUser.login.toLowerCase();
		return (
			<div id={`comment-${comment.id}`} className="scroll-mt-24">
				<div className="flex items-start gap-3">
					<a href={`/users/${comment.authorLogin}/`} className="shrink-0" aria-label={`Profile of ${comment.authorName}`}>
						<Avatar name={comment.authorName} avatarUrl={comment.authorAvatarUrl} size={36} />
					</a>
					<div className="min-w-0 flex-1">
						<p className="break-words font-medium leading-tight text-[#1c1b18]">
							<a
								href={`/users/${comment.authorLogin}/`}
								className="hover:underline hover:decoration-[#0c4a32] hover:underline-offset-4"
							>
								{comment.authorName}
							</a>
						</p>
						<p className="mt-0.5 font-mono text-[12px] text-[#6f6a61]">
							{formatDate(comment.createdAt)}
							{comment.updatedAt !== comment.createdAt && (
								<span className="ml-2">Edited</span>
							)}
						</p>
						{editingId === comment.id ? (
							<div className="mt-2">
								<MentionTextarea
									value={editBody}
									onChange={setEditBody}
									placeholder="Edit comment"
									autoFocus
								/>
								<div className="mt-2 flex items-center justify-end gap-2">
									<button
										type="button"
										onClick={() => setEditingId(null)}
										className="min-h-11 rounded-full px-4 text-sm font-medium text-[#1c1b18] hover:bg-[#f1efe9]"
									>
										Cancel
									</button>
									<button
										type="button"
										disabled={busy || !editBody.trim()}
										onClick={() => void saveEdit(comment)}
										className="min-h-11 rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27] disabled:opacity-50"
									>
										{busy ? 'Saving…' : 'Save'}
									</button>
								</div>
							</div>
						) : (
							<CommentBody comment={comment} />
						)}
						{editingId !== comment.id && (
							<div className="flex items-center justify-end gap-1 text-sm">
								{currentUser && (
									<button
										type="button"
										onClick={() => setReplyTo(replyTo === topLevelId ? null : topLevelId)}
										className="min-h-11 rounded-full px-3 font-medium text-[#1c1b18] hover:bg-[#f1efe9]"
									>
										Reply
									</button>
								)}
								{own && (
									<button
										type="button"
										onClick={() => {
											setEditingId(comment.id);
											setEditBody(comment.body);
										}}
										className="min-h-11 rounded-full px-3 font-medium text-[#1c1b18] hover:bg-[#f1efe9]"
									>
										Edit
									</button>
								)}
								{canDelete(comment) && (
									<button
										type="button"
										disabled={busy}
										onClick={() => removeComment(comment)}
										className="min-h-11 rounded-full px-3 font-medium text-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
									>
										Delete
									</button>
								)}
							</div>
						)}
					</div>
				</div>
			</div>
		);
	};

	const returnTo = encodeURIComponent(`/posts/${slug}/#comments`);

	return (
		<section id="comments" aria-label="Comments" className="mt-16 scroll-mt-20">
			<div className="border-b border-[#f1efe9] pb-4">
				<h2 className="font-display text-[30px] italic leading-none tracking-tight text-[#1c1b18]">
					Comments{' '}
					<span className="font-mono text-[15px] not-italic text-[#6f6a61]">{total}</span>
				</h2>
			</div>

			{error && (
				<p role="alert" className="mt-6 rounded-lg bg-[#fdf3f1] px-4 py-3 text-sm text-[#8c2b1f]">
					{error}
				</p>
			)}

			<div className="mt-6">
				{currentUser ? (
					<Composer
						user={currentUser}
						placeholder="Write a comment"
						submitLabel="Post comment"
						busy={busy}
						onSubmit={(body) => postComment(body, null)}
					/>
				) : (
					<div className="flex flex-wrap items-center justify-end gap-3">
						<a
							href={`/sign-up?return_to=${returnTo}`}
							className="flex min-h-11 items-center rounded-full px-5 text-sm font-medium text-[#1c1b18] ring-1 ring-[#e3e0d6] hover:bg-[#faf9f6]"
						>
							Create account
						</a>
						<a
							href={`/sign-in?return_to=${returnTo}`}
							className="flex min-h-11 items-center rounded-full bg-[#171717] px-5 text-sm font-medium text-white hover:bg-[#262626]"
						>
							Sign in
						</a>
					</div>
				)}
			</div>

			{comments.length === 0 ? (
				<p className="py-12 font-display text-[28px] leading-[1.15] tracking-[-0.01em] text-[#1c1b18]">
					No comments yet.
				</p>
			) : (
				<ul className="mt-4">
					{comments.map((comment) => (
						<li key={comment.id} className="border-b border-[#f1efe9] py-6">
							{renderComment(comment, comment.id)}
							{comment.replies.length > 0 && (
								<ul className="ml-6 mt-4 space-y-5 border-l border-[#f1efe9] pl-5 sm:ml-9">
									{comment.replies.map((reply) => (
										<li key={reply.id}>{renderComment(reply, comment.id)}</li>
									))}
								</ul>
							)}
							{currentUser && replyTo === comment.id && (
								<div className="ml-6 mt-4 sm:ml-9">
									<Composer
										user={currentUser}
										placeholder="Write a reply"
										submitLabel="Post reply"
										busy={busy}
										autoFocus
										onCancel={() => setReplyTo(null)}
										onSubmit={(body) => postComment(body, comment.id)}
									/>
								</div>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
