// The Cellars, October 2014 version. Layout traced from No Grid/The Cellars.ai, room text from
// No Grid/The Cellars.xlsx. Polygon coordinates are in the map's own pixel space (see cellars_no_grid_map.png).

export const LEVEL = {
  id: 'cellars',
  name: 'The Cellars',
  intro: "Congratulations, you're a Hero! Or rather, one step away from one. On this, the eve of graduation, you have only one task left. Infiltrate the Cellars of your rival clan and drain the largest ale keg dry. Only when you stagger through the cellar entrance wholly inebriated will the brotherhood welcome you into their ranks.",
  sunTrackerCards: 42,
  heroStart: 'entrance',
  par: {
    heroes: [[25, 3], [30, 2], [35, 1], [Infinity, 0]], // turns <= n => VP
    dm: [[7, 3], [6, 2], [5, 1], [0, 0]],              // KOs >= n => VP
    dmPerTko: 1,
  },
  summonCreature: 'hound',
};

// zone: colour group on the DM map. room: which room-description entry the area uses.
export const AREAS = {
  entrance:    { name: 'The Entrance', room: 'entrance', zone: 'purple', capacity: 6, poly: [[397,981],[655,981],[655,1239],[397,1239]] },
  hallway:     { name: 'Hallway', room: 'hallway', zone: 'green', capacity: 4, poly: [[462,789],[655,789],[655,981],[462,981]] },
  receiving:   { name: 'Receiving Room', room: 'receiving', zone: 'yellow', capacity: 5, poly: [[397,531],[655,531],[655,789],[397,789]] },
  office:      { name: "Supervisor's Office", room: 'office', zone: 'purple', capacity: 4, poly: [[655,981],[784,981],[848,1046],[848,1175],[655,1175]] },
  quartersNW:  { name: 'First Quarters', room: 'quarters1', zone: 'red', capacity: 4, poly: [[655,597],[848,597],[848,723],[784,789],[655,789]] },
  quartersNE:  { name: 'Second Quarters', room: 'quarters2', zone: 'red', capacity: 4, poly: [[1041,597],[1235,597],[1235,789],[1105,789],[1041,723]] },
  library:     { name: 'Library', room: 'library', zone: 'red', capacity: 4, poly: [[1105,981],[1235,981],[1235,1175],[1041,1175],[1041,1046]] },
  meadCenter:  { name: 'Mead Hall (center)', room: 'meadhall', zone: 'orange', capacity: 8, poly: [[784,789],[848,723],[1041,723],[1105,789],[1105,981],[1041,1046],[848,1046],[784,981]] },
  meadWest:    { name: 'Mead Hall (west bay)', room: 'meadhall', zone: 'orange', capacity: 3, poly: [[655,789],[784,789],[784,981],[655,981]] },
  meadNorth:   { name: 'Mead Hall (north bay)', room: 'meadhall', zone: 'orange', capacity: 3, poly: [[848,597],[1041,597],[1041,723],[848,723]] },
  meadEast:    { name: 'Mead Hall (east bay)', room: 'meadhall', zone: 'orange', capacity: 3, poly: [[1105,789],[1235,789],[1235,981],[1105,981]] },
  meadSouth:   { name: 'Mead Hall (south bay)', room: 'meadhall', zone: 'orange', capacity: 3, poly: [[848,1046],[1041,1046],[1041,1175],[848,1175]] },
  treasury:    { name: 'Treasury', room: 'treasury', zone: 'teal', capacity: 4, poly: [[1235,597],[1426,597],[1426,789],[1235,789]] },
  overflow:    { name: 'Overflow', room: 'overflow', zone: 'taupe', capacity: 4, poly: [[1235,789],[1426,789],[1426,981],[1235,981]] },
  eastWing:    { name: 'East Wing', room: 'eastwing', zone: 'taupe', capacity: 6, poly: [[1426,725],[1814,725],[1814,1110],[1426,1110],[1426,981],[1556,981],[1750,981],[1750,789],[1556,789],[1556,981],[1426,981]] },
  distillery:  { name: 'The Distillery', room: 'distillery', zone: 'blue', capacity: 6, poly: [[1556,789],[1750,789],[1750,981],[1556,981]] },
};

