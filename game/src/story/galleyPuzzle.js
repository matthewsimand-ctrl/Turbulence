// Puzzle 4: the forward galley call monitor and the overhead blue call buttons.
// The crew service report (in the galley drawer) lists passenger requests in the order the crew answered them. Four
// were delivered but never cleared, so their seats still glow amber on the monitor and their blue call buttons stay
// lit, beside two genuinely pending calls (4B, and Vale's own 5D). The player walks to each delivered seat and presses
// its call button to clear it, in the report's order: 2B, 6D, 3A, 7C (Business only: Economy is closed). A wrong button interrupts the sequence and
// relights the four. Rows 2, 3, 6 and 7 match the tech log and the pen marks on the safety card.
// One state object below is the only source of truth for the monitor, the report and the buttons.

// Response order, seat, request, status. Occupied Business seats from seatPuzzle.js (2A is empty, so 2B).
export const SERVICE_LOG = [
  ['21:42', '2B', 'Water', 'Delivered'],
  ['21:45', '6D', 'Blanket', 'Delivered'],
  ['21:48', '3A', 'Tea', 'Delivered'],
  ['21:51', '7C', 'Water', 'Delivered'],
  ['21:54', '4B', 'Assistance', 'Pending'],
  ['21:56', '5D', 'Flight attendant', 'Pending'],
];
export const CLEAR_SEQUENCE = SERVICE_LOG.filter(r => r[3] === 'Delivered').map(r => r[1]);
export const PENDING = SERVICE_LOG.filter(r => r[3] === 'Pending').map(r => r[1]);

export const SERVICE_REPORT = {
  cat: 'Crew', title: 'Crew service report, EV-312', where: 'Forward galley, crew document drawer',
  spec: {
    style: 'memo', title: 'CABIN SERVICE REPORT', ref: 'EV-312 · FWD GALLEY',
    fields: [['Flight', 'EV-312  LIS–YHZ'], ['Date', '18 DEC 2026'], ['Crew', 'Cabin crew, forward'], ['Sheet', '1 of 1']],
    table: { head: ['Response', 'Seat', 'Request', 'Service status'], widths: [0.2, 0.16, 0.34, 0.3], rows: SERVICE_LOG },
    boxes: [['Reminder', 'Once a request is delivered, clear the call at the seat: press its blue call button. Clear in the order the crew responded. Pending requests stay active until served.'], ['Crew rest', 'Forward crew begin their rest break (upper deck crew rest) once the call monitor shows no active requests. The purser stays on call. Do not start rest with a call open.']],
  },
};

// The state: request per seat ('active' | 'clear' | 'cleared', the last shown green for a moment), sequence progress
export function createGalleyPuzzle({ onChange, onComplete, onInterrupt, onStep } = {}) {
  const state = { requests: {}, progress: 0, done: false, flash: {}, message: '', messageAt: 0 };
  for (const seat of CLEAR_SEQUENCE) state.requests[seat] = 'active';
  for (const seat of PENDING) state.requests[seat] = 'active'; // 4B, and 5D: Vale's own call, still waiting
  const changed = () => onChange?.(state);
  function say(text) { state.message = text; state.messageAt = performance.now(); }
  function select(seat) {
    if (state.done) return 'done';
    const expected = CLEAR_SEQUENCE[state.progress], st = state.requests[seat];
    if (seat === expected) {
      state.requests[seat] = 'cleared'; state.flash[seat] = performance.now(); state.progress++;
      onStep?.(seat, state.progress);
      if (state.progress === CLEAR_SEQUENCE.length) { state.done = true; say(`Completed requests cleared · ${PENDING.length} still pending`); changed(); onComplete?.(); return 'complete'; }
      changed(); return 'step';
    }
    // anything else: inspecting a grey seat before starting is harmless; otherwise the sequence is interrupted
    if (state.progress === 0 && st !== 'active') return 'none';
    for (const s of CLEAR_SEQUENCE) state.requests[s] = 'active';
    state.progress = 0; state.flash = {};
    say('Clear sequence interrupted. Review service report.'); onInterrupt?.(); changed();
    return 'reset';
  }
  // Puzzle 5: a pending request is cleared by serving it. The board is empty, and crew rest released, after the last one.
  function serve(seat) {
    if (!PENDING.includes(seat) || state.requests[seat] !== 'active') return false;
    state.requests[seat] = 'cleared'; state.flash[seat] = performance.now();
    const left = PENDING.filter(s => state.requests[s] === 'active').length;
    say(left ? `${seat} served · ${left} still pending` : 'No active requests · crew rest released'); changed(); return true;
  }
  // what a seat looks like now: 'clear' | 'active' | 'confirm' (green for 0.9 s after clearing)
  function look(seat, now = performance.now()) {
    const st = state.requests[seat];
    if (st === 'cleared') return now - (state.flash[seat] || 0) < 900 ? 'confirm' : 'clear';
    return st === 'active' ? 'active' : 'clear';
  }
  return { state, select, serve, look, isActive: seat => state.requests[seat] === 'active' };
}
