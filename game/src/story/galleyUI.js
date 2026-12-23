// Puzzle 5's on-screen parts: the galley order terminal (enter what 1C, 6B and 4B ordered, and when) and the service
// tickets shown while the trays are being made. Styles are at the end of style.css.
import { MENU, SEATS, ORDERS, DROPS_SEAT, nameOf } from './mealOrders.js';

const FIELDS = [['main', 'Main'], ['side', 'Side'], ['drink', 'Drink']];
const clock = t => `${(t + '____').slice(0, 2)}:${(t + '____').slice(2, 4)}`;

export function createOrderTerminal({ puzzle, service, onStart, onClose, beep }) {
  const root = document.createElement('div'); root.id = 'orderTerminal'; root.hidden = true; document.body.appendChild(root);
  let open = false, seat = SEATS[0], row = 0, message = '', bad = false, lockUntil = 0;
  const entry = () => puzzle.state.entry[seat];

  function summary() {
    const served = service.state.served;
    const card = s => `<div class="ot-card${served[s] ? ' served' : ''}"><b>${s}</b>${FIELDS.map(([k]) => `<span>${nameOf(k, ORDERS[s][k])}${k === 'drink' && s === DROPS_SEAT ? ' + drops' : ''}</span>`).join('')}<i>${served[s] ? 'SERVED' : `ORDERED ${clock(ORDERS[s].time)}`}</i></div>`;
    const phase = service.state.phase;
    return `<div class="ot-cards">${SEATS.map(card).join('')}</div>
      <ul class="ot-rules"><li>Heat mains and bread in the ovens. Take them out on the green light, before they burn.</li>
      <li>Fill cups at the brewers. Lift them away before they run over.</li>
      <li>Check the note beside the small amber bottle for ${DROPS_SEAT}'s black coffee.</li>
      <li>Seat belt chime: stand still with drinks until the bumps pass. Serve in any order.</li></ul>
      <button data-go class="ot-send"${phase === 'ready' ? '' : ' disabled'}>${phase === 'done' ? 'SERVICE COMPLETE' : phase === 'running' ? 'SERVICE RUNNING' : service.state.timeouts ? 'START SERVICE AGAIN' : 'START SERVICE'}</button>`;
  }
  function form() {
    const e = entry(), done = puzzle.state.accepted[seat], on = i => i === row && !done ? ' on' : '';
    const tabs = SEATS.map(s => `<button data-seat="${s}" class="ot-tab${s === seat ? ' on' : ''}${puzzle.state.accepted[s] ? ' ok' : ''}">SEAT ${s}</button>`).join('');
    const rows = FIELDS.map(([k, label], i) => `<div class="ot-row${on(i)}" data-row="${i}"><label>${label}</label><button data-step="-1" data-f="${k}" aria-label="Previous ${k}">◀</button><output>${e[k] ? nameOf(k, e[k]) : 'Select'}</output><button data-step="1" data-f="${k}" aria-label="Next ${k}">▶</button></div>`).join('');
    const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => `<button data-n="${n}">${n}</button>`).join('');
    return `<div class="ot-tabs">${tabs}</div>${rows}
      <div class="ot-row${on(3)}" data-row="3"><label>Order placed at</label><output class="ot-time">${clock(e.time)}</output></div>
      <div class="ot-keys">${keys}<button data-n="back">DEL</button></div>
      <button data-send class="ot-send"${done ? ' disabled' : ''}>${done ? 'ORDER ACCEPTED' : 'SEND ORDER'}</button>`;
  }
  function render() {
    const ready = puzzle.state.done;
    root.innerHTML = `<div class="ot-top"><span>EV AIR · GALLEY ORDER TERMINAL</span><span class="ot-esc">E to step away</span></div>
      ${ready ? summary() : form()}<div class="ot-msg${bad ? ' bad' : ''}">${message || (ready ? 'All three orders on file.' : 'Three trays outstanding. Enter each order and time to release it.')}</div>`;
  }
  function say(text, isBad = false) { message = text; bad = isBad; render(); }
  function step(k, d) {
    if (puzzle.state.accepted[seat]) return;
    const ids = Object.keys(MENU[k]), i = ids.indexOf(entry()[k]);
    entry()[k] = ids[i < 0 ? (d > 0 ? 0 : ids.length - 1) : (i + d + ids.length) % ids.length];
    row = FIELDS.findIndex(f => f[0] === k); beep?.('key'); say('');
  }
  function digit(n) {
    if (puzzle.state.accepted[seat]) return;
    const e = entry(); row = 3;
    e.time = n === 'back' ? e.time.slice(0, -1) : e.time.length < 4 ? e.time + n : e.time;
    beep?.('key'); say('');
  }
  function send() {
    if (performance.now() < lockUntil) return;
    const s = seat, r = puzzle.submit(s);
    if (r === 'incomplete') say('Order incomplete.', true);
    if (r === 'wrong') { lockUntil = performance.now() + 2000; beep?.('bad'); say(`Doesn't match the order on file for ${s}.`, true); }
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
    else if (e.key === 'ArrowLeft' && row < 3) step(FIELDS[row][0], -1);
    else if (e.key === 'ArrowRight' && row < 3) step(FIELDS[row][0], 1);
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
