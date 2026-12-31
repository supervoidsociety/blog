// The TipTap editor itself. This module is only ever loaded through a
// dynamic import from ArticleEditor, so stories/users/settings never pay
// for the TipTap chunk and the server-rendered first paint stays static
// title + content markup until this mounts.
//
// Writing surface rules (Mark): feels like Medium - quiet page, ghost
// placeholders, one dark pill toolbar with clear icons, a real code
// block with syntax highlighting and a language selector. There is no
// "+" insert menu and no selection bubble: selecting text summons no
// floating toolbar from us (Android shows its own selection bar, and a
// second floating bar just fights it). The one multifunction black
// toolbar is a sticky top bar under the navbar on desktop and a sticky
// bottom bar above the bottom nav on mobile, and it also carries copy,
// cut, paste, and select-all because the native long-press menu is
// suppressed inside the editor. Editor typography is the published
// article typography (shared .article-body CSS). LaTeX math is two
// custom atom nodes (inline + display) storing the source in a latex
// attribute; the official mathematics extension's storage and click
// handling did not match this blog's sanitised-HTML form, so the nodes
// render KaTeX themselves and edit in place. KaTeX CSS is imported
// here so it rides the lazy editor chunk, never the CMS shell.
import 'katex/dist/katex.min.css';
import { InputRule, Node as TipTapNode, PasteRule } from '@tiptap/core';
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
import StarterKit from '@tiptap/starter-kit';
import {
	Bold,
	ClipboardPaste,
	Code,
	Copy,
	Heading2,
	Heading3,
	Image as ImageIcon,
	Italic,
	Link2,
	List,
	ListOrdered,
	Minus,
	Scissors,
	Sigma,
	SquareCode,
	Strikethrough,
	TextQuote,
	TextSelect,
	Underline,
	Unlink,
	X,
	type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CODE_LANGUAGES, lowlight, normalizeLanguage } from '../../lib/codeHighlight';
import { MATH_DISPLAY_CLASS, MATH_INLINE_CLASS, renderLatex } from '../../lib/math';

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
				aria-label="Code language"
				title="Code language"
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
				placeholder="Image caption"
				aria-label="Image caption"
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

// ------------------------------------------------------------------ math ---

// LaTeX math: inline $...$ and display $$...$$ as atom nodes. The
// latex attribute is the only state; stored HTML is the source inside
// span.math-inline / div.math-display (see lib/math.ts), contentJson
// round-trips the attribute, and MCP Markdown writes the same HTML so
// the editor opens agent-written math through the HTML fallback.
// Clicking a formula edits its source in place with a live preview;
// the toolbar Sigma button inserts and edits through a panel.

