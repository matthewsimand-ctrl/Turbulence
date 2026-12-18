# Turbulence — puzzle flow and playtest notes

**Status:** Working draft · Room 01 playable blockout

The browser prototype is a first-person Three.js scene. The Blender file is the editable visual companion and is not imported by the game yet (it still shows the earlier in-aircraft check-in room). This markdown is the versioned working copy of our puzzle flow; the collaborative board is [Miro](https://miro.com/app/board/uXjVEB0JoOg=/). The full seat-puzzle spec is the "Gate seat puzzle design" doc.

## Room 01 — Gate 03 (airport terminal)

### Player goal

The player arrives at Gate 03 for flight EV-312. Their boarding pass has no seat number, and the gate agent won't let them board until they say which seat they booked.

### Seat puzzle

The passenger always books the same kind of seat. Four preferences, each hidden around the gate, narrow the aircraft's seat chart to one seat.

| Rule | Clue | Where |
| --- | --- | --- |
| Business class | Amenity kit stamped BUSINESS, "Prepared for M. Vale" | High-top bar by the window |
| Window seat | Picture-only sticker of a plane window, plus an M. VALE luggage tag | Navy spinner suitcase beside the right-hand front gate seats |
| Right-hand side of the plane | Text from Jo on M. Vale's phone: "Sit on the RIGHT side so you see the harbour lights coming into Halifax"; the seat map footer says A is left, D / F is right | Charging station near the entrance |
| Third row from a lavatory | M. Vale's notebook: "Third row from the loo" | End seat of the left-hand back gate seats |
| Seat map | EV-312 seat map, lavatories drawn as row blocks | Digital totem at the gate, facing the seating |

### Red herrings

Every personal item carries a name, so the player has to check whose it is.

| Item | Where | Why it misleads |
| --- | --- | --- |
| R. Okafor's red suitcase with a "Sun Club" beach sticker | Aisle between the gate seats | A second suitcase with a sticker |
| T. Ruiz's tablet: "AISLE. Never the window. Right next to the lavatory." | High-top bar | Opposite preferences, on the same flight |
| D. Park's dropped boarding pass, Economy 11B | Carpet near the entrance | A filled-in pass for EV-312 |
| Skyward magazine: "5 reasons the exit row is the best seat" | Right-hand back gate seats | Seat advice that is not the passenger's |

- Aircraft: Business rows 1–7 (1-2-1 pods A | B C | D, windows A and D; window pods stand alone, so only B and C have a neighbour), Economy rows 10–14 (A B | C D | E F, two aisles, windows A and F). Lavatories forward of row 1, between rows 7 and 10, and aft of row 14.
- Answer: **5D**. It is the only open seat that passes all four rules; the game checks this at start-up and logs an error if the data ever allows another answer.
- Decoys: 12F passes everything except Business; 5A passes everything except the right-hand side; the other free window pods (1D, 2A, 4D, 6A, 7A, 7D) fail on the lavatory rule; 3A and 3D are the right row but taken. The no-neighbour rule stays in the code but rules nothing out in Business now.

### Desk agent

Talking to the agent (E) frees the mouse and shows an on-screen seat panel on the right (0–9, A–F, Clear, Enter); typing on the keyboard also works. A wrong seat gets a one-line hint at the first rule it breaks, checked in this order: not a seat on this flight, already taken, Economy, no window, someone beside it, wrong distance from the lavatory. Each wrong answer pauses the keypad for about 3.5 seconds; there is no lockout. On 5D the agent reprints the pass (the seat fills in on the ticket), the gate sign changes, and the jet bridge door slides open.

### Interaction contract

- Explore in first person: WASD + mouse. A prompt at the bottom of the screen names what the reticle is on and which key to press.
- Aim at a clue and press E to read it close up; E or Escape puts it down.
- Press T to raise or pocket the boarding pass.
- E on the agent, monitor or keypad opens the keypad. Escape leaves it; click the scene to look around again.
- Keep puzzle interaction in the 3D world. No side panel or HUD puzzle screen.

## Playtest notes

- 2026-12-17: Replaced the in-aircraft check-in room (Economy 20A) with the terminal gate and the 5D puzzle.
- 2026-12-17: Added the jet bridge (straight out behind the gate doors, then left to the aircraft door) and the EV-312 cabin interior, built from the same seat data as the seat map: Business rows 1–7, Economy rows 10–14, lavatories forward, mid and aft, passengers in every taken seat. Taking seat 5D ends Room 01; the seat-back screen says Room 02 is coming soon.
- 2026-12-17: Rebuilt EV-312 as a double-decker. Main deck: cockpit with readable SPD/ALT/HDG/FUEL displays, an entry hall with a staircase, Business 1–7 and Economy 10–14 (same seat data), and walk-in bathrooms (toilet, vanity, mirror) where the seat map puts the lavatories. Upper deck: Sky Bar with a cocktail menu, a lounge, spa bathrooms (one with a shower) and an aft lounge with club chairs. The bin above 5D is locked (Room 02, below).
- 2026-12-17: Room 02, the window lock (Matt's idea). The bin above 5D has four picture dials framed red, blue, green and yellow (pictures: fuel truck, baggage cart, traffic cone, stair truck, control tower, aircraft; E turns a dial). Most window shades are down. Four Business D-side windows are up, each with a coloured pull tab, and looking out shows one vehicle: red 6D baggage cart, blue 1D fuel truck, green 7D stair truck, yellow 4D traffic cone. Red herrings: plain-tab open windows at 3A (control tower) and 12F (aircraft). Solving opens the bin, the bag goes in, and only then can you sit in 5D. Data in game/src/binLock.js. The cockpit, bathrooms and bar are kept for a later dedicated search puzzle.
- 2026-12-17: Smoothed the aircraft exterior after Matt's reference photo: lathed tapered nose with wraparound cockpit windows, upswept tail cone, navy belly and blue cheatline, rounded windows, door outlines, swept wings with winglets, four nacelles, EV tail logo and titles, twin nose wheels, an accordion canopy on the jet bridge, and apron details (lead-in line, stop bar, gate 03 sign, baggage dollies, belt loader).
- 2026-12-17: The game is now called Turbulence (no more Exit Velocity references; the fictional airline stays EV Air). New start menu with a New Game button over a view of EV-312; New Game flies the camera across the apron and through the terminal glass to the player's spot and shows a Gate 03 title card. Space skips the intro. Fixed the cut-off EV Air fuselage titles and tail logo.
- 2026-12-17: Removed the stray blue block by the right-hand seats (the starboard winglet was poking up through the terminal floor; the wings are shorter now). After 5D, the view steps back from the podium and turns to the gate doors so you watch them slide open, then control returns.
- 2026-12-18: The 3D keypad and its pole are gone; seat entry is an on-screen panel on the right (16 keys, Clear, Enter, a display) that appears while you talk to the agent, so the agent's screen stays visible. Typing on the keyboard still works. People are rebuilt from shaped parts: lathed torsos with waist and chest, tapered arms and legs with knees and calves, hands with fingers and a thumb, faces with jaw, chin, nose, lips, eyes with irises and lids, brows and ears, fuller hair, shoes with soles, and uniforms with lapels, a shirt V, gold buttons and a wings pin. Each person is merged per material to keep the frame rate up.
- 2026-12-18: Feedback round (Matt). Room 02 is easier to read: each dial shows a snapshot rendered from the actual apron vehicle plus its name; key windows have a full-width coloured pull bar and a coloured dot sticker above; the look-outside view narrows to 40 degrees so it frames only its own vehicle (fuel truck and belt loader made smaller so green and yellow no longer overlap). At the gate the seat keypad appears only after you first talk to the agent, and the doors open only once you pocket the pass (T). A solid divider wall with an ECONOMY sign fills the gap between the two curtains. Rows have walkways: Business pods are more compact (back to ottoman about 1.05 m, a clear lane between rows) and Economy has a 1.1 m pitch, with the aft lavatories moved back; the player is slimmer (radius 0.2 m). Every seat back has a TV screen (blank, kept in seatScreens for a later puzzle), a folded tray table and a seat pocket. People breathe, glance around and sway slightly, and the attendant greets you as you step aboard (caption) and points down the aisle.
- 2026-12-18: Feedback round (Matt, with three door-area photos). The entrance is now an enclosed door bay: a forward partition with a folded double crew jumpseat (grey leather, harnesses, Crew only stowage) and a DOORS monitor, the Business bulkhead aft with two aisle doorways, stowage and a magazine pocket, and an EXIT sign and 2R label over the door; the crew stand just inside. The Economy curtains are drawn shut again (pleated gold, ECONOMY CLOSED sign), replacing the belt barriers. Fixed the Business aisle runners, which had a negative length and flickered against the floor; they now stop short of the aft lavatories.
- 2026-12-18: Replacement clue (Matt). The phone text from Jo now says to sit on the RIGHT side for the Halifax harbour lights, replacing the no-neighbour text that pods made redundant. Row 5 now has 5A open (5B and 5C taken), so the side rule is what separates 5A from 5D. The seat map footer names the left and right letters, and the agent answers a left-side seat with "That's on the left side. Wasn't the view the point?"
- 2026-12-18: Feedback round (Matt, with cabin and boarding photos). Business is now a widebody-style 1-2-1 layout: enclosed grey pods with a blue top trim, window pods angled toward the window with a side console, lamp and table, the centre pair sharing a console and privacy divider, dark blue seats with grey headrests and seatbelts, ottomans, two aisles with light strips, and side plus centre bins. The seat chart follows (window pods have no neighbour); 5D is still the only answer. Row placards sit on the bin faces above their own row, and row 5 D's placard is on the locked bin door itself. Windows are bigger and higher, and an open shade can be looked through (E moves the view to the glass and aims at what is parked outside, Q lowers the shade). Room 02 vehicles were rebuilt to be recognisable at eye level and the answer changed: blue 1D catering truck, red 4D stair truck, purple 7D traffic cones, green 1A fuel truck, yellow 4A belt loader, orange 7A baggage tug and carts; with green, blue, yellow, red the dials are fuel truck, catering truck, belt loader, stair truck. The Business/Economy divide has gold curtains tied back with sashes on rails over both aisles, a lit EXIT bulkhead and ECONOMY CLOSED belt barriers. Boarding: deep cream door lining with blue latch fittings, an assist handle and sill, ceiling light panels, galley trolley carts with red latches, an interphone and a second crew member. EV-312 and the other jets have new noses (rounded radome with seam, six-pane wraparound windscreen), open engine intakes with fan blades and spinners, and the other jets got dihedral wings, winglets, pylons and gear.
- 2026-12-18: Feedback round (Matt, with two jet bridge photos). The bridge's first section is now an enclosed tunnel with white panels, a slatted ceiling with strip lights, stainless telescoping frames with ribbed mats and yellow nosing, and a green EXIT sign; the run out to the aircraft is glass-walled with diagonal white truss bracing, a light panel and yellow-black hazard edges. The Halifax sign is a sharp backlit lightbox. People (agent, attendant, passengers) are now proportioned figures with faces, hair styles, arms, hands, legs and shoes. After entering 5D the mouse is taken back straight away (no stuck reticle or free cursor), and the door reveal is shorter (starts after 0.6 s, done in about 2.5 s). The intro view is filled in: more concourse with five other gates and parked airliners, a runway, landside grass and a mountain range all round.
- 2026-12-17: Feedback round (Matt). The jet bridge no longer overlaps the fuselage: its walls and roof stop at the skin and stepped bellows seal follow the curve. The stairs moved 1 m aft and the closed sign is now on a stand at eye height, with room in front to read it. Economy is three blocks (A B | C D | E F) with two aisles and a centre bin. Business seats got cream privacy shells with walnut trim, leather armrests, a gold cushion and reading lamps. Room 02 is harder: dials are numbered 1–4 instead of coloured; six tabbed shades (D side: blue 1D fuel truck, red 4D baggage cart, purple 7D traffic cones; A side: green 1A stair truck, yellow 4A small jet, orange 7A catering truck); a crew "Ramp service order" card in the galley gives green, blue, yellow, red, so the answer is stair truck, fuel truck, aircraft, baggage cart, and purple and orange are decoys. Vehicles are bigger, side-on to the window, with lettering (JET A-1, CATERING), and the aircraft picture is now a side view.
- 2026-12-17: Removed the objective card after the intro (it gave the puzzle away). The intro is now one slow, continuous glide (9 s, eased start and stop) down the side of EV-312, over the jet bridge and through the glass by the bar, turning gradually to face the gate; the old look-around swings are gone.
- 2026-12-17: Bigger EV-312 and real windows (Matt's feedback). The fuselage is about 35% wider and taller and the cabin runs from z -31 to 6 (was -25 to 3.6), with room for more escape-room pieces later. Business seats are larger pods with 1.6 m pitch, window seats sit against the wall, and each Business seat blocks on its own so you can step between rows to a window. The windows are now real openings in the hull (inner wall, outer skin and reveals) with glass; aim at one and press E to raise or lower its shade. Space jumps. Signs no longer use double-sided planes (the backs read mirrored), lavatory signs were hidden behind the door header and now sit on the aisle side, and sign text shrinks to fit so nothing is cut off. At the start only Business is reachable: the flight deck door is locked (red keypad), all main-deck lavatories are locked, a rope closes the stairs ("opens after take-off") and the Economy curtain is pinned shut. Each is a lock in `LOCKS` that can be opened later.
- 2026-12-17: Room 02 now uses the real windows. Four D-side shades have coloured pull tabs (red 5D, blue 1D, green 7D, yellow 3D; each is the window just ahead of that row) and start down. Raise one and look down: a real vehicle is parked straight out from it on the apron (baggage cart, fuel truck, stair truck, traffic cones). The old picture close-ups are gone. A harder version (vehicles that come and go, with only some servicing the aircraft) is proposed and waiting on Matt.
- 2026-12-17: Restyled the gate after a modern terminal reference (white ceiling with LED strips, glass curtain wall, blue seats with chrome legs, patterned carpet, totems). Added interaction prompts, a navy hard-shell spinner suitcase, a simpler window sticker, four red herrings, and moved the seat map from behind a pillar to a totem at the gate.
- Fixed an initialization crash caused by the box helper treating a numeric bevel argument as a parent object.
- Replaced deprecated `THREE.Clock` usage with `THREE.Timer`.

## Next design questions

- What room follows Gate 03, and how many puzzle rooms should the escape contain?
- What is the Room 02 puzzle on board the aircraft?
- Should the Blender scene be rebuilt as the terminal gate?
