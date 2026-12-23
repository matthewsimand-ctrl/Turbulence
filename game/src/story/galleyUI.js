// Puzzle 5's on-screen parts: the galley order terminal (enter which docket is 1C's, 6B's and 4B's, and what is on each tray) and the service
// tickets shown while the trays are being made. Styles are at the end of style.css.
import { MENU, SEATS, ORDERS, DROPS_SEAT, nameOf } from './mealOrders.js';

const FIELDS = [['main', 'Main'], ['side', 'Side'], ['drink', 'Drink']];
const docketNo = n => `#${(n + '___').slice(0, 3)}`;

export function createOrderTerminal({ puzzle, service, onStart, onClose, beep }) {
  const root = document.createElement('div'); root.id = 'orderTerminal'; root.hidden = true; document.body.appendChild(root);
  let open = false, seat = SEATS[0], row = 0, message = '', bad = false, lockUntil = 0;
  const entry = () => puzzle.state.entry[seat];

  function summary() {
    const served = service.state.served;
    const card = s => `<div class="ot-card${served[s] ? ' served' : ''}"><b>${s}</b>${FIELDS.map(([k]) => `<span>${nameOf(k, ORDERS[s][k])}${k === 'drink' && s === DROPS_SEAT ? ' + drops' : ''}</span>`).join('')}<i>${served[s] ? 'SERVED' : `DOCKET #${ORDERS[s].docket}`}</i></div>`;
    const phase = service.state.phase;
    return `<div class="ot-cards">${SEATS.map(card).join('')}</div>
      <ul class="ot-rules"><li>Heat mains and bread in the ovens. Take them out on the green light, before they burn.</li>
      <li>Fill cups at the brewers. Lift them away before they run over.</li>
      <li>Check the note beside the small amber bottle before you finish ${DROPS_SEAT}'s cup.</li>
      <li>Seat belt chime: stand still with drinks until the bumps pass. Serve in any order.</li></ul>
      <button data-go class="ot-send"${phase === 'ready' ? '' : ' disabled'}>${phase === 'done' ? 'SERVICE COMPLETE' : phase === 'running' ? 'SERVICE RUNNING' : service.state.timeouts ? 'START SERVICE AGAIN' : 'START SERVICE'}</button>`;
  }
  function form() {
    const e = entry(), done = puzzle.state.accepted[seat], on = i => i === row && !done ? ' on' : '';
    const tabs = SEATS.map(s => `<button data-seat="${s}" class="ot-tab${s === seat ? ' on' : ''}${puzzle.state.accepted[s] ? ' ok' : ''}">SEAT ${s}</button>`).join('');
    const rows = FIELDS.map(([k, label], i) => `<div class="ot-row${on(i + 1)}" data-row="${i + 1}"><label>${label}</label><button data-step="-1" data-f="${k}" aria-label="Previous ${k}">◀</button><output>${e[k] ? nameOf(k, e[k]) : 'Select'}</output><button data-step="1" data-f="${k}" aria-label="Next ${k}">▶</button></div>`).join('');
    const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => `<button data-n="${n}">${n}</button>`).join('');
    return `<div class="ot-tabs">${tabs}</div>
      <div class="ot-row${on(0)}" data-row="0"><label>1 · Docket</label><output class="ot-docket">${docketNo(e.docket)}</output></div>
      <div class="ot-keys">${keys}<button data-n="back">DEL</button></div>
      <div class="ot-step">2 · What is on the tray</div>${rows}
      <button data-send class="ot-send"${done ? ' disabled' : ''}>${done ? 'ORDER ACCEPTED' : 'SEND ORDER'}</button>`;
  }
  function render() {
    const ready = puzzle.state.done;
    root.innerHTML = `<div class="ot-top"><span>EV AIR · GALLEY ORDER TERMINAL</span><span class="ot-esc">E to step away</span></div>
      ${ready ? summary() : form()}<div class="ot-msg${bad ? ' bad' : ''}">${message || (ready ? 'All three orders on file.' : 'Three trays outstanding. Match each seat to its docket, then set the tray.')}</div>`;
  }
  function say(text, isBad = false) { message = text; bad = isBad; render(); }
  function step(k, d) {
    if (puzzle.state.accepted[seat]) return;
    const ids = Object.keys(MENU[k]), i = ids.indexOf(entry()[k]);
    entry()[k] = ids[i < 0 ? (d > 0 ? 0 : ids.length - 1) : (i + d + ids.length) % ids.length];
    row = FIELDS.findIndex(f => f[0] === k) + 1; beep?.('key'); say('');
  }
  function digit(n) {
    if (puzzle.state.accepted[seat]) return;
    const e = entry(); row = 0;
    e.docket = n === 'back' ? e.docket.slice(0, -1) : e.docket.length < 3 ? e.docket + n : e.docket;
    beep?.('key'); say('');
  }
  function send() {
    if (performance.now() < lockUntil) return;
    const s = seat, r = puzzle.submit(s);
    if (r === 'incomplete') say('Order incomplete.', true);
    if (r === 'docket' || r === 'tray') { lockUntil = performance.now() + 2000; beep?.('bad'); say(r === 'docket' ? `That docket isn't ${s}'s.` : `Docket #${ORDERS[s].docket} is ${s}'s, but the tray doesn't match the request.`, true); }
    if (r === 'ok') { beep?.('ok'); seat = SEATS.find(x => !puzzle.state.accepted[x]); row = 0; say(`${s} accepted.`); }
    if (r === 'complete') { beep?.('ok'); say(''); }
  }
  function go() { if (service.state.phase === 'ready') { close(); onStart?.(); } }
  root.addEventListener('mousedown', e => e.stopPropagation());
  root.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('button'), r = e.target.closest('[data-row]');
    if (!b) { if (r) { row = +r.dataset.row; render(); } return; }
    if (b.dataset.seat) { seat = b.dataset.seat; row = 0; say(''); }
    else if (b.dataset.step) step(b.dataset.f, +b.dataset.step);
    else if (b.dataset.n) digit(b.dataset.n);
    else if ('send' in b.dataset) send();
    else if ('go' in b.dataset) go();
  });
  function key(e) {
    if (e.key === 'Escape') { close(true); return; }
    if (e.key.toLowerCase() === 'e') { close(); return; }
    e.preventDefault();
    if (e.repeat && e.key === 'Enter') return;
    if (puzzle.state.done) { if (e.key === 'Enter') go(); return; }
    if (/^[0-9]$/.test(e.key)) digit(e.key);
    else if (e.key === 'Backspace') digit('back');
    else if (e.key === 'Enter') send();
    else if (e.key === 'Tab') { seat = SEATS[(SEATS.indexOf(seat) + 1) % SEATS.length]; row = 0; say(''); }
    else if (e.key === 'ArrowDown') { row = Math.min(3, row + 1); render(); }
    else if (e.key === 'ArrowUp') { row = Math.max(0, row - 1); render(); }
    else if (e.key === 'ArrowLeft' && row > 0) step(FIELDS[row - 1][0], -1);
    else if (e.key === 'ArrowRight' && row > 0) step(FIELDS[row - 1][0], 1);
  }
  function show() { open = true; message = ''; bad = false; render(); root.hidden = false; }
  function close(free = false) { if (!open) return; open = false; root.hidden = true; onClose?.({ free }); }
  return { show, close, key, get isOpen() { return open; } };
}

