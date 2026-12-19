// Core rules: turn order, cards, combat models, knock outs. Sources noted per test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { E, game, give, giveDm, place, startTurn, only } from './helpers.js';
import { skullDistribution, probAtLeast } from '../src/dice.js';
import { CREATURES } from '../src/data/units.js';

test('turn order: heroes may go in any order; DM activates one creature after each hero (V1 Rules)', () => {
  const s = game();
  assert.deepEqual(E.eligibleHeroes(s).sort(), ['thief', 'troll', 'wizard']);
  startTurn(s, 'wizard'); E.endHeroTurn(s, 'wizard', []);
  assert.equal(s.phase, 'dm'); assert.equal(s.dm.activationsLeft, 0, 'no active creatures yet');
  E.dmEndPhase(s);
  assert.deepEqual(E.eligibleHeroes(s).sort(), ['thief', 'troll']);
});

test('turn order: fixed variant forces Troll, Thief, Wizard', () => {
  const s = game({ turnOrder: 'fixed' });
  assert.deepEqual(E.eligibleHeroes(s), ['troll']);
  assert.throws(() => startTurn(s, 'wizard'));
});

test('DM may not activate the same creature two turns in a row (V1 Rules)', () => {
  const s = game(); only(s, ['bw-hall', 'bw-rec']);
  s.zones.green.active = true; s.zones.yellow.active = true;
  startTurn(s, 'troll'); E.endHeroTurn(s, 'troll', []);
  E.dmActivate(s, 'bw-hall'); E.dmEndActivation(s);
  startTurn(s, 'thief'); E.endHeroTurn(s, 'thief', []);
  assert.throws(() => E.dmActivate(s, 'bw-hall'), /two turns in a row/);
  E.dmActivate(s, 'bw-rec');
});

test('hand of three; cards per turn limit (3 default, 2 variant); instants and Piggyback do not count', () => {
  const s = game({ cardsPerTurn: '2' }); only(s, []);
  for (const h of Object.values(s.heroes)) assert.equal(h.hand.length, 3);
  const h = startTurn(s, 'troll');
  E.discardFor(s, 'troll', h.hand[0].uid, 'investigate', {});
  E.discardFor(s, 'troll', h.hand[0].uid, 'investigate', {});
  assert.throws(() => E.discardFor(s, 'troll', h.hand[0].uid, 'investigate', {}), /already played/);
  E.endHeroTurn(s, 'troll', []);
  assert.equal(h.hand.length, 3, 'draw back up to three');
});

test('leaving a fight costs a second discarded card (Decks_V1B)', () => {
  const s = game(); only(s, ['bw-hall']);
  place(s, 'thief', 'hallway');
  const h = startTurn(s, 'thief');
  assert.throws(() => E.discardFor(s, 'thief', h.hand[0].uid, 'move', { to: 'entrance' }), /second/);
  E.discardFor(s, 'thief', h.hand[0].uid, 'move', { to: 'entrance', extraDiscard: h.hand[1].uid });
  assert.equal(h.area, 'entrance'); assert.equal(h.hand.length, 1);
});

test('zones activate when a hero enters, or when enemies see a hero', () => {
  const s = game();
  assert.equal(s.zones.green.active, false);
  const h = startTurn(s, 'thief');
  E.discardFor(s, 'thief', h.hand[0].uid, 'move', { to: 'hallway' });
  assert.equal(s.zones.green.active, true);
  assert.equal(s.zones.orange.active, false, 'Mead Hall door is still closed');
});

test('Oct defense: damage = card base + skulls, wounds = damage above Health', () => {
  const s = game({ special: 'off' }); only(s, ['bw-hall']);
  place(s, 'troll', 'hallway');
  startTurn(s, 'troll');
  E.playCard(s, 'troll', give(s, 'troll', 'furious'), { target: 'bw-hall' });
  const P = s.pending;
  assert.equal(P.roll.length, 5, 'Furious Attack: strength 4 + 1 die');
  const [r] = E.previewDamage(s);
  assert.equal(r.wounds, Math.max(0, 3 + P.skulls - 4), 'Brew-zur Health 4 soaks');
});