function MathView({ node, updateAttributes, deleteNode, editor }: NodeViewProps) {
	const display = node.type.name === 'displayMath';
	const latex = (node.attrs.latex as string) ?? '';
	const [editing, setEditing] = useState(() => !latex.trim());
	const [draft, setDraft] = useState(latex);
	const wrapperRef = useRef<HTMLElement | null>(null);

	useEffect(() => {
		if (!editing) setDraft(latex);
	}, [latex, editing]);

	const preview = useMemo(() => renderLatex(draft, display), [draft, display]);
	const rendered = useMemo(() => renderLatex(latex, display), [latex, display]);

	const apply = () => {
		const value = draft.trim();
		setEditing(false);
		if (!value) {
			deleteNode();
		} else if (value !== latex) {
			updateAttributes({ latex: value });
		}
		editor.chain().focus().run();
	};
	const cancel = () => {
		setDraft(latex);
		setEditing(false);
		if (!latex.trim()) deleteNode();
		editor.chain().focus().run();
	};

	if (!editing) {
		return (
			<NodeViewWrapper
				as={display ? 'div' : 'span'}
				className={`math-node ${display ? 'math-node-display' : 'math-node-inline'}`}
				contentEditable={false}
				title="Edit math"
				onClick={() => {
					setDraft(latex);
					setEditing(true);
				}}
			>
				<span dangerouslySetInnerHTML={{ __html: rendered }} />
			</NodeViewWrapper>
		);
	}

	const fieldClass =
		'w-full rounded-lg bg-white px-3 py-2 font-mono text-sm text-[#1c1b18] ring-1 ring-[#e3e0d6] outline-none placeholder:text-[#b5b0a4]';
	const card = (
		<span
			ref={wrapperRef as never}
			className="math-edit-card"
			contentEditable={false}
			onMouseDown={(event) => event.stopPropagation()}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) apply();
			}}
		>
			{display ? (
				<textarea
					autoFocus
					value={draft}
					rows={Math.min(6, Math.max(2, draft.split('\n').length))}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) apply();
						if (event.key === 'Escape') cancel();
					}}
					placeholder={'\\frac{a}{b}'}
					aria-label="LaTeX source"
					className={fieldClass}
				/>
			) : (
				<input
					autoFocus
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') apply();
						if (event.key === 'Escape') cancel();
					}}
					placeholder={'\\frac{a}{b}'}
					aria-label="LaTeX source"
					className={fieldClass}
				/>
			)}
			<span
				className={`math-edit-preview ${display ? 'math-edit-preview-display' : ''}`}
				aria-hidden="true"
				dangerouslySetInnerHTML={{ __html: preview }}
			/>
			<span className="mt-2 flex justify-end gap-2">
				<button
					type="button"
					onMouseDown={(event) => event.preventDefault()}
					onClick={apply}
					className="min-h-11 rounded-full bg-[#0c4a32] px-4 text-sm font-medium text-white hover:bg-[#093a27]"
				>
					Done
				</button>
				<button
					type="button"
					onMouseDown={(event) => event.preventDefault()}
					onClick={cancel}
					className="min-h-11 rounded-full px-4 text-sm font-medium text-[#1c1b18] ring-1 ring-[#e3e0d6] hover:bg-[#f1efe9]"
				>
					Cancel
				</button>
			</span>
		</span>
	);

	return (
		<NodeViewWrapper
			as={display ? 'div' : 'span'}
			className={`math-node math-node-editing ${display ? 'math-node-display' : 'math-node-inline'}`}
			contentEditable={false}
		>
			{card}
		</NodeViewWrapper>
	);
}

// Typing and pasting $...$ / $$...$$ converts to math, with the same
// price guards as MCP Markdown: no space inside the delimiters, and a
// closing $ followed by a digit is a price, not a formula. Never
// inside code blocks or inline code.
function inCode(state: { selection: { $from: { parent: { type: { spec: { code?: boolean } } }; marks: () => readonly { type: { name: string } }[] } } }): boolean {
	const { $from } = state.selection;
	return Boolean($from.parent.type.spec.code) || $from.marks().some((mark) => mark.type.name === 'code');
}

const InlineMath = TipTapNode.create({
	name: 'inlineMath',
	group: 'inline',
	inline: true,
	atom: true,
	selectable: true,
	addAttributes() {
		return {
			latex: {
				default: '',
				parseHTML: (element: HTMLElement) => element.textContent?.trim() ?? '',
				renderHTML: () => ({}),
			},
		};
	},
	parseHTML() {
		return [{ tag: `span.${MATH_INLINE_CLASS}` }];
	},
	renderHTML({ node }) {
		return ['span', { class: MATH_INLINE_CLASS }, node.attrs.latex as string];
	},
	renderText({ node }) {
		return `$${node.attrs.latex as string}$`;
	},
	addNodeView() {
		return ReactNodeViewRenderer(MathView);
	},
	addInputRules() {
		return [
			new InputRule({
				find: /(?:^|\s)\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$$/,
				handler: ({ state, range, match, chain }) => {
					if (inCode(state)) return null;
					const latex = match[1].trim();
					if (!latex) return null;
					const prefix = match[0].startsWith('$') ? '' : match[0][0];
					chain()
						.insertContentAt(range, [
							...(prefix ? [{ type: 'text', text: prefix }] : []),
							{ type: this.name, attrs: { latex } },
						])
						.run();
				},
			}),
		];
	},
	addPasteRules() {
		return [
			new PasteRule({
				find: /(?<![\w$\\])\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/g,
				handler: ({ state, range, match, chain }) => {
					if (inCode(state)) return null;
					const latex = match[1].trim();
					if (!latex) return null;
					chain().insertContentAt(range, { type: this.name, attrs: { latex } }).run();
				},
			}),
		];
	},
});

