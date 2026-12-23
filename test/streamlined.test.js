import test from 'node:test';
import assert from 'node:assert/strict';
import { E, only, place, startTurn } from './helpers.js';
import { optionsAt } from '../src/actions.js';

function scene(area, keep = []) {
  const s = E.createGame({ seed: 6 });
  only(s, keep);
  place(s, 'thief', area);
  const h = startTurn(s, 'thief');
  const discard = (purpose, params) => E.act(s, { type: 'discardFor', hero: h.id, uid: h.hand[0].uid, purpose, params });
  return { s, h, discard, move: (to) => discard('move', { to }) };
}

test('paused investigation leaves no hidden discard or Size Up bonus', () => {
  const { s, h, discard } = scene('hallway', ['bw-hall']);
  assert.equal(s.variants.investigateRange, 'paused');
  for (const tap of [{ kind: 'self' }, { kind: 'door', door: 'd-ent-hall' }, { kind: 'creature', id: 'bw-hall' }]) {
    assert.ok(!optionsAt(s, tap).options.some((o) => o.act.purpose === 'investigate'));
  }
  for (const p of [{}, { creature: 'bw-hall' }, { area: 'entrance' }]) {
    assert.throws(() => discard('investigate', p), /paused/);
  }
  assert.equal(h.hand.length, 3);
  assert.equal(h.played, 0);
  assert.equal(E.sizeUpLevel(s, 'brewzur'), 0);
  assert.ok(E.knows(s, 'brewzur', 'health'));
  assert.equal(E.skillsKnown(s, 'brewzur'), 2);
});

test('spring warning, Disarm and entry take only three plays', () => {
  const { s, h, move, discard } = scene('entrance');
  move('hallway');
  assert.ok(s.flags.springKnown);
  assert.ok(s.findings[0].lines[0].includes('spring'));
  discard('disarm');
  move('receiving');
  assert.equal(h.area, 'receiving');
  assert.ok(!s.doors['d-hall-rec'].locked);
  assert.deepEqual(s.investigated, {});
});

test('dart warning on approach lets Leia disarm before the first crossing', () => {
  const { s, h, move, discard } = scene('meadCenter');
  move('meadEast');
  assert.ok(s.flags.dartArmed && s.flags.dartKnown);
  discard('disarm');
  move('overflow');
  assert.equal(h.wounds, 0);
  assert.ok(!h.skipNext);
  const reckless = scene('meadCenter');
  reckless.move('meadEast');
  reckless.move('overflow');
  assert.equal(reckless.h.wounds, 1);
  assert.ok(reckless.h.skipNext);
});

test('Distillery presents the objective on entry without an extra play or action prompt', () => {
  const { s, h, move } = scene('eastWing', ['dhg']);
  move('distillery');
  assert.ok(s.findings.some((f) => f.lines[0].includes('beard')));
  assert.equal(h.played, 1);
  assert.equal(s.prompt, null);
  assert.equal(s.log.filter((l) => l.text.startsWith('Sneak roll')).length, 1);
});
