// Phone UI action rules (src/actions.js): what a dropped card offers, and when it runs by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { E, game, give, place, startTurn, only } from './helpers.js';
import { optionsAt, optionVerb, collapseOptions, releasePlan, sunHoldMs, SUN_HOLD, SUN_FADE } from '../src/actions.js';

const verbs = (opts) => opts.map((o) => `${optionVerb(o)}/${o.group}`).sort();
function solo(hero = 'troll') {
  const s = game(); only(s, []);
  const h = startTurn(s, hero); h.hand = [];
  return { s, h };
}

test('a card that can move by playing or by discarding shows Move once, as the play', () => {
  const { s } = solo();
  const uid = give(s, 'troll', 'basic');
  // default: the Entrance-Hallway door is closed, but a card on it can still look in without moving (Brent, Dec 19)
  for (const tap of [{ kind: 'area', area: 'hallway' }, { kind: 'door', door: 'd-ent-hall' }]) {
    const opts = optionsAt(s, tap, { uid }).options;
    assert.ok(verbs(opts).includes('Investigate/discard'), `investigate offered through the closed door (${tap.kind})`);
    assert.ok(verbs(opts).includes('Move/play'));
    assert.equal(releasePlan(opts).kind, 'menu', 'two choices, so the drop does not move at once');
  }
  // the "sight" variant needs the door open, so only Move is on offer
  s.variants.investigateRange = 'sight';
  const { options } = optionsAt(s, { kind: 'area', area: 'hallway' }, { uid });
  assert.deepEqual(verbs(options), ['Move/play']);
  assert.equal(releasePlan(options).kind, 'auto', 'one action left, so the drop moves at once');
  s.doors['d-ent-hall'].open = true;
  s.variants.investigateRange = 'here';
  const open = optionsAt(s, { kind: 'area', area: 'hallway' }, { uid }).options;
  assert.deepEqual(verbs(open), ['Move/play'], 'the "here" variant only investigates your own area');
  s.variants.investigateRange = 'sight';
  const seen = optionsAt(s, { kind: 'area', area: 'hallway' }, { uid }).options;
  assert.deepEqual(verbs(seen), ['Investigate/discard', 'Move/play'], 'the "sight" variant offers the next room through an open door');
  assert.equal(releasePlan(seen).kind, 'menu');
});

test('the discard version comes back when the play is not legal (snared: no Basic moves)', () => {
  const { s, h } = solo();
  const uid = give(s, 'troll', 'basic');
  h.snared = true;
  const { options } = optionsAt(s, { kind: 'area', area: 'hallway' }, { uid });
  assert.deepEqual(verbs(options), ['Investigate/discard', 'Move/discard']);
});

test('a Move card (Charge) also collapses its discard-to-move', () => {
  const { s } = solo();
  const uid = give(s, 'troll', 'charge');
  s.doors['d-ent-hall'].open = true; s.variants.investigateRange = 'sight';
  const { options } = optionsAt(s, { kind: 'area', area: 'hallway' }, { uid });
  assert.deepEqual(verbs(options), ['Investigate/discard', 'Move/play']);
});

test('collapsing is per card: two different cards both keep their own Move', () => {
  const { s } = solo();
  give(s, 'troll', 'basic'); give(s, 'troll', 'charge');
  const { options } = optionsAt(s, { kind: 'area', area: 'hallway' });
  assert.equal(options.filter((o) => optionVerb(o) === 'Move' && o.group === 'play').length, 2);
  assert.equal(options.filter((o) => optionVerb(o) === 'Move' && o.group === 'discard').length, 0);
});

test('different verbs are never collapsed: Attack (play) and Size up (discard) both stay', () => {
  const s = game(); only(s, ['bw-hall']);
  place(s, 'troll', 'hallway');
  const h = startTurn(s, 'troll'); h.hand = [];
  const uid = give(s, 'troll', 'basic');
  const { options } = optionsAt(s, { kind: 'creature', id: 'bw-hall', area: 'hallway' }, { uid });
  assert.deepEqual(verbs(options), ['Attack/play', 'Size up/discard']);
  assert.equal(releasePlan(options).kind, 'menu');
});

test('dropping a card where it has only one action runs it without a second tap', () => {
  const s = game(); only(s, []);
  place(s, 'troll', 'receiving');
  const h = startTurn(s, 'troll'); h.hand = [];
  const uid = give(s, 'troll', 'basic');
  const { options } = optionsAt(s, { kind: 'prop', id: 'p-rec-keg', area: 'receiving' }, { uid });
  const plan = releasePlan(options);
  assert.equal(plan.kind, 'auto');
  assert.equal(optionVerb(plan.option), 'Attack');
  E.act(s, plan.option.act);
  assert.equal(h.played, 1, 'the card was played');
});

test('release plans: nothing legal, one action, several actions', () => {
  assert.equal(releasePlan([]).kind, 'none');
  const o = (uid, group, purpose) => ({ c: { uid, key: 'basic' }, group, act: group === 'play' ? { type: 'playCard', params: { mode: purpose } } : { type: 'discardFor', purpose, params: {} } });
  assert.equal(releasePlan([o(1, 'play', 'move')]).kind, 'auto');
  assert.equal(releasePlan([o(1, 'play', 'move'), o(1, 'discard', 'investigate')]).kind, 'menu');
  // a play and a discard of the same verb collapse to the play, which then runs on its own
  const both = collapseOptions([o(1, 'play', 'move'), o(1, 'discard', 'move')]);
  assert.equal(both.length, 1); assert.equal(both[0].group, 'play');
  assert.equal(releasePlan(both).kind, 'auto');
});

