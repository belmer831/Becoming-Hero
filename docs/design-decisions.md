# Design decisions

The rules in force, newest call wins. The 2014 design files contradict each other in places. This page records what Brent, the designer, has settled since then. Where this page and `mechanics-summary.md` disagree, this page wins. Each open rule is a switch in `src/variants.js`; the default is the current choice.

## Settled

**Board and movement**
- Areas, not squares. An area is a room or part of a room. The October 2014 "No Grid" Cellars is the canonical first level.
- Heroes act in any order. The DM takes a turn after each hero, including the last hero in the round.
- Dec 23 playtest. Pause Investigate, Size Up, the extra die and search rewards. Show stats and skills on visible enemies. Warn at trap approaches and reveal the objective on entering the Distillery. Players can still walk through doors or disarm from the approach. Existing games keep their rules.
- With investigation enabled you can investigate your own area or any adjacent one, even through a closed door, by playing a card on the door without moving (Dec 19, 2026). Looking in opens the door. Locked doors block it.

**Combat**
- Every skull is a wound. Armour cancels that many skulls per hit. Spells ignore Armour. Health is the number of wounds to a knockout. The defender doesn't roll (Dec 18).
- Armour is a stat for heroes too: Terrence starts with 1, Leia and Warren with 0. More can come from gear and cards.
- Dec 23. Watch This! replaces Swagger for new games. A hero may reroll every blank once after attack specials. Keep initial Oopses, skulls and the rune. Only a new Oops causes a faceplant. Lose all damage and keep playing. No DM draw and no automatic daylight refund for a one-shot kill.
- Roll one die for both sides. Terrence uses Sun (1 face), Leia Moon (2), Warren Star (3). Enemy assignments, creature pushes, area attacks on a faceplant and Confuse timing remain playtest decisions. See Bridged content.
- **Legacy Swagger Dice** remain selectable (Dec 21). The die has 3 skulls, 2 blanks and 1 Oops. After a throw you may reroll every blank, once.
- **Legacy Swagger faceplant:** only after a swagger, and only when Oopses strictly outnumber skulls. A tie is safe. The attack does nothing. A hero's turn ends and the DM draws 1 card; a creature skips its next activation.
- **No accumulating tokens.** Brent dislikes them; Grit and Heckles were dropped for this reason (Dec 20).
- A downed hero still takes a one-card turn.

**The DM**
- Dec 23. Start empty. Refill to two plus the living, awake creatures in active zones, capped at six. Count fatigued creatures. Keep unused cards and choose excess discards. With none active, draw one instead. The Cellars allows a three-card summon at an empty area in an active zone without a second refill.
- Spend up to two actions with one creature or split them. A fresh boss taking both can play a third. Two or more actions limit that creature to one action on the next DM turn only. Reactions do not use actions. The old hand limit and full rest are still selectable.
- A hero knockout puts a Dungeon Power in the DM's hand.

**Information**
- With investigation enabled, enemy stats show "?" until learned by sizing up or fighting. Sizing up has three tiers: stats and lore; first skill; the rest, plus 1 attack die against that kind.

**Interface**
- iPhone first and immersive: victory track, map, hero chip and a swipeable hand. Debug tools stay in the ⚙ menu.
- The main action is dragging a card onto the map. A reticle marks the snapped target on the board; nothing follows the finger. Plain map taps never open actions.
- The close-up 3D map follows the active hero at a fixed zoom. The whole-level view is secondary.
- The digital version is a rules sandbox. The game itself is meant for a table, so rules must work with physical cards and dice.

## Still open

- Whether creatures may move or flee into inactive zones (the prototype allows it).
- Whether DM Skill cards should be wild, usable for any creature skill.
- The card layout redesign (`images/card_layout_proposal_v3.png`) is awaiting approval.
- Whether the hero Armour cap should be 2 or 3.

## Planned

- A guide to the first play session, set in The Cellars.
- A multiplayer client where each player sees only their own hero's view, reusing the prototype's elements. Not started.
