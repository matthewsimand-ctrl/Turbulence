// Puzzle 5, part one: work out what the three waiting passengers (1C, 6B, 4B) ordered, and re-enter it at the terminal.
//
// The printer has stopped putting seat numbers on the dockets, so five requests are on file with nobody's name on them.
// Every card holds one kind of information, and no card ever corrects another. Clues only add up:
//   1 orderSheet    (noticeboard)       what was asked for, and when. Never says who.
//   2 specialMeals  (noticeboard)       who has a dietary code, and whose tray was cancelled. Never says what they ordered.
//   3 menuCard      (starboard cabinet) what each dish and drink is. Turns a request into a main, a side and a drink.
//   4 returnSheet   (port cabinet)      yesterday's trays, needed only by the docket that asks for one.
//   + the three passengers              each says one thing that picks out their docket (kept in the journal).
//
// The way through:
//   6B  "same as 5D last night"      -> #107. Yesterday's sheet: salmon, roll, coffee. Cold drink instead: sparkling water.
//   4B  ten minutes after 6B (21:41) -> #109. Meat main: rib. Savoury side, and GFML rules out the roll: salad. Hot, not tea: coffee.
//   1C  vegetarian: #104 or #105. Can't nod off -> #104. Risotto, sweet side: fruit. Tea with caffeine: breakfast.
//   Left over: #105 is 6D's and #108 is 3A's, both cancelled.
// solveOrders() below checks that this is the only answer. Run it after changing any clue.

export const MENU = {
  main: { rib: 'Braised short rib', salmon: 'Miso salmon', risotto: 'Mushroom risotto' },
  side: { roll: 'Bread roll', salad: 'Green salad', fruit: 'Fruit cup' },
  drink: { coffee: 'Black coffee', chamomile: 'Chamomile tea', breakfast: 'Breakfast tea', sparkling: 'Sparkling water' },
};
export const nameOf = (kind, id) => MENU[kind]?.[id] || '';
// What the menu card says about each item: its description, and whether it is gluten free
export const MENU_FACTS = {
  rib: ['Meat', true], salmon: ['Fish', false], risotto: ['Vegetarian', true],
  roll: ['Savoury, warm', false], salad: ['Savoury, cold', true], fruit: ['Sweet, cold', true],
  coffee: ['Hot, caffeine', true], breakfast: ['Hot tea, caffeine', true], chamomile: ['Hot tea, no caffeine', true], sparkling: ['Cold, no caffeine', true],
};
// The dockets: number, time, the words on the card, and the same request as words the menu card must (or must not: '!') contain
export const DOCKETS = [
  { no: '104', time: '21:28', text: 'Vegetarian main, something sweet on the side.\nA tea that will keep me awake.', want: { main: ['Vegetarian'], side: ['Sweet'], drink: ['tea', '!no caffeine'] } },
  { no: '105', time: '21:33', text: 'Vegetarian main, something sweet on the side.\nA tea that won\'t keep me awake.', want: { main: ['Vegetarian'], side: ['Sweet'], drink: ['tea', 'no caffeine'] } },
  { no: '107', time: '21:41', text: 'The same tray seat 5D had on last night\'s flight,\nbut a cold drink instead of the hot one.', want: { main: ['=salmon'], side: ['=roll'], drink: ['Cold'] } },
  { no: '108', time: '21:46', text: 'The meat main, with the warm side.\nA tea that will keep me awake.', want: { main: ['Meat'], side: ['warm'], drink: ['tea', '!no caffeine'] } },
  { no: '109', time: '21:51', text: 'The meat main, with a savoury side.\nA hot drink, but not tea.', want: { main: ['Meat'], side: ['Savoury'], drink: ['Hot', '!tea'] } },
];
export const ORDERS = {
  '1C': { docket: '104', main: 'risotto', side: 'fruit', drink: 'breakfast' },
  '6B': { docket: '107', main: 'salmon', side: 'roll', drink: 'sparkling' },
  '4B': { docket: '109', main: 'rib', side: 'salad', drink: 'coffee' },
};
export const SEATS = Object.keys(ORDERS);
export const DROPS_SEAT = '4B'; // the note beside the amber bottle asks for two drops in 4B's cup

