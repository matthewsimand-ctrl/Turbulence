// Who has the mouse: the game (looking around) or the player (free cursor).
// Chrome refuses to capture the mouse again for 1.25 s after Esc has released it. So lock() hands over the view at once,
// reading the ordinary mouse movement with the cursor hidden, and asks for the real capture as soon as Chrome will grant
// it. Nothing changes on screen when it does. (Asking sooner is worse: Chrome blocks a page for longer if it asks often.)
// It takes over controls.lock(), controls.unlock() and controls.isLocked, so use those as usual: they act immediately,
// and the 'lock' and 'unlock' events fire once per change.
const REFUSED_MS = 1300, RETRY_MS = 400, MAX_TRIES = 10;

export function instantLook(controls) {
  const dom = controls.domElement, doc = dom.ownerDocument, win = doc.defaultView;
  let wanted = false, pending = false, releasing = false, tries = 0, timer = 0, capturedAt = -Infinity, notBefore = 0;
  const captured = () => doc.pointerLockElement === dom;

  function set(on) {
    if (controls.isLocked === on) return;
    controls.isLocked = on;
    doc.body.classList.toggle('looking', on);
    if (on) doc.activeElement?.blur?.(); // or Space and Enter would press the last button clicked
    controls.dispatchEvent({ type: on ? 'lock' : 'unlock' });
  }
  function request() {
    clearTimeout(timer);
    if (!wanted || pending || releasing || captured()) return;
    const wait = notBefore - performance.now();
    if (wait > 0) { timer = setTimeout(request, wait); return; }
    pending = true; notBefore = performance.now() + RETRY_MS;
    try { dom.requestPointerLock()?.catch?.(() => {}); } catch { refused(); } // a refusal also fires pointerlockerror
  }
  function refused() {
    pending = false; clearTimeout(timer);
    if (wanted && ++tries < MAX_TRIES) request();
  }
  function release() { releasing = true; doc.exitPointerLock(); }

  controls.lock = () => { wanted = true; tries = 0; set(true); request(); };
  controls.unlock = () => { wanted = false; clearTimeout(timer); if (captured() && !releasing) release(); set(false); };

  // Capturing listeners run before the ones in PointerLockControls, which would report every change a second time
  doc.addEventListener('pointerlockchange', e => {
    e.stopImmediatePropagation(); pending = false;
    if (captured()) { capturedAt = performance.now(); if (!wanted) release(); return; }
    if (releasing) { releasing = false; request(); return; } // our own release; the view may be wanted again by now
    notBefore = performance.now() + REFUSED_MS;
    controls.unlock(); // Esc, or the player went to another window
  }, true);
  doc.addEventListener('pointerlockerror', e => { e.stopImmediatePropagation(); refused(); }, true);
  // Still not captured: every key or click is a fresh chance to ask
  for (const type of ['keydown', 'mousedown']) {
    win.addEventListener(type, e => { if (wanted && !captured() && e.key !== 'Escape') { tries = 0; request(); } }, true);
  }
  win.addEventListener('blur', () => { if (!captured()) controls.unlock(); });
  // Some browsers report one big jump right after the capture: swallow it, so the view doesn't lurch
  win.addEventListener('mousemove', e => {
    if (performance.now() - capturedAt < 150 && Math.abs(e.movementX) + Math.abs(e.movementY) > 60) e.stopImmediatePropagation();
  }, true);
  return controls;
}
