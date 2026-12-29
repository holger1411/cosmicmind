// Search and the marker in "On this page". The site works without either.
// A file of its own, so that the Content-Security-Policy needs no inline scripts.

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// ---- Search. The index is written by `pagefind` after `astro build`, so it
// is missing in the dev server.
let engine;
const load = () => (engine ??= import('/pagefind/pagefind.js').then(async (pf) => (await pf.init(), pf)));

/** An excerpt is HTML with <mark>. Take its text and the marks, nothing else. */
const excerpt = (html) =>
  [...new DOMParser().parseFromString(html, 'text/html').body.childNodes].map((n) =>
    n.nodeName === 'MARK' ? el('mark', { textContent: n.textContent }) : n.textContent);

function mountSearch(root) {
  const input = el('input', { type: 'search', placeholder: 'Search the docs', autocomplete: 'off', spellcheck: false });
  input.setAttribute('aria-label', 'Search the docs');
  const status = el('p', { className: 'search-status' });
  status.setAttribute('role', 'status');
  const list = el('ul', { className: 'search-results' });
  const more = el('button', { type: 'button', className: 'button', textContent: 'Show more', hidden: true });
  root.append(input, status, list, more);
  const STEP = 8;
  let results = [];
  let shown = ''; // the query that the list belongs to
  let openFirst = false; // Enter was pressed before its results were there

  const items = async (from) => (await Promise.all(results.slice(from, from + STEP).map((r) => r.data()))).map((hit) =>
    el('li', {}, el('a', { href: hit.url }, el('strong', { textContent: hit.meta.title }), el('span', {}, ...excerpt(hit.excerpt)))));
  const reset = () => { list.replaceChildren(); results = []; shown = ''; more.hidden = true; };

  more.addEventListener('click', async () => {
    const from = list.children.length, query = shown;
    const next = await items(from);
    if (shown !== query || list.children.length !== from) return;
    list.append(...next);
    more.hidden = list.children.length >= results.length;
    next[0]?.querySelector('a').focus();
  });

  input.addEventListener('focus', () => load().catch(() => {}), { once: true });
  input.addEventListener('input', async () => {
    const query = input.value.trim();
    openFirst = false;
    if (!query) return reset(), void (status.textContent = '');
    try {
      const found = await (await load()).debouncedSearch(query, {}, 120);
      if (!found) return; // a newer search is running
      if (input.value.trim() !== query) return;
      results = found.results;
      const first = await items(0);
      if (input.value.trim() !== query) return;
      const total = results.length;
      status.textContent = total === 0 ? `Nothing found for “${query}”.` : `${total} ${total === 1 ? 'page' : 'pages'}`;
      list.replaceChildren(...first);
      shown = query;
      more.hidden = total <= STEP;
      if (openFirst) list.querySelector('a')?.click();
    } catch {
      engine = undefined;
      reset();
      status.textContent = 'The search index is not available. `npm run build` creates it.';
    }
  });

  root.addEventListener('keydown', (event) => {
    const stops = [input, ...list.querySelectorAll('a')];
    const at = stops.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      stops[Math.min(Math.max(at + (event.key === 'ArrowDown' ? 1 : -1), 0), stops.length - 1)].focus();
    } else if (event.key === 'Enter' && at === 0 && !event.isComposing) {
      if (shown === input.value.trim()) stops[1]?.click();
      else openFirst = true;
    }
  });
  return input;
}

const dialog = document.querySelector('body > dialog');
const onPage = document.querySelector('main [data-search]');
const pageInput = onPage && mountSearch(onPage);
let dialogInput;

function openSearch() {
  if (pageInput) return pageInput.focus();
  dialogInput ??= mountSearch(dialog.querySelector('[data-search]'));
  if (!dialog.open) dialog.showModal();
  dialogInput.focus();
  dialogInput.select();
}

const trigger = document.querySelector('body > header .search-link');
trigger.append(el('kbd', { textContent: /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K' }));
trigger.addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  openSearch();
});
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) event.preventDefault(), openSearch();
});
dialog.addEventListener('click', (event) => event.target === dialog && dialog.close());
pageInput?.focus();

// ---- "On this page": mark the section being read.
const links = new Map([...document.querySelectorAll('.toc a')].map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
const headings = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean);
if (headings.length) {
  let queued = false;
  const mark = () => {
    queued = false;
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    const current = atEnd && scrollY > 0 ? headings.at(-1) : (headings.findLast((h) => h.getBoundingClientRect().top < 140) ?? headings[0]);
    for (const [id, a] of links) id === current.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
  };
  addEventListener('scroll', () => queued || ((queued = true), requestAnimationFrame(mark)), { passive: true });
  mark();
}
