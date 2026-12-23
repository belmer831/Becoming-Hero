// Faithfulness tests: the Cellars as written in No Grid/The Cellars.xlsx, The Cellars.ai and V1 Rules.docx.
import test from 'node:test';
import assert from 'node:assert/strict';
import { E, game, give, place, startTurn, only } from './helpers.js';
import { AREAS, ENEMIES, CONNECTIONS, LEVEL } from '../src/data/cellars.js';
import { CREATURES } from '../src/data/units.js';

test('map: rooms from The Cellars.ai, heroes start in the Entrance', () => {
  const rooms = new Set(Object.values(AREAS).map((a) => a.name.replace(/ \(.*\)/, '')));
  for (const r of ['The Entrance', 'Hallway', 'Receiving Room', "Supervisor's Office", 'Mead Hall', 'First Quarters', 'Second Quarters', 'Library', 'Treasury', 'Overflow', 'East Wing', 'The Distillery'])
    assert.ok(rooms.has(r), r);
  const s = game();
  for (const h of Object.values(s.heroes)) assert.equal(h.area, 'entrance');
});

test('map: enemy placement matches the letters on the DM map', () => {
  const count = (t) => ENEMIES.filter((e) => e.type === t).length;
  assert.equal(count('brewzur'), 5);
  assert.equal(count('hound'), 3);
  assert.equal(count('hunter'), 2);
  assert.equal(count('trapper'), 1);
  assert.equal(count('packmaster'), 1);
  assert.equal(count('meadeater'), 2);
  assert.equal(count('honorguard'), 1);
  const dist = ENEMIES.filter((e) => e.area === 'distillery').map((e) => e.type).sort();
  assert.deepEqual(dist, ['honorguard', 'meadeater']);
  assert.ok(ENEMIES.filter((e) => e.area === 'distillery').every((e) => e.asleep), 'both distillery creatures start asleep');
});

test('map: Distillery is reached only through the East Wing; Treasury only through the hidden Overflow door', () => {
  const nbrs = (a) => CONNECTIONS.filter((c) => c.a === a || c.b === a).map((c) => (c.a === a ? c.b : c.a));
  assert.deepEqual(nbrs('distillery'), ['eastWing']);
  assert.deepEqual(nbrs('treasury'), ['overflow']);
  const s = game();
  assert.equal(E.canPass(s, CONNECTIONS.find((c) => c.id === 'd-over-tres')), false);
});

test('Sun Tracker: 42 cards, one flipped at the start of each hero turn (V1 Rules)', () => {
  const s = game();
  assert.equal(s.sun.remaining, LEVEL.sunTrackerCards);
  assert.equal(LEVEL.sunTrackerCards, 42);
  startTurn(s, 'thief');
  assert.equal(s.sun.flipped, 1);
});

test('Sun Tracker: flipped once per round under the 10/10 variant', () => {
  const s = game({ sunTracker: 'round', turnOrder: 'round' });
  for (const id of ['troll', 'thief', 'wizard']) { startTurn(s, id); E.endHeroTurn(s, id, []); }
  assert.equal(s.sun.flipped, 0);
  E.dmEndPhase(s);
  assert.equal(s.sun.flipped, 1);
});

test('par scoring from The Cellars.xlsx', () => {
  const s = game();
  s.sun.flipped = 25; s.dm.kos = 7; s.dm.tkos = 1;
  assert.deepEqual(E.score(s), { turns: 25, heroVP: 3, kos: 7, tkos: 1, dmVP: 4 });
  s.sun.flipped = 26; s.dm.kos = 5; s.dm.tkos = 0;
  assert.equal(E.score(s).heroVP, 2); assert.equal(E.score(s).dmVP, 1);
  s.sun.flipped = 36; s.dm.kos = 4;
  assert.equal(E.score(s).heroVP, 0); assert.equal(E.score(s).dmVP, 0);
});

test('spring door: stepping into the Receiving Room slams and locks the door (3 Health)', () => {
  const s = game(); only(s, []);
  place(s, 'thief', 'hallway');
  const h = startTurn(s, 'thief');
  E.discardFor(s, 'thief', h.hand[0].uid, 'move', { to: 'receiving' });
  const d = s.doors['d-hall-rec'];
  assert.equal(h.area, 'receiving');
  assert.equal(d.locked, true);
  assert.equal(d.health, 3);
  assert.throws(() => E.discardFor(s, 'thief', h.hand[0].uid, 'move', { to: 'hallway' }), /blocked/);
});

