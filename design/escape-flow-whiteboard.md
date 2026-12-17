# Exit Velocity — puzzle flow and playtest notes

**Status:** Working draft · Room 01 playable blockout

The browser prototype is a first-person Three.js scene. The Blender file is the editable visual companion and is not imported by the game yet. This markdown is the versioned working copy of our puzzle flow; the collaborative board is [Miro](https://miro.com/app/board/uXjVEB0JoOg=/).

## Room 01 — Gate 03 check-in

### Player goal

Check in for flight EV-312 and board through Gate 03.

### Seat puzzle

- Ticket: passenger M. Vale, Economy, flight EV-312; seat blank.
- Luggage tag: window-seat preference.
- Phone message: stay far from the lavatories.
- Aircraft map: Economy window seats 20A and 22A are open; lavatory is aft of row 22.
- Intended answer: 20A.

Players can discover clues in any order, attempt a seat before finding them, and are not shown a checklist. Incorrect input gets a generic in-world response and a short retry pause; it never permanently blocks the terminal. A correct answer prints a boarding-pass message and releases the gate.

### Interaction contract

- Explore in first person: WASD + mouse.
- Aim at a room object and use E to interact.
- Press T to raise or pocket the ticket.
- E at the terminal releases the mouse. Enter a seat with the physical keypad or keyboard.
- Escape closes terminal mode; click the game to capture the mouse again.
- Keep puzzle interaction in the 3D world. No side panel or HUD puzzle screen.

## Playtest notes

- Fixed an initialization crash caused by the box helper treating a numeric bevel argument as a parent object.
- Replaced deprecated `THREE.Clock` usage with `THREE.Timer`.
- Removed the terminal clue checklist and permanent map-review lock; incorrect attempts pause briefly, then recover automatically.
- Simplified the Blender hero render so the CHECK-IN counter lettering is prominent while the seat map and luggage clue remain visible.

## Next design questions

- What is the story reason for the check-in desk inside the aircraft?
- What room follows Gate 03, and how many puzzle rooms should the escape contain?
- What should the boarding transition lead to?
- How much feedback should an incorrect seat entry provide while preserving discovery?