test('Sep defense: block 1 per Fortitude, dodge with Speed dice, wound cap = Fortitude', () => {
  const s = game({ defense: 'block_dodge', stats: 'sep', dice: 'aug', special: 'off' }); only(s, ['bw-hall']);
  place(s, 'troll', 'hallway');
  startTurn(s, 'troll');
  E.playCard(s, 'troll', give(s, 'troll', 'attack'), { target: 'bw-hall' });
  const P = s.pending;
  assert.equal(P.roll.length, 5, 'Terrence card strength 5');
  assert.equal(P.targets[0].defenseRoll.length, 3, 'Brew-zur speed 3 (Stats_V7)');
  const dodge = P.targets[0].defenseRoll.reduce((n, f) => n + (f.shield || 0), 0);
  assert.equal(E.previewDamage(s)[0].wounds, Math.max(0, P.skulls - 3 - dodge));
});

test('Aug 17 defense: defender rolls Fortitude dice; shields cancel skulls', () => {
  const s = game({ defense: 'fort_roll', dice: 'aug17', special: 'off', stats: 'sep' }); only(s, ['bw-hall']);
  place(s, 'troll', 'hallway');
  startTurn(s, 'troll');
  E.playCard(s, 'troll', give(s, 'troll', 'attack'), { target: 'bw-hall' });
  const P = s.pending;
  assert.equal(P.targets[0].defenseRoll.length, 3);
  const sh = P.targets[0].defenseRoll.reduce((n, f) => n + (f.shield || 0), 0);
  assert.equal(E.previewDamage(s)[0].wounds, Math.max(0, P.skulls - sh));
});

test('dice odds match Dice Probability_V4.xlsx (Atk_4: >=1 80.2%, >=2 60.5%, >=3 33.3%; Atk_8 >=4 56.6%)', () => {
  assert.equal(probAtLeast(4, 'aug17', 1).toFixed(3), '0.802');
  assert.equal(probAtLeast(4, 'aug17', 2).toFixed(3), '0.605');
  assert.equal(probAtLeast(4, 'aug17', 3).toFixed(3), '0.333');
  assert.equal(probAtLeast(8, 'aug17', 4).toFixed(3), '0.566');
  assert.equal(probAtLeast(3, 'aug17', 2).toFixed(3), '0.481');
  // Atk_2 tab uses the older die: 25% no damage with two dice
  assert.equal((1 - probAtLeast(2, 'sep', 1)).toFixed(2), '0.25');
});

test('Health from Stats_V1 (Oct) and character cards (Sep)', () => {
  const s = game();
  assert.equal(E.woundCap(s, s.heroes.troll), 4);
  assert.equal(E.woundCap(s, s.heroes.wizard), 3);
  assert.equal(E.statsOf(s, s.creatures['bw-hall']).health, 4);
  assert.equal(E.statsOf(s, s.creatures.dhg).str, 5);
  const t = game({ stats: 'sep', defense: 'block_dodge' });
  assert.equal(E.woundCap(t, t.heroes.wizard), 2, 'Warren card: Fortitude 2 (Fair)');
  assert.equal(E.statsOf(t, t.heroes.troll).str, 5);
});

test('downing a hero: DM scores a KO, flips Sun Tracker cards equal to hero VP, draws a Dungeon Power card to hold', () => {
  const s = game(); only(s, ['bw-hall']);
  place(s, 'troll', 'hallway'); s.heroes.troll.wounds = 3;
  E.manual(s, { op: 'wound', id: 'troll', delta: 1 });
  assert.equal(s.heroes.troll.downed, true);
  assert.equal(s.dm.kos, 1);
  assert.equal(s.sun.flipped, 3, 'Troll VP value 3');
  assert.equal(s.dm.powerHand.length, 1, 'the card goes to the DM\'s hand');
  assert.equal(s.dm.powers.length, 0, 'nothing is in play until the DM plays it');
});

