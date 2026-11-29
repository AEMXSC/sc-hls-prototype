/*
 * Live drafts from SC Studio's record mode: as the author types, Studio posts
 *   { type: 'structured-content', org, site, path, data }
 * and this patches the record's fields in place (markup: lib/pages.mjs). A changed reference
 * (another ISI, say) is fetched as a block from this server. Messages are accepted only from
 * SC Studio's origins, or from Studio on localhost while this page is local too.
 */
(() => {
  if (window.self === window.top) return;
  const STUDIO = /^https:\/\/[a-z0-9-]+--sc-studio--aemxsc\.(preview\.da\.live|aem\.(page|live))$/;
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const allowed = (origin) => STUDIO.test(origin) || (LOCAL.test(window.location.origin) && LOCAL.test(origin));
  const tier = document.body.dataset.tier || 'preview';
  let taxonomy = {};
  try {
    taxonomy = JSON.parse(document.getElementById('sc-taxonomy')?.textContent || '{}');
  } catch { /* tags show their ids */ }

  const ALLOWED = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'STRONG', 'EM', 'U', 'S', 'CODE', 'SUP', 'SUB', 'BR', 'A', 'B', 'I']);
  /** The SDK's rich-text subset as DOM nodes: other elements are unwrapped, attributes dropped. */
  function richNodes(html) {
    const doc = new DOMParser().parseFromString(String(html ?? ''), 'text/html');
    const clean = (node) => [...node.childNodes].flatMap((child) => {
      if (child.nodeType === Node.TEXT_NODE) return [document.createTextNode(child.textContent)];
      if (child.nodeType !== Node.ELEMENT_NODE || /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE)$/.test(child.tagName)) return [];
      if (!ALLOWED.has(child.tagName)) return clean(child);
      const el = document.createElement(child.tagName);
      const href = child.getAttribute('href');
      if (child.tagName === 'A' && href && /^(https?:|mailto:|tel:|\/|#)/i.test(href.trim())) el.setAttribute('href', href.trim());
      el.append(...clean(child));
      return [el];
    });
    return clean(doc.body);
  }

  const text = (v) => (v === undefined || v === null ? '' : String(v));
  const chip = (id) => Object.assign(document.createElement('span'), { className: 'tag', textContent: taxonomy[id] ?? id });

  const make = (tag, className, textContent) => Object.assign(document.createElement(tag), { className, textContent: textContent ?? '' });
  /** One page section, as lib/pages.mjs draws it: a stat, a benefit or a quote. */
  function section(s) {
    if (s?.type === 'stat') {
      const box = make('div', 'section stat');
      box.append(make('strong', '', text(s.value)), make('span', '', text(s.label)));
      if (s.footnote) box.append(make('small', '', s.footnote));
      return box;
    }
    if (s?.type === 'benefit') {
      const box = make('div', 'section benefit');
      const body = make('div', 'rich');
      body.append(...richNodes(s.text));
      box.append(make('h3', '', text(s.heading)), body);
      return box;
    }
    if (s?.type === 'quote') {
      const box = make('blockquote', 'section quote');
      box.append(make('p', '', text(s.quote)));
      if (s.attribution) box.append(make('cite', '', s.attribution));
      return box;
    }
    return null;
  }

  async function swapReference(el, value) {
    if (el.dataset.scValue === (value ?? '')) return;
    el.dataset.scValue = value ?? '';
    if (!value) {
      el.replaceChildren(Object.assign(document.createElement('span'), { className: 'hint', textContent: 'Not linked' }));
      return;
    }
    try {
      const resp = await fetch(`/view${value}?tier=${encodeURIComponent(tier)}&embed=${encodeURIComponent(el.dataset.scEmbed)}`);
      if (el.dataset.scValue !== value) return; // changed again meanwhile
      // our own server's markup for the referenced record, already sanitized there
      el.innerHTML = resp.ok ? await resp.text() : '<span class="hint">Not published on this tier yet</span>';
    } catch {
      el.replaceChildren(Object.assign(document.createElement('span'), { className: 'hint', textContent: value }));
    }
  }

  function apply(el, value) {
    switch (el.dataset.scKind) {
      case 'html':
        el.replaceChildren(...richNodes(value));
        el.closest('[data-sc-section]')?.toggleAttribute('hidden', !text(value).replace(/<[^>]*>/g, '').trim());
        break;
      case 'asset': {
        const url = text(value);
        if (/^https:\/\//.test(url)) {
          const img = document.createElement('img');
          img.src = url;
          img.alt = el.querySelector('img')?.alt ?? '';
          el.replaceChildren(img);
        } else {
          el.replaceChildren(Object.assign(document.createElement('span'), { className: 'placeholder', textContent: 'No image yet' }));
        }
        break;
      }
      case 'tags': el.replaceChildren(...(Array.isArray(value) ? value : []).map(chip)); break;
      case 'sections':
        el.replaceChildren(...(Array.isArray(value) ? value : []).map(section).filter(Boolean));
        arrange(el);
        break;
      case 'reference': swapReference(el, value); break;
      case 'boolean': el.textContent = value ? 'Accepting new patients' : 'Not accepting new patients'; break;
      case 'list': el.textContent = (Array.isArray(value) ? value : []).join(', '); break;
      default: el.textContent = text(value);
    }
  }

  /*
   * Page assembly on the page, as Contentful Studio and Contentstack Visual Builder do: once
   * Studio has connected, page sections can be dragged, moved, removed and added here. Each
   * change goes to Studio as an action; Studio applies it to the record and sends the draft back.
   */
  let studio = null;
  function act(list, message) {
    const path = list.closest('[data-sc-record]')?.dataset.scRecord;
    window.parent.postMessage({
      type: 'structured-content-action', path, pointer: `/data/${list.dataset.scField}`, ...message,
    }, studio);
  }
  const tool = (label, title, onClick) => {
    const b = make('button', 'sc-tool', label);
    Object.assign(b, { type: 'button', title });
    b.setAttribute('aria-label', title);
    b.addEventListener('click', onClick);
    return b;
  };
  function arrange(list) {
    if (!studio) return;
    const items = [...list.children].filter((c) => c.classList.contains('section'));
    let dragged = -1;
    items.forEach((item, i) => {
      item.draggable = true;
      item.classList.add('sc-arrangeable');
      const tools = make('div', 'sc-tools');
      tools.append(
        make('span', 'sc-handle', '⠿'),
        tool('↑', 'Move up', () => i > 0 && act(list, { action: 'move', from: i, to: i - 1 })),
        tool('↓', 'Move down', () => i < items.length - 1 && act(list, { action: 'move', from: i, to: i + 1 })),
        tool('✕', 'Remove', () => act(list, { action: 'remove', from: i })),
      );
      item.prepend(tools);
      item.addEventListener('dragstart', (ev) => { dragged = i; ev.dataTransfer.effectAllowed = 'move'; item.classList.add('sc-dragging'); });
      item.addEventListener('dragend', () => item.classList.remove('sc-dragging'));
      item.addEventListener('dragover', (ev) => { ev.preventDefault(); item.classList.add('sc-drop'); });
      item.addEventListener('dragleave', () => item.classList.remove('sc-drop'));
      item.addEventListener('drop', (ev) => {
        ev.preventDefault();
        item.classList.remove('sc-drop');
        if (dragged >= 0 && dragged !== i) act(list, { action: 'move', from: dragged, to: i });
        dragged = -1;
      });
    });
    let variants = [];
    try { variants = JSON.parse(list.dataset.scVariants || '[]'); } catch { /* no add bar */ }
    if (!variants.length) return;
    const adder = make('div', 'sc-adder');
    const pick = document.createElement('select');
    pick.setAttribute('aria-label', 'Model of the new section');
    variants.forEach((title, i) => pick.append(new Option(title, String(i))));
    adder.append(pick, tool('+ Add section', 'Add a section at the end', () => act(list, { action: 'add', to: items.length, variant: Number(pick.value) })));
    list.append(adder);
  }
  const arrangeAll = () => document.querySelectorAll('[data-sc-kind="sections"]').forEach(arrange);

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || !allowed(e.origin) || e.data?.type !== 'structured-content') return;
    if (!studio) {
      studio = e.origin; // Studio is here: sections can be arranged on the page
      arrangeAll();
    }
    const { path, data } = e.data;
    if (typeof path !== 'string' || !data || typeof data !== 'object') return;
    const root = document.querySelector(`[data-sc-record="${CSS.escape(path)}"]`);
    if (!root) return;
    root.querySelectorAll('[data-sc-field]').forEach((el) => {
      // this record's own fields, not those of a record it references
      if (el.closest('[data-sc-record]') !== root || !Object.hasOwn(data, el.dataset.scField)) return;
      apply(el, data[el.dataset.scField]);
    });
  });
  window.parent.postMessage({ type: 'structured-content-ready' }, '*'); // carries no data
})();
