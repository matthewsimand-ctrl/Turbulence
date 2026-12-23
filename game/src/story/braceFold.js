// Puzzle 6: the card in your hands. Eight paper panels hinged edge to edge in CSS 3D; clicking a crease tucks it behind.
// The folds stay as you left them when you put the card away. Styles are at the end of style.css.
import { PANELS, CARD, canTuck, drawCard } from './braceCard.js';

export function createFoldingCard({ onClose, onFold } = {}) {
  const root = document.createElement('div'); root.id = 'foldCard'; root.hidden = true;
  root.innerHTML = '<div class="fc-stage"><div class="fc-card"></div></div><div class="fc-help"><span><kbd>Click</kbd> a crease to tuck it behind</span><span><kbd>Click</kbd> a join to open it</span><span><kbd>←</kbd><kbd>→</kbd><kbd>Enter</kbd> by keyboard</span><span><kbd>C</kbd> or <kbd>E</kbd> put it away</span></div>';
  document.body.appendChild(root);
  const stage = root.querySelector('.fc-stage'), card = root.querySelector('.fc-card');
  const panels = [], creases = [];
  let tucks = [], open = false, cursor = 1, built = false;

  function build() { // drawn the first time the card is picked up, not while the game loads
    built = true; const url = drawCard(2).toDataURL('image/png'); let parent = card;
    for (let i = 0; i < PANELS; i++) {
      const p = document.createElement('div'); p.className = 'fc-panel'; p.style.width = `${CARD.w}px`; p.style.height = `${CARD.h}px`;
      p.innerHTML = '<div class="fc-front"></div><div class="fc-back"></div>';
      p.firstChild.style.cssText = `background-image:url(${url});background-size:${PANELS * CARD.w}px ${CARD.h}px;background-position:${-i * CARD.w}px 0`;
      if (i) p.style.left = `${CARD.w}px`;
      parent.appendChild(p); panels.push(p); parent = p;
    }
    for (let k = 1; k <= PANELS - 3; k++) { // the clickable strip over each crease, on a flat layer so hits are exact
      const b = document.createElement('button'); b.className = 'fc-crease'; b.dataset.k = k; b.style.height = `${CARD.h}px`; b.setAttribute('aria-label', `Crease ${k}`);
      stage.appendChild(b); creases[k] = b;
    }
  }
  const shift = i => tucks.filter(k => k < i).length * 2; // panels hidden before panel i
  function layout() {
    const scale = Math.min(1, innerWidth * 0.94 / (PANELS * CARD.w), (innerHeight - 110) / CARD.h), shown = PANELS - tucks.length * 2, w = shown * CARD.w;
    stage.style.width = `${PANELS * CARD.w}px`; stage.style.height = `${CARD.h}px`; stage.style.transform = `translate(-50%, -52%) scale(${scale})`;
    const x0 = (PANELS * CARD.w - w) / 2; card.style.transform = `translateX(${x0}px)`;
    // the tucked pair turns back on itself; a hair of depth keeps the hidden paper behind the panel in front of it
    panels.forEach((p, i) => { p.style.transform = tucks.includes(i) ? 'translateZ(-1px) rotateY(180deg)' : tucks.includes(i - 1) ? 'translateZ(1px) rotateY(-180deg)' : tucks.includes(i - 2) ? 'translateZ(2px)' : ''; });
    for (let k = 1; k <= PANELS - 3; k++) {
      const b = creases[k], tucked = tucks.includes(k), on = tucked || canTuck(tucks, k);
      b.hidden = !on; b.classList.toggle('join', tucked); b.classList.toggle('on', k === cursor);
      const at = tucked ? k - shift(k) : k + 1 - shift(k); b.style.left = `${x0 + at * CARD.w - 17}px`;
      b.style.zIndex = tucked ? 1 : 2;
    }
    if (creases[cursor].hidden) { cursor = [1, 2, 3, 4, 5].find(k => !creases[k].hidden) ?? 1; creases[cursor].classList.add('on'); }
  }
  function toggle(k) {
    if (tucks.includes(k)) tucks = tucks.filter(t => t !== k); else if (canTuck(tucks, k)) tucks = [...tucks, k].sort((a, b) => a - b); else return;
    cursor = k; onFold?.(tucks); layout();
  }
  function move(d) { let k = cursor; do k += d; while (k >= 1 && k <= PANELS - 3 && creases[k].hidden); if (k >= 1 && k <= PANELS - 3) { cursor = k; layout(); } }
  function close(free = false) { if (!open) return; open = false; root.hidden = true; onClose?.({ free }); } // free: leave the cursor out
  root.addEventListener('mousedown', e => e.stopPropagation());
  root.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('.fc-crease'); if (b) { toggle(+b.dataset.k); b.blur(); } else if (e.target === root) close(); });
  addEventListener('resize', () => { if (open) layout(); });
  return {
    show() { if (!built) build(); open = true; root.hidden = false; layout(); },
    close, toggle,
    key(e) {
      const k = e.key.toLowerCase();
      if (k === 'c' || k === 'e' || k === 'escape') { if (!e.repeat) close(k === 'escape'); } else if (k === 'arrowleft' || k === 'a') move(-1); else if (k === 'arrowright' || k === 'd') move(1);
      else if (k === 'enter' || k === ' ') toggle(cursor); else return;
      e.preventDefault();
    },
    get isOpen() { return open; }, get tucks() { return tucks; },
  };
}