const DisplayMath = TipTapNode.create({
	name: 'displayMath',
	group: 'block',
	atom: true,
	selectable: true,
	addAttributes() {
		return {
			latex: {
				default: '',
				parseHTML: (element: HTMLElement) => element.textContent?.trim() ?? '',
				renderHTML: () => ({}),
			},
		};
	},
	parseHTML() {
		return [{ tag: `div.${MATH_DISPLAY_CLASS}` }];
	},
	renderHTML({ node }) {
		return ['div', { class: MATH_DISPLAY_CLASS }, node.attrs.latex as string];
	},
	renderText({ node }) {
		return `$$${node.attrs.latex as string}$$`;
	},
	addNodeView() {
		return ReactNodeViewRenderer(MathView);
	},
	addInputRules() {
		return [
			new InputRule({
				find: /(?:^|\s)\$\$([^$\n]+?)\$\$$/,
				handler: ({ state, range, match, chain }) => {
					if (inCode(state)) return null;
					const latex = match[1].trim();
					if (!latex) return null;
					chain()
						.deleteRange(range)
						.insertContent({ type: this.name, attrs: { latex } })
						.run();
				},
			}),
		];
	},
	addPasteRules() {
		return [
			new PasteRule({
				find: /\$\$([\s\S]+?)\$\$/g,
				handler: ({ state, range, match, chain }) => {
					if (inCode(state)) return null;
					const latex = match[1].trim();
					if (!latex) return null;
					chain().insertContentAt(range, { type: this.name, attrs: { latex } }).run();
				},
			}),
		];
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
					? 'bg-white/20 text-[#8fd0ae]'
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

// Copy, cut, paste, select-all live in the black toolbar because the
// native Android long-press menu is suppressed inside the editor (see
// ArticleEditor). Clipboard API first, execCommand as the fallback;
// paste degrades to a clear message when the browser blocks reading.
function ClipboardButtons({
	editor,
	onNotice,
}: {
	editor: Editor;
	onNotice: (message: string) => void;
}) {
	// Disabled state reads the selection at render (the format signature
	// tracks empty vs non-empty), but the actions must read it at click
	// time: the selection can move without a re-render.
	const { empty } = editor.state.selection;
	const selectedText = () => {
		const { from, to } = editor.state.selection;
		return editor.state.doc.textBetween(from, to, '\n');
	};

	const writeClipboard = async (text: string): Promise<boolean> => {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch {
			editor.view.focus();
			return document.execCommand('copy');
		}
	};

	const copy = async () => {
		if (editor.state.selection.empty) return;
		const ok = await writeClipboard(selectedText());
		onNotice(ok ? 'Text copied.' : 'Failed to copy text.');
		editor.chain().focus().run();
	};

	const cut = async () => {
		if (editor.state.selection.empty) return;
		const ok = await writeClipboard(selectedText());
		if (!ok) {
			onNotice('Failed to cut text.');
			return;
		}
		editor.chain().focus().deleteSelection().run();
		onNotice('Text cut.');
	};

	const paste = async () => {
		try {
			const text = await navigator.clipboard.readText();
			if (!text) {
				onNotice('Clipboard is empty.');
				return;
			}
			editor.chain().focus().insertContent(text).run();
		} catch {
			editor.view.focus();
			if (!document.execCommand('paste')) {
				onNotice(
					'The browser blocked automatic pasting. Use your keyboard to paste.',
				);
			}
		}
	};

	const selectAll = () => {
		editor.chain().focus().selectAll().run();
	};

	return (
		<>
			<ToolbarButton icon={Copy} label="Copy" disabled={empty} onClick={() => void copy()} />
			<ToolbarButton icon={Scissors} label="Cut" disabled={empty} onClick={() => void cut()} />
			<ToolbarButton icon={ClipboardPaste} label="Paste" onClick={() => void paste()} />
			<ToolbarButton icon={TextSelect} label="Select all" onClick={selectAll} />
			<ToolbarSeparator />
		</>
	);
}

function FormatButtons({
	editor,
	onLink,
	onImage,
	onMath,
	onNotice,
}: {
	editor: Editor;
	onLink: () => void;
	onImage: () => void;
	onMath: () => void;
	onNotice: (message: string) => void;
}) {
	const chain = () => editor.chain().focus();
	return (
		<>
			<ClipboardButtons editor={editor} onNotice={onNotice} />
			<ToolbarButton icon={Bold} label="Bold" active={editor.isActive('bold')} onClick={() => chain().toggleBold().run()} />
			<ToolbarButton icon={Italic} label="Italic" active={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()} />
			<ToolbarButton icon={Underline} label="Underline" active={editor.isActive('underline')} onClick={() => chain().toggleUnderline().run()} />
			<ToolbarButton icon={Strikethrough} label="Strikethrough" active={editor.isActive('strike')} onClick={() => chain().toggleStrike().run()} />
			<ToolbarButton icon={Code} label="Inline code" active={editor.isActive('code')} onClick={() => chain().toggleCode().run()} />
			<ToolbarSeparator />
			<ToolbarButton icon={Link2} label="Link" active={editor.isActive('link')} onClick={onLink} />
			<ToolbarSeparator />
			<ToolbarButton icon={Heading2} label="Section heading" active={editor.isActive('heading', { level: 2 })} onClick={() => chain().toggleHeading({ level: 2 }).run()} />
			<ToolbarButton icon={Heading3} label="Subheading" active={editor.isActive('heading', { level: 3 })} onClick={() => chain().toggleHeading({ level: 3 }).run()} />
			<ToolbarButton icon={TextQuote} label="Quote" active={editor.isActive('blockquote')} onClick={() => chain().toggleBlockquote().run()} />
			<ToolbarSeparator />
			<ToolbarButton icon={List} label="Bulleted list" active={editor.isActive('bulletList')} onClick={() => chain().toggleBulletList().run()} />
			<ToolbarButton icon={ListOrdered} label="Numbered list" active={editor.isActive('orderedList')} onClick={() => chain().toggleOrderedList().run()} />
			<ToolbarButton icon={SquareCode} label="Code block" active={editor.isActive('codeBlock')} onClick={() => chain().toggleCodeBlock().run()} />
			<ToolbarButton
				icon={Sigma}
				label="Math"
				active={editor.isActive('inlineMath') || editor.isActive('displayMath')}
				onClick={onMath}
			/>
			<ToolbarButton icon={Minus} label="Divider" onClick={() => chain().setHorizontalRule().run()} />
			<ToolbarButton icon={ImageIcon} label="Insert image" onClick={onImage} />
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
				placeholder="Paste or type a link"
				aria-label="Link URL"
				className="field-inner min-h-11 w-52 min-w-0 rounded-full bg-transparent px-3 text-sm text-white outline-none placeholder:text-[#b5b0a4] sm:w-64"
			/>
			<button
				type="button"
				onMouseDown={(event) => event.preventDefault()}
				onClick={apply}
				className="min-h-11 shrink-0 rounded-full bg-[#0c4a32] px-4 text-sm font-medium text-white hover:bg-[#093a27]"
			>
				Apply
			</button>
			{existing && (
				<button
					type="button"
					title="Remove link"
					aria-label="Remove link"
					onMouseDown={(event) => event.preventDefault()}
					onClick={remove}
					className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-white hover:bg-white/10"
				>
					<Unlink size={18} strokeWidth={2.2} aria-hidden="true" />
				</button>
			)}
			<button
				type="button"
				title="Cancel"
				aria-label="Cancel"
				onMouseDown={(event) => event.preventDefault()}
				onClick={onClose}
				className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-white hover:bg-white/10"
			>
				<X size={18} strokeWidth={2.2} aria-hidden="true" />
			</button>
		</div>
	);
}

// Small status chip anchored to the black toolbar (copy/paste
// feedback). It overlays instead of expanding the bar, so the writing
// column never shifts when it appears.
function ToolbarNotice({ message, placement }: { message: string; placement: 'top' | 'bottom' }) {
	return (
		<p
			role="status"
			aria-live="polite"
			className={`absolute right-0 z-30 max-w-[calc(100vw-32px)] rounded-full bg-[#0a2e20] px-4 py-2 text-[13px] leading-snug text-white shadow-lg ${
				placement === 'top' ? 'top-full mt-2' : 'bottom-full mb-2'
			}`}
		>
			{message}
		</p>
	);
}

function useNotice(): [string | null, (message: string) => void] {
	const [notice, setNotice] = useState<string | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const show = (message: string) => {
		setNotice(message);
		if (timer.current) clearTimeout(timer.current);
		timer.current = setTimeout(() => setNotice(null), 3000);
	};
	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
		},
		[],
	);
	return [notice, show];
}

type ToolbarPanel = 'link' | 'image' | 'math' | null;

// The one multifunction toolbar. Same tools in both placements; only
// the anchor differs. Selecting text never summons a floating bubble:
// on desktop this bar sticks under the navbar, on mobile it sticks
// above the bottom nav, and Android's own selection bar is left alone.
function Toolbar({
	editor,
	placement,
	panel,
	setPanel,
}: {
	editor: Editor;
	placement: 'top' | 'bottom';
	panel: ToolbarPanel;
	setPanel: (panel: ToolbarPanel) => void;
}) {
	const [notice, showNotice] = useNotice();
	// Closing a panel returns focus to the editor; the ProseMirror
	// selection survives the panel input taking DOM focus.
	const closePanel = () => {
		setPanel(null);
		editor.chain().focus().run();
	};
	return (
		<div className="relative">
			{panel && (
				<div
					className={`absolute left-0 z-30 max-w-[calc(100vw-32px)] ${
						placement === 'top' ? 'top-full mt-2' : 'bottom-full mb-2'
					}`}
				>
					{panel === 'link' ? (
						<div className="overflow-x-auto rounded-full bg-[#0a2e20] px-2 py-1 shadow-lg">
							<LinkPanel editor={editor} onClose={closePanel} />
						</div>
					) : panel === 'math' ? (
						<MathForm editor={editor} onDone={closePanel} />
					) : (
						<ImageForm editor={editor} onDone={closePanel} />
					)}
				</div>
			)}
			{notice && !panel && <ToolbarNotice message={notice} placement={placement} />}
			<div className="rounded-full bg-[#0a2e20] px-2 py-1 shadow-lg">
				<div
					className="flex items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
					role="toolbar"
					aria-label="Text formatting"
				>
					<FormatButtons
						editor={editor}
						onLink={() => setPanel('link')}
						onImage={() => setPanel('image')}
						onMath={() => setPanel('math')}
						onNotice={showNotice}
					/>
				</div>
			</div>
		</div>
	);
}

// Desktop: portaled into the sticky slot the editor shell renders
// under the navbar (the slot reserves the bar's height in the SSR
// first paint, so nothing shifts when TipTap loads). The slot is
// hidden below lg, where the bottom bar takes over.
function TopBar({ editor, slot }: { editor: Editor; slot: HTMLElement | null }) {
	const [panel, setPanel] = useState<ToolbarPanel>(null);
	if (!slot) return null;
	return createPortal(
		<Toolbar editor={editor} placement="top" panel={panel} setPanel={setPanel} />,
		slot,
	);
}

// ------------------------------------------------------------ image form ---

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
		// The toolbar opens on a selection; collapse to its end first so
		// inserting the image never replaces the selected text.
		editor
			.chain()
			.focus()
			.setTextSelection(editor.state.selection.to)
			.setImage({ src: value, alt: alt.trim(), caption: caption.trim() || null } as never)
			.run();
		onDone();
	};
	const fieldClass =
		'min-h-11 w-full rounded-lg bg-white px-3 text-sm text-[#1c1b18] ring-1 ring-[#e3e0d6] outline-none placeholder:text-[#b5b0a4]';
	return (
		<div className="w-[min(320px,calc(100vw-48px))] rounded-2xl bg-white p-3 shadow-lg ring-1 ring-[#e3e0d6]">
			<p className="px-1 text-sm font-medium text-[#1c1b18]">Insert image</p>
			<div className="mt-3 space-y-2">
				<input
					autoFocus
					value={url}
					onChange={(event) => setUrl(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') insert();
						if (event.key === 'Escape') onDone();
					}}
					placeholder="Image URL https://"
					aria-label="Image URL"
					className={fieldClass}
				/>
				<input
					value={alt}
					onChange={(event) => setAlt(event.target.value)}
					placeholder="Alt text"
					aria-label="Image alt text"
					className={fieldClass}
				/>
				<input
					value={caption}
					onChange={(event) => setCaption(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') insert();
						if (event.key === 'Escape') onDone();
					}}
					placeholder="Image caption"
					aria-label="Image caption"
					className={fieldClass}
				/>
			</div>
			<div className="mt-3 flex justify-end gap-2">
				<button
					type="button"
					onMouseDown={(event) => event.preventDefault()}
					onClick={insert}
					className="min-h-11 rounded-full bg-[#0c4a32] px-4 text-sm font-medium text-white hover:bg-[#093a27]"
				>
					Insert
				</button>
				<button
					type="button"
					onMouseDown={(event) => event.preventDefault()}
					onClick={onDone}
					className="min-h-11 rounded-full px-4 text-sm font-medium text-[#1c1b18] ring-1 ring-[#e3e0d6] hover:bg-[#f1efe9]"
				>
					Cancel
				</button>
			</div>
		</div>
	);
}