test('The Black Spot: the DM plays it on an active zone; no revives until that zone is cleared', () => {
  const s = game(); only(s, ['bw-hall']);
  s.dm.powerHand = ['blackSpot'];
  s.heroes.thief.downed = true; s.heroes.thief.wounds = 3;
  startTurn(s, 'troll'); E.endHeroTurn(s, 'troll', []);
  assert.equal(s.phase, 'dm');
  assert.throws(() => E.dmPlayPower(s, 'blackSpot', { zone: 'green' }), /active zone/, 'Hallway zone is still asleep');
  s.zones.green.active = true;
  E.dmPlayPower(s, 'blackSpot', { zone: 'green' });
  assert.equal(s.dm.blackSpot, 'green'); assert.deepEqual(s.dm.powerHand, []);
  E.dmEndPhase(s);
  startTurn(s, 'wizard');
  assert.throws(() => E.playCard(s, 'wizard', give(s, 'wizard', 'revive'), { ally: 'thief' }), /Black Spot is on the green zone/);
  E.manual(s, { op: 'wound', id: 'bw-hall', delta: 9 });
  assert.equal(s.zones.green.cleared, true);
  assert.equal(s.dm.blackSpot, null, 'clearing the zone lifts it');
  E.playCard(s, 'wizard', give(s, 'wizard', 'revive'), { ally: 'thief' });
  assert.equal(s.heroes.thief.downed, false);
});

test('downed hero plays one card, only move/investigate/disarm/Basic (V1 Rules)', () => {
  const s = game(); only(s, []);
  s.heroes.thief.downed = true; s.heroes.thief.wounds = 3;
  const h = startTurn(s, 'thief');
  assert.throws(() => E.playCard(s, 'thief', give(s, 'thief', 'bowShot'), {}), /downed/);
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {});
  assert.throws(() => E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {}), /already played/);
});

test('revive: ally in your area, not while in a fight', () => {
  const s = game(); only(s, ['bw-hall']);
  s.heroes.thief.downed = true; s.heroes.thief.wounds = 3;
  startTurn(s, 'troll');
  E.playCard(s, 'troll', give(s, 'troll', 'revive'), { ally: 'thief' });
  assert.equal(s.heroes.thief.downed, false);
  place(s, 'troll', 'hallway'); place(s, 'thief', 'hallway'); s.heroes.thief.downed = true;
  assert.throws(() => E.playCard(s, 'troll', give(s, 'troll', 'revive'), { ally: 'thief' }), /in a fight/);
});

test('TKO: all heroes downed sends them back to the last checkpoint and resets the zone', () => {
  const s = game(); only(s, ['bw-hall']);
  for (const h of Object.values(s.heroes)) h.area = 'hallway';
  s.zones.green.active = true;
  s.creatures['bw-hall'].wounds = 2;
  for (const id of ['troll', 'thief', 'wizard']) E.manual(s, { op: 'wound', id, delta: 9 });
  assert.equal(s.dm.tkos, 1);
  for (const h of Object.values(s.heroes)) { assert.equal(h.area, 'entrance'); assert.equal(h.downed, false); }
  assert.equal(s.creatures['bw-hall'].wounds, 0);
  assert.equal(s.dm.powers.length, 0, 'TKO discards Dungeon Powers');
  assert.equal(s.dm.powerHand.length, 0, 'held ones too');
});

test('kills buy cards from your own market (Decks_V1B Leveling up)', () => {
  const s = game();
  s.heroes.troll.kills = 6;
  startTurn(s, 'troll');
  assert.throws(() => E.buyCard(s, 'troll', 'magicMissile'), /market/);
  E.buyCard(s, 'troll', 'thickenSkin');
  assert.equal(s.heroes.troll.kills, 0);
  assert.ok(s.heroes.troll.discard.some((c) => c.key === 'thickenSkin'));
});

test('instants: Thicken Skin reduces incoming damage by 2', () => {
  const s = game({ special: 'off' }); only(s, ['bw-hall']);
  place(s, 'troll', 'hallway'); s.zones.green.active = true;
  s.phase = 'dm'; s.dm.activationsLeft = 1;
  E.dmActivate(s, 'bw-hall');
  E.dmPlayCard(s, giveDm(s, 'dmFurious'), { target: 'troll' });
  const ts = give(s, 'troll', 'thickenSkin');
  const without = E.previewDamage(s)[0].wounds;
  E.resolveAttack(s, { 0: { instants: [{ owner: 'troll', uid: ts }] } });
  assert.equal(s.heroes.troll.wounds, Math.max(0, without - 2));
});

