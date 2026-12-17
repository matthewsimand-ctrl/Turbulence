# Exit Velocity — Gate 03 First-Person Playtest

A first-person Three.js blockout for the first escape-room puzzle. The room is built as an airport-style check-in counter inside the aircraft. All clues and controls live on objects in the cabin; there is no side HUD or puzzle panel.

## Open the playtest

Start the local server from this folder:

```powershell
python -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). The Three.js module is pinned to `0.187.0` and loaded from jsDelivr, so the browser needs internet access for that dependency.

## First-person controls

- **WASD** to move; **mouse** to look.
- Aim at the counter, gate, luggage tag, phone, or seat map and press **E**.
- Press **T** to raise the boarding ticket in front of you; press **T** again to pocket it.
- At the check-in keypad, press **E** to free the cursor. Click its physical keys in the room, or type the seat number; press **Escape** to leave the terminal, then click the cabin to look around again.
- You can try a seat at any time. An incorrect entry briefly pauses the terminal, then lets you try again; exploring the room is optional and the terminal never points out specific clues.

## Puzzle draft

The ticket identifies flight EV-312 and Economy, but the seat is blank. The bag carries a window-seat sticker. A phone message asks for distance from the lavatory. On the specific plane map, Economy window seats 20A and 22A are available; the lavatory sits aft of row 22. The player infers the single matching seat, enters it at the desk, then boards through Gate 03.

The Blender render is a visual blockout companion to the playable room. The original `Turbulent.blend` remains untouched; the edited test scene is in `Exit_Velocity_Gate_Checkin_Test.blend`.
