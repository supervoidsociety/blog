// Shared syntax highlighting for code blocks: the TipTap editor (lazy
// chunk) and the server-side article renderer use the exact same lowlight
// instance with a curated language subset, so what the author sees while
// writing is what readers get. Never import this from the CMS shell or
// public page components - it belongs in the lazy editor chunk and in
// server code (src/lib/cms.ts) only.
import { createLowlight } from 'lowlight';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import markdown from 'highlight.js/lib/languages/markdown';
import php from 'highlight.js/lib/languages/php';
import python from 'highlight.js/lib/languages/python';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

export const lowlight = createLowlight({
	bash,
	c,
	cpp,
	csharp,
	css,
	diff,
	dockerfile,
	go,
	ini,
	java,
	javascript,
	json,
	kotlin,
	markdown,
	php,
	python,
	ruby,
	rust,
	sql,
	swift,
	typescript,
	xml,
	yaml,
});

lowlight.registerAlias({
	typescript: ['ts', 'tsx'],
	javascript: ['js', 'jsx', 'mjs'],
	bash: ['sh', 'shell', 'zsh'],
	python: ['py'],
	ruby: ['rb'],
	rust: ['rs'],
	csharp: ['cs'],
	xml: ['html'],
	yaml: ['yml'],
	markdown: ['md'],
	dockerfile: ['docker'],
});

export const CODE_LANGUAGES: { value: string; label: string }[] = [
	{ value: '', label: 'Plain text' },
	{ value: 'typescript', label: 'TypeScript' },
	{ value: 'javascript', label: 'JavaScript' },
	{ value: 'bash', label: 'Bash' },
	{ value: 'python', label: 'Python' },
	{ value: 'go', label: 'Go' },
	{ value: 'rust', label: 'Rust' },
	{ value: 'java', label: 'Java' },
	{ value: 'kotlin', label: 'Kotlin' },
	{ value: 'swift', label: 'Swift' },
	{ value: 'c', label: 'C' },
	{ value: 'cpp', label: 'C++' },
	{ value: 'csharp', label: 'C#' },
	{ value: 'php', label: 'PHP' },
	{ value: 'ruby', label: 'Ruby' },
	{ value: 'sql', label: 'SQL' },
	{ value: 'json', label: 'JSON' },
	{ value: 'yaml', label: 'YAML' },
	{ value: 'xml', label: 'HTML / XML' },
	{ value: 'css', label: 'CSS' },
	{ value: 'markdown', label: 'Markdown' },
	{ value: 'diff', label: 'Diff' },
	{ value: 'dockerfile', label: 'Dockerfile' },
	{ value: 'ini', label: 'INI' },
];

const ALIASES: Record<string, string> = {
	ts: 'typescript',
	tsx: 'typescript',
	js: 'javascript',
	jsx: 'javascript',
	mjs: 'javascript',
	sh: 'bash',
	shell: 'bash',
	zsh: 'bash',
	py: 'python',
	rb: 'ruby',
	rs: 'rust',
	cs: 'csharp',
	html: 'xml',
	yml: 'yaml',
	md: 'markdown',
	docker: 'dockerfile',
	text: '',
	plain: '',
	plaintext: '',
};

/** Canonical language name for a stored/typed value, or '' for plain text. */
export function normalizeLanguage(value: string | null | undefined): string {
	if (!value) return '';
	const lower = value.toLowerCase();
	if (lower in ALIASES) return ALIASES[lower];
	return CODE_LANGUAGES.some((lang) => lang.value === lower) ? lower : '';
}

export function languageLabel(value: string | null | undefined): string {
	const normalized = normalizeLanguage(value);
	return CODE_LANGUAGES.find((lang) => lang.value === normalized)?.label ?? 'Plain text';
}

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function decodeEntities(text: string): string {
	return text
		.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
			String.fromCodePoint(Number.parseInt(hex, 16)),
		)
		.replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
		.replace(/&nbsp;/gi, ' ')
		.replace(/&quot;/gi, '"')
		.replace(/&#39;|&apos;/gi, "'")
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&amp;/gi, '&');
}

interface HastNode {
	type: string;
	tagName?: string;
	properties?: { className?: string[] };
	value?: string;
	children?: HastNode[];
}

function hastToHtml(node: HastNode): string {
	if (node.type === 'text') return escapeHtml(node.value ?? '');
	const children = (node.children ?? []).map(hastToHtml).join('');
	if (node.type !== 'element' || !node.tagName) return children;
	const classes = (node.properties?.className ?? []).filter((name) =>
		/^[a-zA-Z0-9_-]+$/.test(name),
	);
	const classAttr = classes.length ? ` class="${classes.join(' ')}"` : '';
	return `<${node.tagName}${classAttr}>${children}</${node.tagName}>`;
}

/**
 * Server-side rendering of stored code blocks: turns
 * `<pre><code class="language-ts">raw</code></pre>` into highlighted markup
 * with hljs spans. Runs after sanitising, on already-trusted stored HTML;
 * the code text itself is always escaped here. Blocks without a language
 * (articles written before real code blocks) are auto-detected.
 */
export function highlightCodeBlocks(html: string): string {
	return html.replace(
		/<pre><code(?:\s+class="language-([a-zA-Z0-9-]+)")?>([\s\S]*?)<\/code><\/pre>/g,
		(_match, rawLanguage: string | undefined, inner: string) => {
			const code = decodeEntities(inner.replace(/<[^>]*>/g, ''));
			const language = normalizeLanguage(rawLanguage);
			let highlighted: string;
			let label = languageLabel(language);
			if (language && lowlight.registered(language)) {
				highlighted = hastToHtml(lowlight.highlight(language, code) as HastNode);
			} else if (!rawLanguage && code.trim()) {
				// Auto-detection on short legacy snippets guesses wrong
				// (a JS function reads as C#), so only trust it when the
				// match is strong; otherwise plain text beats a wrong label.
				const auto = lowlight.highlightAuto(code);
				if ((auto.data?.relevance ?? 0) >= 5) {
					highlighted = hastToHtml(auto as HastNode);
					label = languageLabel(auto.data?.language);
				} else {
					highlighted = escapeHtml(code);
					label = 'Plain text';
				}
			} else {
				highlighted = escapeHtml(code);
				label = 'Plain text';
			}
			const className = language ? `hljs language-${language}` : 'hljs';
			return `<pre data-language="${escapeHtml(label)}"><code class="${className}">${highlighted}</code></pre>`;
		},
	);
}
