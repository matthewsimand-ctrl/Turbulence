// Puzzle 5, part two: the tray service. A small real-time kitchen in the crew galley: heat the mains and the bread in
// two ovens (they burn if you leave them), fill cups without overfilling them, add two drops from the amber bottle to
// 4B's black coffee as the note asks, build one tray per ticket, and carry each tray to its seat before the ticket runs
// out. When the seat belt chime sounds, stand still: a jolt while you are moving tips over open drinks.
// Pure state, no three.js: main.js feeds it time and key presses, galleyStations.js draws it, galleyUI.js shows tickets.
import { ORDERS, SEATS, DROPS_SEAT, nameOf } from './mealOrders.js';

export const HEAT = { rib: 22, salmon: 15, risotto: 18, roll: 7 }; // seconds to hot
export const HOLD = 10; // seconds an item stays good in the oven once hot
export const FILL = 5, OVERFILL = 4; // seconds to fill a cup, and before it runs over
export const LIMIT = { '1C': 140, '6B': 165, '4B': 200 }; // generous pacing for 3 trays
const WARN = 2.6, JOLT = 1.5;
const KIND = { rib: 'main', salmon: 'main', risotto: 'main', roll: 'side', salad: 'side', fruit: 'side', sparkling: 'drink' };
const low = s => s.charAt(0).toLowerCase() + s.slice(1);

export function heatState(it) {
  const need = HEAT[it?.id];
  if (!need) return 'none';
  return it.heat < need ? 'cold' : it.heat < need + HOLD ? 'hot' : 'burnt';
}
// What a held item would count as on a tray: { kind, id, problem }
export function dishOf(it) {
  if (!it || it.type === 'tray') return null;
  if (it.type === 'cup') {
    if (it.over) return { kind: 'drink', id: null, problem: 'It has run over the sides. Start a fresh cup.' };
    if (!it.liquid) return { kind: 'drink', id: null, problem: 'The cup is empty.' };
    if (it.fill < 1) return { kind: 'drink', id: null, problem: 'The cup isn\'t full yet.' };
    if (it.liquid === 'coffee') return { kind: 'drink', id: 'coffee' };
    return it.tea ? { kind: 'drink', id: it.tea } : { kind: 'drink', id: null, problem: 'Just hot water so far.' };
  }
  const h = heatState(it);
  return { kind: KIND[it.id], id: it.id, problem: h === 'cold' ? 'Still cold in the middle.' : h === 'burnt' ? 'Burnt. Nobody is eating that.' : undefined };
}
export function describe(it) {
  if (!it) return '';
  if (it.type === 'tray') return `the tray for ${it.seat}`;
  if (it.type === 'cup') {
    if (it.over) return 'the overfilled cup';
    if (!it.liquid) return it.tea ? 'the cup with a tea bag' : 'the empty cup';
    if (it.liquid === 'coffee') return it.dosed ? 'the black coffee (with drops)' : 'the black coffee';
    return it.tea ? `the ${low(nameOf('drink', it.tea))}` : 'the hot water';
  }
  return `the ${heatState(it) === 'burnt' ? 'burnt ' : ''}${low(nameOf(KIND[it.id], it.id))}`;
}

