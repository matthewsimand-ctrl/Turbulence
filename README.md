# Turbulence — Gate 03 prototype

A first-person escape-room prototype that opens at Gate 03 of an airport terminal. This repository contains the playable Three.js blockout, its Blender visual companion, a render, and the puzzle-flow notes.

## Project layout

- `game/` — browser-playable first-person Three.js prototype.
- `blender/Exit_Velocity_Gate_Checkin_Test.blend` — editable Blender scene for the room and puzzle set dressing.
- `blender/renders/gate-checkin-render.png` — rendered Blender preview.
- `design/escape-flow-whiteboard.md` — maintained puzzle and interaction notes.

The Blender scene is a visual design companion and still shows the earlier in-aircraft check-in room. The game builds its own geometry and interactions in `game/src/main.js`; the `.blend` file is not loaded into Three.js yet.

## Play the prototype

From the `game/` directory, run:

```powershell
python -m http.server 8000
```

Open <http://localhost:8000>. The page imports Three.js `0.187.0` from jsDelivr, so the browser needs internet access.

Controls: WASD to move, mouse to look, E to interact or read a clue, J for the journal (click an item, then E holds it up), C to look at the last item again. At the gate podium, E frees the pointer for the keypad or keyboard entry; E steps away again. Escape always frees the cursor, and E goes back to looking around.

## Blender scene

Open the `.blend` file with Blender 5.3 or later. The render output path is relative to the project file, under `blender/renders/`.

## Puzzle snapshot

The boarding pass for flight V-312 has a blank seat, and the gate agent blocks boarding until the player names it. Clues around the gate give four preferences (Business, window, no neighbour, third row from a lavatory), and the seat map on a totem at the gate narrows them to seat 5D. Wrong answers get a hint about the rule they break. See `design/escape-flow-whiteboard.md` for details.

## Git notes

The Blender backup file `*.blend1` is ignored. Keep the `.blend` and source files tracked; update the render when the Blender scene changes. No generated `node_modules` or build output is required.