export const AREAS_BRIDGED = {
  split: 'The notes say an area is "a room or a portion of a room" but never finish the sentence. Mead Hall is split into a center and four bays because the map colours them differently.',
  capacity: 'Area capacity (when an area is "full") is invented: 3 to 8 bases depending on room size.',
  zoneTaupe: 'Overflow and East Wing share a zone, following the 10/10 note "the Overflow should be part of the East Wing".',
};

// Connections. door: null = open boundary (always passable, always line of sight).
// trap/hidden/locked state lives in the game state; these are starting values.
export const CONNECTIONS = [
  { id: 'd-ent-hall', a: 'entrance', b: 'hallway', door: { at: [557, 981] } },
  { id: 'd-ent-off', a: 'entrance', b: 'office', door: { at: [655, 1075] } },
  { id: 'd-hall-rec', a: 'hallway', b: 'receiving', door: { at: [557, 789], springTrap: true } },
  { id: 'd-hall-mead', a: 'hallway', b: 'meadWest', door: { at: [655, 885] } },
  { id: 'd-off-mead', a: 'office', b: 'meadCenter', door: { at: [815, 1012] } },
  { id: 'd-qnw-mead', a: 'quartersNW', b: 'meadCenter', door: { at: [815, 755] } },
  { id: 'd-qne-mead', a: 'quartersNE', b: 'meadCenter', door: { at: [1075, 755] } },
  { id: 'd-lib-mead', a: 'library', b: 'meadCenter', door: { at: [1075, 1012] } },
  { id: 'o-mw', a: 'meadWest', b: 'meadCenter', door: null },
  { id: 'o-mn', a: 'meadNorth', b: 'meadCenter', door: null },
  { id: 'o-me', a: 'meadEast', b: 'meadCenter', door: null },
  { id: 'o-ms', a: 'meadSouth', b: 'meadCenter', door: null },
  { id: 'd-mead-over', a: 'meadEast', b: 'overflow', door: { at: [1235, 885] } },
  { id: 'd-over-tres', a: 'overflow', b: 'treasury', door: { at: [1330, 789], hidden: true, health: 3 } },
  { id: 'd-over-east', a: 'overflow', b: 'eastWing', door: { at: [1426, 885] } },
  { id: 'd-east-dist', a: 'eastWing', b: 'distillery', door: { at: [1556, 885] } },
];
export const CONNECTIONS_BRIDGED = {
  'd-over-tres': 'Mortared hidden door health is invented (3, same as the spring door). The sheet only says "attacking the door might break it free".',
};

// Props on the map. kegs marked powder are the two red-outlined kegs in the Mead Hall.
export const PROPS = [
  { id: 'p-rec-keg', area: 'receiving', kind: 'keg' },
  { id: 'p-rec-table', area: 'receiving', kind: 'table' },
  { id: 'p-qnw-keg1', area: 'quartersNW', kind: 'keg' },
  { id: 'p-qnw-keg2', area: 'quartersNW', kind: 'keg' },
  { id: 'p-mn-keg', area: 'meadNorth', kind: 'keg' },
  { id: 'p-mc-table1', area: 'meadCenter', kind: 'table' },
  { id: 'p-mc-table2', area: 'meadCenter', kind: 'table' },
  { id: 'p-mc-powder1', area: 'meadCenter', kind: 'keg', powder: true },
  { id: 'p-mc-powder2', area: 'meadCenter', kind: 'keg', powder: true },
  { id: 'p-me-keg', area: 'meadEast', kind: 'keg' },
  { id: 'p-qne-bed', area: 'quartersNE', kind: 'bed' },
  { id: 'p-off-table', area: 'office', kind: 'table' },
  { id: 'p-lib-shelf', area: 'library', kind: 'bookshelf' },
  { id: 'p-tres-chest', area: 'treasury', kind: 'chest', locked: true },
  { id: 'p-dist-keg', area: 'distillery', kind: 'greatKeg' },
];

