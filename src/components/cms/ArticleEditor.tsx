import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface Article {
	id: string;
	slug: string;
	title: string;
	description: string;
	contentHtml: string;
	contentJson: string | null;
	status: 'draft' | 'published';
	pubDate: string;
	createdAt: string;
	updatedAt: string;
	authorLogin: string;
}

function slugify(value: string): string {
	return value
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 120);
}

function toLocalInput(iso: string): string {
	const date = new Date(iso);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface ToolbarButtonProps {
	label: string;
	title: string;
	active?: boolean;
	disabled?: boolean;
	onClick: () => void;
}

function ToolbarButton({ label, title, active, disabled, onClick }: ToolbarButtonProps) {
	return (
		<button
			type="button"
			title={title}
			aria-label={title}
			aria-pressed={active}
			disabled={disabled}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onClick}
			className={`min-w-9 rounded-md px-2 py-1.5 text-sm transition-colors disabled:opacity-35 ${
				active ? 'bg-[#171512] text-white' : 'text-[#3d3933] hover:bg-[#f3efe6]'
			}`}
		>
			{label}
		</button>
	);
}

function Toolbar({ editor }: { editor: Editor }) {
	const [panel, setPanel] = useState<'link' | 'image' | null>(null);
	const [url, setUrl] = useState('');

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
		<div className="sticky top-0 z-10 border-y border-[#e8e2d6] bg-white/95 py-2 backdrop-blur">
			<div className="flex flex-wrap items-center gap-0.5">
				<ToolbarButton label="B" title="Tebal" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()} />
				<ToolbarButton label="I" title="Miring" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()} />
				<ToolbarButton label="U" title="Garis bawah" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()} />
				<ToolbarButton label="S" title="Coret" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()} />
				<span className="mx-1.5 h-5 w-px bg-[#e8e2d6]" aria-hidden="true" />
				<ToolbarButton label="H2" title="Judul bagian" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} />
				<ToolbarButton label="H3" title="Subjudul" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} />
				<ToolbarButton label="“ ”" title="Kutipan" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()} />
				<span className="mx-1.5 h-5 w-px bg-[#e8e2d6]" aria-hidden="true" />
				<ToolbarButton label="• —" title="Daftar poin" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()} />
				<ToolbarButton label="1. —" title="Daftar nomor" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
				<ToolbarButton label="</>" title="Blok kode" active={editor.isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()} />
				<ToolbarButton label="—" title="Garis pemisah" onClick={() => editor.chain().focus().setHorizontalRule().run()} />
				<span className="mx-1.5 h-5 w-px bg-[#e8e2d6]" aria-hidden="true" />
				<ToolbarButton label="Tautan" title="Sisipkan tautan" active={editor.isActive('link')} onClick={() => setPanel(panel === 'link' ? null : 'link')} />
				<ToolbarButton label="Gambar" title="Sisipkan gambar dari URL" onClick={() => setPanel(panel === 'image' ? null : 'image')} />
				<span className="mx-1.5 h-5 w-px bg-[#e8e2d6]" aria-hidden="true" />
				<ToolbarButton label="↩" title="Urungkan" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()} />
				<ToolbarButton label="↪" title="Ulangi" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()} />
			</div>
			{panel && (
				<div className="mt-2 flex gap-2">
					<input
						autoFocus
						value={url}
						onChange={(event) => setUrl(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter') applyPanel();
							if (event.key === 'Escape') setPanel(null);
						}}
						placeholder={panel === 'link' ? 'https://…' : 'URL gambar https://…'}
						className="min-w-0 flex-1 rounded-md border border-[#d8d1c2] px-3 py-2 text-sm outline-none focus:border-[#171512]"
					/>
					<button type="button" onClick={applyPanel} className="rounded-md bg-[#171512] px-4 py-2 text-sm font-medium text-white">
						Sisipkan
					</button>
				</div>
			)}
		</div>
	);
}

