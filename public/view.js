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
   * Studio has connected, a section is selected by clicking it (Studio shows only its fields),
   * dragged or moved, removed, and added with a "+" at the place it should go. Each change goes
   * to Studio as an action; Studio applies it to the record and sends the draft back.
   *   page -> Studio  structured-content-action { path, pointer, action, from, to, variant }
   *                   structured-content-select { path, pointer, index }  (index null: the page)
   *   Studio -> page  structured-content-focus  { path, pointer, index }
   */
  let studio = null;
  let selected = null; // { pointer, index }: the section selected in Studio
  const recordOf = (el) => el.closest('[data-sc-record]')?.dataset.scRecord;
  const pointerOf = (list) => `/data/${list.dataset.scField}`;
  function act(list, message) {
    window.parent.postMessage({
      type: 'structured-content-action', path: recordOf(list), pointer: pointerOf(list), ...message,
    }, studio);
  }
  const tool = (label, title, onClick, cls = 'sc-tool') => {
    const b = make('button', cls, label);
    Object.assign(b, { type: 'button', title });
    b.setAttribute('aria-label', title);
    b.addEventListener('click', (ev) => {
      ev.stopPropagation(); // a tool click doesn't also select the section
      onClick(ev);
    });
    return b;
  };

  /** The menu of section models, opened from a "+": the new section goes in at `to`. */
  const menu = make('div', 'sc-menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  const closeMenu = () => { menu.hidden = true; };
  function openMenu(anchor, list, to, variants) {
    menu.replaceChildren(make('p', 'sc-menu-title', 'Add a section'), ...variants.map((title, i) => {
      const item = tool(title, `Add a ${title} section`, () => {
        closeMenu();
        act(list, { action: 'add', to, variant: i });
      }, 'sc-menu-item');
      item.setAttribute('role', 'menuitem');
      return item;
    }));
    anchor.append(menu);
    menu.hidden = false;
    menu.querySelector('button')?.focus();
  }
  document.addEventListener('click', (ev) => { if (!menu.contains(ev.target)) closeMenu(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeMenu(); });

  function markSelected(scroll) {
    document.querySelectorAll('.sc-selected').forEach((el) => el.classList.remove('sc-selected'));
    if (!selected || selected.index === null) return;
    const list = [...document.querySelectorAll('[data-sc-kind="sections"]')].find((l) => pointerOf(l) === selected.pointer);
    const item = list && [...list.children].filter((c) => c.classList.contains('section'))[selected.index];
    if (!item) return;
    item.classList.add('sc-selected');
    if (scroll) item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function select(list, index) {
    selected = { pointer: pointerOf(list), index };
    markSelected(false);
    window.parent.postMessage({
      type: 'structured-content-select', path: recordOf(list), pointer: selected.pointer, index,
    }, studio);
  }

  function arrange(list) {
    if (!studio) return;
    const items = [...list.children].filter((c) => c.classList.contains('section'));
    let variants = [];
    try { variants = JSON.parse(list.dataset.scVariants || '[]'); } catch { /* no "+" */ }
    const insert = (to, where) => tool('+', `Add a section ${where}`, (ev) => openMenu(ev.currentTarget.parentElement, list, to, variants), `sc-insert ${where.split(' ')[0]}`);
    let dragged = -1;
    items.forEach((item, i) => {
      item.draggable = true;
      item.classList.add('sc-arrangeable');
      item.tabIndex = 0;
      // a named tag with its actions, as Contentful Studio puts on the selected component
      const type = [...item.classList].find((c) => c !== 'section' && !c.startsWith('sc-')) ?? 'section';
      const tools = make('div', 'sc-tools');
      tools.append(
        make('span', 'sc-handle', '⠿'),
        make('span', 'sc-label', type[0].toUpperCase() + type.slice(1)),
        tool('↑', 'Move up', () => i > 0 && act(list, { action: 'move', from: i, to: i - 1 })),
        tool('↓', 'Move down', () => i < items.length - 1 && act(list, { action: 'move', from: i, to: i + 1 })),
        tool('Delete', 'Delete this section', () => act(list, { action: 'remove', from: i })),
      );
      item.prepend(tools);
      if (variants.length) item.append(insert(i, 'before this one'), insert(i + 1, 'after this one'));
      item.addEventListener('click', () => select(list, i));
      item.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target === item) select(list, i); });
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
    if (!variants.length) return;
    // the end of the list: a tile to add one more, or the blank canvas when there are none yet
    const tile = make('div', items.length ? 'sc-add-tile' : 'sc-add-tile sc-empty');
    if (!items.length) {
      tile.append(make('p', 'sc-empty-title', 'Blank canvas'), make('p', 'sc-empty-text', 'This page has no sections yet. Add the first one; the parts its model requires stay in place.'));
    }
    const choices = make('div', 'sc-choices');
    choices.append(...variants.map((title, i) => tool(`+ ${title}`, `Add a ${title} section${items.length ? ' at the end' : ''}`, () => act(list, { action: 'add', to: items.length, variant: i }), 'sc-choice')));
    tile.append(choices);
    list.append(tile);
    markSelected(false);
  }
  const arrangeAll = () => document.querySelectorAll('[data-sc-kind="sections"]').forEach(arrange);

  /*
   * A component dragged from Studio's palette (Studio says which with structured-content-drag):
   * the page marks where it would go, before or after the section under the pointer, and on
   * drop asks Studio to add it there.
   */
  let incoming = null; // { pointer, variant } while a component is dragged in
  const clearDropMark = () => document.querySelectorAll('.sc-drop-before, .sc-drop-after, .sc-drop-end')
    .forEach((el) => el.classList.remove('sc-drop-before', 'sc-drop-after', 'sc-drop-end'));
  /** Where a drop at this point goes: { list, to, mark: [element, class] }, or null. */
  function dropPlace(ev) {
    const list = [...document.querySelectorAll('[data-sc-kind="sections"]')].find((l) => pointerOf(l) === incoming?.pointer);
    if (!list) return null;
    const items = [...list.children].filter((c) => c.classList.contains('section'));
    const over = ev.target.closest?.('.section');
    if (over && items.includes(over)) {
      const box = over.getBoundingClientRect();
      const after = ev.clientX > box.left + box.width / 2;
      return { list, to: items.indexOf(over) + Number(after), mark: [over, after ? 'sc-drop-after' : 'sc-drop-before'] };
    }
    const tile = list.querySelector('.sc-add-tile');
    if (ev.target.closest?.('.sc-add-tile') || ev.target.closest?.('[data-sc-kind="sections"]') === list) {
      return { list, to: items.length, mark: [tile ?? list, 'sc-drop-end'] };
    }
    return null;
  }
  document.addEventListener('dragover', (ev) => {
    if (!incoming) return;
    const place = dropPlace(ev);
    clearDropMark();
    if (!place) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'copy';
    place.mark[0].classList.add(place.mark[1]);
  });
  document.addEventListener('drop', (ev) => {
    if (!incoming) return;
    const place = dropPlace(ev);
    clearDropMark();
    if (!place) return;
    ev.preventDefault();
    act(place.list, { action: 'add', to: place.to, variant: incoming.variant });
  });

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || !allowed(e.origin)) return;
    if (e.data?.type === 'structured-content-focus' && studio === e.origin) {
      const { pointer, index } = e.data;
      if (typeof pointer === 'string' && (index === null || Number.isInteger(index))) {
        selected = { pointer, index };
        markSelected(true);
      }
      return;
    }
    if (e.data?.type === 'structured-content-drag' && studio === e.origin) {
      const { pointer, variant } = e.data;
      incoming = typeof pointer === 'string' && Number.isInteger(variant) ? { pointer, variant } : null;
      document.body.classList.toggle('sc-incoming', Boolean(incoming));
      if (!incoming) clearDropMark();
      return;
    }
    if (e.data?.type !== 'structured-content') return;
    if (!studio) {
      studio = e.origin; // Studio is here: sections can be arranged on the page
      document.body.classList.add('sc-studio');
      arrangeAll();
    }
    const { path, data } = e.data;
    if (typeof path !== 'string' || !data || typeof data !== 'object') return;
    const root = document.querySelector(`[data-sc-record="${CSS.escape(path)}"]`);
    if (!root) return;
    root.querySelectorAll('[data-sc-field]').forEach((el) => {
      // this record's own fields, not those of a record it references
      if (el.closest('[data-sc-record]') !== root) return;
      // an empty list isn't in the draft at all (DA's storage drops it): sections then are none
      const list = el.dataset.scKind === 'sections';
      if (!list && !Object.hasOwn(data, el.dataset.scField)) return;
      apply(el, data[el.dataset.scField] ?? (list ? [] : undefined));
    });
  });
  // clicking the page outside its sections selects the page itself (its own fields in Studio)
  document.addEventListener('click', (ev) => {
    if (!studio || ev.target.closest('.section, .sc-add-tile, .sc-menu')) return;
    const list = document.querySelector('[data-sc-kind="sections"]');
    if (list && ev.target.closest('[data-sc-record]') === list.closest('[data-sc-record]')) select(list, null);
  });
  window.parent.postMessage({ type: 'structured-content-ready' }, '*'); // carries no data
})();
