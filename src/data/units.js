// Hero and creature stat blocks. `oct` = No Grid/Stats_V1.xlsx, `sep` = character cards + Stats_V7.xlsx.
// `swag` = Swagger Dice rebalance (Dec 20 2026, simulated in the combat engine doc); its armour overrides.
// Fields: str, health (wound cap / soak in the Oct model), fort, speed, int, runes, size.
export const HEROES = {
  troll: {
    id: 'troll', name: 'Terrence the Troll', short: 'Terrence', vp: 3, color: '#b5452f',
    stats: {
      oct: { str: 4, health: 4 },
      swag: { str: 4, health: 4, armour: 1 },
      sep: { str: 5, fort: 4, speed: 2, int: 1 },
    },
    // Oct sheet drops Speed and Intelligence; the room text still checks "Moronic", so we borrow the Sep value.
    moronic: true,
    runes: ['triangle'],
    atkSpecial: {
      oct: { key: 'bash', name: 'Bash', text: 'Reroll any dice that did not roll a skull.' },
      sep: { key: 'bash', name: 'Plunge', text: 'Reroll any shields.' },
    },
    defSpecial: {
      oct: { key: 'guard', name: 'Guard', text: 'Reduce incoming damage by one. Remove one wound from Terrence.' },
      sep: { key: 'guard', name: 'Guard', text: 'Special resolves as a shield. Remove one wound.' },
    },
  },
  thief: {
    id: 'thief', name: 'Leia the Thief', short: 'Leia', vp: 2, color: '#5b5b7a',
    stats: {
      oct: { str: 3, health: 3 },
      swag: { str: 3, health: 4 },
      sep: { str: 4, fort: 3, speed: 4, int: 2 },
    },
    moronic: false,
    runes: { notes: ['triangle', 'square'], card: ['triangle', 'star'] },
    atkSpecial: {
      oct: { key: 'plunge', name: 'Plunge', text: 'Deal 1 unblockable point of damage.' },
      sep: { key: 'plunge', name: 'Plunge', text: 'Deal 1 unblockable point of damage.' },
    },
    defSpecial: {
      oct: { key: 'evade', name: 'Evade', text: 'You may move into an adjacent area and negate damage.' },
      sep: { key: 'evade', name: 'Evade', text: 'Move one space and negate damage.' },
    },
  },
  wizard: {
    id: 'wizard', name: 'Warren the Wizard', short: 'Warren', vp: 2, color: '#3a7ca5',
    stats: {
      oct: { str: 2, health: 3 },
      swag: { str: 2, health: 3 },
      sep: { str: 3, fort: 2, speed: 3, int: 4 },
    },
    moronic: false,
    runes: ['triangle', 'square', 'star'],
    atkSpecial: {
      oct: { key: 'confuse', name: 'Confuse', text: 'Choose either skulls or the other faces as damage (use the higher count).' },
      sep: { key: 'rebound', name: 'Rebound', text: 'Cast this spell again, rolling one fewer attack dice. You may choose new targets. Do not roll a special.' },
    },
    defSpecial: {
      oct: { key: 'forcefield', name: 'Forcefield', text: 'You may reduce incoming damage by one. If you do, discard a card.' },
      sep: { key: 'forcefield', name: 'Forcefield', text: 'You may change all defense dice to Dodge. If you do, discard a card from your hand.' },
    },
  },
};

export const HERO_ORDER = ['troll', 'thief', 'wizard'];