test('Sun deck timing: an ordinary one-card flip is on screen about 2.75 s including a fade-out; knockouts stay longer', () => {
  assert.equal(sunHoldMs([{ kind: 'turn' }]), SUN_HOLD.normal);
  // one flying card lands at 250 + 450 + 700 ms, then the hold, then the fade
  const total = 1400 + SUN_HOLD.normal + SUN_FADE;
  assert.ok(total >= 2600 && total <= 2900, `ordinary flip on screen ${total} ms`);
  assert.ok(SUN_FADE >= 200 && SUN_FADE <= 500);
  assert.equal(sunHoldMs([{ kind: 'turn' }, { kind: 'downed' }]), SUN_HOLD.knockout);
  assert.equal(sunHoldMs([{ kind: 'tko' }]), SUN_HOLD.knockout);
  assert.ok(SUN_HOLD.knockout > SUN_HOLD.normal);
});

// ---- the Dungeon Master: an activated creature's cards dropped on the board
import { dmOptionsAt, dmCardText } from '../src/actions.js';
import { giveDm } from './helpers.js';
function dmWith(creatureId, heroArea) {
  const s = game(); only(s, [creatureId]);
  const h = startTurn(s, 'troll'); h.hand = [];
  if (heroArea) place(s, 'troll', heroArea);
  E.act(s, { type: 'endHeroTurn', hero: 'troll' });
  for (const z of Object.values(s.zones)) z.active = true;
  s.dm.activationsLeft = Math.max(1, s.dm.activationsLeft);
  E.act(s, { type: 'dmActivate', creature: creatureId });
  s.dm.hand = [];
  return s;
}

test('DM: an attack card dropped on a hero attacks; on a room it moves (play beats discard)', () => {
  const s = dmWith('bw-hall', 'hallway');
  const atk = giveDm(s, 'dmAttack'); const run = giveDm(s, 'dmFlee');
  const onHero = dmOptionsAt(s, { kind: 'hero', id: 'troll' }).options;
  assert.deepEqual(onHero.map((o) => `${optionVerb(o)}/${o.c.uid === atk ? 'atk' : 'flee'}`), ['Attack/atk']);
  const toRoom = dmOptionsAt(s, { kind: 'area', area: 'receiving' }, { uid: run }).options;
  assert.deepEqual(toRoom.map((o) => `${optionVerb(o)}/${o.group}`), ['Move/play'], 'Flee plays (no extra card), its discard is hidden');
  assert.equal(releasePlan(toRoom).kind, 'auto');
});

test('DM: leaving a fight by discarding takes a second card, named on the option', () => {
  const s = dmWith('bw-hall', 'hallway');
  const a = giveDm(s, 'dmAttack'); giveDm(s, 'dmFurious');
  const opts = dmOptionsAt(s, { kind: 'area', area: 'receiving' }, { uid: a }).options;
  assert.equal(opts.length, 1);
  assert.match(opts[0].label, /also discards Attack - Furious/);
  E.act(s, opts[0].act);
  assert.equal(s.creatures['bw-hall'].area, 'receiving');
  assert.equal(s.dm.hand.length, 0);
});

test('DM: slot cards show and use the activated creature\'s own skill', () => {
  const s = dmWith('h-mn');
  const slot = giveDm(s, 'slot1');
  const txt = dmCardText(s, s.dm.hand.find((c) => c.uid === slot));
  assert.notEqual(txt.name, 'Slot 1', 'named after the skill');
  assert.equal(txt.name, 'Bow Shot');
  // Bow Shot needs line of sight and may not hit its own area; the Mead Hall bays all see each other
  place(s, 'troll', 'meadCenter');
  assert.deepEqual(dmOptionsAt(s, { kind: 'hero', id: 'troll' }, { uid: slot }).options.map(optionVerb), ['Bow Shot']);
  const aim = giveDm(s, 'slot2');
  assert.deepEqual(dmOptionsAt(s, { kind: 'self' }, { uid: aim }).options.map(optionVerb), ['Take Aim']);
});

test('Thrash dropped on a table hits the whole room: every enemy there and every prop', () => {
  const s = game(); only(s, ['bw-hall']);
  place(s, 'troll', 'receiving'); place(s, 'bw-hall', 'receiving');
  const h = startTurn(s, 'troll'); h.hand = [];
  const uid = give(s, 'troll', 'thrash');
  const { options } = optionsAt(s, { kind: 'prop', id: 'p-rec-table', area: 'receiving' }, { uid });
  const plays = options;
  assert.ok(plays.some((o) => o.label === 'Thrash the room'), 'offered as a room attack');
  assert.ok(!options.some((o) => /Thrash: the table/.test(o.label)), 'no single-prop Thrash');
  E.act(s, plays.find((o) => o.label === 'Thrash the room').act);
  assert.ok(s.props['p-rec-table'].destroyed && s.props['p-rec-keg'].destroyed, 'both props in the room are smashed');
  assert.ok(s.pending, 'an attack roll is open');
  assert.ok(JSON.stringify(s.pending).includes('bw-hall'), 'the Brew-zur in the room is attacked');
});

test('Thrash with a prop param in the engine still attacks the area (old drops, DM Whirling Strike path)', () => {
  const s = game(); only(s, ['bw-hall']);
  place(s, 'troll', 'receiving'); place(s, 'bw-hall', 'receiving');
  const h = startTurn(s, 'troll'); h.hand = [];
  const uid = give(s, 'troll', 'thrash');
  E.act(s, { type: 'playCard', hero: 'troll', uid, params: { prop: 'p-rec-table', area: 'receiving' } });
  assert.ok(s.props['p-rec-keg'].destroyed, 'the other prop is smashed too');
  assert.ok(JSON.stringify(s.pending).includes('bw-hall'));
});
