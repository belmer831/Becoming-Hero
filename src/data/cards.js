// Card definitions from Decks_V1B.xlsx (level sheets), Troll/Thief Cards.ai and Dungeon Master Cards.ai.
// `impl` tells the engine how to resolve the card. Cards with impl.kind 'manual' show their text and
// let the person playing resolve them with the manual tools. `bridged` marks invented content.

const A = (base, dice, extra = {}) => ({ kind: 'attack', base, dice, range: 0, targets: 'one', ...extra });

export const HERO_CARDS = {
  // ---------- shared ----------
  basic: { name: 'Basic', type: 'Basic', level: 0, cost: 2, text: 'Move to an adjacent area -or- Attack rolling one dice for each point of strength (base 2) -or- disarm.', impl: { kind: 'basic', attack: A(2, 'str') } },
  attack: { name: 'Attack', type: 'Attack', level: 0, cost: 2, text: 'Attack rolling one dice for each point of strength.', impl: A(2, 'str') },
  revive: { name: 'Revive', type: 'Revive', level: 0, cost: 4, text: 'Revive an unconscious ally in your area.', impl: { kind: 'revive' } },

  // ---------- Terrence ----------
  charge: { hero: 'troll', name: 'Charge', type: 'Move', level: 1, cost: 5, path: 'Movement', text: 'Move through up to two areas. If you pass through an area with enemies, do not fight them. Roll one extra dice on your next attack this turn.', impl: { kind: 'move', areas: 2, ignoreFight: true, nextAttackBonus: 1 } },
  furious: { hero: 'troll', name: 'Furious Attack', type: 'Attack', level: 1, cost: 5, path: 'Single target', text: 'Attack rolling one dice more than your strength.', impl: A(3, 'str+1') },
  thrash: { hero: 'troll', name: 'Thrash', type: 'Attack', level: 1, cost: 5, path: 'Crowd control', text: 'Attack all enemies in your area, rolling one dice for each point of strength. Destroy any props in the area.', impl: A(2, 'str', { targets: 'allInArea', destroyProps: true }) },
  fistSandwich: { hero: 'troll', name: 'Fist Sandwich', type: 'Attack', level: 1, cost: 5, path: 'More actions', keywords: ['Trade In Value'], text: 'Attack rolling one dice for each point of strength.', impl: A(2, 'str') },
  meatShield: { hero: 'troll', name: 'Meat Shield', type: 'Instant', level: 1, cost: 4, path: 'Tank', keywords: ['Trade In Value'], text: 'Enemies may not attack an ally in the same area with Terrence this turn.', impl: { kind: 'status', status: 'meatShield' } },
  enraged: { hero: 'troll', name: 'Enraged Attack', type: 'Attack', level: 2, cost: 7, path: 'Single target', text: 'If wounded, roll two additional attack dice.', impl: A(3, 'str', { woundedBonus: 2 }) },
  vengeance: { hero: 'troll', name: 'Vengeance', type: 'Instant', level: 2, cost: 6, path: 'Single target', keywords: ['Tuck and Roll', 'Trade In Value'], text: 'This turn, roll two more dice when attacking an enemy who has downed an ally.', impl: { kind: 'manual' } },
  slapFest: { hero: 'troll', name: 'Slap Fest', type: 'Attack', level: 2, cost: 7, path: 'More actions', keywords: ['Trade In Value', 'Steroids'], text: 'Attack rolling one dice for each point of strength.', impl: A(2, 'str') },
  batteringRam: { hero: 'troll', name: 'Battering Ram', type: 'Attack', level: 2, cost: 7, path: 'Crowd control', text: 'Attack all enemies in your area. Move to an adjacent area. All enemies in your area move with you.', impl: A(2, 'str', { targets: 'allInArea', thenMoveWithTargets: true }) },
  thickenSkin: { hero: 'troll', name: 'Thicken Skin', type: 'Instant', level: 2, cost: 6, path: 'Tank', keywords: ['Trade In Value'], text: 'Reduce the damage of an incoming attack by 2.', impl: { kind: 'reduce', amount: 2 } },
  drawAgro: { hero: 'troll', name: 'Draw Agro', type: 'Instant', level: 2, cost: 6, path: 'Tank', text: 'Force an enemy in an adjacent area to move into your area for his/her first action.', impl: { kind: 'pullAdjacent' } },
  seekDestroy: { hero: 'troll', name: 'Seek and Destroy', type: 'Move', level: 2, cost: 7, path: 'Movement', text: 'Move through up to two areas. If you pass through an area with enemies, do not fight them. Attack a target in the destination area.', impl: { kind: 'moveAttack', areas: 2, ignoreFight: true, attack: A(2, 'str') } },
  pulverizer: { hero: 'troll', name: 'Pulverizer', type: 'Attack', level: 3, cost: 7, path: 'Single target', keywords: ['Impulsive'], text: 'Roll one fewer attack dice.', impl: A(4, 'str-1') },
  suckerPunch: { hero: 'troll', name: 'Sucker Punch', type: 'Attack', level: 3, cost: 9, path: 'More actions', keywords: ['Piggyback'], text: 'Roll one additional attack dice.', impl: A(2, 'str+1') },
  witheringTaunt: { hero: 'troll', name: 'Withering Taunt', type: 'Instant', level: 3, cost: 6, path: 'Tank', text: "Force an enemy in an adjacent area to move into your area for his/her first action. Damage from that enemy's attacks is reduced by 1.", impl: { kind: 'pullAdjacent', weaken: 1 } },
  steamroll: { hero: 'troll', name: 'Steamroll', type: 'Attack', level: 3, cost: 9, path: 'Movement', text: 'Move through up to two areas. Attack all targets in the areas you move through, rolling dice equal to your strength.', impl: { kind: 'manual' } },
  brickWall: { hero: 'troll', name: 'Brick Wall', type: 'Instant', level: 4, cost: 9, path: 'Tank', text: 'Prevent damage to you or any allies in your area this turn.', impl: { kind: 'status', status: 'brickWall' } },

  // ---------- Leah ----------
  backstab: { hero: 'thief', name: 'Backstab', type: 'Skill', level: 1, cost: 4, path: 'Sneak & Scout', keywords: ['Cheap Shot'], text: 'Attack an enemy in your area. Play Backstab only if there is also an ally in your area.', impl: A(4, 'str', { requiresAllyInArea: true }) },
  throwingDagger: { hero: 'thief', name: 'Throwing Dagger', type: 'Skill', level: 1, cost: 4, path: 'Combat', text: 'Throw a dagger at a target in an adjacent area.', impl: A(2, 'str', { range: 1, onlyAdjacent: true }) },
  spotWeakness: { hero: 'thief', name: 'Spot Weakness', type: 'Skill', level: 1, cost: 4, path: 'Debilitate', text: 'Roll a dice and assign the associated effect to a target: 1 - Roll one fewer dice when attacking. 2 - Apply one wound. 3 - Cannot move out of a Fight. 4 - Play one fewer cards per turn. 5 - Cannot use skills. 6 - Wild.', impl: { kind: 'spotWeakness' } },
  leap: { hero: 'thief', name: 'Leap', type: 'Move', level: 1, cost: 5, path: 'Speed', keywords: ['Magic 8 Ball'], text: 'Move through up to two areas. If you pass through an area with enemies, do not fight them.', impl: { kind: 'move', areas: 2, ignoreFight: true } },
  bowShot: { hero: 'thief', name: 'Bow Shot', type: 'Skill', level: 1, cost: 5, path: 'Combat', text: "Fire a deadly shot from a longbow at a target. You may not attack a target in your area. You must have line of sight with the target's area.", impl: A(3, 'str', { range: 'los', notOwnArea: true }) },
  blindingPowder: { hero: 'thief', name: 'Blinding Powder', type: 'Instant', level: 2, cost: 5, path: 'Debilitate', text: "Target an enemy in your area or an adjacent area. Damage from target's attacks is reduced by two until the end of the turn.", impl: { kind: 'manual' } },
  sneak: { hero: 'thief', name: 'Sneak', type: 'Move', level: 2, cost: 5, path: 'Sneak & Scout', keywords: ['Steroids'], text: "Move to an adjacent area. If you reveal enemies that were not already in an active zone, they may not be activated on the Dungeon Master's next turn.", impl: { kind: 'move', areas: 1, sneak: true } },
  pounce: { hero: 'thief', name: 'Pounce', type: 'Skill', level: 2, cost: 7, path: 'Speed', keywords: ['Cheap Shot'], text: "You may move to an adjacent area. If there's an enemy in your destination area, attack rolling dice equal to your strength.", impl: { kind: 'moveAttack', areas: 1, attack: A(2, 'str') } },
  tripleShot: { hero: 'thief', name: 'Triple Shot', type: 'Skill', level: 2, cost: 7, path: 'Combat', text: 'Fire three arrows at one target in line of sight, rolling one fewer dice for each arrow after the first.', bridged: 'Triple Shot has a name and LOS range only. Cost, damage and text are invented from Whirling Blades.', impl: { kind: 'manual' } },
  poisonBolt: { hero: 'thief', name: 'Poison Bolt', type: 'Skill', level: 2, cost: 6, path: 'Damage over time', text: 'If this attack deals damage, target takes one wound each turn at the end of his/her turn in addition to the attack damage.', impl: A(3, 'str', { range: 'los', notOwnArea: true, onHit: 'poison' }) },
  tippedDagger: { hero: 'thief', name: 'Tipped Throwing Dagger', type: 'Skill', level: 2, cost: 7, path: 'Damage over time', keywords: ['Extra Special'], text: 'Throw a drugged dagger at a target in an adjacent area. If this attack deals damage, target creature cannot be activated next turn.', impl: A(2, 'str', { range: 1, onlyAdjacent: true, onHit: 'stun' }) },
  decoy: { hero: 'thief', name: 'Decoy', type: 'Instant', level: 3, cost: 7, path: 'Debilitate', text: 'Target an area within three of your current position. Force any enemy activating this turn to move toward target area as his/her first action.', impl: { kind: 'manual' } },
  vanish: { hero: 'thief', name: 'Vanish', type: 'Instant', level: 3, cost: 7, path: 'Sneak & Scout', text: 'You cannot be the target of attacks or spells this turn; can be played after the opponent rolls an attack roll.', impl: { kind: 'negate' } },
  repeater: { hero: 'thief', name: 'Bow Shot Repeater', type: 'Skill', level: 3, cost: 8, path: 'Speed', text: 'Attack a target in an area where you have line of sight. You may not attack an enemy in your area. If this attack knocks target out, draw another card.', impl: A(3, 'str', { range: 'los', notOwnArea: true, onKill: 'draw' }) },
  runAndGun: { hero: 'thief', name: 'Run and Gun', type: 'Skill', level: 3, cost: 7, path: 'Speed', text: 'Attack a target, rolling dice equal to your strength. After attacking, if you moved this turn, draw another card.', impl: A(2, 'str', { ifMovedDraw: true }) },
  whirlingBlades: { hero: 'thief', name: 'Whirling Blades', type: 'Skill', level: 3, cost: 7, path: 'Combat', text: 'Throw three daggers at up to three different targets in your area or adjacent areas. Each subsequent dagger rolls one fewer dice than the previous.', impl: { kind: 'manual' } },
  flamingArrow: { hero: 'thief', name: 'Flaming Arrow', type: 'Skill', level: 3, cost: 9, path: 'Damage over time', keywords: ['Impulsive'], text: 'Target a prop, causing it to explode, damaging all enemies in the area.', impl: { kind: 'manual' } },
  strawMan: { hero: 'thief', name: 'Straw Man', type: 'Skill', level: 4, cost: 9, path: 'Debilitate', text: 'Set up a dummy in your area. The next enemy to activate must move toward and attack the dummy this turn, if able.', impl: { kind: 'manual' } },
  bulletTime: { hero: 'thief', name: 'Bullet Time', type: 'Skill', level: 4, cost: 9, path: 'Speed', text: 'Draw two cards.', impl: { kind: 'draw', amount: 2 } },
  hailOfArrows: { hero: 'thief', name: 'Hail of Arrows', type: 'Skill', level: 4, cost: 10, path: 'Combat', text: 'Roll six dice. Target enemies equal to the number of skulls rolled in any area for which you have line of sight. Damage is equal to the number of skulls rolled.', impl: { kind: 'manual' } },

  // ---------- Warren ----------
  magicMissile: { hero: 'wizard', name: 'Magic Missile', type: 'Spell', level: 1, cost: 4, path: 'Long range', text: 'Fling a bolt of fizz-popping energy hurtling toward a target creature up to three areas away. Does not require line of sight.', impl: A(2, 'str', { range: 3, noLOS: true, spell: true }) },
  blaze: { hero: 'wizard', name: 'Blaze', type: 'Spell', level: 1, cost: 5, path: 'Long range', text: 'Send tongues of flame streaming into an adjacent area. All enemies in target area roll to defend. Destroy any props.', impl: A(3, 'str', { range: 1, onlyAdjacent: true, targets: 'allInTargetArea', destroyProps: true, spell: true }) },
  portal: { hero: 'wizard', name: 'Portal', type: 'Spell', level: 1, cost: 4, path: 'Support', text: "Teleport an ally (including unconscious) to your area. Or teleport to an ally's area.", impl: { kind: 'portal' } },
  trip: { hero: 'wizard', name: 'Trip', type: 'Attack', level: 1, cost: 4, path: 'Close range', keywords: ['Tuck and Roll'], text: 'Knock a target off his/her feet. Target draws one fewer cards during his/her next activation.', impl: A(2, 'str', { onHit: 'trip' }) },
  essentialOils: { hero: 'wizard', name: 'Essential Oils', type: 'Spell', level: 2, cost: 6, path: 'Support', text: 'Remove one wound from yourself or an ally.', impl: { kind: 'heal', amount: 1, rangeAllyArea: true } },
  fling: { hero: 'wizard', name: 'Fling', type: 'Spell', level: 2, cost: 5, path: 'Control', text: 'Target an enemy creature or a prop. Hurl target into an adjacent area. All creatures and/or props in target area are damaged.', impl: { kind: 'manual' } },
  bindFast: { hero: 'wizard', name: 'Bind Fast', type: 'Spell', level: 2, cost: 5, path: 'Control', text: 'Target two creatures in the same area. Glue them together. Bound creatures must be moved together by discarding two cards. Or seal a door closed with 5 Health.', impl: { kind: 'manual' } },
  etherealBlade: { hero: 'wizard', name: 'Ethereal Blade', type: 'Spell', level: 2, cost: 6, path: 'Close range', text: "Strike an opponent in your area with an ethereal blade. Damage is not reduced by target's Health.", impl: A(2, 'str', { spell: true, ignoreHealth: true }) },
  holyHandGrenade: { hero: 'wizard', name: 'Holy Hand Grenade', type: 'Spell', level: 2, cost: 7, path: 'Long range', text: 'Lob a mysterious orb that bursts into flame on impact. All enemies in target area and adjacent areas are affected.', impl: A(2, 'str', { range: 2, targets: 'allInTargetAndAdjacent', spell: true }) },
  boilOver: { hero: 'wizard', name: 'Boil Over', type: 'Spell', level: 3, cost: 6, path: 'Control', text: 'Agitate all enemies in a target area. The next time an enemy is activated in that area, s/he suffers a basic attack from all other enemies in the area.', impl: { kind: 'manual' } },
  levitate: { hero: 'wizard', name: 'Levitate', type: 'Spell', level: 3, cost: 6, path: 'Control', text: 'Send target floating weightlessly into the air. Attacks against the target roll one additional dice. Target may not perform movement actions.', impl: { kind: 'manual' } },
  furiousGale: { hero: 'wizard', name: 'Furious Gale', type: 'Spell', level: 3, cost: 6, path: 'Control', text: 'Scatter enemies, repel props, and rip doors from their hinges.', impl: { kind: 'manual' } },
  encrust: { hero: 'wizard', name: 'Encrust', type: 'Spell', level: 3, cost: 8, path: 'Control', text: 'Freeze a target in strong ice crystals for one turn. Any attack that deals damage destroys an encrusted target. The DM may not activate an encrusted creature during his/her next turn.', impl: { kind: 'manual' } },
  kamikazee: { hero: 'wizard', name: 'Kamikazee', type: 'Spell', level: 3, cost: 9, path: 'Close range', text: 'As an additional cost to play this card, discard another card from your hand. Combust, damaging all enemies in your area and destroying any props.', impl: A(4, 'str', { targets: 'allInArea', destroyProps: true, spell: true, extraDiscard: 1 }) },
  megaMissile: { hero: 'wizard', name: 'Mega Missile', type: 'Spell', level: 3, cost: 9, path: 'Long range', text: 'Hurl a blast of energy toward your target. On impact, the blast breaks into two magic missiles that leap to two other targets, if possible. Does not require line of sight.', impl: { kind: 'manual' } },
  goFish: { hero: 'wizard', name: 'Go Fish', type: 'Spell', level: 4, cost: 8, path: 'Control', text: 'Search your Deck for a card of your choice and put it into your hand. Shuffle your deck.', impl: { kind: 'manual' } },
  meteor: { hero: 'wizard', name: 'Meteor', type: 'Spell', level: 4, cost: 10, path: 'Long range', text: 'Rain down colossal damage, affecting all visible targets in your area and all adjacent areas. Decimate props. Play only this card this turn.', impl: A(4, 'str', { targets: 'allInOwnAndAdjacent', destroyProps: true, spell: true }) },
  redirect: { hero: 'wizard', name: 'Redirect Projectile', type: 'Instant', level: 2, cost: 6, path: 'Control', keywords: ['Piggyback'], text: 'Assign a new target for an incoming projectile attack.', bridged: 'Redirect Projectile has no cost in the files. Cost 6 is invented to match other level 2 instants.', impl: { kind: 'manual' } },
};

