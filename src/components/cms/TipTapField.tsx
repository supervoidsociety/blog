// The TipTap editor itself. This module is only ever loaded through a
// dynamic import from ArticleEditor, so stories/users/settings never pay
// for the TipTap chunk and the server-rendered first paint stays static
// title + content markup until this mounts.
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { BubbleMenu, FloatingMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState } from 'react';

export interface EditorHandle {
	getHTML: () => string;
	getJSON: () => unknown;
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

export default function TipTapField({
	initialContent,
	onReady,
	onUpdate,
}: {
	initialContent: unknown;
	onReady: (handle: EditorHandle) => void;
	onUpdate: (wordCount: number, dirty: boolean) => void;
}) {
	const callbacks = useRef({ onReady, onUpdate });
	callbacks.current = { onReady, onUpdate };

	const editor = useEditor({
		extensions: [
			StarterKit.configure({
				heading: { levels: [2, 3, 4] },
				link: { openOnClick: false, autolink: true },
			}),
			Image,
			Placeholder.configure({ placeholder: 'Ceritakan…' }),
		],
		content: initialContent as never,
		immediatelyRender: false,
		editorProps: {
			attributes: {
				class: 'article-body min-h-[46vh] outline-none',
				'aria-label': 'Isi artikel',
			},
		},
		onUpdate: ({ editor: current }) => {
			const text = current.getText().trim();
			callbacks.current.onUpdate(text ? text.split(/\s+/).length : 0, true);
		},
		onCreate: ({ editor: current }) => {
			const text = current.getText().trim();
			callbacks.current.onUpdate(text ? text.split(/\s+/).length : 0, false);
		},
	});

	useEffect(() => {
		if (!editor) return;
		callbacks.current.onReady({
			getHTML: () => editor.getHTML(),
			getJSON: () => editor.getJSON(),
		});
	}, [editor]);

	return (
		<>
			{editor && <SelectionToolbar editor={editor} />}
			{editor && <InsertMenu editor={editor} />}
			<EditorContent editor={editor} />
		</>
	);
}
