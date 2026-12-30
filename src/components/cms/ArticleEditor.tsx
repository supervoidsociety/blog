import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { BubbleMenu, FloatingMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface Article {
	id: string;
	slug: string;
	title: string;
	excerpt: string;
	imageUrl: string;
	contentHtml: string;
	contentJson: string | null;
	status: 'draft' | 'published';
	pubDate: string;
	createdAt: string;
	updatedAt: string;
	authorLogin: string;
	readingMinutes: number;
}

export interface CmsUser {
	login: string;
	name: string;
	avatarUrl: string;
	bio: string;
	role: 'admin' | 'editor' | 'author';
}

interface BubbleButtonProps {
	label: string;
	title: string;
	active?: boolean;
	disabled?: boolean;
	onClick: () => void;
}

function BubbleButton({ label, title, active, disabled, onClick }: BubbleButtonProps) {
	return (
		<button
			type="button"
			title={title}
			aria-label={title}
			aria-pressed={active}
			disabled={disabled}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onClick}
			className={`flex min-h-11 min-w-10 items-center justify-center rounded-full px-2 text-sm transition-colors disabled:opacity-35 ${
				active ? 'text-[#7ee787]' : 'text-white hover:text-[#b3e6b1]'
			}`}
		>
			{label}
		</button>
	);
}

function SelectionToolbar({ editor }: { editor: Editor }) {
	const [panel, setPanel] = useState<'link' | 'image' | null>(null);
	const [url, setUrl] = useState('');
	const panelRef = useRef<'link' | 'image' | null>(null);
	panelRef.current = panel;

	const applyPanel = () => {
		const value = url.trim();
		if (!value) return;
		if (panel === 'link') {
			editor.chain().focus().extendMarkRange('link').setLink({ href: value }).run();
		} else if (panel === 'image') {
			editor.chain().focus().setImage({ src: value, alt: '' }).run();
		}
		setUrl('');
		setPanel(null);
	};

	return (
		<BubbleMenu
			editor={editor}
			shouldShow={({ editor: current, from, to }) =>
				panelRef.current !== null || (current.isFocused && from !== to)
			}
			className="z-30"
		>
			<div className="max-w-[calc(100vw-24px)] rounded-full bg-[#242424] px-2 py-1 shadow-lg">
				{panel ? (
					<div className="flex items-center gap-1 py-1">
						<input
							autoFocus
							value={url}
							onChange={(event) => setUrl(event.target.value)}
							onKeyDown={(event) => {
								if (event.key === 'Enter') applyPanel();
								if (event.key === 'Escape') setPanel(null);
							}}
							placeholder={panel === 'link' ? 'Tempel atau ketik tautan…' : 'URL gambar https://…'}
							aria-label={panel === 'link' ? 'URL tautan' : 'URL gambar'}
							className="field-inner min-h-11 w-52 min-w-0 rounded-full bg-transparent px-3 text-sm text-white outline-none placeholder:text-[#b3b3b1] sm:w-64"
						/>
						<button
							type="button"
							onMouseDown={(event) => event.preventDefault()}
							onClick={applyPanel}
							className="min-h-11 shrink-0 rounded-full bg-[#1a8917] px-4 text-sm font-medium text-white hover:bg-[#156d12]"
						>
							Sisipkan
						</button>
						<button
							type="button"
							aria-label="Batal"
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => setPanel(null)}
							className="flex min-h-11 min-w-10 items-center justify-center rounded-full text-white"
						>
							×
						</button>
					</div>
				) : (
					<div className="flex flex-wrap items-center justify-center">
						<BubbleButton label="B" title="Tebal" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()} />
						<BubbleButton label="I" title="Miring" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()} />
						<BubbleButton label="U" title="Garis bawah" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()} />
						<BubbleButton label="S" title="Coret" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()} />
						<span className="mx-1 h-5 w-px bg-white/25" aria-hidden="true" />
						<BubbleButton label="Tautan" title="Sisipkan tautan" active={editor.isActive('link')} onClick={() => setPanel('link')} />
						<BubbleButton label="H2" title="Judul bagian" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} />
						<BubbleButton label="H3" title="Subjudul" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} />
						<BubbleButton label="“ ”" title="Kutipan" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()} />
						<span className="mx-1 h-5 w-px bg-white/25" aria-hidden="true" />
						<BubbleButton label="• —" title="Daftar poin" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()} />
						<BubbleButton label="1. —" title="Daftar nomor" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
						<BubbleButton label="</>" title="Blok kode" active={editor.isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()} />
						<BubbleButton label="Gambar" title="Sisipkan gambar dari URL" onClick={() => setPanel('image')} />
					</div>
				)}
			</div>
		</BubbleMenu>
	);
}

