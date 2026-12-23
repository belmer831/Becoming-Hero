import test from 'node:test';
import assert from 'node:assert/strict';
import { E, only, place, give, giveDm, startTurn } from './helpers.js';
import { SPECIAL_DICE } from '../src/dice.js';

function attack(seed = 1, target = 'bw-hall', hero = 'troll') {
  const s = E.createGame({ seed });
  only(s, [target]);
  place(s, hero, 'hallway');
  place(s, target, 'hallway');
  s.creatures[target].asleep = false;
  startTurn(s, hero);
  E.act(s, { type: 'playCard', hero, uid: give(s, hero, 'basic'), params: { mode: 'attack', target } });
  return s;
}
const skull = { skull: 1 };
const oops = { oops: 1 };

test('Watch This! cancels a strong hit on a single new Oops without ending the turn or charging defenses', () => {
  const s = attack();
  assert.equal(s.variants.swagger, 'watch');
  const P = s.pending;
  P.roll = [skull, {}, skull, skull];
  const face = P.specialFace;
  const uid = giveDm(s, 'dmDigIn');
  s.rng = 4;
  E.act(s, { type: 'swagger' });
  assert.deepEqual(P.roll, [skull, oops, skull, skull]);
  assert.equal(P.specialFace, face);
  assert.ok(P.faceplant);
  assert.equal(E.previewDamage(s)[0].wounds, 0);
  assert.throws(() => E.swagger(s), /once/);
  E.act(s, { type: 'resolveAttack', choices: { 0: { instants: [{ owner: 'dm', uid }] } } });
  assert.equal(s.creatures['bw-hall'].wounds, 0);
  assert.deepEqual(s.dm.hand.map(c => c.uid), [uid]);
  assert.equal(s.activeHero, 'troll');
  assert.equal(s.heroes.troll.played, 1);
  assert.equal(s.sun.flipped, 1);
});

test('initial Oopses stay harmless, even when they outnumber skulls', () => {
  const s = attack();
  s.pending.roll = [oops, oops, oops, {}];
  s.rng = 0;
  E.swagger(s);
  assert.equal(s.pending.faceplant, false);
  assert.equal(s.pending.skulls, 1);
  assert.deepEqual(s.pending.roll, [oops, oops, oops, skull]);
});

test('the shared die matches each hero on the intended faces and triggers both sides', () => {
  const s = attack();
  const faces = SPECIAL_DICE[s.variants.special];
  assert.deepEqual(faces, ['sun','moon','moon','star','star','star']);
  for (const [id,n] of [['troll',1], ['thief',2], ['wizard',3]]) {
    assert.equal(faces.filter(f => E.specialSucceeds(s, s.heroes[id], f)).length, n);
  }
  const sun = Array.from({length: 40}, (_,i) => attack(i+1, 'dhg')).find(x => x.pending.specialFace === 'sun');
  assert.equal(sun.pending.atkSpecial.key, 'bash');
  assert.equal(sun.pending.targets[0].defSpecial.key, 'shrugoff');
  sun.variants.enemyAffinity = 'moon';
  assert.ok(E.specialSucceeds(sun, sun.creatures.dhg, 'moon'));
});

test('one-shot kills keep the spent Sun card flipped', () => {
  const s = attack(3,'wh-rec');
  s.pending.skulls = 4;
  E.resolveAttack(s);
  assert.ok(s.creatures['wh-rec'].dead);
  assert.equal(s.sun.flipped, 1);
});

test('Confuse uses the higher count after pushing and a new Oops cancels Plunge', () => {
  const s = attack();
  s.pending.atkSpecial = { key: 'confuse' };
  s.pending.roll = [oops, oops, {}];
  s.rng = 0;
  E.swagger(s);
  assert.equal(s.pending.skulls, 2);
  const t = attack();
  t.pending.atkSpecial = { key: 'plunge' };
  t.pending.roll = [{}, skull];
  t.rng = 4;
  E.swagger(t);
  assert.equal(E.previewDamage(t)[0].wounds, 0);
});