// Starting decks. `on` = printed card sheets with Basics; `off` = Decks_V1B "Starting Deck" rows.
export const STARTING_DECKS = {
  on: {
    troll: ['basic', 'basic', 'basic', 'basic', 'basic', 'charge', 'furious', 'thrash', 'revive'],
    thief: ['basic', 'basic', 'basic', 'backstab', 'leap', 'bowShot', 'spotWeakness', 'revive', 'throwingDagger'],
    wizard: ['basic', 'basic', 'basic', 'basic', 'magicMissile', 'magicMissile', 'blaze', 'portal', 'revive'],
  },
  off: {
    troll: ['attack', 'attack', 'charge', 'furious', 'thrash', 'revive'],
    thief: ['backstab', 'attack', 'throwingDagger', 'spotWeakness', 'revive', 'bowShot'],
    wizard: ['magicMissile', 'magicMissile', 'blaze', 'attack', 'portal', 'revive'],
  },
};
export const STARTING_DECK_BRIDGED = {
  'on.wizard': "There is no printed Wizard card sheet. Warren's Basics deck mirrors Leah's sheet: 4 Basics plus his 5 starting cards.",
};

export const SUPPLEMENTAL = {
  'Piggyback': 'This card does not count towards your hand limit.',
  'Trade In Value': 'You may discard this card for no effect. If you do, draw another card.',
  'Tuck and Roll': 'This card may be discarded to reduce the damage from an incoming attack by one.',
  'Impulsive': 'This card must be played this turn, or discarded for no effect.',
  'Cheap Shot': "Instead of playing this card's effect, you may instead play it as a Basic Attack (damage 2).",
  'Helter Skelter': 'You may discard this card for no effect. If you do, shuffle your discard pile into your deck and draw two cards.',
  'Steroids': 'You may discard this card to increase the damage of an attack by 1. You may play this after the attack roll.',
  'Magic 8 Ball': 'When you draw this card, immediately draw another card. Discard down to three, unless one has Piggyback.',
  'Extra Special': 'Your attack Special succeeds on rolling the Star rune, in addition to the standard Runes.',
};

