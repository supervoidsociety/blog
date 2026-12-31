// LaTeX math, shared by the server renderer and the lazy TipTap editor
// chunk. Storage keeps the LaTeX source, never rendered markup:
//
//   inline:  <span class="math-inline">E = mc^2</span>
//   display: <div class="math-display">\int_0^1 x^2 \, dx</div>
//
// The source is HTML-escaped text inside exactly those two elements
// (the sanitiser in cms.ts allows nothing else), so excerpts, search,
// and the editor's HTML fallback all read the same form the MCP
// Markdown converter writes. Rendering to KaTeX HTML happens at read
// time, server-side for published articles and in the editor node
// views while writing. Never import this from the CMS shell or public
// page components: KaTeX belongs in server code and the lazy editor
// chunk only. The KaTeX stylesheet is imported by TipTapField (so it
// rides the lazy editor chunk with its fonts processed by Vite); the
// article layout and dashboard link that same asset via
// `katex/dist/katex.min.css?url`, only when the story has math. Keep
// both imports: without the editor's, the ?url asset is an unprocessed
// copy whose relative font URLs break.
import katex from 'katex';

export const MATH_INLINE_CLASS = 'math-inline';
export const MATH_DISPLAY_CLASS = 'math-display';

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

/** Storage form for inline math: the escaped LaTeX source in a span. */
export function mathInlineHtml(latex: string): string {
	return `<span class="${MATH_INLINE_CLASS}">${escapeHtml(latex.trim())}</span>`;
}

/** Storage form for display math: the escaped LaTeX source in a div. */
export function mathDisplayHtml(latex: string): string {
	return `<div class="${MATH_DISPLAY_CLASS}">${escapeHtml(latex.trim())}</div>`;
}

/** True when stored HTML contains math (drives the KaTeX stylesheet). */
export function hasMath(html: string): boolean {
	return html.includes(`class="${MATH_INLINE_CLASS}"`) || html.includes(`class="${MATH_DISPLAY_CLASS}"`);
}

/**
 * One formula as KaTeX HTML (HTML + MathML, so screen readers get the
 * TeX source from the MathML annotation). Invalid LaTeX never throws
 * and never shows KaTeX's red error text: the source comes back in a
 * quiet .math-error span, delimiters included, so the author can see
 * exactly what to fix.
 */
export function renderLatex(latex: string, display: boolean): string {
	const source = latex.trim();
	if (!source) return '';
	try {
		return katex.renderToString(source, {
			displayMode: display,
			throwOnError: true,
			// \href, \includegraphics and friends stay inert; article HTML
			// is rendered on public pages.
			trust: false,
			strict: false,
			output: 'htmlAndMathml',
		});
	} catch {
		const delimited = display ? `$$${source}$$` : `$${source}$`;
		return `<span class="math-error">${escapeHtml(delimited)}</span>`;
	}
}

/**
 * Server-side rendering of stored math, mirroring highlightCodeBlocks:
 * runs on already-sanitised stored HTML and replaces each math element
 * with KaTeX markup inside the same wrapper class. Math written inside
 * a code block is escaped text there, never a math element, so it is
 * left alone.
 */
export function renderMath(html: string): string {
	if (!hasMath(html)) return html;
	return html
		.replace(
			new RegExp(`<div class="${MATH_DISPLAY_CLASS}">([\\s\\S]*?)</div>`, 'g'),
			(_match, inner: string) => {
				const latex = decodeEntities(inner.replace(/<[^>]*>/g, ''));
				return `<div class="${MATH_DISPLAY_CLASS}">${renderLatex(latex, true)}</div>`;
			},
		)
		.replace(
			new RegExp(`<span class="${MATH_INLINE_CLASS}">([\\s\\S]*?)</span>`, 'g'),
			(_match, inner: string) => {
				const latex = decodeEntities(inner.replace(/<[^>]*>/g, ''));
				return `<span class="${MATH_INLINE_CLASS}">${renderLatex(latex, false)}</span>`;
			},
		);
}
