// The TipTap editor itself. This module is only ever loaded through a
// dynamic import from ArticleEditor, so stories/users/settings never pay
// for the TipTap chunk and the server-rendered first paint stays static
// title + content markup until this mounts.
//
// Writing surface rules (Mark): feels like Medium - quiet page, ghost
// placeholders, dark pill bubble toolbar with clear icons on selection,
// a "+" insert menu in the gutter on empty lines, a real code block with
// syntax highlighting and a language selector, and a sticky formatting
// bar on mobile. Editor typography is the published article typography
// (shared .article-body CSS).
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import {
	EditorContent,
	NodeViewContent,
	NodeViewWrapper,
	ReactNodeViewRenderer,
	useEditor,
	type Editor,
	type NodeViewProps,
} from '@tiptap/react';
import { BubbleMenu, FloatingMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import {
	Bold,
	Code,
	Heading2,
	Heading3,
	Image as ImageIcon,
	Italic,
	Link2,
	List,
	ListOrdered,
	Minus,
	Plus,
	SquareCode,
	Strikethrough,
	TextQuote,
	Underline,
	Unlink,
	X,
	type LucideIcon,
} from 'lucide-react';
import { useEffect, useReducer, useRef, useState } from 'react';
import { CODE_LANGUAGES, lowlight, normalizeLanguage } from '../../lib/codeHighlight';

export interface EditorHandle {
	getHTML: () => string;
	getJSON: () => unknown;
}

// ------------------------------------------------------------ code block ---

function CodeBlockView({ node, updateAttributes }: NodeViewProps) {
	const language = normalizeLanguage(node.attrs.language as string | null);
	return (
		<NodeViewWrapper className="code-block">
			<select
				contentEditable={false}
				aria-label="Bahasa kode"
				title="Bahasa kode"
				value={language}
				onChange={(event) =>
					updateAttributes({ language: event.target.value || null })
				}
				onMouseDown={(event) => event.stopPropagation()}
			>
				{CODE_LANGUAGES.map((lang) => (
					<option key={lang.value} value={lang.value}>
						{lang.label}
					</option>
				))}
			</select>
			<pre spellCheck={false}>
				<NodeViewContent as={'code' as 'div'} className="hljs" />
			</pre>
		</NodeViewWrapper>
	);
}

const CodeBlock = CodeBlockLowlight.extend({
	addNodeView() {
		return ReactNodeViewRenderer(CodeBlockView);
	},
	addKeyboardShortcuts() {
		return {
			...this.parent?.(),
			Tab: ({ editor }) => {
				if (!editor.isActive('codeBlock')) return false;
				return editor.commands.insertContent('  ');
			},
			'Shift-Tab': ({ editor }) => {
				if (!editor.isActive('codeBlock')) return false;
				const { from, empty } = editor.state.selection;
				if (!empty || from < 2) return true;
				const before = editor.state.doc.textBetween(from - 2, from);
				if (before === '  ') {
					return editor.commands.deleteRange({ from: from - 2, to: from });
				}
				if (before.endsWith(' ')) {
					return editor.commands.deleteRange({ from: from - 1, to: from });
				}
				return true;
			},
			// Enter on a trailing empty line exits the block (Medium behavior);
			// otherwise it is a plain newline inside the code.
			Enter: ({ editor }) => {
				if (!editor.isActive('codeBlock')) return false;
				const { $from, empty } = editor.state.selection;
				if (!empty) return false;
				const text = $from.parent.textContent;
				const atEnd = $from.parentOffset === text.length;
				if (atEnd && text.endsWith('\n')) {
					return editor
						.chain()
						.deleteRange({ from: $from.pos - 1, to: $from.pos })
						.exitCode()
						.run();
				}
				return false;
			},
		};
	},
});

// ----------------------------------------------------------------- image ---

function ImageView({ node, updateAttributes, selected }: NodeViewProps) {
	const caption = (node.attrs.caption as string | null) ?? '';
	return (
		<NodeViewWrapper as="figure" className={selected ? 'is-selected' : undefined}>
			<img
				src={node.attrs.src as string}
				alt={(node.attrs.alt as string | null) ?? ''}
				draggable={false}
			/>
			<input
				contentEditable={false}
				className="image-caption-input"
				value={caption}
				placeholder="Keterangan gambar"
				aria-label="Keterangan gambar"
				onChange={(event) =>
					updateAttributes({ caption: event.target.value || null })
				}
				onMouseDown={(event) => event.stopPropagation()}
				onKeyDown={(event) => {
					if (event.key === 'Enter') {
						event.preventDefault();
						(event.target as HTMLInputElement).blur();
					}
				}}
			/>
		</NodeViewWrapper>
	);
}

const ArticleImage = Image.extend({
	addAttributes() {
		return {
			...this.parent?.(),
			caption: {
				default: null,
				parseHTML: (element) =>
					element.querySelector('figcaption')?.textContent?.trim() || null,
				renderHTML: () => ({}),
			},
		};
	},
	parseHTML() {
		return [
			{
				tag: 'figure',
				getAttrs: (node) => {
					const img = (node as HTMLElement).querySelector('img');
					if (!img) return false;
					return {
						src: img.getAttribute('src'),
						alt: img.getAttribute('alt') ?? '',
						caption:
							(node as HTMLElement)
								.querySelector('figcaption')
								?.textContent?.trim() || null,
					};
				},
			},
			{ tag: 'img[src]' },
		];
	},
	renderHTML({ HTMLAttributes, node }) {
		const caption = node.attrs.caption as string | null;
		const img: [string, Record<string, unknown>] = [
			'img',
			{ src: HTMLAttributes.src, alt: HTMLAttributes.alt ?? '' },
		];
		if (!caption) return ['figure', {}, img];
		return ['figure', {}, img, ['figcaption', {}, caption]];
	},
	addNodeView() {
		return ReactNodeViewRenderer(ImageView);
	},
});

// --------------------------------------------------------------- toolbar ---

interface ToolbarButtonProps {
	icon: LucideIcon;
	label: string;
	active?: boolean;
	disabled?: boolean;
	onClick: () => void;
}

function ToolbarButton({ icon: Icon, label, active, disabled, onClick }: ToolbarButtonProps) {
	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			aria-pressed={active}
			disabled={disabled}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onClick}
			className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-35 ${
				active
					? 'bg-white/20 text-[#8ce99a]'
					: 'text-white hover:bg-white/10 hover:text-white'
			}`}
		>
			<Icon size={19} strokeWidth={2.2} aria-hidden="true" />
		</button>
	);
}

function ToolbarSeparator() {
	return <span className="mx-1 h-6 w-px shrink-0 bg-white/25" aria-hidden="true" />;
}

function FormatButtons({
	editor,
	onLink,
	onImage,
}: {
	editor: Editor;
	onLink: () => void;
	onImage?: () => void;
}) {
	const chain = () => editor.chain().focus();
	return (
		<>
			<ToolbarButton icon={Bold} label="Tebal" active={editor.isActive('bold')} onClick={() => chain().toggleBold().run()} />
			<ToolbarButton icon={Italic} label="Miring" active={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()} />
			<ToolbarButton icon={Underline} label="Garis bawah" active={editor.isActive('underline')} onClick={() => chain().toggleUnderline().run()} />
			<ToolbarButton icon={Strikethrough} label="Coret" active={editor.isActive('strike')} onClick={() => chain().toggleStrike().run()} />
			<ToolbarButton icon={Code} label="Kode sebaris" active={editor.isActive('code')} onClick={() => chain().toggleCode().run()} />
			<ToolbarSeparator />
			<ToolbarButton icon={Link2} label="Tautan" active={editor.isActive('link')} onClick={onLink} />
			<ToolbarSeparator />
			<ToolbarButton icon={Heading2} label="Judul bagian" active={editor.isActive('heading', { level: 2 })} onClick={() => chain().toggleHeading({ level: 2 }).run()} />
			<ToolbarButton icon={Heading3} label="Subjudul" active={editor.isActive('heading', { level: 3 })} onClick={() => chain().toggleHeading({ level: 3 }).run()} />
			<ToolbarButton icon={TextQuote} label="Kutipan" active={editor.isActive('blockquote')} onClick={() => chain().toggleBlockquote().run()} />
			<ToolbarSeparator />
			<ToolbarButton icon={List} label="Daftar poin" active={editor.isActive('bulletList')} onClick={() => chain().toggleBulletList().run()} />
			<ToolbarButton icon={ListOrdered} label="Daftar nomor" active={editor.isActive('orderedList')} onClick={() => chain().toggleOrderedList().run()} />
			<ToolbarButton icon={SquareCode} label="Blok kode" active={editor.isActive('codeBlock')} onClick={() => chain().toggleCodeBlock().run()} />
			<ToolbarButton icon={Minus} label="Pembatas" onClick={() => chain().setHorizontalRule().run()} />
			{onImage && (
				<ToolbarButton icon={ImageIcon} label="Sisipkan gambar" onClick={onImage} />
			)}
		</>
	);
}

function LinkPanel({
	editor,
	onClose,
}: {
	editor: Editor;
	onClose: () => void;
}) {
	const existing = (editor.getAttributes('link').href as string | undefined) ?? '';
	const [url, setUrl] = useState(existing);
	const apply = () => {
		const value = url.trim();
		if (!value) return;
		editor.chain().focus().extendMarkRange('link').setLink({ href: value }).run();
		onClose();
	};
	const remove = () => {
		editor.chain().focus().extendMarkRange('link').unsetLink().run();
		onClose();
	};
	return (
		<div className="flex items-center gap-1 py-1">
			<input
				autoFocus
				value={url}
				onChange={(event) => setUrl(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === 'Enter') apply();
					if (event.key === 'Escape') onClose();
				}}
				placeholder="Tempel atau ketik tautan"
				aria-label="URL tautan"
				className="field-inner min-h-11 w-52 min-w-0 rounded-full bg-transparent px-3 text-sm text-white outline-none placeholder:text-[#b3b3b1] sm:w-64"
			/>
			<button
				type="button"
				onMouseDown={(event) => event.preventDefault()}
				onClick={apply}
				className="min-h-11 shrink-0 rounded-full bg-[#1a8917] px-4 text-sm font-medium text-white hover:bg-[#156d12]"
			>
				Terapkan
			</button>
			{existing && (
				<button
					type="button"
					title="Hapus tautan"
					aria-label="Hapus tautan"
					onMouseDown={(event) => event.preventDefault()}
					onClick={remove}
					className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-white hover:bg-white/10"
				>
					<Unlink size={18} strokeWidth={2.2} aria-hidden="true" />
				</button>
			)}
			<button
				type="button"
				title="Batal"
				aria-label="Batal"
				onMouseDown={(event) => event.preventDefault()}
				onClick={onClose}
				className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-white hover:bg-white/10"
			>
				<X size={18} strokeWidth={2.2} aria-hidden="true" />
			</button>
		</div>
	);
}

function SelectionToolbar({ editor }: { editor: Editor }) {
	const [linkOpen, setLinkOpen] = useState(false);
	const linkOpenRef = useRef(false);
	linkOpenRef.current = linkOpen;

	return (
		<BubbleMenu
			editor={editor}
			shouldShow={({ editor: current, from, to }) =>
				linkOpenRef.current || (current.isFocused && from !== to)
			}
			options={{ placement: 'top', offset: 10 }}
			className="z-30"
		>
			<div className="max-w-[calc(100vw-16px)] overflow-x-auto rounded-full bg-[#242424] px-2 py-1 shadow-lg">
				{linkOpen ? (
					<LinkPanel editor={editor} onClose={() => setLinkOpen(false)} />
				) : (
					<div className="flex items-center" role="toolbar" aria-label="Format teks">
						<FormatButtons editor={editor} onLink={() => setLinkOpen(true)} />
					</div>
				)}
			</div>
		</BubbleMenu>
	);
}

// ------------------------------------------------------------ plus menu ---

interface InsertOption {
	icon: LucideIcon;
	label: string;
	action: () => void;
}

function ImageForm({
	editor,
	onDone,
}: {
	editor: Editor;
	onDone: () => void;
}) {
	const [url, setUrl] = useState('');
	const [alt, setAlt] = useState('');
	const [caption, setCaption] = useState('');
	const insert = () => {
		const value = url.trim();
		if (!value) return;
		editor
			.chain()
			.focus()
			.setImage({ src: value, alt: alt.trim(), caption: caption.trim() || null } as never)
			.run();
		onDone();
	};
	const fieldClass =
		'min-h-11 w-full rounded-lg bg-white px-3 text-sm text-[#242424] ring-1 ring-[#e6e6e6] outline-none placeholder:text-[#b3b3b1]';
	return (
		<div className="w-[min(320px,calc(100vw-96px))] rounded-2xl bg-white p-3 shadow-lg ring-1 ring-[#e6e6e6]">
			<p className="px-1 text-sm font-medium text-[#242424]">Sisipkan gambar</p>
			<div className="mt-3 space-y-2">
				<input
					autoFocus
					value={url}
					onChange={(event) => setUrl(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') insert();
						if (event.key === 'Escape') onDone();
					}}
					placeholder="URL gambar https://"
					aria-label="URL gambar"
					className={fieldClass}
				/>
				<input
					value={alt}
					onChange={(event) => setAlt(event.target.value)}
					placeholder="Teks alternatif"
					aria-label="Teks alternatif gambar"
					className={fieldClass}
				/>
				<input
					value={caption}
					onChange={(event) => setCaption(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') insert();
						if (event.key === 'Escape') onDone();
					}}
					placeholder="Keterangan gambar"
					aria-label="Keterangan gambar"
					className={fieldClass}
				/>
			</div>
			<div className="mt-3 flex gap-2">
				<button
					type="button"
					onMouseDown={(event) => event.preventDefault()}
					onClick={insert}
					className="min-h-11 rounded-full bg-[#1a8917] px-4 text-sm font-medium text-white hover:bg-[#156d12]"
				>
					Sisipkan
				</button>
				<button
					type="button"
					onMouseDown={(event) => event.preventDefault()}
					onClick={onDone}
					className="min-h-11 rounded-full px-4 text-sm font-medium text-[#242424] ring-1 ring-[#e6e6e6] hover:bg-[#f2f2f2]"
				>
					Batal
				</button>
			</div>
		</div>
	);
}

function InsertMenu({ editor }: { editor: Editor }) {
	const [open, setOpen] = useState(false);
	const [imageOpen, setImageOpen] = useState(false);
	const close = () => {
		setOpen(false);
		setImageOpen(false);
	};

	const options: InsertOption[] = [
		{
			icon: ImageIcon,
			label: 'Gambar',
			action: () => setImageOpen(true),
		},
		{
			icon: SquareCode,
			label: 'Kode',
			action: () => {
				editor.chain().focus().toggleCodeBlock().run();
				close();
			},
		},
		{
			icon: Minus,
			label: 'Pembatas',
			action: () => {
				editor.chain().focus().setHorizontalRule().run();
				close();
			},
		},
		{
			icon: TextQuote,
			label: 'Kutipan',
			action: () => {
				editor.chain().focus().toggleBlockquote().run();
				close();
			},
		},
	];

	return (
		<FloatingMenu
			editor={editor}
			options={{ placement: 'left', offset: 14 }}
			className="z-20"
		>
			<div className="flex items-start gap-2">
				<button
					type="button"
					title="Sisipkan blok"
					aria-label="Sisipkan blok"
					aria-expanded={open}
					aria-haspopup="menu"
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => {
						if (open) close();
						else setOpen(true);
					}}
					className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border bg-white transition-transform ${
						open
							? 'rotate-45 border-[#242424] text-[#242424]'
							: 'border-[#b3b3b1] text-[#6b6b6b] hover:border-[#242424] hover:text-[#242424]'
					}`}
				>
					<Plus size={20} strokeWidth={2} aria-hidden="true" />
				</button>
				{open && !imageOpen && (
					<div
						role="menu"
						aria-label="Sisipkan blok"
						className="w-52 rounded-2xl bg-white p-1.5 shadow-lg ring-1 ring-[#e6e6e6]"
					>
						{options.map((option) => (
							<button
								key={option.label}
								type="button"
								role="menuitem"
								onMouseDown={(event) => event.preventDefault()}
								onClick={option.action}
								className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-[#242424] hover:bg-[#f2f2f2]"
							>
								<option.icon size={19} strokeWidth={2} aria-hidden="true" className="text-[#6b6b6b]" />
								{option.label}
							</button>
						))}
					</div>
				)}
				{open && imageOpen && <ImageForm editor={editor} onDone={close} />}
			</div>
		</FloatingMenu>
	);
}

