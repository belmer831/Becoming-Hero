// Swagger Dice (variant swagger 'on', Brent Dec 20 2026): Oops die, one reroll of blanks, faceplants, rebalanced stats.
import test from 'node:test';
import assert from 'node:assert/strict';
import { E, game, give, giveDm, place, startTurn, only } from './helpers.js';
import { COMBAT_DICE } from '../src/dice.js';

const B = {}; const S = { skull: 1 }; const O = { oops: 1 };
function heroAttack(seed = 7) {
  const s = game({ swagger: 'on' }, seed);
  only(s, ['bw-hall']); place(s, 'troll', 'hallway'); s.creatures['bw-hall'].asleep = false;
  startTurn(s, 'troll');
  E.playCard(s, 'troll', give(s, 'troll', 'basic'), { mode: 'attack', target: 'bw-hall', area: 'hallway' });
  return s;
}

test('swagger die: three skulls, two blanks, one Oops; available alongside Watch This!', () => {
  assert.equal(COMBAT_DICE.swagger.filter((f) => f.skull).length, 3);
  assert.equal(COMBAT_DICE.swagger.filter((f) => f.oops).length, 1);
  assert.equal(E.createGame({ seed: 1 }).variants.swagger, 'watch', 'the default since Dec 23');
  const s = heroAttack();
  assert.ok(s.pending.canSwagger);
  assert.ok(s.pending.roll.every((f) => COMBAT_DICE.swagger.includes(f) || f.skull || f.oops || !Object.keys(f).length));
});

test('rebalanced stats and hero Armour apply only with Swagger Dice', () => {
  const on = game({ swagger: 'on' }); const off = game();
  assert.equal(E.statsOf(on, on.heroes.thief).health, 4);
  assert.equal(E.statsOf(off, off.heroes.thief).health, 3);
  assert.equal(E.armourOf(on, on.heroes.troll), 1);
  assert.equal(E.armourOf(off, off.heroes.troll), 0);
  const hg = Object.values(on.creatures).find((c) => c.type === 'honorGuard' || /honor/i.test(c.type));
  if (hg) { assert.equal(E.statsOf(on, hg).health, 8); assert.equal(E.armourOf(on, hg), 1); }
  const bw = on.creatures['bw-hall'];
  assert.equal(E.statsOf(on, bw).health, 3); assert.equal(E.armourOf(on, bw), 1);
});

test('swagger rerolls only the blanks, once', () => {
  const s = heroAttack();
  s.pending.roll = [S, B, B, O]; s.pending.skulls = 1;
  E.swagger(s);
  const r = s.pending.roll;
  assert.deepEqual(r[0], S); assert.deepEqual(r[3], O);
  assert.equal(s.pending.swaggered, true);
  assert.throws(() => E.swagger(s), /once/);
  assert.equal(E.swaggerAvailable(s), false);
});

test('no blanks means no swagger; off variant has no swagger', () => {
  const s = heroAttack(); s.pending.roll = [S, S, O, S];
  assert.equal(E.swaggerAvailable(s), false);
  assert.throws(() => E.swagger(s), /No blanks/);
  const t = game(); only(t, ['bw-hall']); place(t, 'troll', 'hallway'); t.creatures['bw-hall'].asleep = false;
  startTurn(t, 'troll'); E.playCard(t, 'troll', give(t, 'troll', 'basic'), { mode: 'attack', target: 'bw-hall', area: 'hallway' });
  assert.equal(E.swaggerAvailable(t), false);
  assert.throws(() => E.swagger(t), /Swagger Dice/);
});

// Find a seed whose single-blank reroll lands on a given face.
function swaggerTo(face, setup) {
  for (let seed = 1; seed < 400; seed++) {
    const s = heroAttack(seed); setup(s);
    const before = s.rng; E.swagger(s);
    const got = s.pending.roll[1];
    if ((face === 'oops' && got.oops) || (face === 'skull' && got.skull) || (face === 'blank' && !got.skull && !got.oops)) return s;
  }
  throw new Error('no seed');
}

test('faceplant: Oopses outnumber skulls → no damage, the hero turn ends, the DM draws a card', () => {
  const s = swaggerTo('oops', (x) => { x.pending.roll = [S, B, O]; x.pending.skulls = 1; });
  assert.equal(s.pending.faceplant, true);
  assert.equal(E.previewDamage(s)[0].wounds, 0);
  const dmHand = s.dm.hand.length;
  E.resolveAttack(s);
  assert.equal(s.creatures['bw-hall'].wounds, 0);
  assert.equal(s.activeHero, null, 'turn ended');
  assert.ok(s.acted.includes('troll'));
  assert.ok(s.dm.hand.length >= dmHand + 1, 'DM drew a card');
});

test('a tie is safe (Brent, Dec 20): 2 Oops vs 2 skulls is no faceplant', () => {
  const s = swaggerTo('oops', (x) => { x.pending.roll = [S, B, O, S]; x.pending.skulls = 2; });
  assert.equal(s.pending.faceplant, false);
  assert.equal(s.pending.skulls, 2);
  E.resolveAttack(s);
  assert.equal(s.activeHero, 'troll', 'turn goes on');
});

test('a skull on the swagger adds damage', () => {
  const s = swaggerTo('skull', (x) => { x.pending.roll = [S, B, O, S]; x.pending.skulls = 2; });
  assert.equal(s.pending.skulls, 3);
  assert.equal(E.previewDamage(s)[0].wounds, 2, '3 skulls minus Brew-zur Armour 1');
});

test('a creature faceplant skips its next activation and ends its card plays', () => {
  const s = game({ swagger: 'on' }); only(s, ['bw-hall']); place(s, 'troll', 'hallway');
  const c = s.creatures['bw-hall']; c.asleep = false; s.zones[E.zoneOf('hallway')].active = true;
  startTurn(s, 'thief'); E.endHeroTurn(s, 'thief', []);
  E.dmActivate(s, 'bw-hall');
  s.pending = { attacker: { kind: 'creature', id: 'bw-hall' }, targets: [{ kind: 'hero', id: 'troll' }], roll: [B, O, O], skulls: 0, base: 2, notes: [], opts: { cardName: 'Attack', dice: 3 }, canSwagger: true, swaggered: false, faceplant: false };
  for (let i = 0; i < 50 && !s.pending.faceplant; i++) { s.pending.roll = [B, O, O]; s.pending.swaggered = false; E.swagger(s); }
  assert.equal(s.pending.faceplant, true);
  E.resolveAttack(s);
  assert.equal(c.stunned, true);
  assert.equal(s.dm.playsLeft, 0);
  assert.equal(s.heroes.troll.wounds, 0);
});

test('Terrence\'s Armour 1 cancels a skull under Swagger Dice', () => {
  const s = game({ swagger: 'on' });
  s.pending = { attacker: { kind: 'creature', id: 'bw-hall' }, targets: [{ kind: 'hero', id: 'troll' }], roll: [S, S, B], skulls: 2, base: 2, notes: [], opts: { cardName: 'Attack', dice: 3 }, canSwagger: true, swaggered: false, faceplant: false };
  assert.equal(E.previewDamage(s)[0].wounds, 1);
});