test('Hunter Bow Shot cannot target its own area; needs line of sight', () => {
  const s = game(); only(s, ['h-mn']);
  place(s, 'thief', 'meadNorth'); s.zones.orange.active = true;
  s.phase = 'dm'; s.dm.activationsLeft = 1;
  E.dmActivate(s, 'h-mn');
  assert.throws(() => E.dmPlayCard(s, giveDm(s, 'slot1'), { target: 'thief' }), /range/);
  place(s, 'thief', 'meadSouth');
  E.dmPlayCard(s, giveDm(s, 'slot1'), { target: 'thief' });
  assert.ok(s.pending);
});

test('Packmaster Whip Crack permanently raises a hound\'s strength', () => {
  const s = game(); only(s, ['dp-qne', 'wh-qne1']);
  s.zones.red.active = true; s.phase = 'dm'; s.dm.activationsLeft = 1;
  E.dmActivate(s, 'dp-qne');
  E.dmPlayCard(s, giveDm(s, 'slot1'), { target: 'wh-qne1' });
  assert.equal(E.statsOf(s, s.creatures['wh-qne1']).str, 3);
});

test('special die: rune variant uses each hero\'s runes; intelligence variant uses Int', () => {
  const s = game({ special: 'runes' });
  // Thief notes runes: triangle, square
  assert.equal(E.statsOf(s, s.heroes.thief).str, 3);
  const t = game({ special: 'intelligence', stats: 'sep' });
  assert.equal(E.statsOf(t, t.heroes.wizard).int, 4);
});

test('Backstab needs an ally in your area', () => {
  const s = game(); only(s, ['bw-hall']);
  place(s, 'thief', 'hallway');
  startTurn(s, 'thief');
  assert.throws(() => E.playCard(s, 'thief', give(s, 'thief', 'backstab'), { target: 'bw-hall' }), /ally/);
  place(s, 'troll', 'hallway');
  E.playCard(s, 'thief', give(s, 'thief', 'backstab'), { target: 'bw-hall' });
  assert.equal(s.pending.base, 4);
});

test('one-shot kill returns a Sun Tracker card', () => {
  const s = game({ special: 'off', dice: 'aug' }); only(s, ['wh-rec']);
  place(s, 'troll', 'receiving'); s.doors['d-hall-rec'].springArmed = false;
  startTurn(s, 'troll');
  for (let i = 0; i < 40 && !s.creatures['wh-rec'].dead; i++) {
    s.creatures['wh-rec'].wounds = 0; s.heroes.troll.played = 0;
    const before = s.sun.flipped;
    E.playCard(s, 'troll', give(s, 'troll', 'pulverizer'), { target: 'wh-rec' }); E.resolveAttack(s, {});
    if (s.creatures['wh-rec'].dead) assert.equal(s.sun.flipped, before - 1);
  }
  assert.ok(s.creatures['wh-rec'].dead);
});

test('KO flips: VP value by default (Oct notes), one card under the V1 Rules variant; each flip is recorded for the stage', () => {
  for (const [v, want] of [['vp', 3], ['one', 1]]) {
    const s = game({ koFlips: v }); only(s, []);
    const before = s.sun.flipped;
    place(s, 'troll', 'hallway'); E.manual(s, { op: 'wound', id: 'troll', delta: E.woundCap(s, s.heroes.troll) });
    assert.equal(s.heroes.troll.downed, true);
    assert.equal(s.sun.flipped - before, want);
  }
  const s = game(); startTurn(s, 'thief');
  const ev = s.sunFeed.at(-1);
  assert.equal(ev.kind, 'turn'); assert.equal(ev.hero, 'thief'); assert.equal(ev.n, 1); assert.equal(ev.flipped, 1);
});