// ------------------------------------------------------------- mobile bar ---

function MobileBar({ editor, visible }: { editor: Editor; visible: boolean }) {
	const [panel, setPanel] = useState<'link' | 'image' | null>(null);
	if (!visible && !panel) return null;
	return (
		<div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 px-3 pb-2 lg:hidden">
			<div className="mx-auto max-w-[680px] rounded-3xl bg-[#242424] px-2 py-1 shadow-lg">
				{panel === 'link' ? (
					<LinkPanel editor={editor} onClose={() => setPanel(null)} />
				) : panel === 'image' ? (
					<div className="p-1">
						<ImageForm editor={editor} onDone={() => setPanel(null)} />
					</div>
				) : (
					<div
						className="flex items-center overflow-x-auto"
						role="toolbar"
						aria-label="Format teks"
					>
						<FormatButtons
							editor={editor}
							onLink={() => setPanel('link')}
							onImage={() => setPanel('image')}
						/>
					</div>
				)}
			</div>
		</div>
	);
}

// ----------------------------------------------------------------- field ---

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
	const [focused, setFocused] = useState(false);
	const [, rerender] = useReducer((count: number) => count + 1, 0);
	// Toolbar active states are read during render, so re-render when the
	// selection's format signature changes - but never on every
	// transaction, which loops with the menu plugins.
	const formatSignature = useRef('');

	const editor = useEditor({
		extensions: [
			StarterKit.configure({
				heading: { levels: [2, 3, 4] },
				link: { openOnClick: false, autolink: true },
				codeBlock: false,
			}),
			CodeBlock.configure({ lowlight, defaultLanguage: null }),
			ArticleImage,
			Placeholder.configure({ placeholder: 'Tulis ceritamu' }),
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
		onFocus: () => setFocused(true),
		onBlur: () => setFocused(false),
		onTransaction: ({ editor: current }) => {
			const signature = [
				'bold',
				'italic',
				'underline',
				'strike',
				'code',
				'link',
				'blockquote',
				'bulletList',
				'orderedList',
				'codeBlock',
			]
				.map((name) => (current.isActive(name) ? '1' : '0'))
				.join('')
				.concat(
					current.isActive('heading', { level: 2 }) ? '2' : '',
					current.isActive('heading', { level: 3 }) ? '3' : '',
				);
			if (signature !== formatSignature.current) {
				formatSignature.current = signature;
				rerender();
			}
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
			{editor && <MobileBar editor={editor} visible={focused} />}
		</>
	);
}
