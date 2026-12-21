// Puzzle 5, part one: work out what the three pending passengers (1C, 6B, 4B) ordered, and when, by cross-referencing
// four clearly legible documents across three walls of the crew galley:
//
//  Aft noticeboard (port of archway):
//    - orderSheet   : Galley Call-In Log (EV-312) — docket numbers, printer timestamps (+5 min fast!), and initial notes
//    - specialMeals : Special Meals, Business (EV-312) — guest names, dietary codes, and docket references
//  Port upper cabinet (above chilled food):
//    - returnSheet  : YESTERDAY'S Catering Return Sheet (EV-311, aged paper + big red "YESTERDAY · 17 DEC" stamp)
//  Starboard upper cabinet (above meal trays):
//    - galleyAmend  : Purser's Shift Handover — printer clock offset (-5 min), tonight's VLML standard, and drink swaps
//  Forward counter (beside the small amber bottle — single copy only, NOT duplicated on the board):
//    - valeNote     : Quiet handwritten note asking for two drops from the amber bottle in 4B's black coffee
//
// Solutions (actual corrected times = printed log time − 5 min):
//   1C (#104): printed 21:33 − 5 = 21:28 | Mushroom risotto · Fruit cup · Breakfast tea (swap from chamomile)
//   6B (#107): printed 21:46 − 5 = 21:41 | Miso salmon · Bread roll · Sparkling water (EV-311 5D swap from coffee)
//   4B (#109): printed 21:57 − 5 = 21:52 | Braised short rib · Green salad (GFML no bread) · Black coffee (swap from tea)