export default function ArticleEditor({ initial }: { initial: Article | null }) {
	const [title, setTitle] = useState(initial?.title ?? '');
	const [slug, setSlug] = useState(initial?.slug ?? '');
	const [slugTouched, setSlugTouched] = useState(Boolean(initial));
	const [description, setDescription] = useState(initial?.description ?? '');
	const [status, setStatus] = useState<'draft' | 'published'>(initial?.status ?? 'draft');
	const [pubDate, setPubDate] = useState(toLocalInput(initial?.pubDate ?? new Date().toISOString()));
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
			Placeholder.configure({ placeholder: 'Mulai menulis di sini…' }),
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
		if (!slugTouched) setSlug(slugify(title));
	}, [title, slugTouched]);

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
					slug,
					description,
					status: nextStatus,
					pubDate: new Date(pubDate).toISOString(),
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
			setMessage('Draf tersimpan.');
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
		<div className="mx-auto grid w-full max-w-6xl gap-10 px-5 pb-24 pt-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:px-8">
			<section aria-label="Editor artikel" className="min-w-0">
				<a href="/admin" className="text-sm text-[#6f6a61] underline-offset-4 hover:text-[#171512] hover:underline">
					Kembali ke daftar artikel
				</a>
				<textarea
					value={title}
					onChange={(event) => {
						setTitle(event.target.value);
						setDirty(true);
					}}
					rows={2}
					placeholder="Judul artikel"
					aria-label="Judul artikel"
					className="mt-6 w-full resize-none bg-transparent font-serif text-4xl font-medium leading-[1.08] tracking-[-0.01em] text-[#171512] outline-none placeholder:text-[#c9c2b2] sm:text-5xl"
				/>
				<textarea
					value={description}
					onChange={(event) => {
						setDescription(event.target.value);
						setDirty(true);
					}}
					rows={2}
					placeholder="Ringkasan singkat untuk daftar artikel dan hasil pencarian…"
					aria-label="Deskripsi artikel"
					className="mt-3 w-full resize-none bg-transparent text-lg leading-relaxed text-[#55504a] outline-none placeholder:text-[#c9c2b2]"
				/>
				<div className="mt-6">{editor && <Toolbar editor={editor} />}</div>
				<div className="pt-6">
					<EditorContent editor={editor} />
				</div>
				<p className="mt-8 text-sm text-[#8a857a]">
					{wordCount.toLocaleString('id-ID')} kata
					{dirty ? ' · ada perubahan belum disimpan' : ''}
				</p>
			</section>

			<aside aria-label="Pengaturan artikel" className="lg:sticky lg:top-8 lg:self-start">
				<div className="border-t-2 border-[#171512] pt-5">
					<h2 className="font-serif text-xl font-medium text-[#171512]">
						{initial ? 'Pengaturan' : 'Artikel baru'}
					</h2>

					<label className="mt-6 block text-sm font-medium text-[#3d3933]" htmlFor="cms-status">
						Status
					</label>
					<select
						id="cms-status"
						value={status}
						onChange={(event) => {
							setStatus(event.target.value as 'draft' | 'published');
							setDirty(true);
						}}
						className="mt-1.5 w-full rounded-md border border-[#d8d1c2] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#171512]"
					>
						<option value="draft">Draf, belum tampil</option>
						<option value="published">Terbit di blog</option>
					</select>

					<label className="mt-5 block text-sm font-medium text-[#3d3933]" htmlFor="cms-slug">
						Alamat artikel
					</label>
					<div className="mt-1.5 flex items-center rounded-md border border-[#d8d1c2] px-3 focus-within:border-[#171512]">
						<span className="shrink-0 text-sm text-[#8a857a]">/blog/</span>
						<input
							id="cms-slug"
							value={slug}
							onChange={(event) => {
								setSlug(slugify(event.target.value));
								setSlugTouched(true);
								setDirty(true);
							}}
							className="min-w-0 flex-1 py-2.5 text-sm outline-none"
						/>
					</div>

					<label className="mt-5 block text-sm font-medium text-[#3d3933]" htmlFor="cms-date">
						Tanggal terbit
					</label>
					<input
						id="cms-date"
						type="datetime-local"
						value={pubDate}
						onChange={(event) => {
							setPubDate(event.target.value);
							setDirty(true);
						}}
						className="mt-1.5 w-full rounded-md border border-[#d8d1c2] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#171512]"
					/>

					{error && (
						<p role="alert" className="mt-5 border-l-2 border-[#b33a2b] bg-[#fdf3f1] px-3 py-2.5 text-sm text-[#8c2b1f]">
							{error}
						</p>
					)}
					{message && (
						<p role="status" className="mt-5 border-l-2 border-[#1b4d3e] bg-[#f2f7f4] px-3 py-2.5 text-sm text-[#1b4d3e]">
							{message}
						</p>
					)}

					<button
						type="button"
						disabled={saving}
						onClick={() => void save(status)}
						className="mt-6 w-full rounded-md bg-[#b33a2b] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#9c3124] disabled:opacity-50"
					>
						{saving ? 'Menyimpan…' : status === 'published' ? 'Terbitkan artikel' : 'Simpan draf'}
					</button>
					{status === 'draft' && (
						<button
							type="button"
							disabled={saving}
							onClick={() => void save('published')}
							className="mt-2 w-full rounded-md border border-[#171512] px-4 py-3 text-sm font-semibold text-[#171512] transition-colors hover:bg-[#171512] hover:text-white disabled:opacity-50"
						>
							Simpan dan terbitkan
						</button>
					)}
					<p className="mt-3 text-center text-xs text-[#8a857a]">Ctrl/⌘ + S untuk menyimpan</p>

					{initial && status === 'published' && (
						<a
							href={`/blog/${slug}/`}
							target="_blank"
							rel="noreferrer"
							className="mt-6 block text-center text-sm font-medium text-[#171512] underline underline-offset-4"
						>
							Lihat artikel di blog
						</a>
					)}

					{initial && (
						<div className="mt-10 border-t border-[#e8e2d6] pt-5">
							{confirmDelete ? (
								<div>
									<p className="text-sm leading-relaxed text-[#3d3933]">
										Hapus “{initial.title}” selamanya? Tindakan ini tidak bisa dibatalkan.
									</p>
									<div className="mt-3 flex gap-2">
										<button
											type="button"
											disabled={deleting}
											onClick={() => void remove()}
											className="flex-1 rounded-md bg-[#8c2b1f] px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
										>
											{deleting ? 'Menghapus…' : 'Ya, hapus'}
										</button>
										<button
											type="button"
											onClick={() => setConfirmDelete(false)}
											className="flex-1 rounded-md border border-[#d8d1c2] px-3 py-2.5 text-sm font-medium"
										>
											Batal
										</button>
									</div>
								</div>
							) : (
								<button
									type="button"
									onClick={() => setConfirmDelete(true)}
									className="text-sm font-medium text-[#8c2b1f] underline-offset-4 hover:underline"
								>
									Hapus artikel ini
								</button>
							)}
						</div>
					)}
				</div>
			</aside>
		</div>
	);
}