// Dungeon Master deck: Decks_V1B "Dungeon Master Starting Decks". Slot cards from Dungeon Master Cards.ai.
export const DM_CARDS = {
  dmAttack: { name: 'Attack', type: 'Attack', text: 'Roll one attack dice for each point of strength.', impl: A(2, 'str') },
  dmFurious: { name: 'Attack - Furious', type: 'Attack', text: 'Roll one attack dice for each point of strength.', impl: A(3, 'str') },
  dmFlee: { name: 'Flee', type: 'Move', text: 'Move to an adjacent area. If you are in a fight, do not discard a card.', impl: { kind: 'move', areas: 1, ignoreFight: true } },
  dmRun: { name: 'Run', type: 'Move', text: 'Move through up to two areas. Discard a card for each area where you leave a fight.', impl: { kind: 'move', areas: 2 } },
  dmTakeCover: { name: 'Take Cover', type: 'Instant', text: "If you're in an area with a prop, negate damage.", impl: { kind: 'takeCover' } },
  dmDigIn: { name: 'Dig In', type: 'Instant', text: 'Roll two additional dice on your next attack. Or reduce the damage of an incoming attack by one.', impl: { kind: 'reduce', amount: 1, orNextAttackBonus: 2 } },
  slot1: { name: 'Slot 1', type: 'Skill', text: 'Use the skill in Slot 1.', impl: { kind: 'slot', slot: 0 } },
  slot2: { name: 'Slot 2', type: 'Skill', text: 'Use the skill in Slot 2.', impl: { kind: 'slot', slot: 1 } },
  slot3: { name: 'Slot 3', type: 'Skill', text: 'Use the skill in Slot 3.', impl: { kind: 'slot', slot: 2 } },
};
export const DM_DECK = [
  ...Array(4).fill('dmAttack'), 'dmFlee', 'dmFurious', 'dmFurious', 'dmRun', 'dmTakeCover', 'dmTakeCover', 'dmDigIn',
  'slot1', 'slot1', 'slot1', 'slot2', 'slot2', 'slot3',
];
export const DM_DECK_BRIDGED = 'The sheet lists "Skill x6" without slots. The split of 3 Slot 1, 2 Slot 2 and 1 Slot 3 is invented. If a creature lacks the slot, the card plays as a basic Attack.';