export const MENU = {
  main: { rib: 'Braised short rib', salmon: 'Miso salmon', risotto: 'Mushroom risotto' },
  side: { roll: 'Bread roll', salad: 'Green salad', fruit: 'Fruit cup' },
  drink: { coffee: 'Black coffee', chamomile: 'Chamomile tea', breakfast: 'Breakfast tea', sparkling: 'Sparkling water' },
};
export const nameOf = (kind, id) => MENU[kind]?.[id] || '';
export const ORDERS = {
  '1C': { main: 'risotto', side: 'fruit', drink: 'breakfast', time: '2128' },
  '6B': { main: 'salmon', side: 'roll', drink: 'sparkling', time: '2141' },
  '4B': { main: 'rib', side: 'salad', drink: 'coffee', time: '2152' },
};
export const SEATS = Object.keys(ORDERS);
export const DROPS_SEAT = '4B'; // Note beside the amber bottle requests two drops in 4B's black coffee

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
  orderSheet: {
    cat: 'Crew', title: 'Galley call-in log, EV-312', where: 'Crew galley noticeboard (aft wall)',
    spec: {
      style: 'memo', title: 'GALLEY CALL-IN LOG · TONIGHT', ref: 'EV-312 · 18 DEC', size: [1100, 900],
      fields: [['Flight', 'EV-312  LIS–YHZ'], ['Date', '18 DEC 2026  (TONIGHT)'], ['Printer clock', 'SEE SHIFT HANDOVER'], ['Pending dockets', '3 (#104, #107, #109)']],
      table: { head: ['Log time', 'Docket', 'Initial entry'], widths: [0.18, 0.14, 0.68], rows: [
        ['21:19', '#102', 'CANCELLED — passenger asleep (3A, tea only)'],
        ['21:33', '#104', 'Standard VLML tray · Chamomile tea'],
        ['21:46', '#107', 'Repeat of EV-311 seat 5D (see port cabinet)'],
        ['21:57', '#109', 'Braised short rib · Bread roll · Breakfast tea'],
      ] },
      boxes: [['Cross-check', 'Match each docket number to Special Meals for seat & dietary rules. Check Purser\'s Shift Handover on the starboard cabinet for clock offset and late drink changes.']],
    },
  },
  specialMeals: {
    cat: 'Passengers', title: 'Special meals, Business', where: 'Crew galley noticeboard (aft wall)',
    spec: {
      style: 'memo', title: 'SPECIAL MEALS · BUSINESS', ref: 'EV-312 · 18 DEC', size: [1100, 880],
      fields: [['Flight', 'EV-312  LIS–YHZ'], ['Prepared by', 'Catering, Lisbon']],
      table: { head: ['Seat', 'Guest', 'Docket', 'Code & remarks'], widths: [0.09, 0.23, 0.12, 0.56], rows: [
        ['1C', 'H. MARCHETTI', '#104', 'VLML — Vegetarian (no meat or fish)'],
        ['3A', 'L. AMADI', '#102', '-  Tea only (cancelled / served)'],
        ['4B', 'R. KESTREL', '#109', 'GFML — Gluten free. Party with 2A.'],
        ['6B', 'S. NOVAK', '#107', '-  Asked for yesterday\'s EV-311 5D meal'],
        ['6D', 'P. SORENSEN', '-', '-  Do not wake for meal'],
      ] },
      boxes: [['Dietary rules', 'VLML: standard vegetarian pairing (listed on handover). GFML: NEVER serve bread roll — substitute green salad.']],
    },
  },
  returnSheet: {
    cat: 'Aircraft documents', title: 'YESTERDAY: Catering return sheet, EV-311', where: 'Crew galley, port upper cabinet (above chilled food)',
    spec: {
      style: 'memo', title: 'YESTERDAY · EV-311 RETURN SHEET', ref: 'OLD · 17 DEC 2026', size: [1100, 900],
      paperColor: '#eadfc8', headerColor: '#7a2c22',
      stamp: 'YESTERDAY · 17 DEC', stampColor: '#a6261d', stampX: 430, stampY: 810, stampAngle: -0.07,
      fields: [['Flight', 'EV-311  YHZ–LIS  (PREVIOUS)'], ['Date', '17 DEC 2026 — YESTERDAY'], ['Cabin', 'Business'], ['Status', 'ARCHIVED — NOT EV-312']],
      table: { head: ['Seat', 'Passenger', 'Main', 'Side', 'Drink'], widths: [0.09, 0.21, 0.26, 0.19, 0.25], rows: [
        ['1A', 'D. OSEI', 'BRAISED SHORT RIB', 'BREAD ROLL', 'BREAKFAST TEA'],
        ['3D', 'T. BELL', 'MUSHROOM RISOTTO', 'FRUIT CUP', 'BLACK COFFEE'],
        ['5D', 'M. VALE', 'MISO SALMON', 'BREAD ROLL', 'BLACK COFFEE'],
        ['6A', 'C. ROSSI', 'MISO SALMON', 'GREEN SALAD', 'SPARKLING WATER'],
      ] },
      boxes: [['Crew remarks (17 DEC)', 'Previous night\'s flight. M. Vale (5D) ate everything, asked to look inside the forward galley (declined), then walked the cabin most of the night.']],
    },
  },
  galleyAmend: {
    cat: 'Crew', title: 'Purser\'s shift handover, EV-312', where: 'Crew galley, starboard upper cabinet (above meal trays)',
    spec: {
      style: 'memo', title: 'PURSER\'S SHIFT HANDOVER', ref: 'EV-312 · LATE NOTES', size: [1100, 900],
      paperColor: '#f5f2e6', headerColor: '#2d445c',
      fields: [['Shift', '21:15 → 22:00  FWD'], ['Printer offset', '5 MIN FAST — SUBTRACT 5'], ['Updated', '21:54 (real time)']],
      boxes: [
        ['Thermal printer clock', 'Call-in log printer is still set 5 minutes fast. Subtract 5 minutes from every printed docket time before entering orders at the terminal.'],
        ['#104 · VLML tonight', 'Tonight\'s standard VLML tray is Mushroom risotto + Fruit cup. We ran out of chamomile in Lisbon — swap the drink to Breakfast tea.'],
        ['#107 · EV-311 repeat', 'Guest asked for M. Vale\'s EV-311 seat 5D tray from yesterday\'s sheet (port cabinet), EXCEPT Sparkling water instead of the coffee.'],
        ['#109 · Drink change', 'Guest called back to change Breakfast tea to Black coffee. Remember the GFML rule on the side dish.'],
      ],
      hand: [{ text: 'J.K.', x: 960, y: 840, size: 46, color: '#23292f' }],
    },
  },
  valeNote: {
    cat: 'Unexplained', title: 'Note beside the amber bottle', where: 'Forward galley counter, behind the worktop mats',
    spec: {
      style: 'note',
      text: 'For 4B\'s black coffee: add two drops from the\namber bottle once the cup is full.\nDo it in the galley before bringing the tray out.\n\nNo one else\'s tray. Just 4B.\n— M.V.',
    },
  },
};