// The tickets, top left, while the service runs
export function createTicketHud(service) {
  const root = document.createElement('div'); root.id = 'serviceTickets'; root.hidden = true; document.body.appendChild(root);
  const bars = {};
  let version = -1;
  return function update(visible) {
    const S = service.state, show = visible && S.phase === 'running';
    root.hidden = !show;
    if (!show) return;
    if (S.version !== version) {
      version = S.version;
      root.innerHTML = Object.values(S.tickets).map(t => `<div class="st" data-s="${t.seat}"><div class="st-top"><b>${t.seat}</b><time></time></div>${FIELDS.map(([k]) => `<div class="st-item${t.tray[k] ? ' ok' : ''}">${nameOf(k, ORDERS[t.seat][k])}${k === 'drink' && t.seat === DROPS_SEAT ? ' + drops' : ''}</div>`).join('')}<div class="st-bar"><i></i></div></div>`).join('');
      for (const el of root.children) bars[el.dataset.s] = { el, time: el.querySelector('time'), bar: el.querySelector('i') };
    }
    for (const t of Object.values(S.tickets)) {
      const b = bars[t.seat], s = Math.max(0, Math.ceil(t.left)), txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (b.time.textContent === txt) continue;
      b.time.textContent = txt; b.bar.style.width = `${t.left / t.limit * 100}%`; b.el.classList.toggle('late', t.left < 25);
    }
  };
}