function InsertMenu({ editor }: { editor: Editor }) {
	const [open, setOpen] = useState(false);
	const [imageUrl, setImageUrl] = useState<string | null>(null);

	const insertImage = () => {
		const value = (imageUrl ?? '').trim();
		if (!value) return;
		editor.chain().focus().setImage({ src: value, alt: '' }).run();
		setImageUrl(null);
		setOpen(false);
	};

	return (
		<FloatingMenu editor={editor} className="z-20">
			<div className="flex items-center gap-1">
				<button
					type="button"
					aria-label="Sisipkan blok"
					aria-expanded={open}
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => {
						setOpen(!open);
						setImageUrl(null);
					}}
					className={`flex h-9 w-9 items-center justify-center rounded-full border text-xl leading-none transition-transform ${
						open
							? 'rotate-45 border-[#242424] text-[#242424]'
							: 'border-[#b3b3b1] text-[#6b6b6b] hover:border-[#242424] hover:text-[#242424]'
					}`}
				>
					+
				</button>
				{open && imageUrl === null && (
					<div className="flex items-center gap-1 rounded-full bg-white py-1 pl-1 pr-2 shadow-md ring-1 ring-[#e6e6e6]">
						<button
							type="button"
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => setImageUrl('')}
							className="min-h-11 rounded-full px-3 text-sm text-[#242424] hover:bg-[#f2f2f2]"
						>
							Gambar
						</button>
						<button
							type="button"
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => {
								editor.chain().focus().setHorizontalRule().run();
								setOpen(false);
							}}
							className="min-h-11 rounded-full px-3 text-sm text-[#242424] hover:bg-[#f2f2f2]"
						>
							Pemisah
						</button>
						<button
							type="button"
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => {
								editor.chain().focus().toggleCodeBlock().run();
								setOpen(false);
							}}
							className="min-h-11 rounded-full px-3 text-sm text-[#242424] hover:bg-[#f2f2f2]"
						>
							Kode
						</button>
					</div>
				)}
				{open && imageUrl !== null && (
					<div className="flex items-center gap-1 rounded-full bg-[#242424] p-1 shadow-lg">
						<input
							autoFocus
							value={imageUrl}
							onChange={(event) => setImageUrl(event.target.value)}
							onKeyDown={(event) => {
								if (event.key === 'Enter') insertImage();
								if (event.key === 'Escape') setImageUrl(null);
							}}
							placeholder="URL gambar https://…"
							aria-label="URL gambar"
							className="field-inner min-h-11 w-52 min-w-0 rounded-full bg-transparent px-3 text-sm text-white outline-none placeholder:text-[#b3b3b1]"
						/>
						<button
							type="button"
							onMouseDown={(event) => event.preventDefault()}
							onClick={insertImage}
							className="min-h-11 shrink-0 rounded-full bg-[#1a8917] px-4 text-sm font-medium text-white hover:bg-[#156d12]"
						>
							Sisipkan
						</button>
					</div>
				)}
			</div>
		</FloatingMenu>
	);
}

