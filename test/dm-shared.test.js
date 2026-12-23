import test from 'node:test';
import assert from 'node:assert/strict';
import { E, giveDm, only, place } from './helpers.js';

function table(...ids) {
  const s = E.createGame({ seed: 8 });
  only(s, ids);
  for (const c of E.liveCreatures(s)) s.zones[E.zoneOf(c.area)].active = true;
  return s;
}
function interval(s) {
  const hero = E.eligibleHeroes(s)[0];
  E.act(s, { type: 'startHeroTurn', hero });
  E.act(s, { type: 'endHeroTurn', hero });
  assert.equal(s.phase, 'dm');
}
const select = (s, creature) => E.act(s, { type: 'dmActivate', creature });
function play(s) {
  const card = s.dm.hand[0];
  if (card) card.key = 'dmDigIn';
  E.act(s, { type: 'dmPlayCard', uid: card?.uid, params: { digIn: true } });
}
const finish = s => E.act(s, { type: 'dmEndPhase' });
const change = s => E.act(s, { type: 'dmEndActivation' });
const brew = 'bw-rec', wolf = 'wh-rec', boss = 'dp-qne';

test('refill counts only living awake creatures in active zones, caps at six and lets the DM choose excess cards', () => {
  const s = table(brew, wolf, boss, 'bw-hall','h-mn', 'dhg');
  assert.equal(s.dm.hand.length, 0);
  interval(s);
  assert.equal(s.dm.hand.length, 6);
  finish(s);
  s.zones[E.zoneOf(s.creatures[boss].area)].active = false;
  s.creatures['bw-hall'].dead = s.creatures['h-mn'].dead = true;
  interval(s);
  assert.equal(s.dm.excess, 2);
  const keep = s.dm.hand.slice(1, 5);
  assert.throws(() => select(s, brew), /excess/);
  assert.throws(() => finish(s), /excess/);
  for (const uid of [s.dm.hand[0].uid, s.dm.hand[5].uid]) E.act(s, { type: 'dmTrim', uid });
  assert.deepEqual(s.dm.hand, keep);
  assert.equal(s.dm.excess, 0);
  assert.equal(s.dm.discard.length, 2);
  select(s, brew);
});

test('one action each leaves both fresh, a boss taking the second cannot take a third', () => {
  const s = table(brew, boss);
  interval(s);
  select(s, brew);
  play(s);
  change(s);
  assert.equal(s.dm.activationsLeft, 1);
  assert.throws(() => select(s, brew), /already acted/);
  select(s, boss);
  assert.equal(s.dm.playsLeft, 1);
  play(s);
  assert.throws(() => play(s), /played all/);
  change(s);
  assert.equal(s.phase, 'hero');
  assert.equal(s.dm.fatigued, null);
});

test('a lone boss can spend three, one, three including the last DM turn in the round', () => {
  const s = table(boss);
  for (const count of [3,1,3]) {
    interval(s);
    assert.equal(s.dm.hand.length, 3);
    select(s, boss);
    assert.equal(s.dm.playsLeft, Math.min(2, count));
    for (let i=0;i<count;i++) play(s);
    assert.equal(s.dm.playsLeft, 0);
    assert.throws(() => play(s), /played all/);
    finish(s);
  }
  assert.equal(s.round, 2);
  assert.equal(s.sun.flipped, 3);
});

test('two actions fatigue a creature even when it declines the boss bonus, and passing clears fatigue', () => {
  for (const id of [brew,boss]) {
    const s = table(id);
    interval(s);
    select(s,id);
    play(s); play(s);
    finish(s);
    assert.equal(s.dm.fatigued,id);
    interval(s);
    assert.equal(s.dm.hand.length, 3);
    finish(s);
    interval(s);
    select(s,id);
    assert.equal(s.dm.playsLeft, 2);
  }
});

test('a discard move and printed action share a budget, and a fatigued creature can pass the next action to an ally', () => {
  const s = table(brew, wolf);
  s.zones.green.active = true;
  interval(s);
  select(s,brew);
  E.act(s,{type:'dmDiscardMove', uid:s.dm.hand[0].uid, to:'hallway'});
  play(s);
  change(s);
  interval(s);
  assert.equal(s.dm.fatigued,brew);
  select(s,brew);
  play(s);
  assert.equal(s.dm.playsLeft,0);
  change(s);
  select(s,wolf);
  assert.equal(s.dm.playsLeft,1);
  play(s);
  change(s);
  assert.equal(s.dm.fatigued,null);
});

test('summoning after an empty draw spends three without refilling the hand', () => {
  const s = table();
  s.zones.green.active = true;
  for (let i=1;i<=3;i++) {
    interval(s);
    assert.equal(s.dm.hand.length,i);
    if (i<3) finish(s);
  }
  E.act(s, { type:'dmSummon',area:'hallway' });
  select(s,E.liveCreatures(s)[0].id);
  assert.equal(s.dm.hand.length,0);
  assert.equal(s.dm.playsLeft,2);
});

test('an attack cannot be interrupted by switching, and creatures cannot push', () => {
  const s = table(brew,wolf);
  place(s,'troll','receiving');
  interval(s);
  select(s,brew);
  E.act(s,{type:'dmPlayCard',uid:giveDm(s,'dmAttack'),params:{target:'troll'}});
  assert.ok(!E.swaggerAvailable(s));
  assert.throws(() => E.swagger(s), /Only heroes/);
  assert.throws(() => change(s), /open roll/);
  assert.throws(() => finish(s), /open roll/);
  E.act(s,{type:'resolveAttack'});
  assert.equal(s.dm.activationsLeft,1);
});

test('a defensive reaction spends only its card and the next DM turn still has two actions', () => {
  const s = table(brew);
  place(s, 'troll', 'receiving');
  E.startHeroTurn(s, 'troll');
  const h = s.heroes.troll;
  h.hand[0].key = 'basic';
  E.act(s, { type: 'playCard', hero: 'troll', uid: h.hand[0].uid, params: { mode: 'attack', target: brew } });
  s.pending.skulls = 3;
  const uid = giveDm(s, 'dmDigIn');
  E.act(s, { type: 'resolveAttack', choices: { 0: { instants: [{ owner: 'dm', uid }] } } });
  assert.equal(s.creatures[brew].wounds, 1);
  assert.ok(s.dm.discard.some(c => c.uid === uid));
  E.endHeroTurn(s, 'troll');
  assert.equal(s.dm.activationsLeft, 2);
  assert.throws(() => E.endHeroTurn(s, 'troll'), /not .*turn/);
  assert.equal(s.dm.activationsLeft, 2);
});