test('a lone active creature still rests a cycle after it acts (Brent, Dec 18), then may act again', () => {
  const s = game(); only(s, ['bw-hall']);
  s.zones.green.active = true; s.zones.yellow.active = true;
  startTurn(s, 'troll'); E.endHeroTurn(s, 'troll', []);
  E.dmActivate(s, 'bw-hall'); E.dmEndActivation(s);
  startTurn(s, 'thief'); E.endHeroTurn(s, 'thief', []);
  assert.throws(() => E.dmActivate(s, 'bw-hall'), /resting this cycle/);
  E.dmEndPhase(s);
  startTurn(s, 'wizard'); E.endHeroTurn(s, 'wizard', []);
  E.dmActivate(s, 'bw-hall');
  assert.equal(s.dm.active, 'bw-hall');
});

test('the DM turn records how many cards were drawn, for the on-screen callout', () => {
  const s = game(); only(s, ['bw-hall', 'bw-rec']);
  s.zones.green.active = true; s.zones.yellow.active = true;
  assert.equal(s.dm.hand.length, 0, 'the DM starts with no cards');
  startTurn(s, 'troll'); E.endHeroTurn(s, 'troll', []);
  assert.equal(s.dm.drawn, 4); assert.equal(s.dm.drawSeq, 1);
});

test('an activated creature gets 2 actions (plays or discard-moves), a boss 3', () => {
  const s = game(); only(s, ['bw-hall']);
  s.zones.green.active = true; s.zones.yellow.active = true;
  startTurn(s, 'troll'); E.endHeroTurn(s, 'troll', []);
  E.dmActivate(s, 'bw-hall');
  assert.equal(s.dm.playsLeft, 2);
});

test('"every skull is a wound" (default): skulls minus Armour; spells ignore Armour; Health is just the wound cap', () => {
  const s = game(); assert.equal(s.variants.defense, 'skulls');
  only(s, ['bw-hall']); place(s, 'troll', 'hallway'); s.creatures['bw-hall'].asleep = false;
  startTurn(s, 'troll');
  E.playCard(s, 'troll', give(s, 'troll', 'basic'), { mode: 'attack', target: 'bw-hall', area: 'hallway' });
  const P = s.pending; const r = E.previewDamage(s)[0];
  assert.equal(r.wounds, Math.max(0, P.skulls - 1 + (r.parts.some((p) => /Guard/.test(p)) ? -1 : 0)), 'Brew-zur Armour 1');
  assert.equal(E.woundCap(s, s.creatures['bw-hall']), E.statsOf(s, s.creatures['bw-hall']).health);
  s.pending.spell = true;
  assert.equal(E.previewDamage(s)[0].wounds, P.skulls, 'a spell ignores Armour');
});

test('enemy knowledge: Strength from its Strength attacks, Armour from a hero hit, full Health once one is knocked out; size-up teaches all', () => {
  const s = game(); only(s, ['bw-hall', 'bw-rec']);
  place(s, 'troll', 'hallway');
  assert.equal(E.knows(s, 'brewzur', 'str'), false);
  // a hero hit shows how many skulls its Armour cancels
  const h = startTurn(s, 'troll'); h.hand = [];
  E.playCard(s, 'troll', give(s, 'troll', 'basic'), { mode: 'attack', target: 'bw-hall' }); E.resolveAttack(s);
  assert.equal(E.knows(s, 'brewzur', 'armour'), true);
  assert.equal(E.knows(s, 'brewzur', 'health'), false);
  s.creatures['bw-hall'].wounds = E.woundCap(s, s.creatures['bw-hall']) - 1;
  h.played = 0;
  while (!s.creatures['bw-hall'].dead) { h.played = 0; E.playCard(s, 'troll', give(s, 'troll', 'basic'), { mode: 'attack', target: 'bw-hall' }); E.resolveAttack(s); }
  assert.equal(E.knows(s, 'brewzur', 'health'), true, 'a knockout shows its full Health');
  assert.equal(E.knows(s, 'brewzur', 'str'), false, 'Strength still unknown');
  // sizing up teaches everything about a kind
  place(s, 'troll', 'receiving'); s.doors['d-hall-rec'].springArmed = false;
  h.played = 0; E.discardFor(s, 'troll', give(s, 'troll', 'basic'), 'investigate', { creature: 'bw-rec' });
  assert.equal(E.knows(s, 'brewzur', 'str'), true);
});