// Enemy placement read from the letters on the map.
export const ENEMIES = [
  { id: 'bw-rec', type: 'brewzur', area: 'receiving' },
  { id: 'wh-rec', type: 'hound', area: 'receiving' },
  { id: 'bw-hall', type: 'brewzur', area: 'hallway' },
  { id: 'h-mn', type: 'hunter', area: 'meadNorth' },
  { id: 'bw-mc', type: 'brewzur', area: 'meadCenter' },
  { id: 'h-me', type: 'hunter', area: 'meadEast' },
  { id: 'dt-ms', type: 'trapper', area: 'meadSouth' },
  { id: 'wh-qne1', type: 'hound', area: 'quartersNE' },
  { id: 'dp-qne', type: 'packmaster', area: 'quartersNE' },
  { id: 'wh-qne2', type: 'hound', area: 'quartersNE' },
  { id: 'me-lib', type: 'meadeater', area: 'library' },
  { id: 'bw-ew1', type: 'brewzur', area: 'eastWing' },
  { id: 'bw-ew2', type: 'brewzur', area: 'eastWing' },
  { id: 'me-dist', type: 'meadeater', area: 'distillery', asleep: true },
  { id: 'dhg', type: 'honorguard', area: 'distillery', asleep: true },
];

// Room description entries. Each investigate step may carry a prompt (choices) and an effect.
// Effects are interpreted by the engine (see engine.js applyRoomEffect).
export const ROOMS = {
  entrance: {
    onEntry: null,
    investigate: [
      { text: 'A sign on the door in the north wall reads, "To the Mead Hall". In the east wall, the door reads, "Employees only."' },
    ],
  },
  hallway: {
    onEntry: null,
    investigate: [
      { text: 'The sign on the door in the east wall reads, "The Mead Hall." The door in the north wall has a heavy spring loaded contraption attached to it.', effect: { revealTrap: 'd-hall-rec' } },
      { text: 'The spring rigged to the north doorway is definitely a trap designed to trap the first person who steps through. Attempt to disarm it?',
        prompt: [
          { label: 'Disarm it', effect: { disarmSpring: 'd-hall-rec' } },
          { label: 'Leave it', effect: null },
        ] },
    ],
  },
  receiving: {
    onEntry: '[If the trap isn\'t disarmed] The door slams shut and locks behind you, preventing entry or exit. It looks sturdy.',
    investigate: [
      { text: "On the table, there's a stack of receipts in one corner. In the other, there's a cold glass of mead. Looks like you interrupted happy hour. Choose to drink it?",
        prompt: [
          { label: 'Drink it', effect: { healInvestigator: 1, once: 'mead-glass' } },
          { label: 'Leave it', effect: null },
        ] },
      { text: "Looks like there's nothing else of interest here." },
    ],
  },
  office: {
    onEntry: null,
    investigate: [
      { text: "The head honcho's office. The desk drawer is slightly ajar, and there's a gleam shining through. You open the drawer and take out a key. This will come in handy. There's nothing else of note here.", effect: { giveItem: 'treasuryKey' } },
    ],
  },
  meadhall: {
    onEntry: null,
    investigate: [
      { text: 'Two of the kegs (the ones in the middle of the hall) look different than the others. They are missing a spigot and have a layer of black dirt on them.', effect: { revealPowder: true } },
      { text: "[If the kegs haven't gone off] These are filled with black powder. Attacking them will surely cause an explosion. There's nothing more to learn here." },
    ],
  },
  quarters1: {
    onEntry: null,
    investigate: [
      { text: "The bed is disheveled, and the room is turned upside down, like someone has been looking for something. However, it's clear there's nothing of value here. Maybe whatever this person was looking for is in a different room." },
    ],
  },
  quarters2: {
    onEntry: null,
    investigate: [
      { text: 'Something is gleaming under the bed. You take it. Claim a Gear card.', effect: { drawGear: 1 } },
    ],
  },
  library: {
    onEntry: null,
    investigate: [
      { text: 'There\'s a book shelf along the back wall. One title catches your eye, "Kills For Skills." You leaf through the book. Gain two kills (allies do not).', effect: { killsInvestigator: 2 } },
    ],
  },
  overflow: {
    onEntry: null,
    investigate: [
      { text: 'There are small holes here in the South wall that clearly indicate some type of dart trap. You should attempt to disarm it.', effect: { revealDart: true } },
      { text: "[If the trap hasn't been triggered] You trigger the trap, striking any enemies in this line. [Intelligence Moronic] You clumsily trigger the trap, striking yourself by mistake.", effect: { springDart: true } },
      { text: "On closer look, it's clear someone hastily packed mortar into a door frame in the north wall to conceal it. The mortar is still wet. Attacking the door might break it free.", effect: { revealHiddenDoor: 'd-over-tres' } },
    ],
  },
  treasury: {
    onEntry: 'A plain square room, reinforced with rock and stone. In the corner sits a strong box bound with a heavy padlock.',
    onEntryBridged: 'The Treasure Room entry text is blank in the level sheet. This line is borrowed from "The Coffers" in the July script.',
    investigate: [
      { text: '[With the key from the Supervisor\'s Office] The padlock clicks open. Inside, nestled in straw, is something worth fighting for. Claim a Gear card from tier 2. [Without the key] It\'s locked tight. Somebody around here has the key.',
        bridged: 'The Treasure Room investigate text is blank. This text and its reward (one tier 2 Gear card) are invented. The sheet does say the Supervisor\'s key opens this chest.',
        effect: { openChest: 'p-tres-chest', gearTier: 2 } },
    ],
  },
  eastwing: {
    onEntry: null,
    investigate: [
      { text: 'You hear a loud, rhythmic sawing sound coming from just beyond this door (the door to the Distillery).' },
    ],
  },
  distillery: {
    onEntry: "You're here at last! The Keg of your Quest! You hear a loud, overbearing snoring coming from the northwest corner of the room.",
    investigate: [
      { text: "The monstrous oak aging barrel has been drained completely dry, the spigot wide open with the last few drops drizzling onto the beard of the one responsible. An equally massive dwarf honor guard - one of the most feared and revered warriors in the land. He is sound asleep, as is the hapless Mead Eater on the other side of the room. Your quest may be foiled, but imagine your fame if you take back a lock of his beard! You'll become legends! Tread carefully! If you wake him, it may be the last mistake you ever make. [Discard a card while in the Distillery to snip a lock of his beard.]" },
    ],
  },
};

