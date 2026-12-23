// Story content for Act I (The Passenger): every readable document, the saved headphone recording, crew lines and
// announcements, kept in one place so the writing stays consistent. Positions in the world live in main.js.
//
// Writing rules (see design/escape-flow-whiteboard.md, "Story"):
//  - M. Vale's own notes are written as if to someone else ("you"), in a calm, exact hand. Early on they read as
//    help from a stranger: curious, never incriminating.
//  - Airline paperwork is dry and correct. The odd thing is always a small inconsistency, never a label.
//  - Nothing says "gold". The consignment is only ever "secured", "VAL" (the real IATA code for valuable cargo),
//    "escorted", or AKE 31842 V, the container it travels in.
//
// Journal categories (shown in this order)
export const CATEGORIES = ['Personal', 'Aircraft documents', 'Passengers', 'Crew', 'Unexplained'];

import { ORDER_DOCS } from './mealOrders.js';

export const DOCS = {
  // --- you, at the start ---
  booking: {
    cat: 'Personal', title: 'Booking confirmation', where: 'Your jacket pocket',
    spec: {
      style: 'notice', size: [1000, 900], title: 'Booking confirmation', sub: 'Reservations',
      fields: [['Passenger', 'M. VALE'], ['Booking ref', 'VQ7L2D'], ['Flight', 'V-312 · 18 DEC'], ['Cabin', 'Business'], ['Seat', 'Assigned at the gate'], ['Return', 'None booked'], ['Booked', '02 DEC · 03:12']],
      body: ['Thank you for choosing V-Air. Please be at Gate 03 no later than 30 minutes before departure. Your seat will be confirmed by the gate agent.', 'Checked baggage: none. Cabin baggage: 1 piece.'],
      footer: 'V-Air Reservations · This confirmation is not a boarding pass.',
    },
  },
  // --- gate ---
  handlingNotice: {
    cat: 'Aircraft documents', title: 'Handling notice, V-312', where: 'Gate 03 podium',
    spec: {
      style: 'notice', size: [1000, 990], title: 'Special load notice', sub: 'Ground handling · Gate 03',
      fields: [['Flight', 'V-312  YYZ–HND'], ['Aircraft', 'C-GEVA'], ['Hold', '4 · AFT · LEFT'], ['ULD', 'AKE 31842 EV'], ['SHC', 'VAL'], ['Pieces', '4 + 1 ESCORTED'], ['Seal no.', '0074419'], ['Contents', 'NOT DECLARED TO HANDLING']],
      body: ['Secured consignment. Load last, under escort, after all other aft-hold cargo is in position. The aft hold is to be closed and sealed immediately after loading.', 'Do not discuss this load with passengers or non-handling staff. Any enquiry to the duty manager.'],
      footer: 'Ground handling copy. Return to the duty office after departure.',
      stamp: 'SECURED',
    },
  },
  receipt: {
    cat: 'Personal', title: 'Receipt, Concourse C', where: 'Floor by the gate bar',
    spec: {
      style: 'receipt', title: 'NORTHLINE TRAVEL', head: ['Concourse C · Unit 14', '18 DEC 2026   19:52', 'Till 2 · Sale 4471'],
      items: [['PRECISION DRIVER SET', '14.99'], ['ELECTRICAL TAPE 19MM', '4.49'], ['PEN LIGHT, AAA', '9.99'], ['NITRILE GLOVES S/2', '3.25'], ['COFFEE, LARGE', '3.75']],
      total: '36.47', foot: ['VISA  ************4471', 'APPROVED  042117', 'Cardholder:'],
      size: [560, 720], hand: [{ text: 'M.V.', x: 215, y: 610, size: 46, rot: -0.05, color: '#23292f' }],
    },
  },
  // --- overhead bin above 5D ---
  gloveTag: {
    cat: 'Unexplained', title: 'Bag tag stub, V-311', where: 'Overhead bin above 5D, through a pair of gloves',
    spec: { style: 'tag', label: 'CABIN', dest: 'YYZ', flight: 'V-311', lines: ['V-311 · 17 DEC', 'HND → YYZ', 'SEAT 5D  ·  CABIN BAG'], number: '0 V 311 135', torn: true },
  },
  recording: {
    cat: 'Unexplained', title: 'Saved recording, headphones', where: 'Your headphones (seat-back screen, CH 08)',
    spec: {
      style: 'transcript', title: 'Saved recording 01', sub: 'HEADPHONE MEMORY · 17 DEC · 23:14 · 0:41',
      lines: ['[Hiss. Engine noise, a long way off.]', '"...is it on? Okay."', '"Aft hold. Left side. It goes on last."', '"If you\'re hearing this, you\'re in five D. Good."', '"Don\'t ask the crew. They won\'t tell you, and they\'ll remember you asked."', '"When the screen says turn the light on, turn it on."', '[A click. Silence.]'],
    },
  },
  // --- cabin and galley (optional) ---
  crewNotice: {
    cat: 'Crew', title: 'Crew notice, forward galley', where: 'Forward galley wall',
    spec: {
      style: 'notice', size: [1000, 800], title: 'Cabin crew notice', sub: 'Inflight services · V-312 · 18 DEC',
      body: ['Tonight\'s aft hold carries a secured consignment with a travelling escort. Crew are not to discuss cargo with passengers. Refer any questions about the hold to the purser.', 'Bin 6 (Business, left) is reserved for crew use on this sector. Please relocate any passenger bags.', 'Seat 5D: special handling. See purser before service.'],
      footer: 'Purser\'s copy. Initial when read.',
      hand: [{ text: 'J.K.   A.D.   ', x: 620, y: 670, size: 34, color: '#23292f', rot: 0 }],
    },
  },
  ...ORDER_DOCS, // puzzle 5: the crew galley noticeboard, and the note on your tray
  techLog: {
    cat: 'Aircraft documents', title: 'Tech log extract, C-GVAI', where: 'Forward galley worktop',
    spec: {
      style: 'memo', size: [1100, 980], title: 'TECH LOG · CABIN DEFECTS', ref: 'C-GEVA · p. 0317',
      fields: [['Flight', 'V-311  HND–YYZ'], ['Date', '17 DEC 2026'], ['Reported by', 'Cabin crew (purser)'], ['ATA', '33-20 / 23-30']],
      boxes: [
        ['Defect', 'Passenger call and reading lights, rows 2, 3, 6 and 7, illuminating without input during cruise. Lights in those rows answer one another.'],
        ['Action taken', 'PSU harness reseated rows 2-7. Galley call panel reset. Ops check satisfactory. No fault found.'],
        ['Note', 'Ceiling access panel behind overhead bin 5D found unlatched on arrival. Latched and inspected. Nothing missing.'],
      ],
      stamp: 'CLEARED',
    },
  },
  relocated: {
    cat: 'Unexplained', title: 'Crew sticker on a moved bag', where: 'Business cabin, by the forward bulkhead',
    spec: { style: 'sticker', title: 'RELOCATED BY CREW', lines: ['Moved from bin 6A. Bin 6 is reserved on this sector.', 'Please see a crew member.'] },
  },
  // --- Sky Bar (puzzle 7): the pages in the drawer under the chart ---
  barPage1: {
    cat: 'Unexplained', title: 'Notebook page, the crew', where: 'Drawer under the Sky Chart',
    spec: { style: 'note', text: 'The crew go down after the last tray.\nForty minutes. Fifty if it is quiet.\nNobody watches the bar in the dark.\n\nThe client wants it untouched:\nseal, crate and paperwork.\nThe client does not need to hear\nabout the lights in row 5.' },
  },
  barPage2: {
    cat: 'Unexplained', title: 'Notebook page, the long way round', where: 'Drawer under the Sky Chart',
    spec: { style: 'note', text: 'The long way round:\nHusky  Orkit  Lumen  Densu\nFrost  Ozero  Umiak  Rikka\n\nFirst letters only. Then think what\nthey pinned up at the gate.\n\nAfter the bar, the shower room.\nHot water, door shut. Be patient.\nYou will want to read it twice.' },
  },
  safetyCard: { cat: 'Aircraft documents', title: 'Safety card, marked', where: 'Seat pocket in front of 5D' },
};

