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
- Press **G** to cycle graphics quality (ultra, high, medium, low). The game starts on high and steps down by itself if the frame rate drops; a choice made with G is remembered.
- Press **E** on the gate agent to use the podium keypad. Click its keys or type the seat; **Backspace** deletes, **Enter** submits, **Escape** leaves the keypad. Click the scene to look around again.

## Puzzle

The passenger always books a Business window seat on the right-hand side of the plane, with nobody in the seat beside them, in the third row from a lavatory. Each preference is a clue somewhere around the gate, and the EV-312 seat map is on a digital totem at the gate. Red herrings (another passenger's suitcase, tablet and dropped boarding pass, and a magazine) carry other names or advice that is not the passenger's. Only seat 5D fits. The seat map's footer says which letters are the left and right sides. Wrong seats get a one-line hint from the agent about the first rule they break, then a short pause before the next try. The seat data and rule checks are in `src/seatPuzzle.js`; the page logs an error if the data ever allows more than one answer.

After 5D, the gate doors open onto a jet bridge that leads to EV-312, a large double-decker. You step through a deep cream door lining into an enclosed door bay (crew jumpseat and monitor forward, the Business bulkhead with two aisle doorways aft), where two crew greet you; the galley with stainless carts is just forward. The main deck has the cockpit, Business (1-2-1 enclosed pods with two aisles: A | B C | D) and Economy (A B | C D | E F), matching the seat map, plus walk-in bathrooms; the stairs by the door lead up to the Sky Bar, a lounge and spa bathrooms. At the start only Business is open: the flight deck door, the lavatories, the gold Economy curtains (drawn shut under a lit EXIT bulkhead) and the rope across the stairs are all locked (see `LOCKS` in `src/main.js`, each can be opened later). The windows are real openings: aim at one and press **E** to raise its shade (key windows have a coloured bar and sticker), **E** again to look outside (the view moves up to the glass; **E**, Esc or a move key steps back), and **Q** to lower it. The bin above 5D is locked (Room 02): its four dials are numbered 1 to 4 and the card says to set them "in ramp service order". Six Business shades, three on each side, have coloured pull tabs, and a vehicle is parked straight out from each one. A crew card in the galley lists four of those colours in order, so dial 1 is the vehicle outside the first colour, and so on; the other two colours are decoys. Set the dials and press the ENTER button on the lock; if they are right, your bag is stowed in an animation. Then press **E** at 5D to sit down: EV-312 taxis and takes off. You can look around and out the windows from your seat. The NO SMOKING and FASTEN SEAT BELT signs are above every row; the crew sit in their jumpseats for take-off, and the seat belt sign (lit red) keeps you seated after the climb until you solve the seat-back screen (reaching CH 113), when it dings off. Then the crew start a trolley service and the lavatories open. Room 03 (`src/ife.js`): once the bag is stowed you take out your headphones; a pen-marked safety card waits in the seat pocket in front of 5D (take it out, then **C** reads it again). Press **E** on the screen in front of 5D: fix the scrambled flight map on CH 02 with the sliding-tile minigame, catch the crew note flickering through the static on CH 07 (CH = heading + altitude in thousands of feet), and tune to CH 113 for the crew training reel, which points to the forward galley. Guide entries can be clicked, and the reel has a button (or **L**) that turns on the reading light above 5D, the lead-in to puzzle 4.

`window.__gate` exposes a few helpers for playtesting from the browser console (`checkSeat('12F')`, `allSolutions()`).
