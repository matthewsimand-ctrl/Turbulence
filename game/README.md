# Exit Velocity — Gate 03 First-Person Playtest

A first-person Three.js blockout of the game's opening: an airport terminal at Gate 03. The player's boarding pass is missing its seat number, and the gate agent won't let them board until they name it. All clues and controls live on objects in the terminal; there is no side HUD or puzzle panel.

## Open the playtest

Start a local web server from this folder, for example:

```powershell
python -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). The Three.js module is pinned to `0.187.0` and loaded from jsDelivr, so the browser needs internet access for that dependency.

## First-person controls

- **WASD** to move; **mouse** to look.
- Aim at a clue (luggage sticker, phone, notebook, amenity kit, seat chart) and press **E** to read it close up; **E** or **Escape** puts it down.
- Press **T** to raise the boarding pass; press **T** again to pocket it.
- Press **E** on the gate agent to use the podium keypad. Click its keys or type the seat; **Backspace** deletes, **Enter** submits, **Escape** leaves the keypad. Click the scene to look around again.

## Puzzle

The passenger always books a Business window seat, with nobody in the seat beside them, in the third row from a lavatory. Each preference is a clue somewhere around the gate, and the EV-312 seat chart is on a crew noticeboard behind a pillar. Only seat 5D fits. Wrong seats get a one-line hint from the agent about the first rule they break, then a short pause before the next try. The seat data and rule checks are in `src/seatPuzzle.js`; the page logs an error if the data ever allows more than one answer.

`window.__gate` exposes a few helpers for playtesting from the browser console (`checkSeat('12F')`, `allSolutions()`).