export const VULNERABILITY = [
  ['Wounded', 3, 'A wounded target rolls one fewer defense dice'],
  ['Weak Spot', 3, 'Target rolls one fewer defense dice'],
  ['Crippled', 2, 'A wounded target cannot use skills'],
  ['Clumsy', 2, 'A target cannot use skills'],
  ['Club foot', 3, 'A target moves one space fewer on movement actions'],
  ['Limp', 3, 'A wounded target moves one space fewer on movement actions'],
  ['Winded', 2, 'A target can play only one card per turn'],
  ['Brain Damaged', 2, "A target's intelligence is reduced by one"],
  ['Inflammation', 2, 'A target takes one wound'],
  ['Setback', 2, 'Dungeon master discards two cards from his/her hand.'],
];

export const DUNGEON_POWERS = {
  yardSale: { name: 'Yard Sale', text: 'Heroes trade gear items to the right.', impl: 'yardSale' },
  dampening: { name: 'Dampening Field', text: 'All spells roll one less attack dice. Remove this effect the next time a Dungeon Power card is played.', impl: 'persistent' },
  hussle: { name: 'Hussle', text: "Take one Gear item from a Hero. Apply its effect to all relevant creatures.", impl: 'manual' },
  cloningVat: { name: 'Cloning Vat', text: 'Pick a creature. Duplicate that creature and place it anywhere in the same zone. Does not apply to bosses.', impl: 'manual' },
  springDoor: { name: 'Spring Door Trap', text: 'Instant. Play after a hero enters a room through a door. Slam the door shut behind them, locking it shut. The door has six fortitude.', impl: 'manual' },
  redAlert: { name: 'Red Alert', text: 'Activate every zone on the map.', impl: 'redAlert', bridged: 'Red Alert has a name only. "Activate every zone" is invented from the name and the alarm idea in the level design notes.' },
  imitate: { name: 'Imitate', text: 'Choose a zone. All creatures in this zone can use the abilities of any other creature in this zone. Does not apply to bosses.', impl: 'manual' },
  blackSpot: { name: 'The Black Spot', text: 'Choose an active zone. Heroes cannot be revived until this zone is cleared.', impl: 'persistent' },
};