test('spring door: Hallway investigate 2 lets a clever hero disarm it', () => {
  const s = game(); only(s, []);
  place(s, 'thief', 'hallway');
  const h = startTurn(s, 'thief');
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {});
  assert.equal(s.flags.springKnown, true);
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {});
  assert.deepEqual(s.prompt.options, ['Disarm it', 'Leave it']);
  E.answerPrompt(s, 0);
  assert.equal(s.doors['d-hall-rec'].springArmed, false);
});

test('investigating keeps what was found per room, including the answer to a prompt', () => {
  const s = game(); only(s, []);
  place(s, 'thief', 'hallway');
  const h = startTurn(s, 'thief');
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {});
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {});
  E.answerPrompt(s, 0);
  const f = s.findings.filter((x) => x.room === 'hallway');
  assert.equal(f.length, 2);
  assert.equal(f[0].area, 'hallway');
  assert.ok(f[1].lines.some((l) => /disarm/i.test(l)), 'the prompt answer is added to the finding');
});

test('spring door: a Moronic hero (Terrence) fumbles the disarm and is forced through', () => {
  const s = game(); only(s, []);
  place(s, 'troll', 'hallway');
  const h = startTurn(s, 'troll');
  E.discardFor(s, 'troll', h.hand[0].uid, 'investigate', {});
  E.discardFor(s, 'troll', h.hand[0].uid, 'investigate', {});
  E.answerPrompt(s, 0);
  assert.equal(h.area, 'receiving');
  assert.equal(s.doors['d-hall-rec'].locked, true);
});

test('Receiving Room: the cold glass of mead removes one wound, once', () => {
  const s = game(); only(s, []);
  place(s, 'wizard', 'receiving'); s.heroes.wizard.wounds = 2;
  const h = startTurn(s, 'wizard');
  E.discardFor(s, 'wizard', h.hand[0].uid, 'investigate', {});
  E.answerPrompt(s, 0);
  assert.equal(h.wounds, 1);
});

test("Supervisor's key opens the Treasury chest; without it the chest stays shut", () => {
  const s = game(); only(s, []);
  place(s, 'thief', 'treasury');
  let h = startTurn(s, 'thief');
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {});
  assert.equal(s.flags.chestOpen, false);
  E.endHeroTurn(s, 'thief', []); E.dmEndPhase(s);
  place(s, 'wizard', 'office');
  h = startTurn(s, 'wizard');
  E.discardFor(s, 'wizard', h.hand[0].uid, 'investigate', {});
  assert.ok(h.items.includes('treasuryKey'));
  place(s, 'wizard', 'treasury');
  const before = h.gear.length + h.consumables.length;
  E.discardFor(s, 'wizard', h.hand[0].uid, 'investigate', {});
  assert.equal(s.flags.chestOpen, true);
  assert.equal(h.gear.length + h.consumables.length, before + 1);
});

test('Library: "Kills For Skills" gives the investigator two kills, allies none', () => {
  const s = game(); only(s, []);
  place(s, 'troll', 'library');
  const h = startTurn(s, 'troll');
  E.discardFor(s, 'troll', h.hand[0].uid, 'investigate', {});
  assert.equal(h.kills, 2);
  assert.equal(s.heroes.thief.kills, 0);
});

test('Second Quarters: something gleaming under the bed is a Gear card', () => {
  const s = game(); only(s, []);
  place(s, 'thief', 'quartersNE');
  const h = startTurn(s, 'thief');
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {});
  assert.equal(h.gear.length + h.consumables.length, 1);
});

test('Overflow dart trap: ends the turn, one wound, and the next turn is lost', () => {
  const s = game(); only(s, []);
  place(s, 'wizard', 'meadEast');
  const h = startTurn(s, 'wizard');
  E.discardFor(s, 'wizard', h.hand[0].uid, 'move', { to: 'overflow' });
  assert.equal(h.wounds, 1);
  assert.equal(h.skipNext, true);
  assert.throws(() => E.discardFor(s, 'wizard', h.hand[0].uid, 'investigate', {}), /already played/);
  E.endHeroTurn(s, 'wizard', []); E.dmEndPhase(s);
  for (const id of ['troll', 'thief']) { startTurn(s, id); E.endHeroTurn(s, id, []); E.dmEndPhase(s); }
  startTurn(s, 'wizard');
  assert.ok(s.acted.includes('wizard'), 'the lost turn passes straight away');
});