export const WIN_TEXT = {
  sneak: "You successfully make your way back to the entrance in your skin. You've survived your first quest, and fortune and glory await. You stroke the scraggly mess in anticipation.",
  fight: "Your first quest, and you've taken down a legendary warrior. Not a bad day's work, you think. You pop the leather straps on his breastplate and toss it on your shoulder. It won't hurt to have a little proof for the lads. [Claim the Honor Guard Cuirass gear card]",
  wake: "The sleepy dwarf stirs from his slumber at the sound of your shuffling boots. \"Who goes there? I'll halve yer head.. hiccup... for pruning me prized locks!\" He digs in for a fight.",
  beard: 'You carefully remove a lock of his ale soaked beard. It reeks a bit like a dead rat. No matter - this matted mess is your ticket to fame and fortune.',
};

// Enemy "Investigate" text. Only the Brew-zur has text (The Cellars.docx). The rest are bridged.
export const ENEMY_LORE = {
  brewzur: { text: "You size up the squat burly fellow. From the build, you'd peg him for a Brew-zur - the security employed around the Cellars. Low maintenance staff as they take their payment in kind. He's solid built and looks strong as an ox, but his cross-eyed gaze tells a different story about what the drink's done to his mind. He balls up a fist and clamps down tighter on that mug of ale. You'd venture to guess those two are inseparable." },
  meadeater: { bridged: true, text: "A Mead Eater, torch in one fist, mug in the other, cheeks puffed like a bellows. Every few breaths a small blue flame licks out between his teeth. Whatever he's been drinking, you'd rather not be downwind of it." },
  hound: { bridged: true, text: "A Wolf Hound of the Wulf Pak: more teeth than dog, and every one of them pointed at you. It hasn't blinked since you walked in. It isn't going to stop chasing you until one of you stops moving." },
  packmaster: { bridged: true, text: "The Dwarf Packmaster coils a whip around one arm and jingles a purse with the other. He's here for gold, and his hounds are here for whatever he doesn't want. One crack of that whip and they'll go from hungry to rabid." },
  trapper: { bridged: true, text: "A Dwarf Trapper, festooned with snares, nets and a lasso that's seen more necks than a barber. He's eyeing your ankles. Keep your distance, or you'll find yourself reeled in like a trout." },
  hunter: { bridged: true, text: "A Hunter with a longbow taller than he is, perched where he can see half the hall. He's already nocked an arrow. Standing in the open is a fine way to become a pincushion." },
  honorguard: { bridged: true, text: "The Dwarf High Honor Guard. Even asleep his knuckles look dangerous. His belly is grotesque, engorged to bursting from the Keg Mother, and his beard is matted with ale. Drunk, he's half the warrior he was. Half of a legend is still a legend." },
};
