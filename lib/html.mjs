/*
 * HTML helpers for the record pages. Rich text is stored as the SC SDK's subset (p, headings,
 * lists, blockquote, inline marks, links); the SDK sanitizes on write, and this keeps only that
 * subset again on the way out, so a value that got in another way can't run script on the page.
 */

const ESCAPES = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

const ALLOWED = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote',
  'strong', 'em', 'u', 's', 'code', 'sup', 'sub', 'br', 'a', 'b', 'i']);
const SAFE_HREF = /^(https?:|mailto:|tel:|\/|#)/i;

/** The SDK's rich-text subset, with only href and title kept on links. */
export function richText(html) {
  return String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|template|svg|math)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (tag, rawName, attrs) => {
      const name = rawName.toLowerCase();
      if (!ALLOWED.has(name)) return '';
      if (tag.startsWith('</')) return `</${name}>`;
      if (name !== 'a') return `<${name}>`;
      const attr = (key) => new RegExp(`\\b${key}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(attrs);
      const href = attr('href');
      const title = attr('title');
      const hrefValue = href ? (href[2] ?? href[3]).trim() : '';
      const parts = [
        SAFE_HREF.test(hrefValue) ? ` href="${escapeHtml(hrefValue)}"` : '',
        title ? ` title="${escapeHtml(title[2] ?? title[3])}"` : '',
      ];
      return `<a${parts.join('')}>`;
    })
    // stray < and > that weren't tags
    .replace(/<(?![a-z/])/gi, '&lt;');
}

/** JSON for a <script> element: no way to close the element from inside a value. */
export const scriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
