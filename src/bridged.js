// One list of every invented piece of content or rule, shown in the "Bridged content" screen.
import { AREAS_BRIDGED, CONNECTIONS_BRIDGED, ROOMS, ENEMY_LORE } from './data/cellars.js';
import { HERO_CARDS, DUNGEON_POWERS, DM_DECK_BRIDGED, STARTING_DECK_BRIDGED, GEAR_TIER_BRIDGED } from './data/cards.js';
import { CREATURE_RUNES_BRIDGED, CREATURES } from './data/units.js';
import { SPECIAL_DICE_BRIDGED } from './dice.js';
import { PORTRAITS_BRIDGED } from './art.js';

const RULE_GAPS = [
  ['Watch This!', 'For this test only heroes push. A faceplant cancels damage to every target. Warren checks Confuse again on the final dice.'],
  ['Creature affinity', 'Until individual creature runes are assigned, creatures with specials share a configurable affinity. Sun keeps the previous one-in-six frequency.'],
  ['Combat playtest', 'With investigation paused, heroes can disarm the dart from either approach. A failed disarm can still injure Terrence. Discoveries on entry cost no extra actions.'],
  ['Armour values', 'For the "every skull is a wound" rule: Brew-zur 1, Wolf Hound 0 and Hunter 0 are Brent\'s numbers. Packmaster 1, Mead Eater 1, Trapper 0 and Honor Guard 2 are guesses. Heroes have Armour 0; the Cuirass adds 1 against physical attacks and Mother\'s Drapes 1 against magic.'],
  ['Line of sight', 'The rule says a line can be drawn through an open door. The prototype simplifies this to "you can see your own area and any area joined to it by an open door or opening", and all parts of the Mead Hall see each other.'],
  ['Revived heroes', 'The files never say how healthy a revived hero is. Here a revived hero comes back one wound short of going down.'],
  ['Summoning cost', 'V1 Rules says the DM summons when holding three cards but not what it costs. Summoning discards those three cards.'],
  ['Terrence is Moronic in the Oct stats', 'Stats_V1 drops Intelligence, but the room text still tests for "Moronic". Terrence keeps his Moronic rating from the character card.'],
  ['Speed and Intelligence under Oct stats', 'When a variant needs Speed or Intelligence (Sep defense, Intelligence die) with Oct stats, the Sep value is borrowed.'],
  ['Dice without shields', 'Under the Sep and Aug 17 defense models, dice with no shield faces (Oct dice) count blank faces as dodges/blocks.'],
  ['Mug Smash discard', '"Target discards a card" does not say who picks the card. The prototype picks one at random.'],
  ['Dart trap', 'The dart trap fires once. After it fires (or is disarmed) the Overflow is safe.'],
  ['Which Quarters is which', 'The level sheet has "First Quarters" and "Second Quarters" but the map does not label them. West is First, east is Second.'],
  ['Sizing up an enemy', 'The July script has "Investigate Brew-zur". Here any discard lets you size up an enemy in your area: you read its lore, and its type is added to the journal.'],
  ['Bought cards', 'The files say buying adds a card to your deck. Here it goes to your discard pile, as in most deck builders.'],
  ['Turn order and downed heroes', 'Downed heroes still take their turn (one card). V1 Rules implies this but does not say it outright.'],
  ['Oct DM draw', 'The 10/10 plan says "draws three and can use two". The leftover card is discarded when the activation ends.'],
  ['Spot Weakness 6 (Wild)', 'Wild is not explained. It is logged, and the person playing picks any of the other five effects with the manual tools.'],
  ['Hero KOs from traps and explosions', 'Every hero knock out counts toward the DM par, whatever caused it.'],
  ['Sneak win', 'The level sheet says the heroes win when they claim the beard and leave the Distillery. The win triggers as soon as the beard carrier steps out with the Honor Guard still asleep.'],
];

export const BRIDGED = [
  { what: 'Hero portraits', why: PORTRAITS_BRIDGED },
  ...Object.entries(AREAS_BRIDGED).map(([k, why]) => ({ what: `Map: ${k}`, why })),
  ...Object.entries(CONNECTIONS_BRIDGED).map(([k, why]) => ({ what: 'Hidden door', why })),
  ...Object.entries(ROOMS).flatMap(([k, r]) => [
    ...(r.onEntryBridged ? [{ what: `Room text: ${k} on entry`, why: r.onEntryBridged }] : []),
    ...r.investigate.filter((i) => i.bridged).map((i) => ({ what: `Room text: ${k} investigate`, why: i.bridged })),
  ]),
  ...Object.entries(ENEMY_LORE).filter(([, l]) => l.bridged).map(([k]) => ({ what: `Lore: ${CREATURES[k].name}`, why: 'The "Investigate" text for this enemy is blank in The Cellars.docx. Written in the tone of the Brew-zur entry.' })),
  ...Object.values(HERO_CARDS).filter((c) => c.bridged).map((c) => ({ what: `Card: ${c.name}`, why: c.bridged })),
  ...Object.values(DUNGEON_POWERS).filter((c) => c.bridged).map((c) => ({ what: `Dungeon Power: ${c.name}`, why: c.bridged })),
  { what: 'DM deck skill slots', why: DM_DECK_BRIDGED },
  ...Object.entries(STARTING_DECK_BRIDGED).map(([k, why]) => ({ what: `Starting deck ${k}`, why })),
  { what: 'Gear tiers', why: GEAR_TIER_BRIDGED },
  { what: 'Creature runes', why: CREATURE_RUNES_BRIDGED },
  { what: 'Rune die sixth face', why: SPECIAL_DICE_BRIDGED.runes },
  ...RULE_GAPS.map(([what, why]) => ({ what: `Rule: ${what}`, why })),
];
