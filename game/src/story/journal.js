// M. Vale's journal: a leather notebook that keeps every document you have read, sorted by kind, with no
// commentary. J opens it (the pointer is released so you can click). Clicking an entry, or up/down, selects it and shows it
// on the right-hand page; E then holds it up in front of you (its open()). With nothing selected E goes back to looking
// around, as J always does. Esc closes it and leaves the cursor free.
// Entries come from DOCS in content.js (or any { cat, title, where, canvas }).
export function createJournal({ categories, onOpen, onClose, onChange } = {}) {
  const entries = new Map(); // id -> { cat, title, where, canvas, url, order }
  let open = false, current = null, order = 0;

  const root = document.createElement('div'); root.id = 'journal'; root.hidden = true;
  root.innerHTML = `<div class="jr-book">
      <div class="jr-page jr-left"><div class="jr-owner">M. Vale</div><div class="jr-list"></div>
        <div class="jr-hint"></div></div>
      <div class="jr-spine"></div>
      <div class="jr-page jr-right"><div class="jr-doc"><img alt=""></div><div class="jr-title"></div><div class="jr-where"></div><button type="button" class="jr-hold"><kbd>E</kbd> hold it up</button>
        <div class="jr-empty">Nothing kept yet.</div></div>
    </div>`;
  document.body.appendChild(root);
  const list = root.querySelector('.jr-list'), img = root.querySelector('.jr-doc img');
  const title = root.querySelector('.jr-title'), where = root.querySelector('.jr-where'), empty = root.querySelector('.jr-empty');
  const hold = root.querySelector('.jr-hold'), hint = root.querySelector('.jr-hint');
  root.addEventListener('mousedown', e => e.stopPropagation());
  root.addEventListener('click', e => {
    e.stopPropagation();
    const id = e.target.closest('[data-id]')?.dataset.id; if (id) show(id); else if (e.target.closest('.jr-hold')) take(current);
    if (e.target === root) close();
  });

  const toast = document.createElement('div'); toast.id = 'journalToast'; toast.hidden = true; document.body.appendChild(toast);
  let toastTimer = 0;
  const unreadCount = () => { let n = 0; for (const e of entries.values()) if (e.unread) n++; return n; };
  const notify = () => onChange?.({ size: entries.size, unread: unreadCount(), open });

  function sorted() {
    const out = [];
    for (const c of categories) for (const [id, e] of [...entries].filter(([, e]) => e.cat === c).sort((a, b) => a[1].order - b[1].order)) out.push(id);
    for (const [id, e] of entries) if (!categories.includes(e.cat)) out.push(id);
    return out;
  }
  function render() {
    const at = list.scrollTop; list.innerHTML = '';
    for (const c of categories) {
      const ids = sorted().filter(id => entries.get(id).cat === c); if (!ids.length) continue;
      const h = document.createElement('div'); h.className = 'jr-cat'; h.textContent = c; list.appendChild(h);
      for (const id of ids) {
        const e = entries.get(id), row = document.createElement('div');
        row.className = 'jr-item' + (id === current ? ' on' : '') + (e.unread ? ' new' : ''); row.dataset.id = id; row.textContent = e.title;
        list.appendChild(row);
      }
    }
    const e = current && entries.get(current);
    list.scrollTop = at; empty.hidden = !!e; img.hidden = hold.hidden = !e;
    empty.textContent = entries.size ? 'Click an item to see it here.' : 'Nothing kept yet.';
    hint.innerHTML = e ? '<kbd>E</kbd> hold it up · <kbd>J</kbd> close' : '<kbd>E</kbd> or <kbd>J</kbd> close';
    hint.innerHTML += '<br><kbd>↑</kbd> <kbd>↓</kbd> turn the pages';
    if (e) { e.url ||= e.canvas.toDataURL('image/jpeg', 0.9); img.src = e.url; title.textContent = e.title; where.textContent = e.where ? `Found: ${e.where}` : ''; e.unread = false; }
    else { title.textContent = ''; where.textContent = ''; }
    notify();
  }
  function show(id) { if (!entries.has(id)) return; current = id; render(); list.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }

  function take(id) { const e = entries.get(id); if (!e) return; current = id; e.unread = false; close(true); e.open?.(); } // open() takes the mouse back if it needs it

  function add(id, e) {
    if (entries.has(id)) { const old = entries.get(id); if (e.canvas && e.canvas !== old.canvas) { old.canvas = e.canvas; old.url = null; } if (e.open) old.open = e.open; return false; }
    entries.set(id, { ...e, order: order++, unread: !e.silent });
    if (e.silent) { notify(); return true; }
    clearTimeout(toastTimer); toast.textContent = `Kept in your journal: ${e.title}  ·  J`; toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
    if (open) render(); else notify();
    return true;
  }
  function openAt(id) {
    if (!open) { open = true; root.hidden = false; onOpen?.(); }
    current = id && entries.has(id) ? id : null; list.scrollTop = 0; // nothing selected yet, so E still means "back to the game"
    render(); list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }
  function close(free = false) { if (!open) return; open = false; root.hidden = true; onClose?.({ free }); notify(); }
  function key(e) {
    const k = e.key.toLowerCase();
    if ((k === 'e' || e.key === 'Enter') && current) { if (!e.repeat) take(current); e.preventDefault(); return; }
    if (k === 'j' || k === 'e' || e.key === 'Escape') { close(e.key === 'Escape'); e.preventDefault(); return; }
    const ids = sorted(), i = ids.indexOf(current);
    if (k === 'arrowdown' || k === 's' || k === 'arrowright' || k === 'd') show(ids[Math.min(ids.length - 1, i + 1)]);
    if (k === 'arrowup' || k === 'w' || k === 'arrowleft' || k === 'a') show(ids[Math.max(0, i - 1)]);
    e.preventDefault();
  }
  function reset() { entries.clear(); current = null; order = 0; close(); notify(); }
  return { add, open: openAt, close, key, reset, has: id => entries.has(id), get isOpen() { return open; }, get size() { return entries.size; }, get unreadCount() { return unreadCount(); }, ids: () => sorted() };
}