export default function ArticleEditor({
	initial,
	user,
}: {
	initial: Article | null;
	user: CmsUser;
}) {
	const [title, setTitle] = useState(initial?.title ?? '');
	const [slug, setSlug] = useState(initial?.slug ?? '');
	const [status, setStatus] = useState<'draft' | 'published'>(initial?.status ?? 'draft');
	const [saving, setSaving] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [dirty, setDirty] = useState(false);
	const [wordCount, setWordCount] = useState(0);
	const saveRef = useRef<() => void>(() => {});

	const initialContent = useMemo(() => {
		if (initial?.contentJson) {
			try {
				return JSON.parse(initial.contentJson);
			} catch {
				return initial.contentHtml;
			}
		}
		return initial?.contentHtml ?? '';
	}, [initial]);

	const editor = useEditor({
		extensions: [
			StarterKit.configure({
				heading: { levels: [2, 3, 4] },
				link: { openOnClick: false, autolink: true },
			}),
			Image,
			Placeholder.configure({ placeholder: 'Ceritakan…' }),
		],
		content: initialContent,
		immediatelyRender: false,
		editorProps: {
			attributes: {
				class: 'article-body min-h-[46vh] outline-none',
				'aria-label': 'Isi artikel',
			},
		},
		onUpdate: ({ editor: current }) => {
			setDirty(true);
			setMessage(null);
			const text = current.getText().trim();
			setWordCount(text ? text.split(/\s+/).length : 0);
		},
		onCreate: ({ editor: current }) => {
			const text = current.getText().trim();
			setWordCount(text ? text.split(/\s+/).length : 0);
		},
	});

	useEffect(() => {
		if (!dirty) return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener('beforeunload', warn);
		return () => window.removeEventListener('beforeunload', warn);
	}, [dirty]);

	const save = async (nextStatus: 'draft' | 'published') => {
		if (!editor || saving) return;
		if (!title.trim()) {
			setError('Judul wajib diisi sebelum menyimpan.');
			return;
		}
		setSaving(true);
		setError(null);
		setMessage(null);
		try {
			const response = await fetch(initial ? `/api/posts/${initial.id}` : '/api/posts', {
				method: initial ? 'PUT' : 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					title,
					status: nextStatus,
					contentHtml: editor.getHTML(),
					contentJson: JSON.stringify(editor.getJSON()),
				}),
			});
			const data = (await response.json().catch(() => ({}))) as {
				post?: Article;
				error?: string;
			};
			if (!response.ok || !data.post) throw new Error(data.error ?? 'Artikel gagal disimpan.');
			setStatus(data.post.status);
			setSlug(data.post.slug);
			setDirty(false);
			if (!initial) {
				window.location.replace(`/admin/edit/${data.post.id}?tersimpan=1`);
				return;
			}
			setMessage(
				data.post.status === 'published'
					? 'Terbit. Artikel sudah tampil di blog.'
					: 'Draf tersimpan.',
			);
		} catch (saveError) {
			setError(saveError instanceof Error ? saveError.message : 'Artikel gagal disimpan.');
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

	useEffect(() => {
		if (new URLSearchParams(window.location.search).has('tersimpan')) {
			setMessage(
				initial?.status === 'published'
					? 'Terbit. Artikel sudah tampil di blog.'
					: 'Draf tersimpan.',
			);
		}
	}, []);

	const remove = async () => {
		if (!initial || deleting) return;
		setDeleting(true);
		setError(null);
		try {
			const response = await fetch(`/api/posts/${initial.id}`, { method: 'DELETE' });
			const data = (await response.json().catch(() => ({}))) as { error?: string };
			if (!response.ok) throw new Error(data.error ?? 'Artikel gagal dihapus.');
			window.location.replace('/admin?terhapus=1');
		} catch (deleteError) {
			setError(deleteError instanceof Error ? deleteError.message : 'Artikel gagal dihapus.');
			setDeleting(false);
		}
	};

	return (
		<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-4">
				<span className="text-sm text-[#6b6b6b]" role="status" aria-live="polite">
					{status === 'published' ? 'Terbit' : 'Draf'}
					{dirty ? ', belum disimpan' : ''}
				</span>
				<div className="ml-auto flex items-center gap-2">
					<button
						type="button"
						disabled={saving}
						onClick={() => void save('draft')}
						className="min-h-11 rounded-full px-4 text-sm font-medium text-[#242424] ring-1 ring-[#242424] hover:bg-[#f2f2f2] disabled:opacity-50"
					>
						{saving ? 'Menyimpan…' : status === 'published' ? 'Jadikan draf' : 'Simpan draf'}
					</button>
					<button
						type="button"
						disabled={saving}
						onClick={() => void save('published')}
						className="min-h-11 rounded-full bg-[#1a8917] px-4 text-sm font-medium text-white hover:bg-[#156d12] disabled:opacity-50"
					>
						{saving ? 'Menyimpan…' : status === 'published' ? 'Simpan' : 'Terbitkan'}
					</button>
				</div>
			</div>

			{error && (
				<p role="alert" className="mb-4 rounded-lg bg-[#fdf3f1] px-4 py-3 text-sm text-[#8c2b1f]">
					{error}
				</p>
			)}
			{message && (
				<p role="status" aria-live="polite" className="mb-4 rounded-lg bg-[#eef7ee] px-4 py-3 text-sm text-[#156d12]">
					{message}
					{status === 'published' && slug && (
						<>
							{' '}
							<a href={`/posts/${slug}/`} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
								Lihat artikel
							</a>
						</>
					)}
				</p>
			)}

			<section aria-label="Editor artikel" className="mx-auto max-w-[680px] pt-4 sm:pt-8">
				<textarea
					value={title}
					onChange={(event) => {
						setTitle(event.target.value);
						setDirty(true);
					}}
					rows={2}
					placeholder="Judul"
					aria-label="Judul artikel"
					className="field-inner auto-grow w-full resize-none bg-transparent text-[32px] font-bold leading-[1.15] tracking-[-0.02em] text-[#242424] outline-none placeholder:text-[#b3b3b1] sm:text-[42px]"
				/>
				<div className="relative mt-8">
					{editor && <SelectionToolbar editor={editor} />}
					{editor && <InsertMenu editor={editor} />}
					<EditorContent editor={editor} />
				</div>

				<p className="mt-10 border-t border-[#f2f2f2] pt-4 text-sm text-[#6b6b6b]">
					{wordCount.toLocaleString('id-ID')} kata, {Math.max(1, Math.round(wordCount / 200))} mnt baca
					<span className="hidden sm:inline">. Ctrl/⌘ + S untuk menyimpan, seleksi teks untuk memformat.</span>
				</p>
				{initial && (
					<div className="mt-10 border-t border-[#f2f2f2] pt-5">
						{confirmDelete ? (
							<div>
								<p className="text-sm leading-relaxed text-[#242424]">
									Hapus “{initial.title}” selamanya? Tindakan ini tidak bisa dibatalkan.
								</p>
								<div className="mt-3 flex gap-2">
									<button
										type="button"
										disabled={deleting}
										onClick={() => void remove()}
										className="min-h-11 rounded-full bg-[#c0392b] px-5 text-sm font-medium text-white disabled:opacity-50"
									>
										{deleting ? 'Menghapus…' : 'Ya, hapus'}
									</button>
									<button
										type="button"
										onClick={() => setConfirmDelete(false)}
										className="min-h-11 rounded-full px-5 text-sm font-medium text-[#242424] ring-1 ring-[#e6e6e6] hover:bg-[#f2f2f2]"
									>
										Batal
									</button>
								</div>
							</div>
						) : (
							<button
								type="button"
								onClick={() => setConfirmDelete(true)}
								className="min-h-11 text-sm font-medium text-[#c0392b] hover:underline"
							>
								Hapus artikel ini
							</button>
						)}
					</div>
				)}
			</section>
		</main>
	);
}