// -------------------------------------------------------------- math form ---

// Toolbar math panel, anchored to the bar like the image form. Opens
// prefilled from a selected formula (Apply edits it, Inline/Display
// converts it) or from selected text; otherwise it inserts at the
// cursor. The preview is the same KaTeX rendering readers get.
function MathForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
	const selection = editor.state.selection as unknown as {
		from: number;
		to: number;
		empty: boolean;
		node?: { type: { name: string }; attrs: { latex?: string } };
	};
	const existingType =
		selection.node && (selection.node.type.name === 'inlineMath' || selection.node.type.name === 'displayMath')
			? selection.node.type.name
			: null;
	const selectedText = selection.empty
		? ''
		: editor.state.doc.textBetween(selection.from, selection.to, '\n').trim();
	const [display, setDisplay] = useState(existingType === 'displayMath');
	const [latex, setLatex] = useState(() =>
		existingType
			? (selection.node?.attrs.latex ?? '')
			: selectedText.replace(/^\$\$?|\$\$?$/g, '').trim(),
	);
	const preview = useMemo(() => renderLatex(latex, display), [latex, display]);

	const apply = () => {
		const value = latex.trim();
		const type = display ? 'displayMath' : 'inlineMath';
		if (!value) {
			if (existingType) editor.chain().focus().deleteSelection().run();
			onDone();
			return;
		}
		if (existingType === type) {
			editor.chain().focus().updateAttributes(type, { latex: value }).run();
		} else if (existingType) {
			const pos = selection.from;
			editor
				.chain()
				.focus()
				.deleteSelection()
				.insertContentAt(pos, { type, attrs: { latex: value } })
				.run();
		} else {
			editor.chain().focus().insertContent({ type, attrs: { latex: value } }).run();
		}
		onDone();
	};

	const toggleClass = (active: boolean) =>
		`min-h-11 flex-1 rounded-full px-4 text-sm font-medium ${
			active ? 'bg-[#0a2e20] text-white' : 'text-[#1c1b18] ring-1 ring-[#e3e0d6] hover:bg-[#f1efe9]'
		}`;

	return (
		<div className="w-[min(340px,calc(100vw-48px))] rounded-2xl bg-white p-3 shadow-lg ring-1 ring-[#e3e0d6]">
			<p className="px-1 text-sm font-medium text-[#1c1b18]">Math</p>
			<div className="mt-3 flex gap-2" role="group" aria-label="Math type">
				<button type="button" aria-pressed={!display} onMouseDown={(event) => event.preventDefault()} onClick={() => setDisplay(false)} className={toggleClass(!display)}>
					Inline
				</button>
				<button type="button" aria-pressed={display} onMouseDown={(event) => event.preventDefault()} onClick={() => setDisplay(true)} className={toggleClass(display)}>
					Display
				</button>
			</div>
			<textarea
				autoFocus
				value={latex}
				rows={display ? 3 : 2}
				onChange={(event) => setLatex(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) apply();
					if (event.key === 'Escape') onDone();
				}}
				placeholder={'\\frac{a}{b}'}
				aria-label="LaTeX source"
				className="mt-2 min-h-11 w-full rounded-lg bg-white px-3 py-2 font-mono text-sm text-[#1c1b18] ring-1 ring-[#e3e0d6] outline-none placeholder:text-[#b5b0a4]"
			/>
			<div
				className={`math-edit-preview ${display ? 'math-edit-preview-display' : ''}`}
				aria-hidden="true"
				dangerouslySetInnerHTML={{ __html: preview }}
			/>
			<div className="mt-3 flex justify-end gap-2">
				<button
					type="button"
					onMouseDown={(event) => event.preventDefault()}
					onClick={apply}
					className="min-h-11 rounded-full bg-[#0c4a32] px-4 text-sm font-medium text-white hover:bg-[#093a27]"
				>
					{existingType ? 'Apply' : 'Insert'}
				</button>
				<button
					type="button"
					onMouseDown={(event) => event.preventDefault()}
					onClick={onDone}
					className="min-h-11 rounded-full px-4 text-sm font-medium text-[#1c1b18] ring-1 ring-[#e3e0d6] hover:bg-[#f1efe9]"
				>
					Cancel
				</button>
			</div>
		</div>
	);
}

