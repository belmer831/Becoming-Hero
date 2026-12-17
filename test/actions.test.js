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
  // the Entrance-Hallway door is closed, so investigating through it is not on offer
  const { options } = optionsAt(s, { kind: 'area', area: 'hallway' }, { uid });
  assert.deepEqual(verbs(options), ['Move/play']);
  assert.equal(releasePlan(options).kind, 'auto', 'one action left, so the drop moves at once');
  s.doors['d-ent-hall'].open = true;
  const open = optionsAt(s, { kind: 'area', area: 'hallway' }, { uid }).options;
  assert.deepEqual(verbs(open), ['Investigate/discard', 'Move/play']);
  assert.equal(releasePlan(open).kind, 'menu');
});

test('the discard version comes back when the play is not legal (snared: no Basic moves)', () => {
  const { s, h } = solo();
  const uid = give(s, 'troll', 'basic');
  h.snared = true;
  const { options } = optionsAt(s, { kind: 'area', area: 'hallway' }, { uid });
  assert.deepEqual(verbs(options), ['Move/discard']);
});

test('a Move card (Charge) also collapses its discard-to-move', () => {
  const { s } = solo();
  const uid = give(s, 'troll', 'charge');
  s.doors['d-ent-hall'].open = true;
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
