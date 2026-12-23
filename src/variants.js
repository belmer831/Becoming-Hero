// Every rule the design files leave open is a variant. `source` says which file each option comes from.
export const VARIANTS = {
  dice: {
    label: 'Combat dice faces',
    default: 'oct',
    options: {
      oct:   { label: 'Oct: three +1 skulls, three blanks', source: 'No Grid Notes.docx, 10/10/2014 playtest plan' },
      sep:   { label: 'Early Sep: skull 1, two skull 2s, three shields', source: 'Dice Probability_V4.xlsx (Atk_2 tab only)' },
      aug:   { label: 'Aug sticker sheet: skull 1, 2, 3 and three shields', source: 'DiceV2.ai sticker sheet' },
      aug17: { label: 'Sep 19: skull 1, skull 2, four shields', source: 'Notes.docx 8/17 "Solution 1"; Dice Probability_V4.xlsx Atk_3-8 and Def tabs' },
    },
  },
  swagger: {
    label: 'Combat rolls',
    default: 'watch',
    options: {
      watch: { label: 'Watch This! · heroes can reroll every blank once. A new Oops cancels the damage. Keep playing.', source: 'Dec 23 playtest · three skulls, two blanks, one Oops' },
      off: { label: 'Off: the dice, stats and Armour chosen below', source: 'The default before Dec 21 2026' },
      on:  { label: 'Legacy Swagger: skull ×3, blank ×2, Oops die; after a throw you may reroll the blanks once. Oopses outnumber skulls = faceplant (no damage; a hero\'s turn ends and the DM draws a card; a creature skips its next activation). Uses the rebalanced stats (Leia Health 4; Terrence Armour 1; Brew-zur Health 3; Wolf Hound Health 2; Packmaster Str 4 Health 6; Honor Guard Health 8 Armour 1).', source: "Combat engine doc, Option 1 (Brent, Dec 20 2026); the default since Dec 21" },
    },
  },
  defense: {
    label: 'Defense model',
    default: 'skulls',
    options: {
      skulls:      { label: 'Every skull is a wound; Armour cancels that many skulls per hit (spells ignore Armour)', source: "Brent's call, Dec 18 2026" },
      health:      { label: 'Oct: card base damage + skulls; wounds = damage above Health', source: 'No Grid Notes.docx, 10/10 plan' },
      block_dodge: { label: 'Sep: block 1 per Fortitude, then dodge with Speed dice', source: 'Notes.docx RULES section; character cards' },
      fort_roll:   { label: 'Aug 17: defender rolls dice equal to Fortitude, shields cancel skulls', source: 'Notes.docx, 8/17 "Solution 1"' },
    },
  },
  stats: {
    label: 'Hero and enemy stats',
    default: 'oct',
    options: {
      oct: { label: 'Oct: Stats_V1 (Strength and Health)', source: 'No Grid/Stats_V1.xlsx' },
      sep: { label: 'Sep: character cards (Str/Fort/Speed/Int)', source: 'Character Cards_V2.ai, Character Cards.ai, Stats_V7.xlsx' },
    },
  },
  special: {
    label: 'Special die',
    default: 'affinity',
    options: {
      affinity: { label: 'Shared rune die · 1 Sun, 2 Moons, 3 Stars', source: 'Dec 23 playtest · Terrence, Leia, Warren' },
      runes:        { label: 'Rune die: each hero succeeds on their own runes', source: 'No Grid Notes.docx "Specials"' },
      intelligence: { label: 'Intelligence die: succeed if Int >= face (1-4, two blanks)', source: 'DiceV2.ai orange die; Notes.docx 6/3' },
      off:          { label: 'No specials', source: 'Baseline for comparison' },
    },
  },
  enemyAffinity: {
    label: 'Creature affinity on the shared die',
    default: 'sun',
    options: {
      sun: { label: 'Sun · 1 in 6', source: 'Provisional · preserves the original frequency' },
      moon: { label: 'Moon · 2 in 6', source: 'Playtest option' },
      star: { label: 'Star · 3 in 6', source: 'Playtest option' },
    },
  },
  thiefRunes: {
    label: "Leia’s legacy runes",
    default: 'notes',
    options: {
      notes: { label: 'Triangle, Square (notes)', source: 'No Grid Notes.docx' },
      card:  { label: 'Triangle, Star (character card)', source: 'Character Cards.ai' },
    },
  },
  cardsPerTurn: {
    label: 'Cards a hero may play per turn',
    default: '3',
    options: {
      '3': { label: '3 (whole hand)', source: 'Decks_V1B.xlsx Proposed Rules' },
      '2': { label: '2', source: 'No Grid Notes.docx, 10/10 "I should..."' },
    },
  },
  basics: {
    label: 'Basic cards',
    default: 'on',
    options: {
      on:  { label: 'Printed starting decks with Basic (Move/Attack/Disarm) cards', source: 'Troll Cards.ai, Thief Cards.ai' },
      off: { label: 'No Basics: Attack cards, discard any card to move', source: 'No Grid Notes.docx, 10/10 plan; Decks_V1B starting decks' },
    },
  },
  turnOrder: {
    label: 'Turn order',
    default: 'free',
    options: {
      free:  { label: 'Heroes in any order, DM turn after each hero', source: 'V1 Rules.docx' },
      fixed: { label: 'Fixed Troll, Thief, Wizard; DM turn after each', source: 'Notes.docx 8/17 "Recommended turn order"' },
      round: { label: 'All heroes, then a single DM turn (all creatures under legacy draw rules)', source: 'Decks_V1B.xlsx Proposed Rules' },
    },
  },
  dmDraw: {
    label: 'DM card draw',
    default: 'shared',
    options: {
      shared: { label: 'Two shared actions · hand limit 2 + active creatures, up to 6', source: 'Dec 23 playtest · one action next turn after two or more' },
      limit:     { label: 'Hand limit 2 per active creature: refill to it at the start of the DM turn, keep cards; the activated creature plays up to 2 (boss 3)', source: "Brent's call, Dec 18 2026 (from Decks_V1B Proposed Rules)" },
      v1:        { label: 'Refill hand to 3 per activation (+1 for a boss); creature plays up to 2', source: 'V1 Rules.docx' },
      oct:       { label: 'Draw 3 per activation, play 2, discard the rest', source: 'No Grid Notes.docx, 10/10 plan' },
      perCreature: { label: 'Draw 2 per active creature +1 at the start of the DM turn; keep cards', source: 'Decks_V1B.xlsx Proposed Rules' },
    },
  },
  sunTracker: {
    label: 'Sun Tracker timing',
    default: 'heroTurn',
    options: {
      heroTurn: { label: 'Flip at the start of each hero turn', source: 'V1 Rules.docx' },
      round:    { label: 'Flip once per round', source: 'No Grid Notes.docx, 10/10 plan' },
    },
  },
  koFlips: {
    label: 'Sun Tracker cards flipped when a hero is downed',
    default: 'vp',
    options: {
      vp:  { label: "The hero's VP value (Terrence 3, Leia 2, Warren 2)", source: 'No Grid Notes.docx, 10/10 plan' },
      one: { label: 'One card', source: 'V1 Rules.docx' },
    },
  },
  wakeRoll: {
    label: 'Waking the Honor Guard',
    default: 'sheet',
    options: {
      sheet: { label: 'Safe on 1-4, wakes on 5-6', source: 'The Cellars.xlsx' },
      v1:    { label: 'Safe below 4, wakes on 4-6', source: 'V1 Rules.docx' },
    },
  },
  downedTurns: {
    label: 'Downed heroes',
    default: 'v1',
    options: {
      v1:   { label: 'Take a turn with 1 card: move, disarm, Basic attack or investigate if enabled', source: 'V1 Rules.docx' },
      skip: { label: 'Sit out until revived', source: "Prototype option, Dec 19 2026 (Brent's question)" },
    },
  },
  investigateRange: {
    label: 'Investigation and Size Up',
    default: 'paused',
    options: {
      paused: { label: 'Paused · show enemy details and flag traps on approach', source: 'Combat playtest, Dec 23 2026' },
      adjacent: { label: 'Your area or any adjacent one, even through a closed door', source: 'Brent, Dec 19 2026: "it should always be possible to investigate a room by using a card on the door and not moving into it"' },
      sight: { label: 'Your area or an adjacent one through an open door', source: 'No Grid Notes.docx: "You can investigate adjacent areas, only if the door is open" (the default until Brent changed it, Dec 19 2026)' },
      here:  { label: 'Only the area you are in', source: 'Prototype option, Dec 19 2026' },
    },
  },
  sizeUp: {
    label: 'Size Up when investigation is enabled',
    default: 'tiers',
    options: {
      all:   { label: 'One look reveals its stats, skills and lore', source: 'Prototype (July script: "Investigate Brew-zur")' },
      tiers: { label: 'Three looks: 1 stats and lore, 2 its first skill, 3 the rest plus +1 attack die against its kind', source: "Brent's idea, Dec 19 2026, trying it as the default (Bridged: not in the 2014 files)" },
    },
  },
  zoneClearHeals: {
    label: 'Clearing a zone heals heroes',
    default: 'off',
    options: {
      off: { label: 'Off', source: 'Not in the card-era rules' },
      on:  { label: 'On', source: 'Notes.docx "Recovery" (grid era)' },
    },
  },
};

export function defaultVariants() {
  const v = {};
  for (const [k, def] of Object.entries(VARIANTS)) v[k] = def.default;
  return v;
}