test('Overflow: mortared door must be attacked open to reach the Treasury', () => {
  const s = game({ dice: 'aug' }); only(s, []);
  place(s, 'troll', 'overflow'); s.flags.dartArmed = false;
  const h = startTurn(s, 'troll');
  for (let i = 0; i < 3; i++) E.discardFor(s, 'troll', h.hand[0].uid, 'investigate', {});
  assert.equal(s.flags.hiddenDoorKnown, true);
  let guard = 0;
  while (s.doors['d-over-tres'].hidden && guard++ < 20) { h.played = 0; E.playCard(s, 'troll', give(s, 'troll', 'furious'), { door: 'd-over-tres' }); }
  assert.equal(s.doors['d-over-tres'].hidden, false);
  assert.ok(E.canPass(s, CONNECTIONS.find((c) => c.id === 'd-over-tres')));
});

test('Mead Hall black powder kegs explode when attacked', () => {
  const s = game(); only(s, ['bw-mc', 'h-mn', 'bw-hall']);
  place(s, 'thief', 'meadCenter');
  startTurn(s, 'thief');
  E.playCard(s, 'thief', give(s, 'thief', 'attack'), { prop: 'p-mc-powder1' });
  assert.ok(s.props['p-mc-powder1'].destroyed && s.props['p-mc-powder2'].destroyed);
  assert.ok(s.props['p-mc-table1'].destroyed, 'tables in the blast are destroyed');
  assert.equal(s.props['p-rec-table'].destroyed, false, 'props far away survive');
  assert.ok(s.pending, 'blast damage waits to be resolved');
  assert.equal(s.pending.base, 4); assert.equal(s.pending.roll.length, 3);
  const hit = s.pending.targets.map((t) => t.id).sort();
  assert.deepEqual(hit, ['bw-mc', 'h-mn', 'thief'], 'center plus adjacent bays, not the Hallway');
});

test('Distillery: every card played inside rolls to wake the Honor Guard (sheet: wakes on 5-6)', () => {
  let woke = 0; const N = 400;
  for (let seed = 1; seed <= N; seed++) {
    const s = game({}, seed); only(s, ['dhg', 'me-dist']);
    place(s, 'thief', 'distillery');
    const h = startTurn(s, 'thief');
    E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {});
    if (s.flags.dhgAwake) woke++;
  }
  assert.ok(Math.abs(woke / N - 1 / 3) < 0.07, `wake rate ${woke / N}`);
});

test('Distillery: V1 variant wakes him on 4-6', () => {
  let woke = 0; const N = 400;
  for (let seed = 1; seed <= N; seed++) {
    const s = game({ wakeRoll: 'v1' }, seed); only(s, ['dhg', 'me-dist']);
    place(s, 'thief', 'distillery');
    const h = startTurn(s, 'thief');
    E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', {});
    if (s.flags.dhgAwake) woke++;
  }
  assert.ok(Math.abs(woke / N - 1 / 2) < 0.07, `wake rate ${woke / N}`);
});

test('Sleeping creatures cannot be activated', () => {
  const s = game(); only(s, ['dhg', 'me-dist']);
  s.zones.blue.active = true; s.phase = 'dm'; s.dm.activationsLeft = 1;
  assert.throws(() => E.dmActivate(s, 'dhg'), /cannot be activated/);
});

test('Win condition 1: snip a lock of beard and leave the Distillery without waking him', () => {
  // find a seed where neither roll wakes him
  for (let seed = 1; seed < 200; seed++) {
    const s = game({}, seed); only(s, ['dhg', 'me-dist']);
    place(s, 'thief', 'distillery'); s.doors['d-east-dist'].open = true;
    const h = startTurn(s, 'thief');
    E.discardFor(s, 'thief', h.hand[0].uid, 'snip', {});
    if (s.flags.dhgAwake) continue;
    assert.equal(s.flags.beardBy, 'thief');
    E.discardFor(s, 'thief', h.hand[0].uid, 'move', { to: 'eastWing' });
    if (s.flags.dhgAwake) { assert.equal(s.result, null); continue; }
    assert.equal(s.result.winner, 'heroes');
    assert.equal(s.result.how, 'sneak');
    return;
  }
  assert.fail('no seed found');
});