// Gear from Stats_V1 Gear sheet. `tier` is invented (files say tiers exist but never assign them).
export const GEAR = {
  whettingStone: { name: 'Whetting Stone', type: 'Gear', tier: 1, text: 'Roll an additional dice when playing a Furious Attack card.', mod: { extraDie: 'furious' } },
  paddedBoots: { name: 'Padded Boots', type: 'Gear', tier: 1, text: 'Roll an additional dice when playing Backstab.', mod: { extraDie: 'backstab' } },
  laserScope: { name: 'Laser Scope', type: 'Gear', tier: 1, text: 'Roll an additional dice when playing Bow Shot.', mod: { extraDie: 'bowShot' } },
  corset: { name: 'The Corset of Crushing', type: 'Gear', tier: 2, text: 'At the start of each turn, discard a card. Roll an additional dice when playing an offensive Attack or Skill card.', mod: { extraDieAll: true, discardAtStart: true } },
  napalm: { name: 'Staff of Napalm', type: 'Gear', tier: 3, text: 'All Spell cards are now Blaze.', mod: { manual: true } },
  doorKicking: { name: 'Boots of Door Kicking', type: 'Gear', tier: 1, text: 'Smash in the door when opening. Any enemy in the adjacent space takes one wound.', mod: { manual: true } },
  bucket: { name: 'Bucket', type: 'Gear', tier: 1, text: 'Carry over up to two cards between turns.', mod: { manual: true } },
  trousers: { name: 'Hand Me Down Trousers', type: 'Gear', tier: 1, text: 'No effect. But dang are they stylish.', mod: {} },
  handMeDownBoots: { name: 'Hand Me Down Boots', type: 'Gear', tier: 1, text: 'When discarding a card for movement, you may move two spaces instead of one.', mod: { discardMove: 2 } },
  plateMail: { name: 'Plate Mail of Pandering', type: 'Gear', tier: 2, text: 'You may not use Spell or Skill cards.', mod: { noSpellsSkills: true } },
  bookOfProphecy: { name: 'The Book of Prophecy', type: 'Consumable', tier: 2, text: 'Thumb through the tattered pages. All Heroes take two extra kill tokens.', use: { allKills: 2 } },
  staffOfInfection: { name: 'Staff of Infection', type: 'Gear', tier: 3, text: "When dealing damage with a spell, draw a vulnerability card and apply its effect to target.", mod: { manual: true } },
  polioShirt: { name: 'Polio Shirt', type: 'Gear', tier: 1, text: 'Are you kidding me? Do not put that on.', mod: {} },
  janitorsKeys: { name: "Janitor's Key Ring", type: 'Consumable', tier: 1, text: 'Open a locked door. Discard this card.', use: { unlockDoor: true } },
  rabbitsFoot: { name: "Lucky Rabbit's Foot", type: 'Consumable', tier: 2, text: "Reroll any dice roll, whether yours, an ally's, or an enemy's. Discard this card.", use: { reroll: true } },
  houndsFoot: { name: "Lucky Hound's Foot", type: 'Consumable', tier: 1, text: 'If you have line of sight to an enemy, move adjacent to the target. Discard this card.', use: { manual: true } },
  goblinsFoot: { name: "Lucky Goblin's Foot", type: 'Gear', tier: 2, text: 'Reroll one dice of your choice on each dodge roll.', mod: { manual: true } },
  ogresFoot: { name: "Lucky Ogre's Foot", type: 'Gear', tier: 2, text: 'Reroll one dice of your choice on an attack roll. Move one space fewer than your speed with movement actions.', mod: { manual: true } },
  orb: { name: 'Orb of Illumination', type: 'Gear', tier: 2, text: 'When standing adjacent to a closed door, see through it without opening it. The Dungeon Master does not draw cards for enemies observed this way.', mod: { seeThroughDoors: true } },
  spectacles: { name: 'Speckled Spectacles', type: 'Gear', tier: 1, text: 'Play any card as an Investigate - Basic', mod: {} },
  potRoast: { name: 'Pot Roast', type: 'Consumable', tier: 2, text: 'All Heroes remove two Wounds. Discard this card.', use: { healAll: 2 } },
  porkPancreas: { name: 'Pork Pancreas', type: 'Consumable', tier: 1, text: 'Remove two wounds. Discard this card.', use: { healSelf: 2 } },
  highTail: { name: 'Boots of High Tail', type: 'Gear', tier: 2, text: 'When rolling a defense roll, blanks count as dodge (boots).', mod: { blanksDodge: true } },
  mothersDrapes: { name: "Mother's Drapes", type: 'Gear', tier: 2, text: 'When defending against a magic attack, resist one additional point of damage.', mod: { magicReduce: 1 } },
  potpourri: { name: 'Potpourri', type: 'Consumable', tier: 2, text: 'Revive an ally.', use: { revive: true } },
  springBoots: { name: 'Boots of Spring', type: 'Gear', tier: 2, text: 'When playing an Attack card, you may first move one space.', mod: { manual: true } },
  magic8: { name: 'Magic 8 Ball', type: 'Gear', tier: 3, text: 'When dodging physical attacks, place your first dice with a boot face up. Roll the remainder.', mod: { manual: true } },
  tourette: { name: 'Tourette Syndrome', type: 'Gear', tier: 1, text: 'D#&n, not this f*$ing card again!', mod: {} },
};
export const STORY_GEAR = {
  cuirass: { name: 'Honor Guard Cuirass', type: 'Gear', tier: 'story', text: 'When defending physical attacks, block one additional point of damage.', mod: { physicalReduce: 1 } },
};
export const GEAR_TIER_BRIDGED = 'The files say gear comes in tiers 1 to 3 but never assign them. The tiers here are invented from how strong each item is.';
