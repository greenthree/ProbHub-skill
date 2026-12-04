declare global {
  interface Window {
    marked?: { parse: (src: string) => string };
    ProbHubMarkdownSanitizer?: {
      sanitizeRenderedMarkdown: (html: string) => DocumentFragment;
      markdownUrlIsSafe: (value: string, attribute: string) => boolean;
    };
    MathJax?: {
      typesetClear?: (elements?: HTMLElement[]) => void;
      typesetPromise?: (elements?: HTMLElement[]) => Promise<void>;
    };
  }
}

export function renderMarkdownToElement(
  el: HTMLElement | null,
  text: string | undefined,
  subtitle: string,
  problemId?: string
): void {
  if (!el) return;
  if (!text || !text.trim()) {
    const empty = document.createElement('span');
    empty.className = 'statement-empty';
    empty.textContent = '暂无内容...';
    el.replaceChildren(empty);
    return;
  }

  const parsedHtml = window.marked ? window.marked.parse(text) : text;
  const sanitizer = window.ProbHubMarkdownSanitizer;
  if (!sanitizer) {
    el.textContent = text;
    return;
  }
  el.replaceChildren(sanitizer.sanitizeRenderedMarkdown(parsedHtml));

  if (problemId && subtitle) {
    const base = new URL(`/workspace/${encodeURIComponent(problemId)}/`, window.location.origin);
    el.querySelectorAll<HTMLImageElement>('img[src]').forEach((img) => {
      const source = img.getAttribute('src') || '';
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(source)) return;
      const resolved = new URL(source, base);
      const prefix = `/workspace/${encodeURIComponent(problemId)}/`;
      if (!resolved.pathname.startsWith(prefix)) return;
      let asset: string[];
      try {
        asset = resolved.pathname.slice(prefix.length).split('/').map(decodeURIComponent);
      } catch {
        return;
      }
      if (!asset.length || asset.some((part) => !part || part === '.' || part === '..')) return;
      img.src = `/api/problem-assets/${encodeURIComponent(subtitle)}/${encodeURIComponent(problemId)}/${asset.map(encodeURIComponent).join('/')}`;
    });
  }

  if (window.MathJax && window.MathJax.typesetPromise) {
    window.MathJax.typesetClear?.([el]);
    window.MathJax.typesetPromise([el]).catch(() => {
      // Ignore transient typeset errors during rapid typing
    });
  }
}