// ------------------------------------------------------------- mobile bar ---

// Mobile: the single multifunction bar, fixed above the bottom nav
// while the editor is focused (or a panel is open, since panel inputs
// blur the editor). Panels anchor above the bar.
function MobileBar({ editor, visible }: { editor: Editor; visible: boolean }) {
	const [panel, setPanel] = useState<ToolbarPanel>(null);
	if (!visible && !panel) return null;
	return (
		<div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 px-3 pb-2 lg:hidden">
			<div className="mx-auto max-w-[680px]">
				<Toolbar editor={editor} placement="bottom" panel={panel} setPanel={setPanel} />
			</div>
		</div>
	);
}

// ----------------------------------------------------------------- field ---

export default function TipTapField({
	initialContent,
	onReady,
	onUpdate,
	toolbarSlot,
	toolbarActive,
}: {
	initialContent: unknown;
	onReady: (handle: EditorHandle) => void;
	onUpdate: (wordCount: number, html: string) => void;
	// Sticky desktop toolbar slot rendered by the shell; the bar is
	// portaled into it once the editor is ready (the shell shows a
	// same-height placeholder until then).
	toolbarSlot: HTMLElement | null;
	toolbarActive: boolean;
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
			DisplayMath,
			InlineMath,
			ArticleImage,
			Placeholder.configure({ placeholder: 'Tell your story' }),
		],
		content: initialContent as never,
		immediatelyRender: false,
		editorProps: {
			attributes: {
				class: 'article-body min-h-[46vh] outline-none',
				'aria-label': 'Story body',
			},
		},
		onUpdate: ({ editor: current }) => {
			const text = current.getText().trim();
			callbacks.current.onUpdate(text ? text.split(/\s+/).length : 0, current.getHTML());
		},
		onCreate: ({ editor: current }) => {
			const text = current.getText().trim();
			callbacks.current.onUpdate(text ? text.split(/\s+/).length : 0, current.getHTML());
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
				'inlineMath',
				'displayMath',
			]
				.map((name) => (current.isActive(name) ? '1' : '0'))
				.join('')
				.concat(
					current.isActive('heading', { level: 2 }) ? '2' : '',
					current.isActive('heading', { level: 3 }) ? '3' : '',
					// Copy/cut disabled state follows the selection.
					current.state.selection.empty ? 'e' : 's',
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
			{editor && toolbarActive && <TopBar editor={editor} slot={toolbarSlot} />}
			<EditorContent editor={editor} />
			{editor && <MobileBar editor={editor} visible={focused} />}
		</>
	);
}