test('Win condition 2: defeat the Honor Guard and his allies, claim the Honor Guard Cuirass', () => {
  const s = game(); only(s, ['dhg', 'me-dist']);
  place(s, 'troll', 'distillery');
  s.creatures['me-dist'].dead = true;
  s.creatures.dhg.wounds = 3; s.creatures.dhg.asleep = false; s.flags.dhgAwake = true;
  startTurn(s, 'troll');
  let n = 0;
  while (!s.result && n++ < 30) { s.heroes.troll.played = 0; E.playCard(s, 'troll', give(s, 'troll', 'furious'), { target: 'dhg' }); E.resolveAttack(s, {}); }
  assert.equal(s.result.how, 'fight');
  assert.ok(s.heroes.troll.gear.includes('cuirass'));
});

test('Losing: the heroes lose when the Sun Tracker runs out', () => {
  const s = game(); s.sun.remaining = 1;
  startTurn(s, 'troll');
  assert.equal(s.result.winner, 'dm');
});

test('player view: only the start room is revealed; walking in reveals a room, and the Mead Hall bays come as one room', () => {
  const s = game(); only(s, []);
  assert.deepEqual(Object.keys(s.revealed), ['entrance']);
  startTurn(s, 'troll');
  const uid = give(s, 'troll', 'basic');
  E.playCard(s, 'troll', uid, { mode: 'move', to: 'hallway' });
  assert.ok(s.revealed.hallway && !s.revealed.receiving && !s.revealed.meadWest);
  const tmp = { revealed: {} }; E.revealArea(tmp, 'meadWest');
  assert.deepEqual(Object.keys(tmp.revealed).sort(), ['meadCenter', 'meadEast', 'meadNorth', 'meadSouth', 'meadWest']);
});

test('player view: revealing an area already on the list still opens up the rest of its room (Mead Hall bays have no walls)', () => {
  const s = { revealed: { meadWest: true } };
  E.revealArea(s, 'meadWest');
  assert.deepEqual(Object.keys(s.revealed).sort(), ['meadCenter', 'meadEast', 'meadNorth', 'meadSouth', 'meadWest']);
  assert.ok(CONNECTIONS.filter((c) => /^o-m/.test(c.id)).every((c) => c.door === null), 'bays open straight onto the centre');
});

test('Charge into one room, then keep going into a second room; any other action ends the move', () => {
  const s = game(); startTurn(s, 'troll');
  const uid = give(s, 'troll', 'charge');
  E.act(s, { type: 'playCard', hero: 'troll', uid, params: { to: 'hallway', path: ['hallway'] } });
  assert.equal(s.heroes.troll.area, 'hallway');
  assert.deepEqual(s.heroes.troll.moveLeft, { n: 1, ignoreFight: true, card: 'Charge' });
  // the Brew-zur in the Hallway does not hold a charging troll
  E.act(s, { type: 'continueMove', hero: 'troll', to: 'meadWest' });
  assert.equal(s.heroes.troll.area, 'meadWest');
  assert.equal(s.heroes.troll.moveLeft, null, 'both areas used');
  assert.throws(() => E.act(s, { type: 'continueMove', hero: 'troll', to: 'hallway' }), /No movement left/);
  // stopping early, or playing anything else, ends the move
  const s2 = game(); startTurn(s2, 'troll');
  E.act(s2, { type: 'playCard', hero: 'troll', uid: give(s2, 'troll', 'charge'), params: { to: 'hallway', path: ['hallway'] } });
  E.act(s2, { type: 'stopMove', hero: 'troll' });
  assert.equal(s2.heroes.troll.moveLeft, null);
  const s3 = game(); startTurn(s3, 'troll');
  E.act(s3, { type: 'playCard', hero: 'troll', uid: give(s3, 'troll', 'charge'), params: { to: 'hallway', path: ['hallway'] } });
  E.act(s3, { type: 'discardFor', hero: 'troll', uid: give(s3, 'troll', 'basic'), purpose: 'investigate', params: {} });
  assert.equal(s3.heroes.troll.moveLeft, null);
});

