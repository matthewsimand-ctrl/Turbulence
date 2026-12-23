// Seat data and rule checks for the Gate 03 seat puzzle.
// Business rows 1-7 in enclosed pods, 1-2-1 (A | B C | D, two aisles); Economy rows 10-19, 2-3-2 (A B | C D E | F G).
// aisleAfter lists the letters an aisle follows.
// Lavatories: forward of row 1, between rows 7 and 10 (mid), aft of row 14.
// The player's rules: Business, window, right-hand side (D or G), empty neighbour, third row from a lavatory.

export const ANSWER = '5D';

export const CABINS = [
  {
    name: 'Business', rows: [1, 2, 3, 4, 5, 6, 7], letters: 'ABCD', aisleAfter: 'AC', windows: 'AD',
    neighbour: { B: 'C', C: 'B' }, // window pods stand alone; only the centre pair sit side by side
    taken: { 1: 'AC', 2: 'BD', 3: 'AD', 4: 'AB', 5: 'BC', 6: 'BD', 7: 'C' }, right: 'D',
    lavBefore: true, lavAfter: true,
  },
  {
    name: 'Economy', rows: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19], letters: 'ABCDEFG', aisleAfter: 'BE', windows: 'AG',
    neighbour: { A: 'B', G: 'F' }, right: 'G',
    taken: { 10: 'ABDFG', 11: 'BCDEFG', 12: 'ACDG', 13: 'ABEFG', 14: 'CDEG', 15: 'ABCEF', 16: 'BDEFG', 17: 'ACDFG', 18: 'ABEG', 19: 'ADFG' },
    lavBefore: false, lavAfter: true,
  },
];

// Rows counted from a lavatory: the row touching it is the first row.
function rowsFromLavatories(row) {
  if (row >= 1 && row <= 7) return [row, 8 - row];
  if (row >= 10 && row <= 14) return [row - 9, 15 - row];
  return [];
}

export function isTaken(cabin, row, letter) {
  return (cabin.taken[row] || '').includes(letter);
}

// Returns { ok, reason, seat } where reason is one of:
// format, unknown, taken, economy, window, side, neighbour, lavatory.
export function checkSeat(input) {
  const seat = String(input).replace(/\s/g, '').toUpperCase();
  const match = seat.match(/^(\d{1,2})([A-G])$/);
  if (!match) return { ok: false, reason: 'format', seat };
  const row = Number(match[1]), letter = match[2];
  const cabin = CABINS.find(c => c.rows.includes(row) && c.letters.includes(letter));
  if (!cabin) return { ok: false, reason: 'unknown', seat };
  if (isTaken(cabin, row, letter)) return { ok: false, reason: 'taken', seat };
  if (cabin.name !== 'Business') return { ok: false, reason: 'economy', seat };
  if (!cabin.windows.includes(letter)) return { ok: false, reason: 'window', seat };
  if (letter !== cabin.right) return { ok: false, reason: 'side', seat };
  if (cabin.neighbour[letter] && isTaken(cabin, row, cabin.neighbour[letter])) return { ok: false, reason: 'neighbour', seat };
  if (!rowsFromLavatories(row).includes(3)) return { ok: false, reason: 'lavatory', seat };
  return { ok: true, reason: 'correct', seat };
}

export const AGENT_LINES = {
  greet: ["Your pass is missing a seat.", "Which one did you book?"],
  format: ["Sorry, I need a row and", "a letter, like 12C."],
  unknown: ["I don't see that seat", "on this flight."],
  taken: ["That seat's already taken.", "Someone else is booked there."],
  economy: ["That's back in Economy.", "Your fare was nicer than that."],
  window: ["That one has no window.", "Doesn't sound like you."],
  side: ["That's on the left side.", "Wasn't the view the point?"],
  neighbour: ["Someone's already sitting", "right next to that one."],
  lavatory: ["Hmm. Check how far that is", "from the lavatory."],
  correct: ["5D. There you are.", "Reprinting your pass. Enjoy!"],
};

// Every open seat that passes all rules; used as a self-check.
export function allSolutions() {
  const out = [];
  for (const cabin of CABINS) for (const row of cabin.rows) for (const letter of cabin.letters) {
    if (checkSeat(`${row}${letter}`).ok) out.push(`${row}${letter}`);
  }
  return out;
}
