# Exit Velocity — puzzle flow and playtest notes

**Status:** Working draft · Room 01 playable blockout

The browser prototype is a first-person Three.js scene. The Blender file is the editable visual companion and is not imported by the game yet (it still shows the earlier in-aircraft check-in room). This markdown is the versioned working copy of our puzzle flow; the collaborative board is [Miro](https://miro.com/app/board/uXjVEB0JoOg=/). The full seat-puzzle spec is the "Gate seat puzzle design" doc.

## Room 01 — Gate 03 (airport terminal)

### Player goal

The player arrives at Gate 03 for flight EV-312. Their boarding pass has no seat number, and the gate agent won't let them board until they say which seat they booked.

### Seat puzzle

The passenger always books the same kind of seat. Four preferences, each hidden around the gate, narrow the aircraft's seat chart to one seat.

| Rule | Clue | Where |
| --- | --- | --- |
| Business class | Amenity kit stamped BUSINESS, "Prepared for M. Vale" | Café table |
| Window seat | Picture-only luggage sticker: a plane window beside a seat | Carry-on suitcase by the gate seats |
| No one in the seat beside you | Text from Jo: "get a seat with NOBODY next to you" | Phone on the charging kiosk |
| Third row from a lavatory | Notebook: "Third row from the loo" | Window-end gate seat |
| Seat chart | Crew copy of the EV-312 chart, lavatories drawn as row blocks | Crew noticeboard, partly behind a pillar |

- Aircraft: Business rows 1–7 (A B | C D, windows A and D), Economy rows 10–14 (A B C | D E F, windows A and F). Lavatories forward of row 1, between rows 7 and 10, and aft of row 14.
- Answer: **5D**. It is the only open seat that passes all four rules; the game checks this at start-up and logs an error if the data ever allows another answer.
- Decoys: 12F passes everything except Business; 3A and 6D fail only on the neighbour rule; 2A and 6A fail only on the lavatory rule.

### Desk agent

Talking to the agent (E) frees the mouse for the podium keypad (0–9, A–F, CLEAR, ENTER) or keyboard entry. A wrong seat gets a one-line hint at the first rule it breaks, checked in this order: not a seat on this flight, already taken, Economy, no window, someone beside it, wrong distance from the lavatory. Each wrong answer pauses the keypad for about 3.5 seconds; there is no lockout. On 5D the agent reprints the pass (the seat fills in on the ticket), the gate sign changes, and the jet bridge door slides open.

### Interaction contract

- Explore in first person: WASD + mouse.
- Aim at a clue and press E to read it close up; E or Escape puts it down.
- Press T to raise or pocket the boarding pass.
- E on the agent, monitor or keypad opens the keypad. Escape leaves it; click the scene to look around again.
- Keep puzzle interaction in the 3D world. No side panel or HUD puzzle screen.

## Playtest notes

- 2026-12-17: Replaced the in-aircraft check-in room (Economy 20A) with the terminal gate and the 5D puzzle.
- Fixed an initialization crash caused by the box helper treating a numeric bevel argument as a parent object.
- Replaced deprecated `THREE.Clock` usage with `THREE.Timer`.

## Next design questions

- What room follows Gate 03, and how many puzzle rooms should the escape contain?
- What should the jet bridge lead to?
- Should the Blender scene be rebuilt as the terminal gate?