// Creature skills list slot 1, 2, 3 in order. Values from Stats_V1 (oct) and Stats_V7 (sep).
export const CREATURES = {
  brewzur: {
    name: 'Brew-zur', abbr: 'BW', armour: 1, intelligence: 'moronic',
    stats: { oct: { str: 3, health: 4 }, sep: { str: 5, fort: 3, speed: 3, int: 1 }, swag: { str: 3, health: 3 } },
    skills: [
      { name: 'Mug Smash', kind: 'attack', base: 2, dice: 4, range: 0, onHit: 'discard', text: 'If this attack deals damage, target discards a card.' },
      { name: 'Barge', kind: 'attack', base: 2, dice: 3, range: 0, targets: 'allInArea', thenMove: true, text: 'Attack all enemies in your area. Move to an adjacent area. Do not discard a card to leave a fight.' },
    ],
    description: 'Burly bar patron, fights with fists, holds a mug of ale in one hand, pounds you with the other.',
  },
  hound: {
    name: 'Wolf Hound', abbr: 'WH', armour: 0, intelligence: 'moronic',
    stats: { oct: { str: 2, health: 3 }, sep: { str: 4, fort: 2, speed: 4, int: 1 }, swag: { str: 2, health: 2 } },
    skills: [
      { name: 'Pursue', kind: 'pursue', text: "If hound has line of sight to an enemy, move to that target's area." },
    ],
  },
  packmaster: {
    name: 'Dwarf Packmaster', abbr: 'DP', armour: 1, intelligence: 'dull', boss: 'midway', playLimit: 3, reach: 1,
    stats: { oct: { str: 5, health: 4 }, sep: { str: 6, fort: 4, speed: 2, int: 2 }, swag: { str: 4, health: 6 } },
    skills: [
      { name: 'Whip Crack', kind: 'whip', text: "Target a Wolf Hound. Crack your whip menacingly over the Wolf Hound. Target's strength is permanently increased by 1." },
    ],
    notes: ['Can attack a target in his own area or an adjacent area.', 'Plays three cards per turn and draws four cards when activating.'],
  },
  meadeater: {
    name: 'Mead Eater', abbr: 'ME', armour: 1, intelligence: 'dull',
    stats: { oct: { str: 2, health: 2 }, sep: { str: 4, fort: 2, speed: 3, int: 2 }, swag: { str: 2, health: 2 } },
    skills: [
      { name: 'Buuuurp!', kind: 'attack', base: 3, dice: 4, range: 1, targets: 'allInTargetArea', text: 'Target an adjacent area. Belch a fantastic fiery blast into the target area. All enemies in the target area roll to defend.' },
    ],
    description: 'Wields a torch in one hand, mug in the other. Terrible belch blasts flame.',
  },
  trapper: {
    name: 'Dwarf Trapper', abbr: 'DT', armour: 0, intelligence: 'clever',
    stats: { oct: { str: 3, health: 3 }, sep: { str: 4, fort: 2, speed: 3, int: 3 }, swag: { str: 3, health: 3 } },
    skills: [
      { name: 'Lasso', kind: 'lasso', range: 2, text: 'Target a creature up to two areas away. Move target one area closer to you. Requires line of sight.' },
      { name: 'Snare', kind: 'snare', text: 'Target a creature in your area. Target cannot move or play Basic Attacks next turn.' },
      { name: 'Tan Your Hide', kind: 'attack', base: 4, dice: 2, range: 0, requires: 'snared', text: 'Can only be used against snared enemies.' },
    ],
  },
  hunter: {
    name: 'Hunter', abbr: 'H', armour: 0, intelligence: 'clever',
    stats: { oct: { str: 3, health: 2 }, sep: { str: 4, fort: 2, speed: 3, int: 3 }, swag: { str: 3, health: 2 } },
    skills: [
      { name: 'Bow Shot', kind: 'attack', base: 2, dice: 3, range: 'los', notOwnArea: true, text: "Fire a deadly shot from a longbow at a target. You may not attack a target in your area. You must have line of sight with the target's area." },
      { name: 'Take Aim', kind: 'takeAim', text: 'Roll one additional dice on your next Bow Shot this turn.' },
    ],
  },
  honorguard: {
    name: 'Drunken Honor Guard', abbr: 'DHG', armour: 2, intelligence: 'dull', boss: 'final', playLimit: 3,
    stats: { oct: { str: 5, health: 4 }, sep: { str: 6, fort: 4, speed: 2, int: 2 }, swag: { str: 5, health: 8, armour: 1 } },
    skills: [
      { name: 'Whirling Strike', kind: 'attack', base: 2, dice: 5, range: 0, targets: 'allInArea', destroyProps: true, text: 'Lash out, striking all enemies in your area. Destroy all props.' },
      { name: 'Flail Strike', kind: 'attack', base: 3, dice: 5, range: 1, onlyAdjacent: true, pullIn: true, text: 'Attack a target in an adjacent area. Move target into your area.' },
      { name: 'Thunder Bolt', kind: 'attack', base: 2, dice: 5, range: 'los', text: "Fire a wicked crossbow bolt from the legendary Thunder bows at a target. You must have line of sight to target's area." },
    ],
    atkSpecial: { oct: { key: 'stumble', name: 'Stumble', text: 'Reroll any skulls on a 1 or a 2.' }, sep: { key: 'stumble', name: 'Stumble', text: 'Reroll any skulls.' } },
    defSpecial: { oct: { key: 'shrugoff', name: 'Shrug Off', text: 'Reduce incoming damage by 2.' }, sep: { key: 'shrugoff', name: 'Shrug Off', text: "Any shields rolled resolve as 2's instead of 1's." } },
  },
};

// Creatures have no rune list in the files.
export const CREATURE_RUNES = ['triangle'];
export const CREATURE_RUNES_BRIDGED = 'The files never give creatures runes. Creatures succeed on the triangle, like Terrence.';

export const INT_VALUE = { moronic: 1, dull: 2, clever: 3, brilliant: 4 };
