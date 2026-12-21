// Puzzle 4: the forward galley call monitor and the overhead blue call buttons.
// Four requests were delivered but never cleared, so their seats still glow amber on the monitor and their blue call
// buttons stay lit, beside three genuinely pending meal calls (1C, 6B, and 4B). The monitor flashes the four delivered
// seats in sequence (1 → 2 → 3 → 4) so the order is readable directly off the screen.
// The player walks to each delivered seat and presses its call button to clear it: 2B, 6D, 3A, 7C.

// Response order, seat, request, status. All occupied Business seats from seatPuzzle.js (2A is empty, so 2B; no 5D).
export const SERVICE_LOG = [
  ['21:42', '2B', 'Water', 'Delivered'],
  ['21:45', '6D', 'Blanket', 'Delivered'],
  ['21:48', '3A', 'Tea', 'Delivered'],
  ['21:51', '7C', 'Water', 'Delivered'],
  ['21:54', '1C', 'Meal service', 'Pending'],
  ['21:55', '6B', 'Meal service', 'Pending'],
  ['21:56', '4B', 'Meal service', 'Pending'],
];
export const CLEAR_SEQUENCE = SERVICE_LOG.filter(r => r[3] === 'Delivered').map(r => r[1]);
export const PENDING = SERVICE_LOG.filter(r => r[3] === 'Pending').map(r => r[1]);

// The state: request per seat ('active' | 'clear' | 'cleared', the last shown green for a moment), sequence progress
export function createGalleyPuzzle({ onChange, onComplete, onInterrupt, onStep } = {}) {
  const state = { requests: {}, progress: 0, done: false, flash: {}, message: '', messageAt: 0 };
  for (const seat of CLEAR_SEQUENCE) state.requests[seat] = 'active';
  for (const seat of PENDING) state.requests[seat] = 'active'; // 1C, 6B, 4B: three pending meals
  const changed = () => onChange?.(state);
  function say(text) { state.message = text; state.messageAt = performance.now(); }
  function select(seat) {
    if (state.done) return 'done';
    const expected = CLEAR_SEQUENCE[state.progress], st = state.requests[seat];
    if (seat === expected) {
      state.requests[seat] = 'cleared'; state.flash[seat] = performance.now(); state.progress++;
      onStep?.(seat, state.progress);
      if (state.progress === CLEAR_SEQUENCE.length) { state.done = true; say(`Completed requests cleared · ${PENDING.length} meals pending`); changed(); onComplete?.(); return 'complete'; }
      changed(); return 'step';
    }
    // anything else: inspecting a grey seat before starting is harmless; otherwise the sequence is interrupted
    if (state.progress === 0 && st !== 'active') return 'none';
    for (const s of CLEAR_SEQUENCE) state.requests[s] = 'active';
    state.progress = 0; state.flash = {};
    say('Clear sequence interrupted. Watch the 1–4 flash on the monitor.'); onInterrupt?.(); changed();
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