// The saved headphone recording, played as subtitles on the seat-back screen (CH 08)
export const RECORDING = [
  [0.0, '[Hiss. Engine noise, a long way off.]'],
  [2.6, '"...is it on? Okay."'],
  [5.4, '"Aft hold. Left side. It goes on last."'],
  [10.0, '"If you\'re hearing this, you\'re in five D. Good."'],
  [15.4, '"Don\'t ask the crew. They won\'t tell you, and they\'ll remember you asked."'],
  [22.0, '"When the screen says turn the light on, turn it on."'],
  [27.5, '[A click. Silence.]'],
];
export const RECORDING_LENGTH = 31;

// Crew and flight-deck lines. Short, polite, slightly off.
export const LINES = {
  crewWelcome: ['Flight attendant', 'You came in on last night\'s Tokyo flight, didn\'t you? Five D, same as tonight. Funny, the things you remember.'],
  crewTalk: ['Flight attendant', 'Business is all yours tonight. Galley\'s crew only, though.'],
  faSettled: ['Flight attendant', 'All settled? You seem to know your way around already, M. Vale.'],
  faAfterSign: ['Flight attendant', 'I thought you were staying in your seat tonight, M. Vale. Can I get you anything?'],
  cargoPA: ['Captain', 'Ladies and gentlemen, from the flight deck. We\'re just waiting on the last of the cargo paperwork. Once the aft hold is signed off, we\'ll close up and be on our way.'],
  boardNearlyQuiet: ['Flight attendant (from the galley)', 'Board\'s nearly quiet. Three meals still showing. Once they\'re dealt with, we can finally get our heads down.'],
  // Puzzle 5: the three pending trays (1C, 6B, 4B)
  trayRequest: ['Flight attendant (from the galley)', 'You\'re doing our job for us, M. Vale. Those last three are only waiting on trays. Front galley. The dockets are on the board, but the printer\'s stopped giving us seat numbers.'],
  // each says the one thing that picks out their docket (mealOrders.js), and never lists the tray
  guest1C: ['Passenger, 1C', 'Still waiting on my vegetarian meal. I\'m working all the way to Tokyo, so I can\'t afford to nod off.'],
  guest6B: ['Passenger, 6B', 'Sorry to chase. I asked for whatever M. Vale had in 5D on last night\'s flight. Just not the same drink.'],
  guest4B: ['Passenger, 4B', 'I saw 6B ring for dinner. I rang ten minutes after that, and I\'ve been waiting since. It\'s going to be a long stretch over the water.'],
  served1C: ['Passenger, 1C', 'Oh, lovely — the risotto. Thank you so much.'],
  served6B: ['Passenger, 6B', 'Miso salmon, just like last night. You have a good memory.'],
  served4B: ['Passenger, 4B', 'Appreciate it. Been looking forward to that coffee.'],
  boardClear: ['Flight attendant', 'That\'s the board clear, then. First time this month. We\'ll be on our break if you need anything, M. Vale. Do try not to.'],
  serviceRetry: ['Flight attendant (from the galley)', 'That one\'s gone cold. Never mind, catering always sends spares. Start again from the terminal when you\'re ready.'],
  // Puzzle 6: after the turbulence
  brace1C: ['Passenger, 1C', 'Where are the crew? I have been pressing this button and pressing it.'],
  brace6B: ['Passenger, 6B', 'You slept through the start of it. I did wonder if I should wake you.'],
  brace12C: ['Passenger, 12C', 'The lights went, and someone walked straight up the aisle in the dark. Not running. As if they could see perfectly well.'],
  brace13F: ['Passenger, 13F', 'There is ink inside that little door. It came down like that. Somebody drew on it before any of this happened.'],
  brace17C: ['Passenger, 17C', 'The captain hasn\'t said a word. Only that recording. Why do the lights want us all at the back?'],
  // Puzzle 7: the Sky Bar
  barEmpty: [null, 'Three drinks poured, and nobody behind the bar. The crew are asleep and the guests have gone back to their seats.'],
  barFirstLight: [null, 'The whole room changes colour, and the print on the list changes with it.'],
  barLimit: [null, 'A relay clunks. One light comes on and the oldest goes out. Two circuits are all it can carry.'],
  barChart: [null, 'A game for bored passengers: a chart, and a brass aircraft on a magnet. Most of the ink is too pale to see.'],
  barSolved: [null, 'The aircraft clicks home. Under the chart, a piece of the moulding slides out. It was never a moulding.'],
  barPages: [null, 'A client. A crate. Somebody has been planning around this crew, and they left their notes where you would find them.'],
  cruisePA: ['Captain', 'We have reached our cruising altitude. Please keep your seat belts fastened for now: we are expecting a little more turbulence.'],
};