test('enemy knowledge: a creature attacking with Strength dice shows its Strength; fixed-dice skills do not', () => {
  const s = game({ special: 'off' }); only(s, ['bw-hall']);
  place(s, 'troll', 'hallway'); s.zones.green.active = true;
  s.phase = 'dm'; s.dm.activationsLeft = 1;
  E.dmActivate(s, 'bw-hall');
  E.dmPlayCard(s, giveDm(s, 'slot1'), { target: 'troll' }); E.resolveAttack(s);
  assert.equal(E.knows(s, 'brewzur', 'str'), false, 'Mug Smash rolls a fixed 4 dice');
  E.dmPlayCard(s, giveDm(s, 'dmAttack'), { target: 'troll' });
  assert.equal(E.knows(s, 'brewzur', 'str'), true);
});

test('Barge: after the attack the DM picks an adjacent area and the Brew-zur moves there, no discard to leave the fight', () => {
  const s = game({ special: 'off' }); only(s, ['bw-hall']);
  place(s, 'troll', 'hallway'); s.zones.green.active = true; s.doors['d-hall-mead'].open = true;
  s.phase = 'dm'; s.dm.activationsLeft = 1;
  E.dmActivate(s, 'bw-hall');
  E.dmPlayCard(s, giveDm(s, 'slot2'), {}); E.resolveAttack(s);
  assert.equal(s.dm.thenMove, 'bw-hall', 'waits for the DM to pick where it moves');
  assert.ok(E.thenMoveOptions(s, s.creatures['bw-hall']).includes('meadWest'));
  assert.throws(() => E.dmEndActivation(s), /Finish the move/);
  assert.throws(() => E.dmThenMove(s, 'library'), /adjacent/);
  const hand = s.dm.hand.length;
  E.dmThenMove(s, 'meadWest');
  assert.equal(s.creatures['bw-hall'].area, 'meadWest');
  assert.equal(s.dm.hand.length, hand, 'no card discarded to leave the fight');
  assert.equal(s.dm.thenMove, null);
});

test('downed heroes: V1 lets them take a 1-card turn; the "skip" variant sits them out and the round still ends', () => {
  const s = game(); only(s, ['bw-hall']);
  s.heroes.thief.downed = true;
  assert.ok(E.eligibleHeroes(s).includes('thief'), 'V1 Rules: downed heroes still take a turn');
  s.variants.downedTurns = 'skip';
  assert.ok(!E.eligibleHeroes(s).includes('thief'), 'skip: a downed hero cannot be picked');
  s.variants.turnOrder = 'round';
  E.startHeroTurn(s, 'troll'); E.endHeroTurn(s, 'troll');
  E.startHeroTurn(s, 'wizard'); E.endHeroTurn(s, 'wizard');
  assert.equal(s.phase, 'dm', 'the round moves on without the downed hero');
});

test('Size Up tiers (Brent\'s idea, a variant): 1 stats, 2 first skill, 3 the rest and +1 die against that kind', () => {
  const s = game({ sizeUp: 'tiers' }); only(s, ['bw-hall']);
  place(s, 'troll', 'hallway'); s.zones.green.active = true;
  const h = startTurn(s, 'troll');
  const look = () => E.discardFor(s, 'troll', give(s, 'troll', 'basic'), 'investigate', { creature: 'bw-hall' });
  assert.equal(E.skillsKnown(s, 'brewzur'), 0);
  look(); h.played = 0;
  assert.equal(E.sizeUpLevel(s, 'brewzur'), 1); assert.ok(E.knows(s, 'brewzur', 'str')); assert.equal(E.skillsKnown(s, 'brewzur'), 0);
  look(); h.played = 0;
  assert.equal(E.skillsKnown(s, 'brewzur'), 1);
  look(); h.played = 0;
  assert.equal(E.skillsKnown(s, 'brewzur'), 2);
  const before = s.log.length;
  E.playCard(s, 'troll', give(s, 'troll', 'basic'), { mode: 'attack', target: 'bw-hall', area: 'hallway' });
  assert.ok(s.log.slice(before).some((l) => /\+1 die/.test(l.text)), 'the extra die is applied');
  const d = game(); assert.equal(d.variants.sizeUp, 'tiers', 'the default since Brent tried it (Dec 19)');
});
