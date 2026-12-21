// Puzzle 5, part one: work out what 4B and 5D ordered, and when, from the paperwork in the crew galley.
//
//  4B  Short rib (the passenger says so) + gluten free (special meals list, so no bread) = docket 0418 on the order
//      roll, placed 21:37: short rib, salad, coffee. A later line on the roll amends 0418's drink to chamomile tea.
//      The amendment was sent from seat 5D's screen. Nobody remarks on it.
//  5D  Not on the roll: the purser's slip says "same tray as EV-311 last night, coffee instead of the water", placed
//      with the booking. The EV-311 return sheet gives the tray; the booking confirmation (in the journal from the
//      start) gives the time, 03:12.
//
// Once both orders are accepted at the terminal, the tray service can start (galleyService.js).

export const MENU = {
  main: { rib: 'Braised short rib', salmon: 'Miso salmon', risotto: 'Mushroom risotto' },
  side: { roll: 'Bread roll', salad: 'Green salad', fruit: 'Fruit cup' },
  drink: { coffee: 'Black coffee', chamomile: 'Chamomile tea', breakfast: 'Breakfast tea', sparkling: 'Sparkling water' },
};
export const nameOf = (kind, id) => MENU[kind]?.[id] || '';
export const ORDERS = {
  '4B': { main: 'rib', side: 'salad', drink: 'chamomile', time: '2137' },
  '5D': { main: 'salmon', side: 'roll', drink: 'coffee', time: '0312' },
};
export const SEATS = Object.keys(ORDERS);

export function createOrderPuzzle({ onAccept, onReject, onComplete } = {}) {
  const blank = () => ({ main: null, side: null, drink: null, time: '' });
  const state = { open: false, entry: Object.fromEntries(SEATS.map(s => [s, blank()])), accepted: {}, rejects: 0, done: false };
  function submit(seat) {
    if (!state.open || state.accepted[seat]) return 'none';
    const e = state.entry[seat], o = ORDERS[seat];
    if (!e.main || !e.side || !e.drink || e.time.length < 4) return 'incomplete';
    if (Object.keys(o).some(k => o[k] !== e[k])) { state.rejects++; onReject?.(seat, state.rejects); return 'wrong'; }
    state.accepted[seat] = true; onAccept?.(seat);
    if (SEATS.every(s => state.accepted[s])) { state.done = true; onComplete?.(); return 'complete'; }
    return 'ok';
  }
  return { state, submit };
}

// --- the paperwork (filed in DOCS, content.js) ---
export const ORDER_DOCS = {
  orderRoll: {
    cat: 'Crew', title: 'Order roll, EV-312', where: 'Crew galley noticeboard',
    spec: {
      style: 'roll', title: 'GALLEY ORDER ROLL', sub: 'EV-312  18 DEC 2026  FWD', size: [600, 950],
      rows: [
        ['0416', '21:24', '6B', 'BRAISED SHORT RIB', 'BREAD ROLL', 'BLACK COFFEE'],
        ['0417', '21:31', '1C', 'MUSHROOM RISOTTO', 'BREAD ROLL', 'BREAKFAST TEA'],
        ['0418', '21:37', '4B', 'BRAISED SHORT RIB', 'GREEN SALAD', 'BLACK COFFEE'],
      ],
      amend: { time: '21:46', docket: '0418', text: ['DRINK WAS  BLACK COFFEE', 'DRINK NOW  CHAMOMILE TEA'], from: 'SENT FROM SCREEN 5D' },
    },
  },
  specialMeals: {
    cat: 'Passengers', title: 'Special meals, Business', where: 'Crew galley noticeboard',
    spec: {
      style: 'memo', title: 'SPECIAL MEALS · BUSINESS', ref: 'EV-312 · 18 DEC', size: [1100, 860],
      fields: [['Flight', 'EV-312  LIS–YHZ'], ['Prepared by', 'Catering, Lisbon']],
      table: { head: ['Seat', 'Guest', 'Code', 'Remarks'], widths: [0.11, 0.29, 0.15, 0.45], rows: [
        ['1C', 'H. MARCHETTI', 'VLML', 'No meat or fish'],
        ['3A', 'L. AMADI', '-', 'Tea only'],
        ['4B', 'R. KESTREL', 'GFML', 'Party with 2A'],
        ['5D', 'M. VALE', 'SPEC', 'See purser\'s slip'],
        ['6D', 'P. SORENSEN', '-', 'Do not wake for meal'],
      ] },
      boxes: [['Codes', 'VLML vegetarian. GFML gluten free: no bread on the tray. SPEC arranged with the airline.']],
    },
  },
  purserSlip: {
    cat: 'Crew', title: 'Purser\'s slip, seat 5D', where: 'Crew galley noticeboard',
    spec: {
      style: 'memo', title: 'PURSER\'S SLIP · SEAT 5D', ref: 'SPECIAL HANDLING', size: [1100, 860],
      fields: [['Guest', 'M. VALE'], ['Booking ref', 'VQ7L2D'], ['Order placed', 'WITH THE BOOKING'], ['Order roll', 'NOT ON THE ROLL']],
      boxes: [
        ['Meal', 'Same tray as EV-311 last night, to the letter, but black coffee instead of the water.'],
        ['Service', 'Serve last, once every other request is dealt with. Envelope to go on the tray.'],
        ['Note', 'Guest telephoned twice to confirm all this.'],
      ],
      hand: [{ text: 'J.K.', x: 930, y: 790, size: 48, color: '#23292f' }],
    },
  },
  returnSheet: {
    cat: 'Aircraft documents', title: 'Catering return sheet, EV-311', where: 'Crew galley noticeboard',
    spec: {
      style: 'memo', title: 'CATERING RETURN SHEET', ref: 'EV-311 · 17 DEC', size: [1100, 860],
      fields: [['Flight', 'EV-311  YHZ–LIS'], ['Cabin', 'Business']],
      table: { head: ['Seat', 'Main', 'Side', 'Drink'], widths: [0.11, 0.33, 0.24, 0.32], rows: [
        ['1A', 'BRAISED SHORT RIB', 'BREAD ROLL', 'BREAKFAST TEA'],
        ['3D', 'MUSHROOM RISOTTO', 'FRUIT CUP', 'BLACK COFFEE'],
        ['5D', 'MISO SALMON', 'BREAD ROLL', 'SPARKLING WATER'],
        ['6A', 'MISO SALMON', 'GREEN SALAD', 'BLACK COFFEE'],
      ] },
      boxes: [['Crew remarks', '6A left the salad. 5D ate everything, asked to see the galley (declined), then walked the cabin most of the night. Very polite.']],
    },
  },
  mealNote: {
    cat: 'Unexplained', title: 'Note from the envelope', where: 'On your meal tray, seat 5D',
    spec: { style: 'note', text: 'Good. Nobody is waiting on anything now.\nEat something while they settle.\nThe stairs are quicker than you remember.' },
  },
};