export function createGalleyService({ onEvent } = {}) {
  const emit = (type, data) => onEvent?.(type, data);
  const S = {
    phase: 'locked', // locked -> ready -> running -> (ready again on a timeout) -> done
    hand: null, ovens: [null, null], taps: { coffee: null, water: null }, pads: [null, null],
    tickets: {}, served: {}, version: 0, timeouts: 0,
    bump: { next: 0, phase: 'calm', t: 0 },
  };
  const changed = () => { S.version++; };
  const newTicket = (seat, limit) => ({ seat, limit, left: limit, tray: { main: null, side: null, drink: null }, out: false });
  const complete = t => !!(t.tray.main && t.tray.side && t.tray.drink);

  function clearGalley() {
    S.hand = null; S.ovens = [null, null]; S.taps = { coffee: null, water: null }; S.pads = [null, null]; S.tickets = {};
    S.bump = { next: 24 + Math.random() * 8, phase: 'calm', t: 0 }; changed();
  }
  function unlock() { if (S.phase === 'locked') { S.phase = 'ready'; changed(); } }
  function start() {
    if (S.phase !== 'ready') return false;
    clearGalley();
    for (const seat of SEATS) if (!S.served[seat]) S.tickets[seat] = newTicket(seat, LIMIT[seat]);
    S.phase = 'running'; changed(); emit('start'); return true;
  }
  function timeout(seat) { S.timeouts++; clearGalley(); S.phase = 'ready'; changed(); emit('timeout', { seat, count: S.timeouts }); }

  // What a station can do right now: { label, run }. run is missing when there is nothing to do there.
  function action(id) {
    if (S.phase !== 'running') return null;
    const [what, arg] = id.split(':'), h = S.hand;
    const full = h && { label: `Your hands are full: ${describe(h).replace(/^the /, '')}` };
    const act = (label, sound, fn) => ({ label, run: () => { fn(); changed(); emit(sound); } });
    if (what === 'take') {
      if (h) return full;
      if (arg === 'cup') return act('Take a cup', 'take', () => { S.hand = { type: 'cup', liquid: null, tea: null, fill: 0, over: 0, dosed: false }; });
      return act(`Take a ${low(nameOf(KIND[arg], arg))}`, 'take', () => { S.hand = { type: 'food', id: arg, heat: 0 }; });
    }
    if (what === 'oven') {
      const i = +arg, slot = S.ovens[i];
      if (slot) return h ? full : act(`Take out ${describe(slot)}${heatState(slot) === 'cold' ? ' (not hot yet)' : ''}`, 'oven', () => { S.hand = slot; S.ovens[i] = null; });
      if (h && HEAT[h.id]) return act(`Heat ${describe(h)}`, 'oven', () => { S.ovens[i] = h; S.hand = null; });
      return { label: h ? 'That doesn\'t go in the oven' : `Oven ${i + 1}, empty` };
    }
    if (what === 'tap') {
      const slot = S.taps[arg], word = arg === 'coffee' ? 'coffee' : 'hot water';
      if (slot) return h ? full : act(`Take ${describe(slot)}${slot.fill < 1 ? ' (still filling)' : ''}`, 'take', () => { S.hand = slot; S.taps[arg] = null; });
      if (h?.type === 'cup' && !h.over && h.fill < 1 && (!h.liquid || h.liquid === arg) && !(arg === 'coffee' && h.tea)) return act(`Fill the cup with ${word}`, 'pour', () => { h.liquid = arg; S.taps[arg] = h; S.hand = null; });
      return { label: h?.type === 'cup' ? `This cup doesn't need ${word}` : arg === 'coffee' ? 'Coffee, needs a cup' : 'Hot water, needs a cup' };
    }
    if (what === 'tea') {
      if (h?.type === 'cup' && !h.tea && h.liquid !== 'coffee' && !h.over && !h.dosed) return act(`Add a ${low(nameOf('drink', arg))} bag`, 'take', () => { h.tea = arg; });
      return { label: `${nameOf('drink', arg)} bags` };
    }
    if (what === 'dose') {
      if (h?.type === 'cup' && h.liquid === 'coffee' && h.fill >= 1 && !h.over && !h.dosed) {
        return act(`Add two drops to ${DROPS_SEAT}'s coffee`, 'drop', () => { h.dosed = true; });
      }
      if (h?.type === 'cup' && h.dosed) return { label: `Ready — place on ${DROPS_SEAT}'s tray` };
      if (h?.type === 'cup') return { label: `Small amber bottle · for ${DROPS_SEAT}'s black coffee` };
      return { label: 'Small amber bottle' };
    }
    if (what === 'pad') {
      const i = +arg, slot = S.pads[i];
      if (slot) return h ? full : act(`Pick up ${describe(slot)}`, 'take', () => { S.hand = slot; S.pads[i] = null; });
      if (h && h.type !== 'tray') return act(`Set down ${describe(h)}`, 'place', () => { S.pads[i] = h; S.hand = null; });
      return { label: 'Clear worktop' };
    }
    if (what === 'bin') {
      if (h && h.type !== 'tray') return act(`Throw away ${describe(h)}`, 'bin', () => { S.hand = null; });
      return { label: 'Waste' };
    }
    if (what === 'tray') {
      const t = S.tickets[arg]; if (!t) return null;
      if (h?.type === 'tray') return h.seat === arg ? act('Put the tray back', 'place', () => { t.out = false; S.hand = null; }) : full;
      if (h) return { label: `Put ${describe(h)} on the tray for ${arg}`, run: () => {
        const d = dishOf(h);
        if (d.problem) return emit('refuse', { text: d.problem });
        if (ORDERS[arg][d.kind] !== d.id) return emit('refuse', { text: `That isn't on ${arg}'s ticket.` });
        if (d.kind === 'drink' && arg === DROPS_SEAT && !h.dosed) return emit('refuse', { text: `Check the note beside the amber bottle — ${DROPS_SEAT}'s coffee needs the drops.` });
        if (d.kind === 'drink' && arg !== DROPS_SEAT && h.dosed) return emit('refuse', { text: `The note says those drops are only for ${DROPS_SEAT}.` });
        if (t.tray[d.kind]) return emit('refuse', { text: 'There is one on the tray already.' });
        t.tray[d.kind] = h; S.hand = null; changed(); emit(complete(t) ? 'trayReady' : 'place', { seat: arg });
      } };
      if (t.out) return null;
      if (!complete(t)) return { label: `Tray for ${arg}` };
      return { label: `Pick up the tray for ${arg}`, run: () => {
        t.out = true; S.hand = { type: 'tray', seat: arg }; changed(); emit('take');
      } };
    }
    return null;
  }
  function use(id) { const a = action(id); if (!a?.run) return false; a.run(); return true; }

  function deliver(seat) {
    const h = S.hand;
    if (S.phase !== 'running' || h?.type !== 'tray') return false;
    if (h.seat !== seat) { emit('refuse', { text: `This tray is for ${h.seat}.` }); return false; }
    if (!complete(S.tickets[seat])) { emit('refuse', { text: 'The drink has gone over. It needs another from the galley.' }); return false; }
    const tray = S.tickets[seat].tray;
    S.hand = null; S.served[seat] = true; delete S.tickets[seat];
    if (SEATS.every(s => S.served[s])) S.phase = 'done';
    changed(); emit('served', { seat, tray, done: S.phase === 'done' });
    return true;
  }

  // dt in seconds; moving: the player is walking right now
  function update(dt, moving) {
    if (S.phase !== 'running') return;
    S.ovens.forEach((it, i) => {
      if (!it) return;
      const was = heatState(it); it.heat += dt; const now = heatState(it);
      if (now !== was) { changed(); emit(now === 'hot' ? 'ovenReady' : 'burnt', { oven: i }); }
    });
    for (const k of ['coffee', 'water']) {
      const c = S.taps[k]; if (!c || c.over) continue;
      if (c.fill < 1) { c.fill = Math.min(1, c.fill + dt / FILL); c.extra = 0; if (c.fill === 1) { changed(); emit('cupFull'); } }
      else { c.extra = (c.extra || 0) + dt; if (c.extra > OVERFILL) { c.over = 1; changed(); emit('overflow'); } }
    }
    // turbulence: a chime, a moment to stand still, then the jolt
    const b = S.bump; b.t += dt;
    if (b.phase === 'calm' && b.t >= b.next) { b.phase = 'warn'; b.t = 0; emit('bumpWarn'); }
    else if (b.phase === 'warn' && b.t >= WARN) { b.phase = 'jolt'; b.t = 0; emit('bump'); }
    else if (b.phase === 'jolt') {
      const h = S.hand, tray = h?.type === 'tray' ? S.tickets[h.seat].tray : null;
      if (moving && h?.type === 'cup' && h.liquid) { Object.assign(h, { liquid: null, tea: null, fill: 0, over: 0, dosed: false }); changed(); emit('spill', { on: 'cup' }); }
      if (moving && tray?.drink) { tray.drink = null; changed(); emit('spill', { on: 'tray' }); }
      if (b.t >= JOLT) S.bump = { phase: 'calm', t: 0, next: 28 + Math.random() * 12 };
    }
    for (const t of Object.values(S.tickets)) { t.left -= dt; if (t.left <= 0) { timeout(t.seat); return; } }
  }
  return { state: S, unlock, start, action, use, deliver, update };
}
