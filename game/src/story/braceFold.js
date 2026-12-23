// Puzzle 6: the card in your hands. Eight paper panels in CSS 3D. Clicking a crease folds it away from you like a map: the
// two panels beside it swing back together while the rest of the card closes over them, so the paper stays joined up all
// the way through. The folds stay as you left them when you put the card away. Styles are at the end of style.css.
import { PANELS, CARD, canTuck, drawCard } from './braceCard.js';

export function createFoldingCard({ onClose, onFold, note } = {}) {
  const root = document.createElement('div'); root.id = 'foldCard'; root.hidden = true;
  root.innerHTML = '<div class="fc-stage"><div class="fc-card"></div></div><div class="fc-note"></div><div class="fc-help"><span><kbd>Click</kbd> a crease to tuck it behind</span><span><kbd>Click</kbd> a join to open it</span><span><kbd>←</kbd><kbd>→</kbd><kbd>Enter</kbd> by keyboard</span><span><kbd>C</kbd> or <kbd>E</kbd> put it away</span></div>';
  document.body.appendChild(root);
  const stage = root.querySelector('.fc-stage'), card = root.querySelector('.fc-card'), noteEl = root.querySelector('.fc-note');
  const panels = [], creases = [], FOLD_MS = 620;
  const turn = Array(PANELS).fill(0); // how far each crease is folded, 0 to 1
  let raf = 0, last = 0;
  let tucks = [], open = false, cursor = 1, built = false;

  function build() { // drawn the first time the card is picked up, not while the game loads
    built = true; const url = drawCard(2).toDataURL('image/png'); 
    for (let i = 0; i < PANELS; i++) {
      const p = document.createElement('div'); p.className = 'fc-panel'; p.style.width = `${CARD.w}px`; p.style.height = `${CARD.h}px`;
      p.innerHTML = '<div class="fc-front"></div><div class="fc-shade"></div>';
      p.firstChild.style.cssText = `background-image:url(${url});background-size:${PANELS * CARD.w}px ${CARD.h}px;background-position:${-i * CARD.w}px 0`;
      card.appendChild(p); panels.push(p);
    }
    for (let k = 1; k <= PANELS - 3; k++) { // the clickable strip over each crease, on a flat layer so hits are exact
      const b = document.createElement('button'); b.className = 'fc-crease'; b.dataset.k = k; b.style.height = `${CARD.h}px`; b.setAttribute('aria-label', `Crease ${k}`);
      stage.appendChild(b); creases[k] = b;
    }
  }
  function layout() {
    const scale = Math.min(1, innerWidth * 0.94 / (PANELS * CARD.w), (innerHeight - 140) / CARD.h);
    stage.style.width = `${PANELS * CARD.w}px`; stage.style.height = `${CARD.h}px`; stage.style.transform = `translate(-50%, -54%) scale(${scale})`;
    for (let k = 1; k <= PANELS - 3; k++) {
      const b = creases[k], tucked = tucks.includes(k);
      b.hidden = !tucked && !canTuck(tucks, k); b.classList.toggle('join', tucked); b.style.zIndex = tucked ? 1 : 2;
    }
    if (creases[cursor].hidden) cursor = [1, 2, 3, 4, 5].find(k => !creases[k].hidden) ?? 1;
    for (let k = 1; k <= PANELS - 3; k++) creases[k].classList.toggle('on', k === cursor);
    noteEl.textContent = note?.(tucks) || '';
    pose(); if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
  }
  // Move every crease towards where it should be, at a steady rate; pose() eases it
  function step(now) {
    raf = 0; const d = Math.min(0.1, (now - last) / FOLD_MS); last = now; let moving = false;
    for (let k = 1; k <= PANELS - 3; k++) {
      const to = tucks.includes(k) ? 1 : 0; if (turn[k] === to) continue;
      turn[k] = to > turn[k] ? Math.min(1, turn[k] + d) : Math.max(0, turn[k] - d); moving ||= turn[k] !== to;
    }
    pose(); if (moving && open) raf = requestAnimationFrame(step);
  }
  // Lay the panels out as one strip of paper: each starts exactly where the last one ends
  function pose() {
    const angle = k => { const t = turn[k] || 0; return t * t * (3 - 2 * t) * Math.PI / 2; };
    const angles = panels.map((_, i) => angle(i) || -angle(i - 1)); // panel k swings back, panel k + 1 comes forward again
    let x = (PANELS * CARD.w - angles.reduce((w, a) => w + Math.cos(a) * CARD.w, 0)) / 2, z = 0; // kept in the middle
    const at = [];
    panels.forEach((p, i) => {
      const a = angles[i]; at[i] = x;
      p.style.transform = `translate3d(${x.toFixed(2)}px, 0, ${z.toFixed(2)}px) rotateY(${(a * 180 / Math.PI).toFixed(2)}deg)`;
      p.style.visibility = Math.abs(a) > 1.565 ? 'hidden' : ''; // edge on, behind the join
      p.lastChild.style.opacity = (Math.abs(Math.sin(a)) * (a > 0 ? 0.6 : 0.4)).toFixed(3);
      x += Math.cos(a) * CARD.w; z = a > 0 ? -Math.sin(a) * CARD.w : 0;
    });
    for (let k = 1; k <= PANELS - 3; k++) creases[k].style.left = `${(at[tucks.includes(k) ? k : k + 1] - 17).toFixed(1)}px`;
  }
  function toggle(k) {
    if (tucks.includes(k)) tucks = tucks.filter(t => t !== k); else if (canTuck(tucks, k)) tucks = [...tucks, k].sort((a, b) => a - b); else return;
    cursor = k; root.classList.add('still'); onFold?.(tucks); layout(); // 'still': no glow over the new join until the mouse moves
  }
  function move(d) { let k = cursor; do k += d; while (k >= 1 && k <= PANELS - 3 && creases[k].hidden); if (k >= 1 && k <= PANELS - 3) { cursor = k; layout(); } }
  function close(free = false) { if (!open) return; open = false; root.hidden = true; onClose?.({ free }); } // free: leave the cursor out
  root.addEventListener('mousedown', e => e.stopPropagation());
  root.addEventListener('mousemove', () => root.classList.remove('keys', 'still')); // the picked crease is only lit while you use the keyboard
  root.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('.fc-crease'); if (b) { toggle(+b.dataset.k); b.blur(); } else if (e.target === root) close(); });
  addEventListener('resize', () => { if (open) layout(); });
  return {
    show() { if (!built) build(); open = true; root.hidden = false; layout(); },
    close, toggle,
    key(e) {
      if (/^(arrow|enter| |a$|d$)/i.test(e.key)) root.classList.add('keys');
      const k = e.key.toLowerCase();
      if (k === 'c' || k === 'e' || k === 'escape') { if (!e.repeat) close(k === 'escape'); } else if (k === 'arrowleft' || k === 'a') move(-1); else if (k === 'arrowright' || k === 'd') move(1);
      else if (k === 'enter' || k === ' ') toggle(cursor); else return;
      e.preventDefault();
    },
    get isOpen() { return open; }, get tucks() { return tucks; },
  };
}
