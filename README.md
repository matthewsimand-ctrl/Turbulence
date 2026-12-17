# Turbulence — Gate 03 prototype

A first-person escape-room prototype set in an airport-style check-in area inside an aircraft. This repository contains the playable Three.js blockout, its Blender visual companion, a current render, and the puzzle-flow notes.

## Project layout

- `game/` — browser-playable first-person Three.js prototype.
- `blender/Exit_Velocity_Gate_Checkin_Test.blend` — editable Blender scene for the room and puzzle set dressing.
- `blender/renders/gate-checkin-render.png` — rendered Blender preview.
- `design/escape-flow-whiteboard.md` — maintained puzzle and interaction notes.

The Blender scene is currently a visual design companion. The game builds its own geometry and interactions in `game/src/main.js`; the `.blend` file is not loaded into Three.js yet.

## Play the prototype

From the `game/` directory, run:

```powershell
python -m http.server 8000
```

Open <http://localhost:8000>. The page imports Three.js `0.187.0` from jsDelivr, so the browser needs internet access.

Controls: WASD to move, mouse to look, E to interact, T to raise the ticket. At the terminal, E releases the pointer for mouse or keyboard entry; Escape closes it. The room and puzzle UI stay in first person.

## Blender scene

Open the `.blend` file with Blender 5.3 or later. The render output path is relative to the project file, under `blender/renders/`.

## Puzzle snapshot

The ticket gives flight EV-312 and Economy but has a blank seat. A luggage sticker indicates window preference; a phone message asks to avoid lavatories. The map leaves Economy window seats 20A and 22A open and places the lavatory aft of row 22, leading to seat 20A. Clues are optional; the terminal accepts attempts and briefly pauses after an incorrect entry.

## Git notes

The Blender backup file `*.blend1` is ignored. Keep the `.blend` and source files tracked; update the render when the Blender scene changes. No generated `node_modules` or build output is required.
