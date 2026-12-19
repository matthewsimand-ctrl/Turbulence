# Turbulence — First-Person Playtest

A first-person Three.js blockout of the game's opening: an airport terminal at Gate 03. The player's boarding pass is missing its seat number, and the gate agent won't let them board until they name it. All clues and controls live on objects in the terminal; there is no side HUD or puzzle panel.

## Open the playtest

Start a local web server from this folder, for example:

```powershell
python -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). The Three.js module is pinned to `0.187.0` and loaded from jsDelivr, so the browser needs internet access for that dependency.

## First-person controls

- **WASD** to move; **mouse** to look; **Space** to jump.
- Aim at anything you can use and a prompt at the bottom of the screen says what it is and which key to press. Press **E** to read it close up; **E** or **Escape** puts it down.
- Press **T** to raise the boarding pass; press **T** again to pocket it.
- Press **J** to open M. Vale's journal: every document you read is kept there by type (personal, aircraft documents, passengers, crew, unexplained). **Up/Down** turns the pages; **J** or **Escape** closes it.
- Press **G** to cycle graphics quality (ultra, high, medium, low). The game starts on high and steps down by itself if the frame rate drops; a choice made with G is remembered.
- Press **E** on the gate agent to use the podium keypad. Click its keys or type the seat; **Backspace** deletes, **Enter** submits, **Escape** leaves the keypad. Click the scene to look around again.

## Puzzle

The passenger always books a Business window seat on the right-hand side of the plane, with nobody in the seat beside them, in the third row from a lavatory. Each preference is a clue somewhere around the gate, and the EV-312 seat map is on a digital totem at the gate. Red herrings (another passenger's suitcase, tablet and dropped boarding pass, and a magazine) carry other names or advice that is not the passenger's. Only seat 5D fits. The seat map's footer says which letters are the left and right sides. Wrong seats get a one-line hint from the agent about the first rule they break, then a short pause before the next try. The seat data and rule checks are in `src/seatPuzzle.js`; the page logs an error if the data ever allows more than one answer.

After 5D, the gate doors open onto a jet bridge that leads to EV-312, a large double-decker. You step through a deep cream door lining into an enclosed door bay (crew jumpseat and monitor forward, the Business bulkhead with two aisle doorways aft), where two crew greet you. Across the bay is door 2L, closed and armed, with a second jumpseat and the crew emergency kit (extinguisher, torch, smoke hood, first aid). Forward of the bay are galleys on both sides (the door-bay partitions are kept short to leave the lobby open) (grey trolleys, standard units with red latches), then a short hallway with a lavatory on the right, the crew stair door (to the upper-deck crew rest, locked until the upper deck opens) on the left, and more crew kit, ending at the crew galley in the nose. The flight deck is on the upper deck, ahead of the crew rest. The main deck has the cockpit, Business (1-2-1 enclosed pods with two aisles: A | B C | D) and Economy (A B | C D | E F), matching the seat map, plus walk-in bathrooms; a central staircase between the two halves of Business, its foot in the forward lobby, climbs aft to the Sky Bar, a lounge and spa bathrooms. At the start only Business is open: the flight deck door, the crew stair door, the lavatories, the gold Economy curtains (drawn shut under a lit EXIT bulkhead) and the rope across the stairs are all locked (see `LOCKS` in `src/main.js`, each can be opened later). The windows are real openings: aim at one and press **E** to raise its shade (key windows have a coloured bar and sticker), **E** again to look outside (the view moves up to the glass; **E**, Esc or a move key steps back), and **Q** to lower it. The bin above 5D is locked (Room 02): its four dials are numbered 1 to 4 and the card says to set them "in ramp service order". Six Business shades, three on each side, have coloured pull tabs, and a vehicle is parked straight out from each one. A crew card in the galley lists four of those colours in order, so dial 1 is the vehicle outside the first colour, and so on; the other two colours are decoys. Set the dials and press the ENTER button on the lock; if they are right, your bag is stowed in an animation. Then press **E** at 5D to sit down: EV-312 taxis and takes off. You can look around and out the windows from your seat. The NO SMOKING and FASTEN SEAT BELT signs are above every row; the crew sit in their jumpseats for take-off, and the seat belt sign (lit red) keeps you seated after the climb until you solve the seat-back screen (reaching CH 90), when it dings off. Then the crew start a trolley service; the lavatories show OCCUPIED until a later puzzle opens them. Room 03 (`src/ife.js`): once the bag is stowed you take out your headphones; a pen-marked safety card (rows 2, 3, 6 and 7 circled) waits in the seat pocket in front of 5D (take it out and it goes in your journal). Plug your headphones into the jack on the 5D armrest (**E**) to wake the screen, then press **E** on the screen in front of 5D: fix the scrambled flight map on CH 02 with the sliding-tile minigame, press **E** on the screen to play the short safety demonstration (replay it on CH 09): its screen slide points to the map on CH 02, says crew training channels follow the position, latitude + longitude, and shows 50° N, 30° W beside a crew handset on CH 80; here 48 + 42 = CH 90, and tune to CH 90 for the Module 4 training reel. Guide entries can be clicked, and the reel has a button (or **L**) that turns on the reading light above 5D, the lead-in to puzzle 4.

`window.__gate` exposes a few helpers for playtesting from the browser console (`checkSeat('12F')`, `allSolutions()`).

## Story (Act I: the passenger)

You play **M. Vale**, a quiet business passenger on EV-312, Lisbon to Halifax. The overarching plot (see the Turbulence story doc, and `src/story/`) is that Vale is behind some of the aircraft's "faults", working his way into the aft cargo hold where a secured consignment of gold is stored. None of that is said yet: Act I only plants clues. Every story document is optional and none is needed to solve a puzzle; each read is kept in the journal (**J**).

Act I in order (Matt's outline, 2026-12-19): Vale arrives at the gate for the overnight flight and has to work out his own seat (5D) to board. As he boards, a HALVARD SECURE armoured van loads the aft hold under escort. The crew greet him like someone who was just here ("Wow, back so soon, are you?"): he flew the reverse sector last night to study the aircraft, its crew and its routine. He stows his briefcase (later we reveal it holds his own copy of the aircraft layout) by reading the bin code off the vehicles outside the windows, and the armoured van is still out there, waiting. In flight, the restored map shows the flight time and the time to top of descent, so the job has a deadline. Clearing the galley call board looks like helping the crew, but the crew can't start their rest until the board is empty, and Vale needs them out of the way. Two calls are still pending (4B, and his own 5D): that is the next puzzle.

- `src/story/documents.js` draws every paper (notice, memo, receipt, handwritten note, bag tag, transcript, sticker) on one renderer, with the same airline fonts and Vale's handwriting.
- `src/story/journal.js` is the leather notebook; `src/story/content.js` holds all texts, crew lines and the headphone recording; `src/story/cargoScene.js` is the loading outside the gate.

Where the clues are:

| Where | What | What it hints |
| --- | --- | --- |
| Gate windows and jet bridge, as you board | Once your seat is confirmed, a container loader and a HALVARD SECURE armoured van pull up to the aft hold; four sealed cases and one escorted aluminium case go in; a ground crew member watches; the hold door closes | Something valuable is going into the aft hold (no gold is shown) |
| Window beside 2A (Business, left), during the bin puzzle | After loading, the HALVARD SECURE van doesn't leave: it waits side-on out on the open apron until the doors close. 2A is the escort's seat | Whatever is in the hold matters enough to be watched until departure |
| Your briefcase (gate, then bin 5D) | Vale carries a leather briefcase, not a suitcase: it has the window sticker and VALE/M tag at the gate and is what you stow in 5D's bin. Planted for later: it holds Vale's own copy of the aircraft layout (not shown yet) | He travels light, like someone on business, or on a job |
| Gate 03 podium | Ground handling copy of the special load notice: AKE 31842, hold 4 aft left, SHC VAL, seal 0074419, contents not declared | The container's number and where it sits |
| Floor by the gate bar stools | A Northline Travel receipt: precision drivers, electrical tape, pen light, nitrile gloves; signed "M.V." | Vale came prepared |
| Boarding pass, booking (journal from the start) | Booked at 03:12, no return booked | Vale isn't planning to come back |
| Bin 5D, after stowing | Thin gloves with a bag tag from yesterday's EV-311, seat 5D | Someone sat in 5D yesterday |
| Seat pocket 4D | Safety card with rows 2, 3, 6 and 7 circled, "lights on ✓" | Feeds puzzle 4 (galley manifest) |
| Screen, CH 08 | A saved recording on your headphones from 17 DEC | A voice planning the hold |
| Screen, CH 02 | The live map shows the aircraft a little north of its planned track, the flight time (6h 25m), time to Halifax (1h 51m), and an amber T/D (top of descent) mark ahead, "in 1h 19m" | Something is already off, and there is a deadline: after top of descent the crew are up and the belts are on |
| Screen, CH 90 | Static until the CH 02 map is restored; then the Module 4 reel plays | Rewards the map puzzle |
| Reading light (L on the reel) | The reading light at 2A blinks back three times | Someone answers through the light network (puzzle 5) |
| Forward galley | Purser's crew notice ("Seat 5D: special handling") and a tech log: lights in rows 2, 3, 6 and 7 coming on by themselves on EV-311, a ceiling panel behind bin 5D found unlatched | Vale has been aboard before, and tampered |
| Business forward bulkhead | A grey case with a RELOCATED BY CREW sticker, moved from bin 6A | Someone needed bin 6 |
| Screen, CH 90 | The reel now explains call buttons: a passenger presses the blue button above their seat, the seat lights amber on the forward galley monitor, crew log each request on the service report, and once delivered they press the seat's blue button to clear it, in the order they responded | How puzzle 4 works |
| Forward galley, call monitor and drawer | Puzzle 4, unlocked by solving puzzle 3 (finding CH 90): the monitor wakes from standby and the crew drawer under it turns green. The drawer holds the crew service report. Six seats are lit: 2B, 6D, 3A and 7C (delivered, never cleared; Business only), and 4B and 5D (pending). Walk to each delivered seat and press its lit blue call button in report order: 2B, 6D, 3A, 7C. A wrong button relights the four. The report's "Crew rest" box says the forward crew start their rest break only when the board shows no active requests, and the monitor header reads CREW REST · ON HOLD until it does. When the four are cleared the monitor reads COMPLETED REQUESTS CLEARED · 2 STILL PENDING and a flight attendant says they can rest once the last two are dealt with. `PUZZLE4_NEXT` in main.js holds the unlock for the next puzzle | Rows 2, 3, 6 and 7 are the rows from the tech log and the safety card |
| Crew | "Wow, back so soon, are you? Welcome aboard, M. Vale ... I suppose you know the way by now", "You came in on last night's Halifax flight, didn't you? Five D, same as tonight", "You seem to know your way around already, M. Vale", a cargo paperwork PA from the captain, and a pointed remark if you leave your seat after the sign goes off | Vale has flown this exact route very recently, studying the aircraft and the crew |