test('DM draw (default, Brent Dec 18): hand limit is 2 per creature in an active zone; refill to it and keep cards', () => {
  const s = game();
  assert.equal(s.variants.dmDraw, 'limit');
  only(s, ['bw-hall', 'h-mn']);
  for (const c of ['bw-hall', 'h-mn']) { const cr = s.creatures[c]; cr.asleep = false; }
  // wake every zone so both creatures are active
  for (const z of Object.values(s.zones)) z.active = true;
  s.dm.hand = s.dm.hand.slice(0, 1);
  startTurn(s, 'troll'); E.endHeroTurn(s, 'troll', []);
  assert.equal(s.dm.hand.length, 4, 'refilled to 2 x 2 active creatures');
  // the activated creature still plays at most 2; unplayed cards stay for the next DM turn
  E.dmActivate(s, 'bw-hall'); assert.equal(s.dm.playsLeft, 2);
  assert.equal(s.dm.hand.length, 4, 'no extra draw on activation');
  E.dmEndPhase(s);
  // one creature dies: the limit drops to 2 and the DM discards down
  s.creatures['h-mn'].dead = true;
  startTurn(s, 'thief'); E.endHeroTurn(s, 'thief', []);
  assert.equal(s.dm.hand.length, 2);
});

test('investigate: by default your area or an adjacent one through an open door (No Grid Notes); the "here" variant only your area', () => {
  const s = game({ investigateRange: 'here' }); only(s, []);
  place(s, 'thief', 'entrance');
  const h = startTurn(s, 'thief');
  assert.throws(() => E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', { area: 'hallway' }), /only investigate the area you are in/);
  s.variants.investigateRange = 'sight'; s.doors['d-ent-hall'].open = true; s.doors['d-ent-hall'].hidden = false;
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', { area: 'hallway' });
  assert.ok(s.investigated[AREAS.hallway.room] >= 1);
});

test('investigate: the adjacent variant looks into an adjacent area through a closed door, opening it without moving (Brent, Dec 19)', () => {
  const s = game(); only(s, []);
  assert.equal(s.variants.investigateRange, 'adjacent');
  place(s, 'thief', 'entrance');
  const h = startTurn(s, 'thief');
  assert.equal(s.doors['d-ent-hall'].open, false);
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', { area: 'hallway' });
  assert.equal(h.area, 'entrance', 'the hero stays put');
  assert.equal(s.doors['d-ent-hall'].open, true, 'looking in opens the door (Brent, Dec 19)');
  assert.ok(s.discovered.hallway, 'and the room beyond is found');
  assert.equal(s.investigated[AREAS.hallway.room], 1);
  assert.match(s.log.map((l) => l.text).join(' '), /spring loaded contraption/, 'peeking at the Hallway already spots the spring trap');
  assert.throws(() => E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', { area: 'meadWest' }), /adjacent/, 'not two areas away');
});

test('zones: a creature that wanders into another zone does not wake it; that zone\'s own creatures do', () => {
  const s = game(); only(s, ['bw-hall', 'bw-mc']);
  place(s, 'troll', 'hallway'); place(s, 'thief', 'hallway'); place(s, 'wizard', 'hallway');
  s.doors['d-hall-mead'].open = true;
  place(s, 'bw-hall', 'meadWest'); E.checkActivation(s);
  assert.equal(s.zones.orange.active, false, 'the Hallway Brew-zur in the west bay does not wake the Mead Hall');
  place(s, 'bw-mc', 'meadWest'); E.checkActivation(s);
  assert.equal(s.zones.orange.active, true, 'a Mead Hall creature in sight does');
});

test('investigate through a door: the spring trap holds (nobody stepped through); a locked door blocks the look', () => {
  const s = game(); only(s, []);
  place(s, 'thief', 'hallway');
  const h = startTurn(s, 'thief');
  E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', { area: 'receiving' });
  assert.equal(h.area, 'hallway');
  assert.equal(s.doors['d-hall-rec'].open, true);
  assert.equal(s.doors['d-hall-rec'].springArmed, true, 'still armed');
  E.answerPrompt(s, 1); // leave the mead
  s.doors['d-ent-hall'].open = false; s.doors['d-ent-hall'].locked = true;
  assert.throws(() => E.discardFor(s, 'thief', h.hand[0].uid, 'investigate', { area: 'entrance' }), /locked/);
});
