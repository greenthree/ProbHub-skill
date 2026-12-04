const PROBHUB_MARKDOWN_TAGS = new Set([
  'a', 'blockquote', 'br', 'code', 'del', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'img', 'kbd', 'li', 'ol', 'p', 'pre', 'span', 'strong', 'sub', 'sup', 'table',
  'tbody', 'td', 'th', 'thead', 'tr', 'ul'
]);
const PROBHUB_MARKDOWN_DROP_CONTENT = new Set([
  'audio', 'base', 'canvas', 'embed', 'form', 'iframe', 'math', 'noscript', 'object',
  'script', 'style', 'svg', 'template', 'video', 'xmp'
]);
const PROBHUB_MARKDOWN_ATTRIBUTES = {
  a: new Set(['href', 'title', 'target', 'rel']),
  code: new Set(['class']),
  img: new Set(['src', 'alt', 'title']),
  ol: new Set(['start']),
  td: new Set(['align']),
  th: new Set(['align'])
};

function markdownUrlIsSafe(value, attribute) {
  try {
    const parsed = new URL(String(value || '').trim(), window.location.origin);
    if (attribute === 'href') return new Set(['http:', 'https:', 'mailto:']).has(parsed.protocol);
    return parsed.origin === window.location.origin && new Set(['http:', 'https:']).has(parsed.protocol);
  } catch (_) {
    return false;
  }
}

function sanitizeRenderedMarkdown(html) {
  const template = document.createElement('template');
  template.innerHTML = String(html || '');
  for (const node of Array.from(template.content.querySelectorAll('*'))) {
    const tag = node.localName;
    if (PROBHUB_MARKDOWN_DROP_CONTENT.has(tag)) {
      node.remove();
      continue;
    }
    if (!PROBHUB_MARKDOWN_TAGS.has(tag)) {
      node.replaceWith(...node.childNodes);
      continue;
    }
    const allowed = PROBHUB_MARKDOWN_ATTRIBUTES[tag] || new Set();
    for (const attribute of Array.from(node.attributes)) {
      const name = attribute.name.toLowerCase();
      if (!allowed.has(name) || name.startsWith('on') || name === 'style' || name === 'srcdoc') {
        node.removeAttribute(attribute.name);
        continue;
      }
      if ((name === 'href' || name === 'src') && !markdownUrlIsSafe(attribute.value, name)) {
        node.removeAttribute(attribute.name);
      }
    }
    if (tag === 'a') {
      const target = node.getAttribute('target');
      if (target && target !== '_blank' && target !== '_self') node.removeAttribute('target');
      if (node.getAttribute('target') === '_blank') node.setAttribute('rel', 'noopener noreferrer');
    }
  }
  return template.content;
}

if (typeof window !== 'undefined') {
  window.ProbHubMarkdownSanitizer = {
    sanitizeRenderedMarkdown,
    markdownUrlIsSafe,
  };
}
