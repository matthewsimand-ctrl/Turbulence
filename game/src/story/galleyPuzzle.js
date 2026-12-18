// Puzzle 4: the forward galley service monitor.
// The crew service report lists passenger requests in the order the crew answered them. Four were delivered but
// never cleared on the galley monitor, so they still glow amber beside the two genuinely pending ones (4B, and your
// own 5D once you press Call on the CH 90 reel). Clear the delivered ones in the report's order: 2B, 6D, 11C, 13F.
// A wrong seat interrupts the sequence and restores the four. Rows 2, 6, 11 and 13 match the pen marks on the
// safety card. One state object below is the only source of truth for the monitor, the report and the cabin lights.

// Response order, seat, request, status. Seats are occupied seats from seatPuzzle.js (2A is empty, so 2B).
export const SERVICE_LOG = [
  ['21:42', '2B', 'Water', 'Delivered'],
  ['21:45', '6D', 'Blanket', 'Delivered'],
  ['21:48', '11C', 'Tea', 'Delivered'],
  ['21:51', '13F', 'Water', 'Delivered'],
  ['21:54', '4B', 'Assistance', 'Pending'],
  ['21:56', '5D', 'Flight attendant', 'Pending'],
];
export const CLEAR_SEQUENCE = SERVICE_LOG.filter(r => r[3] === 'Delivered').map(r => r[1]);
export const PENDING = SERVICE_LOG.filter(r => r[3] === 'Pending').map(r => r[1]);

export const SERVICE_REPORT = {
  cat: 'Crew', title: 'Crew service report, EV-312', where: 'Forward galley, beside the service monitor',
  spec: {
    style: 'memo', title: 'CABIN SERVICE REPORT', ref: 'EV-312 · FWD GALLEY',
    fields: [['Flight', 'EV-312  LIS–YHZ'], ['Date', '18 DEC 2026'], ['Crew', 'Cabin crew, forward'], ['Sheet', '1 of 1']],
    table: { head: ['Response', 'Seat', 'Request', 'Service status'], widths: [0.2, 0.16, 0.34, 0.3], rows: SERVICE_LOG },
    boxes: [['Reminder', 'Clear each call on the galley monitor once the request is delivered, in the order the crew responded. Pending requests stay active until served.']],
  },
};

// The state: request per seat ('active' | 'clear' | 'cleared', the last shown green for a moment), sequence progress
export function createGalleyPuzzle({ onChange, onComplete, onInterrupt, onStep } = {}) {
  const state = { requests: {}, progress: 0, done: false, flash: {}, message: '', messageAt: 0 };
  for (const seat of CLEAR_SEQUENCE) state.requests[seat] = 'active';
  state.requests['4B'] = 'active'; // 5D waits for the passenger's own call (CH 90)
  const changed = () => onChange?.(state);
  function say(text) { state.message = text; state.messageAt = performance.now(); }
  function callFromSeat(seat) { // the CH 90 demo button, or any real call
    if (state.requests[seat] === 'active') return false;
    state.requests[seat] = 'active'; changed(); return true;
  }
  function select(seat) {
    if (state.done) return 'done';
    const expected = CLEAR_SEQUENCE[state.progress], st = state.requests[seat];
    if (seat === expected) {
      state.requests[seat] = 'cleared'; state.flash[seat] = performance.now(); state.progress++;
      onStep?.(seat, state.progress);
      if (state.progress === CLEAR_SEQUENCE.length) { state.done = true; say('Completed requests cleared'); changed(); onComplete?.(); return 'complete'; }
      changed(); return 'step';
    }
    // anything else: inspecting a grey seat before starting is harmless; otherwise the sequence is interrupted
    if (state.progress === 0 && st !== 'active') return 'none';
    for (const s of CLEAR_SEQUENCE) state.requests[s] = 'active';
    state.progress = 0; state.flash = {};
    say('Clear sequence interrupted. Review service report.'); onInterrupt?.(); changed();
    return 'reset';
  }
  // what a seat looks like now: 'clear' | 'active' | 'confirm' (green for 0.9 s after clearing)
  function look(seat, now = performance.now()) {
    const st = state.requests[seat];
    if (st === 'cleared') return now - (state.flash[seat] || 0) < 900 ? 'confirm' : 'clear';
    return st === 'active' ? 'active' : 'clear';
  }
  return { state, select, callFromSeat, look, isActive: seat => state.requests[seat] === 'active' };
}
