import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import type { EditorHandle } from './TipTapField';
import type { Article, CmsUser } from './types';

export type { Article, CmsUser } from './types';

interface TipTapFieldProps {
	initialContent: unknown;
	onReady: (handle: EditorHandle) => void;
	onUpdate: (wordCount: number, html: string) => void;
	toolbarSlot: HTMLElement | null;
	toolbarActive: boolean;
}

function countWords(html: string): number {
	const text = html
		.replace(/<[^>]*>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return text ? text.split(/\s+/).length : 0;
}

/**
 * Editor shell. This component is server-rendered: the first paint is the
 * real title and article content as static markup in the exact editor
 * layout. The TipTap chunk is dynamically imported after mount and swaps
 * in over the static preview, so there is no empty flash or layout shift.
 */
export default function ArticleEditor({
	initial,
	user,
	savedNotice = false,
}: {
	initial: Article | null;
	user: CmsUser;
	savedNotice?: boolean;
}) {
	const [title, setTitle] = useState(initial?.title ?? '');
	const [slug, setSlug] = useState(initial?.slug ?? '');
	const [status, setStatus] = useState<'draft' | 'published'>(initial?.status ?? 'draft');
	const [saving, setSaving] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [message, setMessage] = useState<string | null>(
		savedNotice
			? initial?.status === 'published'
				? 'Published. The story is now live on the blog.'
				: 'Draft saved.'
			: null,
	);
	const [error, setError] = useState<string | null>(null);
	// Dirty is derived by comparing against the last saved snapshot, not
	// a one-way flag: undoing back to the saved text (or typing and
	// deleting) must clear it, or the leave-site prompt fires on every
	// navigation. The body baseline is captured when TipTap mounts,
	// because its normalised HTML differs from the stored form.
	const [baseline, setBaseline] = useState<{ title: string; html: string | null }>({
		title: initial?.title ?? '',
		html: null,
	});
	const [bodyHtml, setBodyHtml] = useState<string | null>(null);
	const dirty =
		title !== baseline.title ||
		(bodyHtml !== null && baseline.html !== null && bodyHtml !== baseline.html);
	// Intentional redirects (after creating or deleting a story) must
	// never trigger the leave-site prompt.
	const navigatingRef = useRef(false);
	const [wordCount, setWordCount] = useState(() => countWords(initial?.contentHtml ?? ''));
	const [Field, setField] = useState<ComponentType<TipTapFieldProps> | null>(null);
	const [editorReady, setEditorReady] = useState(false);
	const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
	const handleRef = useRef<EditorHandle | null>(null);
	const saveRef = useRef<() => void>(() => {});

	const initialContent = useMemo(() => {
		if (initial?.contentJson) {
			try {
				return JSON.parse(initial.contentJson) as unknown;
			} catch {
				return initial.contentHtml;
			}
		}
		return initial?.contentHtml ?? '';
	}, [initial]);

	// Lazy-load TipTap after mount; until then the static preview below is
	// what the reader (and the server-rendered HTML) already shows.
	useEffect(() => {
		let cancelled = false;
		void import('./TipTapField').then((mod) => {
			if (!cancelled) setField(() => mod.default as ComponentType<TipTapFieldProps>);
		});
		return () => {
			cancelled = true;
		};
	}, []);

	const handleReady = useCallback((handle: EditorHandle) => {
		handleRef.current = handle;
		setEditorReady(true);
		setBaseline((current) =>
			current.html === null ? { ...current, html: handle.getHTML() } : current,
		);
	}, []);

	const handleUpdate = useCallback((words: number, html: string) => {
		setWordCount(words);
		setBodyHtml(html);
	}, []);

	useEffect(() => {
		if (dirty) setMessage(null);
	}, [dirty]);

	useEffect(() => {
		if (!dirty) return;
		const warn = (event: BeforeUnloadEvent) => {
			if (!navigatingRef.current) event.preventDefault();
		};
		window.addEventListener('beforeunload', warn);
		return () => window.removeEventListener('beforeunload', warn);
	}, [dirty]);

	const save = async (nextStatus: 'draft' | 'published') => {
		if (saving) return;
		if (!title.trim()) {
			setError('A title is required before saving.');
			return;
		}
		setSaving(true);
		setError(null);
		setMessage(null);
		try {
			const handle = handleRef.current;
			// Before TipTap mounts, fall back to the stored content so a
			// title-only edit can still save.
			const contentHtml = handle ? handle.getHTML() : (initial?.contentHtml ?? '');
			const response = await fetch(initial ? `/api/posts/${initial.id}` : '/api/posts', {
				method: initial ? 'PUT' : 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					title,
					status: nextStatus,
					contentHtml,
					contentJson: handle
						? JSON.stringify(handle.getJSON())
						: (initial?.contentJson ?? null),
				}),
			});
			const data = (await response.json().catch(() => ({}))) as {
				post?: Article;
				error?: string;
			};
			if (!response.ok || !data.post) throw new Error(data.error ?? 'Failed to save the story.');
			setStatus(data.post.status);
			setSlug(data.post.slug);
			setBaseline({ title, html: contentHtml });
			setBodyHtml(contentHtml);
			if (!initial) {
				navigatingRef.current = true;
				window.location.replace(`/dashboard/edit/${data.post.id}?saved=1`);
				return;
			}
			setMessage(
				data.post.status === 'published'
					? 'Published. The story is now live on the blog.'
					: 'Draft saved.',
			);
		} catch (saveError) {
			setError(saveError instanceof Error ? saveError.message : 'Failed to save the story.');
		} finally {
			setSaving(false);
		}
	};
	saveRef.current = () => void save(status);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
				event.preventDefault();
				saveRef.current();
			}
		};
		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	}, []);

	const remove = async () => {
		if (!initial || deleting) return;
		setDeleting(true);
		setError(null);
		try {
			const response = await fetch(`/api/posts/${initial.id}`, { method: 'DELETE' });
			const data = (await response.json().catch(() => ({}))) as { error?: string };
			if (!response.ok) throw new Error(data.error ?? 'Failed to delete the story.');
			navigatingRef.current = true;
			window.location.replace('/dashboard?deleted=1');
		} catch (deleteError) {
			setError(deleteError instanceof Error ? deleteError.message : 'Failed to delete the story.');
			setDeleting(false);
		}
	};

	return (
		<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
			<div className="py-4">
				<div role="status" aria-live="polite">
					<p className="text-sm font-medium text-[#1c1b18]">
						{status === 'published' ? 'Published' : 'Draft'}
					</p>
					{dirty && <p className="text-sm text-[#6f6a61]">Unsaved</p>}
				</div>
				<div className="mt-3 flex flex-wrap items-center justify-end gap-2">
					<button
						type="button"
						disabled={saving}
						onClick={() => void save('draft')}
						className="min-h-11 rounded-full px-4 text-sm font-medium text-[#1c1b18] ring-1 ring-[#1c1b18] hover:bg-[#f1efe9] disabled:opacity-50"
					>
						{saving ? 'Saving…' : status === 'published' ? 'Move to draft' : 'Save draft'}
					</button>
					<button
						type="button"
						disabled={saving}
						onClick={() => void save('published')}
						className="min-h-11 rounded-full bg-[#0c4a32] px-4 text-sm font-medium text-white hover:bg-[#093a27] disabled:opacity-50"
					>
						{saving ? 'Saving…' : status === 'published' ? 'Save' : 'Publish'}
					</button>
				</div>
			</div>

			{/* Desktop toolbar: one multifunction black bar, sticky directly
			    under the navbar and aligned to the writing column. No
			    selection bubble anywhere. The shell reserves the bar's
			    exact height with a placeholder pill so the SSR first paint
			    does not shift when TipTap portals the real toolbar in.
			    Below lg the slot is hidden and the bottom bar is the
			    toolbar instead. */}
			<div
				ref={setToolbarSlot}
				className="sticky top-14 z-30 mx-auto hidden w-full max-w-[680px] bg-white/95 py-2 backdrop-blur lg:block"
			>
				{!editorReady && (
					<div aria-hidden="true" className="h-[52px] rounded-full bg-[#0a2e20] shadow-lg" />
				)}
			</div>

			{error && (
				<p role="alert" className="mb-4 rounded-lg bg-[#fdf3f1] px-4 py-3 text-sm text-[#8c2b1f]">
					{error}
				</p>
			)}
			{message && (
				<p role="status" aria-live="polite" className="mb-4 rounded-lg bg-[#e8f0ea] px-4 py-3 text-sm text-[#093a27]">
					{message}
					{status === 'published' && slug && (
						<>
							{' '}
							<a href={`/posts/${slug}/`} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
								View story
							</a>
						</>
					)}
				</p>
			)}

			<section
				aria-label="Story editor"
				className="editor-surface mx-auto max-w-[680px] pt-4 sm:pt-8"
				onContextMenu={(event) => {
					// The black toolbar owns copy/cut/paste/select-all here, so
					// the native long-press / right-click menu is suppressed
					// on the title and body. Form fields (caption, language
					// selector, link and image panels) keep native behavior:
					// pasting a URL into them is exactly where the native
					// menu is useful and our toolbar does not reach.
					const target = event.target as HTMLElement;
					if (target.closest('input, textarea:not([aria-label="Story title"]), select')) {
						return;
					}
					event.preventDefault();
				}}
			>
				<textarea
					value={title}
					onChange={(event) => setTitle(event.target.value)}
					rows={2}
					placeholder="Title"
					aria-label="Story title"
					className="field-inner auto-grow w-full resize-none bg-transparent font-display text-[38px] leading-[1.12] tracking-[-0.01em] text-[#1c1b18] outline-none placeholder:text-[#b5b0a4] sm:text-[48px]"
				/>
				<div className="relative mt-8">
					{Field ? (
						<div
							className={editorReady ? undefined : 'pointer-events-none absolute inset-x-0 top-0 opacity-0'}
							aria-hidden={!editorReady}
						>
							<Field
								initialContent={initialContent}
								onReady={handleReady}
								onUpdate={handleUpdate}
								toolbarSlot={toolbarSlot}
								toolbarActive={editorReady}
							/>
						</div>
					) : null}
					{!editorReady && (
						<div
							className="article-body min-h-[46vh]"
							aria-label="Story body"
							aria-busy="true"
							// Stored content is sanitised server-side on save. The
							// preview is the server-rendered form (highlighted code,
							// KaTeX math); contentHtml itself stays the storage form
							// TipTap parses, so rendered markup never round-trips.
							dangerouslySetInnerHTML={{
								__html:
									initial?.contentHtml && initial.contentHtml.trim() !== '<p></p>'
										? (initial.contentHtmlPreview ?? initial.contentHtml)
										: '<p><span style="color:#b5b0a4">Tell your story</span></p>',
							}}
						/>
					)}
				</div>

				<p className="mt-10 border-t border-[#f1efe9] pt-4 text-sm text-[#6f6a61]">
					{wordCount.toLocaleString('en-US')} words
				</p>
				{initial && (
					<div className="mt-10 border-t border-[#f1efe9] pt-5">
						{confirmDelete ? (
							<div>
								<p className="text-sm leading-relaxed text-[#1c1b18]">
									Delete “{initial.title}” permanently? This can't be undone.
								</p>
								<div className="mt-3 flex justify-end gap-2">
									<button
										type="button"
										disabled={deleting}
										onClick={() => void remove()}
										className="min-h-11 rounded-full bg-[#c0392b] px-5 text-sm font-medium text-white disabled:opacity-50"
									>
										{deleting ? 'Deleting…' : 'Yes, delete'}
									</button>
									<button
										type="button"
										onClick={() => setConfirmDelete(false)}
										className="min-h-11 rounded-full px-5 text-sm font-medium text-[#1c1b18] ring-1 ring-[#e3e0d6] hover:bg-[#f1efe9]"
									>
										Cancel
									</button>
								</div>
							</div>
						) : (
							<button
								type="button"
								onClick={() => setConfirmDelete(true)}
								className="ml-auto block min-h-11 text-sm font-medium text-[#c0392b] hover:underline"
							>
								Delete this story
							</button>
						)}
					</div>
				)}
				<span className="sr-only">Editor for {user.name}</span>
			</section>
		</main>
	);
}
