// TESTING ONLY: remove before launch (this file, its import and the createDevPanel call at the end of main.js).
// A small settings panel that unlocks rooms and solves puzzles out of order, and jumps to places. F8 or the DEV
// button in the corner opens it; it frees the mouse while it is open.
export function createDevPanel(sections) {
  const css = document.createElement('style');
  css.textContent = `
    #devToggle { position: fixed; left: 12px; bottom: 12px; z-index: 60; font: 700 11px/1 "Segoe UI", Arial, sans-serif; letter-spacing: .08em;
      padding: 7px 10px; border-radius: 6px; border: 1px solid #d1a75166; background: #0c1a30cc; color: #f3d58e; cursor: pointer; }
    #devPanel { position: fixed; left: 12px; bottom: 48px; z-index: 61; width: 300px; max-height: 76vh; overflow: auto; padding: 14px 14px 10px;
      border-radius: 10px; background: #0b1526f2; border: 1px solid #d1a75155; color: #e9eef3; font: 13px/1.3 "Segoe UI", Arial, sans-serif;
      box-shadow: 0 12px 40px #0008; }
    #devPanel h3 { margin: 0 0 2px; font-size: 13px; letter-spacing: .1em; color: #f3d58e; }
    #devPanel .dev-note { margin: 0 0 10px; font-size: 11px; color: #9fb0c3; }
    #devPanel h4 { margin: 12px 0 6px; font-size: 11px; letter-spacing: .12em; color: #9fb0c3; text-transform: uppercase; }
    #devPanel button { display: block; width: 100%; margin: 0 0 5px; padding: 7px 9px; text-align: left; border-radius: 6px; cursor: pointer;
      border: 1px solid #2b3d58; background: #13233b; color: #e9eef3; font: 12px "Segoe UI", Arial, sans-serif; }
    #devPanel button:hover { background: #1b3152; }
    #devPanel button.done { border-color: #2f7d4f; color: #8fe0ae; }
    #devPanel button.done::after { content: '  ✓'; }`;
  document.head.append(css);

  const toggle = document.createElement('button');
  toggle.id = 'devToggle'; toggle.textContent = 'DEV · F8';
  const panel = document.createElement('div');
  panel.id = 'devPanel'; panel.hidden = true;
  panel.innerHTML = '<h3>DEV SETTINGS</h3><p class="dev-note">Testing only. Unlocks ignore the story order.</p>';
  for (const { title, items } of sections) {
    const h = document.createElement('h4'); h.textContent = title; panel.append(h);
    for (const { label, run } of items) {
      const b = document.createElement('button'); b.textContent = label;
      b.addEventListener('click', () => { try { run(); b.classList.add('done'); } catch (err) { console.warn('[dev]', label, err); } });
      panel.append(b);
    }
  }
  for (const el of [toggle, panel]) {
    for (const ev of ['mousedown', 'click', 'pointerdown']) el.addEventListener(ev, e => e.stopPropagation());
  }
  const setOpen = open => { panel.hidden = !open; if (open) document.exitPointerLock?.(); };
  toggle.addEventListener('click', () => setOpen(panel.hidden));
  addEventListener('keydown', e => { if (e.key === 'F8') { e.preventDefault(); setOpen(panel.hidden); } });
  document.body.append(toggle, panel);
  return { open: () => setOpen(true), close: () => setOpen(false) };
}