// Self-check: every { seat: [docket, main, side, drink] } answer the clues allow. There must be exactly one per seat.
export function solveOrders() {
  const minutes = t => +t.slice(0, 2) * 60 + +t.slice(3);
  const fits = (id, words) => words.every(w => w[0] === '=' ? id === w.slice(1) : w[0] === '!' ? !MENU_FACTS[id][0].includes(w.slice(1)) : MENU_FACTS[id][0].includes(w));
  const trays = (d, ok) => Object.keys(MENU.main).flatMap(m => Object.keys(MENU.side).flatMap(s => Object.keys(MENU.drink).map(k => [m, s, k])))
    .filter(t => ['main', 'side', 'drink'].every((k, i) => fits(t[i], d.want[k])) && t.every(ok)).map(t => [d.no, ...t]);
  const repeat = DOCKETS.filter(d => d.want.main[0][0] === '='); // 6B says so
  const later = DOCKETS.filter(d => repeat.some(r => minutes(d.time) - minutes(r.time) === 10)); // 4B: ten minutes after 6B
  const awake = DOCKETS.filter(d => d.want.main[0] === 'Vegetarian' && d.want.drink.includes('!no caffeine')); // 1C: vegetarian, can't nod off
  return { '1C': awake.flatMap(d => trays(d, id => id !== 'rib' && id !== 'salmon')), '6B': repeat.flatMap(d => trays(d, () => true)), '4B': later.flatMap(d => trays(d, id => MENU_FACTS[id][1])) };
}

export function createOrderPuzzle({ onAccept, onReject, onComplete } = {}) {
  const blank = () => ({ docket: '', main: null, side: null, drink: null });
  const state = { open: false, entry: Object.fromEntries(SEATS.map(s => [s, blank()])), accepted: {}, rejects: 0, done: false };
  // 'docket' (someone else's docket) and 'tray' (right docket, wrong dishes) say which step to look at again
  function submit(seat) {
    if (!state.open || state.accepted[seat]) return 'none';
    const e = state.entry[seat], o = ORDERS[seat];
    if (!e.main || !e.side || !e.drink || e.docket.length < 3) return 'incomplete';
    const wrong = e.docket !== o.docket ? 'docket' : Object.keys(o).some(k => o[k] !== e[k]) ? 'tray' : null;
    if (wrong) { state.rejects++; onReject?.(seat, state.rejects); return wrong; }
    state.accepted[seat] = true; onAccept?.(seat);
    if (SEATS.every(s => state.accepted[s])) { state.done = true; onComplete?.(); return 'complete'; }
    return 'ok';
  }
  return { state, submit };
}

// --- the paperwork (filed in DOCS, content.js) ---
const menuRows = Object.entries(MENU).flatMap(([kind, items]) => Object.entries(items).map(([id, name]) => [kind.toUpperCase(), name, MENU_FACTS[id][0], MENU_FACTS[id][1] ? 'Yes' : 'NO']));
export const ORDER_DOCS = {
  orderSheet: {
    cat: 'Crew', title: 'Meal dockets, EV-312', where: 'Crew galley noticeboard (aft wall)',
    spec: {
      style: 'memo', title: 'MEAL DOCKETS · WHAT WAS ORDERED', ref: 'EV-312 · 18 DEC', size: [1100, 920],
      table: { head: ['Docket', 'Rang at', 'Request, in the guest\'s own words'], widths: [0.12, 0.13, 0.75], rows: DOCKETS.map(d => [`#${d.no}`, d.time, d.text]) },
      boxes: [
        ['Printer fault: seat numbers are not printing', 'To re-enter a tray at the terminal:\n1. Find the guest\'s docket. Check the special meals\n   list, and ask the guest.\n2. Use tonight\'s menu card to turn the request into\n   a main, a side and a drink.'],
      ],
    },
  },
  specialMeals: {
    cat: 'Passengers', title: 'Special meals, Business', where: 'Crew galley noticeboard (aft wall)',
    spec: {
      style: 'memo', title: 'SPECIAL MEALS · WHO NEEDS WHAT', ref: 'EV-312 · 18 DEC', size: [1100, 760],
      table: { head: ['Seat', 'Guest', 'Code', 'Tray'], widths: [0.1, 0.27, 0.15, 0.48], rows: [
        ['1C', 'H. MARCHETTI', 'VLML', 'Waiting'],
        ['3A', 'L. AMADI', '-', 'Cancelled. Settled for tea.'],
        ['4B', 'R. KESTREL', 'GFML', 'Waiting'],
        ['6B', 'S. NOVAK', '-', 'Waiting'],
        ['6D', 'P. SORENSEN', 'VLML', 'Cancelled. Asleep, do not wake.'],
      ] },
      boxes: [['Codes', 'VLML  Vegetarian. No meat, no fish.\nGFML  Gluten free. Every item on the tray.\nA code always applies, even if the guest did not mention it on the phone.']],
    },
  },
  menuCard: {
    cat: 'Crew', title: 'Tonight\'s menu card', where: 'Crew galley, starboard upper cabinet (above meal trays)',
    spec: {
      style: 'memo', title: 'TONIGHT\'S MENU · WHAT EACH ITEM IS', ref: 'EV-312 · 18 DEC', size: [1100, 900],
      paperColor: '#f5f2e6', headerColor: '#2d445c',
      table: { head: ['Course', 'Item', 'Description', 'Gluten free'], widths: [0.12, 0.33, 0.36, 0.19], rows: menuRows },
      boxes: [['Every tray', 'One main, one side, one drink.']],
      hand: [{ text: 'J.K.', x: 960, y: 836, size: 46, color: '#23292f' }],
    },
  },
  returnSheet: {
    cat: 'Aircraft documents', title: 'YESTERDAY: Catering return sheet, EV-311', where: 'Crew galley, port upper cabinet (above chilled food)',
    spec: {
      style: 'memo', title: 'YESTERDAY\'S TRAYS · EV-311', ref: '17 DEC 2026', size: [1100, 860],
      paperColor: '#eadfc8', headerColor: '#7a2c22',
      stamp: 'YESTERDAY · 17 DEC', stampColor: '#a6261d', stampX: 430, stampY: 800, stampAngle: -0.05,
      fields: [['Flight', 'EV-311  YHZ–LIS'], ['Keep for', 'REPEAT REQUESTS ONLY']],
      table: { head: ['Seat', 'Passenger', 'Main', 'Side', 'Drink'], widths: [0.09, 0.17, 0.28, 0.2, 0.26], rows: [
        ['1A', 'D. OSEI', 'Braised short rib', 'Bread roll', 'Breakfast tea'],
        ['3D', 'T. BELL', 'Mushroom risotto', 'Fruit cup', 'Black coffee'],
        ['5D', 'M. VALE', 'Miso salmon', 'Bread roll', 'Black coffee'],
        ['6A', 'C. ROSSI', 'Miso salmon', 'Green salad', 'Sparkling water'],
      ] },
      boxes: [['Crew remarks', 'M. Vale (5D) ate everything, asked to look inside the forward galley (declined), then walked the cabin most of the night.']],
    },
  },
  // What each waiting passenger says, jotted down when you talk to them, so it can be read again beside the cards
  guest1C: { cat: 'Passengers', title: 'Jotted down: 1C', where: 'Talking to the passenger in 1C', spec: { style: 'note', fold: false, text: '1C\nVegetarian.\nWorking all the way to Halifax,\ncan\'t nod off.' } },
  guest6B: { cat: 'Passengers', title: 'Jotted down: 6B', where: 'Talking to the passenger in 6B', spec: { style: 'note', fold: false, text: '6B\nWants what M. Vale had in 5D\nlast night. Not the drink.' } },
  guest4B: { cat: 'Passengers', title: 'Jotted down: 4B', where: 'Talking to the passenger in 4B', spec: { style: 'note', fold: false, text: '4B\nRang ten minutes after 6B did.' } },
  valeNote: {
    cat: 'Unexplained', title: 'Note beside the amber bottle', where: 'Forward galley counter, behind the worktop mats',
    spec: {
      style: 'note',
      text: '4B\'s cup: add two drops from the\namber bottle once it is full.\nDo it in the galley before bringing the tray out.\n\nNo one else\'s tray. Just 4B.\n— M.V.',
    },
  },
};
