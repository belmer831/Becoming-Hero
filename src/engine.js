// Becoming Hero rules engine. Pure-ish: every action mutates a state object that is plain JSON,
// so the UI can snapshot it for undo and tests can drive it deterministically.
import { makeRng } from './rng.js';
import { defaultVariants } from './variants.js';
import { COMBAT_DICE, SPECIAL_DICE, rollCombat, skullTotal, shieldTotal, nonSkullCount, isBlank, oopsTotal } from './dice.js';
import { HEROES, HERO_ORDER, CREATURES, CREATURE_RUNES, INT_VALUE } from './data/units.js';
import { HERO_CARDS, STARTING_DECKS, DM_CARDS, DM_DECK, DUNGEON_POWERS, GEAR, STORY_GEAR } from './data/cards.js';
import { LEVEL, AREAS, CONNECTIONS, PROPS, ENEMIES, ROOMS, WIN_TEXT, ENEMY_LORE } from './data/cellars.js';

export class RuleError extends Error {}
const fail = (msg) => { throw new RuleError(msg); };

// ------------------------------------------------------------------ setup

export function createGame({ seed = 1, variants = {} } = {}) {
  const v = { ...defaultVariants(), ...variants };
  const rng = makeRng(seed);
  const s = {
    seed, rng: 0, variants: v, uid: 0,
    round: 1, phase: 'hero', activeHero: null, acted: [], lastHero: null,
    heroes: {}, creatures: {}, doors: {}, props: {}, zones: {}, discovered: {}, revealed: {}, journal: {},
    investigated: {}, onceUsed: {}, findings: [],
    flags: { powderKnown: false, dartArmed: true, dartKnown: false, springKnown: false, beardBy: null, dhgAwake: false, keyHolder: null, chestOpen: false },
    dm: { hand: [], deck: [], discard: [], active: null, last: null, playsLeft: 0, activationsLeft: 0, kos: 0, tkos: 0, powers: [], powerHand: [], blackSpot: null, powerDeck: [], drewThisPhase: false },
    sun: { remaining: LEVEL.sunTrackerCards, flipped: 0 },
    gearDeck: [], pending: null, prompt: null, result: null, checkpoint: LEVEL.heroStart, log: [],
  };
  const r = () => rng;
  // heroes
  for (const id of HERO_ORDER) {
    const deck = rng.shuffle(STARTING_DECKS[v.basics][id].map((key) => card(s, key)));
    s.heroes[id] = { id, area: LEVEL.heroStart, wounds: 0, downed: false, deck, hand: [], discard: [], kills: 0, gear: [], consumables: [], items: [], played: 0, moved: false, nextAttackBonus: 0, snared: false, skipNext: false, poisoned: false, statuses: {} };
    drawCards(s, rng, s.heroes[id], 3);
  }
  // creatures
  for (const e of ENEMIES) s.creatures[e.id] = newCreature(e);
  // doors
  for (const c of CONNECTIONS) if (c.door) s.doors[c.id] = { open: false, locked: false, hidden: !!c.door.hidden, health: c.door.health || 0, damage: 0, springArmed: !!c.door.springTrap };
  for (const p of PROPS) s.props[p.id] = { ...p, destroyed: false };
  for (const a of Object.values(AREAS)) s.zones[a.zone] = { active: false, cleared: false };
  s.dm.deck = rng.shuffle(DM_DECK.map((key) => ({ uid: ++s.uid, key })));
  s.dm.powerDeck = rng.shuffle(Object.keys(DUNGEON_POWERS));
  s.gearDeck = rng.shuffle(Object.keys(GEAR));
  revealArea(s, LEVEL.heroStart);
  s.rng = rng.state();
  log(s, LEVEL.intro, 'story');
  enterArea(s, null, LEVEL.heroStart);
  // hand-limit rule (Brent, Dec 18): the DM starts empty-handed and first draws on its first turn
  if (!sharedDM(s) && s.variants.dmDraw !== 'limit') dmDraw(s, 3);
  return s;
}

function newCreature(e) {
  return { id: e.id, type: e.type, area: e.area, home: e.area, wounds: 0, dead: false, asleep: !!e.asleep, strBonus: 0, stunned: false, tripped: false, poisoned: false, takeAim: 0, digIn: 0, weaken: 0, summoned: !!e.summoned };
}
const card = (s, key) => ({ uid: ++s.uid, key });

function withRng(s, fn) {
  const rng = makeRng(s.rng);
  const out = fn(rng);
  s.rng = rng.state();
  return out;
}

export function log(s, text, kind = 'info') { s.log.push({ round: s.round, text, kind }); }

// ------------------------------------------------------------------ stats

// Swagger Dice (variant swagger 'on', Dec 20 2026): its own dice, the swagger reroll, faceplants and the rebalanced stats.
export const watchThis = (s) => s.variants.swagger === 'watch';
export const swaggerOn = (s) => watchThis(s) || s.variants.swagger === 'on';
export const diceKey = (s) => (swaggerOn(s) ? 'swagger' : s.variants.dice);
const statBase = (s, stats) => (swaggerOn(s) ? { ...stats.sep, ...stats.oct, ...stats.swag } : { ...stats.sep, ...stats[s.variants.stats] });

export function statsOf(s, unit) {
  const set = swaggerOn(s) ? 'swag' : s.variants.stats;
  if (unit.type) {
    const d = CREATURES[unit.type];
    const base = statBase(s, d.stats);
    const st = { str: base.str + (unit.strBonus || 0), health: set !== 'sep' ? base.health : base.fort, fort: base.fort ?? base.health, speed: base.speed, int: base.int ?? INT_VALUE[d.intelligence] };
    return st;
  }
  const d = HEROES[unit.id];
  const base = statBase(s, d.stats);
  return { str: base.str, health: set !== 'sep' ? base.health : base.fort, fort: base.fort ?? base.health, speed: base.speed, int: base.int };
}
// Wounds a unit can take before going down.
export const woundCap = (s, u) => (['health', 'skulls'].includes(s.variants.defense) ? statsOf(s, u).health : statsOf(s, u).fort);
// Armour ("every skull is a wound" rule): skulls cancelled per hit; spells ignore it. Heroes have none (gear adds its own).
// Under Swagger Dice heroes have Armour too (Brent, Dec 20: Terrence starts with 1) and the rebalance can override a creature's.
export const armourOf = (s, u) => {
  if (!u) return 0;
  if (swaggerOn(s)) { const sw = (u.type ? CREATURES[u.type] : HEROES[u.id]).stats.swag || {}; if (sw.armour != null) return sw.armour; }
  return u.type ? CREATURES[u.type].armour || 0 : 0;
};
// What the heroes know about a kind of creature. Sizing one up teaches everything (stats and skills);
// fighting teaches one stat at a time: Strength when it attacks with Strength dice, Armour when a hero's
// hit is cancelled (or not), and its full Health once one of its kind is knocked out.
// How many of a creature kind's skills the heroes know: all after a full size-up, else by Size Up tier (variant sizeUp 'tiers').
export const investigationPaused = (s) => s.variants.investigateRange === 'paused';
export function skillsKnown(s, type) {
  const n = (CREATURES[type].skills || []).length;
  if (investigationPaused(s) || (s.journal && s.journal[type])) return n;
  const lvl = (s.sizeUp && s.sizeUp[type]) || 0;
  return lvl >= 3 ? n : lvl === 2 ? Math.min(1, n) : 0;
}
export const sizeUpLevel = (s, type) => (s.journal && s.journal[type] ? 3 : (s.sizeUp && s.sizeUp[type]) || 0);
export const knows = (s, type, field) => investigationPaused(s) || !!(s.journal && s.journal[type]) || !!(s.know && s.know[type] && s.know[type][field]);
const STAT_WORD = { str: 'Strength', armour: 'Armour', health: 'Health' };
function learn(s, type, field, value) {
  if (knows(s, type, field)) return;
  s.know = s.know || {}; s.know[type] = s.know[type] || {}; s.know[type][field] = true;
  log(s, `The Heroes learn the ${CREATURES[type].name}'s ${STAT_WORD[field]}: ${value}.`, 'story');
}

export function heroSpecials(s, id) {
  const d = HEROES[id];
  return { atk: d.atkSpecial[s.variants.stats], def: d.defSpecial[s.variants.stats] };
}

export function runesFor(s, unit) {
  if (s.variants.special === 'affinity') {
    if (unit.type) return [CREATURES[unit.type].affinity || s.variants.enemyAffinity || 'sun'];
    return [{ troll: 'sun', thief: 'moon', wizard: 'star' }[unit.id]];
  }
  if (unit.type) return CREATURE_RUNES;
  const r = HEROES[unit.id].runes;
  return Array.isArray(r) ? r : r[s.variants.thiefRunes];
}

export function specialSucceeds(s, unit, face, extraSpecial = false) {
  const v = s.variants.special;
  if (v === 'off' || face === 'blank' || face == null) return false;
  if (v === 'runes' || v === 'affinity') return runesFor(s, unit).includes(face) || (extraSpecial && face === 'star');
  if (v === 'intelligence') return statsOf(s, unit).int >= face;
  return false;
}

// ------------------------------------------------------------------ map queries

export function connectionsOf(areaId) { return CONNECTIONS.filter((c) => c.a === areaId || c.b === areaId); }
const other = (c, id) => (c.a === id ? c.b : c.a);
export function connectionBetween(a, b) { return CONNECTIONS.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a)); }

export function canPass(s, conn) {
  if (!conn.door) return true;
  const d = s.doors[conn.id];
  if (d.hidden) return false;
  if (d.locked) return false;
  return true;
}
// Line of sight between two areas: same area, open boundary, or an open door. All Mead Hall areas see each other.
export function hasLOS(s, a, b) {
  if (a === b) return true;
  if (AREAS[a].room === 'meadhall' && AREAS[b].room === 'meadhall') return true;
  const c = connectionBetween(a, b);
  if (!c) return false;
  return !c.door || (s.doors[c.id].open && !s.doors[c.id].hidden);
}
export function visibleFrom(s, a) { return Object.keys(AREAS).filter((b) => hasLOS(s, a, b)); }

// Area distance ignoring doors (used by "up to three areas away, no line of sight").
export function distance(a, b) {
  if (a === b) return 0;
  const seen = new Set([a]); let frontier = [a]; let d = 0;
  while (frontier.length) {
    d++; const next = [];
    for (const x of frontier) for (const c of connectionsOf(x)) {
      const y = other(c, x); if (seen.has(y)) continue;
      if (y === b) return d; seen.add(y); next.push(y);
    }
    frontier = next;
  }
  return Infinity;
}

export const liveCreatures = (s) => Object.values(s.creatures).filter((c) => !c.dead);
export const creaturesIn = (s, area) => liveCreatures(s).filter((c) => c.area === area);
export const heroesIn = (s, area) => Object.values(s.heroes).filter((h) => h.area === area);
const occupants = (s, area) => creaturesIn(s, area).length + heroesIn(s, area).length;
export const inFight = (s, unit) => (unit.type ? heroesIn(s, unit.area).some((h) => !h.downed) : creaturesIn(s, unit.area).some((c) => !c.asleep));
export const zoneOf = (area) => AREAS[area].zone;

export function creatureCanAct(s, c) {
  return !c.dead && !c.asleep && s.zones[zoneOf(c.area)].active;
}

// ------------------------------------------------------------------ cards / decks

function drawCards(s, rng, owner, n) {
  for (let i = 0; i < n; i++) {
    if (!owner.deck.length) {
      if (!owner.discard.length) return;
      owner.deck = rng.shuffle(owner.discard); owner.discard = [];
    }
    owner.hand.push(owner.deck.shift());
  }
}
function dmDraw(s, n) { withRng(s, (rng) => drawCards(s, rng, s.dm, n)); }
function takeFromHand(owner, uid) {
  const i = owner.hand.findIndex((c) => c.uid === uid);
  if (i < 0) fail('That card is not in hand.');
  return owner.hand.splice(i, 1)[0];
}
export const cardDef = (c) => HERO_CARDS[c.key] || DM_CARDS[c.key];
const countsTowardLimit = (def) => def.type !== 'Instant' && !(def.keywords || []).includes('Piggyback');

// ------------------------------------------------------------------ sun tracker

// Every flip or return is also recorded in s.sunFeed so the UI can stage it.
// cause: { kind: 'turn' | 'round' | 'downed' | 'tko' | 'oneShot', hero? }
function sunEvent(s, ev) {
  s.sunSeq = (s.sunSeq || 0) + 1;
  s.sunFeed = [...(s.sunFeed || []).slice(-9), { seq: s.sunSeq, round: s.round, flipped: s.sun.flipped, remaining: s.sun.remaining, ...ev }];
}
function flipSun(s, n, why, cause = {}) {
  let done = 0;
  for (let i = 0; i < n; i++) {
    if (s.sun.remaining <= 0) break;
    s.sun.remaining--; s.sun.flipped++; done++;
  }
  sunEvent(s, { dir: 'flip', n: done, why, ...cause });
  log(s, `Sun Tracker: flipped ${n} (${why}). ${s.sun.remaining} left.`, 'sun');
  if (s.sun.remaining <= 0 && !s.result) endGame(s, 'dm', 'The Sun Tracker ran out. The Heroes lose the Dungeon.');
}
function unflipSun(s, why) {
  if (s.sun.flipped > 0) { s.sun.flipped--; s.sun.remaining++; sunEvent(s, { dir: 'return', n: 1, why, kind: 'oneShot' }); log(s, `Sun Tracker: one card returned (${why}).`, 'sun'); }
}

export function score(s) {
  const turns = s.sun.flipped;
  const heroVP = LEVEL.par.heroes.find(([max]) => turns <= max)[1];
  const dmVP = (LEVEL.par.dm.find(([min]) => s.dm.kos >= min) || [0, 0])[1] + s.dm.tkos * LEVEL.par.dmPerTko;
  return { turns, heroVP, kos: s.dm.kos, tkos: s.dm.tkos, dmVP };
}

function endGame(s, winner, text, how = null) {
  s.result = { winner, text, how, score: score(s) };
  s.phase = 'over';
  log(s, text, 'story');
  const sc = s.result.score;
  log(s, `Final score: Heroes ${sc.heroVP} VP (${sc.turns} Sun Tracker cards), Dungeon Master ${sc.dmVP} VP (${sc.kos} KOs, ${sc.tkos} TKOs).`, 'score');
}

// ------------------------------------------------------------------ turn flow

// Under the "skip" variant a downed hero sits out until revived; V1 Rules lets them take a 1-card turn.
const sitsOut = (s, id) => s.variants.downedTurns === 'skip' && s.heroes[id].downed;
const roundDone = (s) => HERO_ORDER.every((id) => s.acted.includes(id) || sitsOut(s, id));
export function eligibleHeroes(s) {
  if (s.phase !== 'hero' || s.activeHero) return [];
  const left = HERO_ORDER.filter((id) => !s.acted.includes(id) && !sitsOut(s, id));
  if (s.variants.turnOrder === 'fixed') return left.slice(0, 1);
  return left;
}

export function startHeroTurn(s, id) {
  if (s.result) fail('The game is over.');
  if (!eligibleHeroes(s).includes(id)) fail(`${HEROES[id].short} can't start a turn now.`);
  const h = s.heroes[id];
  s.activeHero = id; h.played = 0; h.moved = false; h.nextAttackBonus = 0; h.statuses = {};
  log(s, `${HEROES[id].short}'s turn.`, 'turn');
  if (s.variants.sunTracker === 'heroTurn') flipSun(s, 1, `start of ${HEROES[id].short}'s turn`, { kind: 'turn', hero: id });
  if (s.result) return s;
  if (h.skipNext) { h.skipNext = false; log(s, `${HEROES[id].short} loses this turn.`); return endHeroTurn(s, id, []); }
  return s;
}

export function playLimit(s, h) {
  if (h.downed) return 1;
  let n = Number(s.variants.cardsPerTurn);
  if (h.statuses.winded) n = 1;
  if (h.statuses.lessCards) n -= 1;
  return n;
}

function requireActive(s, id) {
  if (s.result) fail('The game is over.');
  if (s.pending || s.prompt) fail('Resolve the open roll or question first.');
  if (s.phase !== 'hero' || s.activeHero !== id) fail(`It is not ${HEROES[id].short}'s turn.`);
  return s.heroes[id];
}
function spendPlay(s, h, def) {
  if (def && !countsTowardLimit(def)) return;
  if (h.played >= playLimit(s, h)) fail(`${HEROES[h.id].short} has already played ${h.played} card(s) this turn.`);
  h.played++;
}

export function endHeroTurn(s, id, discardUids = []) {
  if (s.pending || s.prompt) fail('Resolve the open roll or question first.');
  const h = requireActive(s, id);
  h.moveLeft = null;
  for (const uid of discardUids) h.discard.push(takeFromHand(h, uid));
  withRng(s, (rng) => drawCards(s, rng, h, Math.max(0, 3 - h.hand.length)));
  if (h.poisoned) applyWounds(s, h, 1, null, 'poison');
  h.snared = false;
  s.acted.push(id); s.activeHero = null; s.lastHero = id;
  log(s, `${HEROES[id].short} ends the turn.`, 'turn');
  if (s.result) return s;
  const mode = s.variants.turnOrder;
  if (mode === 'round') {
    if (roundDone(s)) beginDmPhase(s, 'all');
  } else {
    beginDmPhase(s, 1);
  }
  return s;
}

function activatable(s) {
  return liveCreatures(s).filter((c) => creatureCanAct(s, c));
}

export const sharedDM = (s) => s.variants.dmDraw === 'shared';
export function dmHandLimit(s) {
  const n = activatable(s).length;
  if (sharedDM(s)) return n ? Math.min(6, 2 + n) : null;
  return s.variants.dmDraw === 'limit' ? 2 * n : null;
}

export function dmTrim(s, uid) {
  const dm = s.dm;
  if (s.phase !== 'dm' || !sharedDM(s) || !dm.excess || dm.active || s.pending) fail('No discard required.');
  dm.discard.push(takeFromHand(dm, uid));
  dm.excess--;
  return s;
}

function checkTrim(s) {
  if (s.dm.excess) fail('Choose which excess cards to discard first.');
}

// activationsLeft tracks the shared pool. playsLeft tracks what this creature can spend.
// Only two consecutive actions by the same fresh boss unlock its personal third play.
function spendDmAction(s, c) {
  const dm = s.dm;
  dm.playsLeft--;
  if (!sharedDM(s)) return;
  dm.activationsLeft = Math.max(0, dm.activationsLeft - 1);
  dm.used++;
  if (dm.used >= 2) dm.nextFatigue = c.id;
  if (dm.used === 2 && CREATURES[c.type].boss && dm.fatigued !== c.id) {
    dm.playsLeft = 1;
    log(s, 'Both actions went to the boss. It can play one more card.', 'dm');
  }
}

function beginDmPhase(s, count) {
  s.phase = 'dm'; s.dm.active = null; s.dm.drewThisPhase = false;
  const handBefore = s.dm.hand.length;
  const act = activatable(s);
  s.dm.activationsLeft = count === 'all' ? act.length : count;
  if (sharedDM(s)) {
    const dm = s.dm;
    dm.activationsLeft = act.length ? 2 : 0;
    dm.playsLeft = dm.used = 0;
    dm.activatedThisPhase = [];
    dm.nextFatigue = null;
    dm.limit = dmHandLimit(s);
    dm.excess = dm.limit ? Math.max(0, dm.hand.length - dm.limit) : 0;
    if (dm.limit) dmDraw(s, Math.max(0, dm.limit - dm.hand.length));
    dm.drewThisPhase = true;
  }
  if (s.variants.dmDraw === 'perCreature') { dmDraw(s, 2 * act.length + 1); s.dm.drewThisPhase = true; }
  if (s.variants.dmDraw === 'limit' && act.length) {
    // hand limit = 2 per creature in an active zone; refill up to it, keep cards between turns, discard down if over
    const lim = 2 * act.length;
    if (s.dm.hand.length < lim) dmDraw(s, lim - s.dm.hand.length);
    else if (s.dm.hand.length > lim) { s.dm.discard.push(...s.dm.hand.splice(lim)); log(s, `The Dungeon Master discards down to the hand limit of ${lim}.`, 'dm'); }
    s.dm.drewThisPhase = true;
  }
  if (!act.length) {
    dmDraw(s, 1);
    log(s, 'The Dungeon Master has no active creatures and draws a card.', 'dm');
    s.dm.activationsLeft = 0;
  }
  // for the "DM draws N" callout at the start of the turn
  s.dm.drawSeq = (s.dm.drawSeq || 0) + 1; s.dm.drawn = s.dm.hand.length - handBefore;
  log(s, `Dungeon Master's turn.`, 'turn');
}

export function dmActivate(s, creatureId) {
  if (s.result) fail('The game is over.');
  if (s.phase !== 'dm' || s.dm.active) fail('Not time to activate a creature.');
  checkTrim(s);
  if (s.dm.activationsLeft <= 0) fail('No activations left this turn.');
  const c = s.creatures[creatureId];
  if (!c || !creatureCanAct(s, c)) fail('That creature cannot be activated.');
  if (!sharedDM(s) && s.variants.turnOrder !== 'round' && s.dm.last === creatureId) fail('The same creature cannot be activated two turns in a row. It is resting this cycle.');
  if ((sharedDM(s) || s.variants.turnOrder === 'round') && (s.dm.activatedThisPhase || []).includes(creatureId)) fail('That creature already acted this turn.');
  if (c.stunned) { c.stunned = false; log(s, `${CREATURES[c.type].name} is stunned and cannot act.`, 'dm'); s.dm.activationsLeft--; if (!sharedDM(s)) s.dm.last = creatureId; s.dm.activatedThisPhase = [...(s.dm.activatedThisPhase || []), creatureId]; return s; }
  const d = CREATURES[c.type];
  s.dm.active = creatureId; s.dm.playsLeft = d.playLimit || 2;
  if (sharedDM(s)) {
    s.dm.used = 0;
    s.dm.playsLeft = s.dm.fatigued === c.id ? 1 : s.dm.activationsLeft;
  }
  s.dm.activatedThisPhase = [...(s.dm.activatedThisPhase || []), creatureId];
  const boss = !!d.boss;
  if (s.variants.dmDraw === 'v1') dmDraw(s, Math.max(0, 3 - s.dm.hand.length) + (boss ? 1 : 0));
  else if (s.variants.dmDraw === 'oct') dmDraw(s, 3 + (boss ? 1 : 0));
  if (c.tripped) { c.tripped = false; if (s.dm.hand.length) s.dm.discard.push(s.dm.hand.pop()); log(s, `${d.name} was tripped and draws one fewer card.`, 'dm'); }
  log(s, `The Dungeon Master activates ${d.name} (${AREAS[c.area].name}).`, 'dm');
  return s;
}

// After an attack that "then moves" (Barge): the areas the creature can step into.
export function thenMoveOptions(s, c) {
  return connectionsOf(c.area).map((x) => other(x, c.area)).filter((to) => { try { stepCheck(s, c, c.area, to); return true; } catch (_) { return false; } });
}
export function dmThenMove(s, to) {
  const id = s.dm.thenMove; if (!id) fail('Nothing to move.');
  const c = s.creatures[id];
  if (!thenMoveOptions(s, c).includes(to)) fail('Pick an adjacent area it can move into.');
  s.dm.thenMove = null;
  moveCreature(s, c, to); // the skill says no card is discarded to leave a fight
  log(s, `${CREATURES[c.type].name} moves to ${AREAS[to].name}.`);
  return s;
}
export function dmEndActivation(s) {
  if (s.dm.thenMove) fail('Finish the move first: pick an adjacent area.');
  if (s.phase !== 'dm' || !s.dm.active) fail('No creature is active.');
  if (s.pending) fail('Resolve the open roll first.');
  finishCreature(s);
  if (s.dm.activationsLeft <= 0 || !activatable(s).some(u =>
      !sharedDM(s) || !s.dm.activatedThisPhase.includes(u.id))) return dmEndPhase(s);
  return s;
}

function finishCreature(s) {
  const c = s.creatures[s.dm.active];
  if (c && c.poisoned && !c.dead && (!sharedDM(s) || s.dm.used)) applyWounds(s, c, 1, null, 'poison');
  if (c) c.takeAim = 0;
  if (s.variants.dmDraw === 'oct') { s.dm.discard.push(...s.dm.hand); s.dm.hand = []; }
  if (sharedDM(s)) {
    // A selection with no plays can be changed without losing an action.
    if (!s.dm.used) s.dm.activatedThisPhase = s.dm.activatedThisPhase.filter(id => id !== s.dm.active);
    s.dm.active = null;
    s.dm.playsLeft = 0;
    return;
  }
  s.dm.last = s.dm.active; s.dm.active = null; s.dm.activationsLeft--;
}

// Zones the Black Spot can be placed on: active, not cleared, and with creatures still in them.
// A zone with no creatures left could never be cleared, so it is not offered.
export function blackSpotZones(s) { return Object.entries(s.zones).filter(([k, z]) => z.active && !z.cleared && creaturesInZone(s, k).length).map(([k]) => k); }

// The DM plays a held Dungeon Power card on its own turn. It costs no creature actions.
export function dmPlayPower(s, key, params = {}) {
  if (s.phase !== 'dm') fail('Dungeon Powers are played on the Dungeon Master\'s turn.');
  if (s.pending) fail('Resolve the open roll first.');
  checkTrim(s);
  const hand = s.dm.powerHand || [];
  const i = hand.indexOf(key); if (i < 0) fail('That Dungeon Power is not in your hand.');
  const P = DUNGEON_POWERS[key];
  if (key === 'blackSpot') {
    if (!params.zone || !blackSpotZones(s).includes(params.zone)) fail('Choose an active zone that is not cleared.');
  }
  hand.splice(i, 1);
  // Dampening Field ends the next time a Dungeon Power card is played (Decks_V1B)
  if (s.dm.powers.includes('dampening')) { s.dm.powers = s.dm.powers.filter((p) => p !== 'dampening'); log(s, 'The Dampening Field fades.', 'dm'); }
  log(s, `The Dungeon Master plays ${P.name}: ${P.text}`, 'dm');
  if (key === 'blackSpot') { s.dm.blackSpot = params.zone; s.dm.powers.push('blackSpot'); log(s, `The Black Spot falls on the ${params.zone} zone.`, 'dm'); }
  else if (key === 'dampening') s.dm.powers.push('dampening');
  else if (key === 'redAlert') for (const z of Object.values(s.zones)) z.active = true;
  else if (key === 'yardSale') {
    const ids = Object.keys(s.heroes); const gear = ids.map((id) => s.heroes[id].gear);
    ids.forEach((id, k) => { s.heroes[id].gear = gear[(k - 1 + ids.length) % ids.length]; });
  } else log(s, `(${P.name} is not automated yet: apply it by hand.)`, 'dm');
  checkActivation(s);
  return s;
}

export function dmEndPhase(s) {
  if (s.phase !== 'dm') fail('It is not the Dungeon Master\'s turn.');
  if (s.pending) fail('Resolve the open roll first.');
  checkTrim(s);
  if (s.dm.thenMove) fail('Finish the move first.');
  if (sharedDM(s)) {
    if (s.dm.active) finishCreature(s);
    s.dm.fatigued = s.dm.nextFatigue || null;
    s.dm.nextFatigue = null;
    s.dm.last = null;
    s.dm.playsLeft = s.dm.activationsLeft = 0;
  }
  if (s.dm.active) { const id = s.dm.active; s.dm.active = null; s.dm.last = id; }
  // a DM turn with no activation means the resting creature has sat out its cycle (Brent, Dec 18)
  if (!(s.dm.activatedThisPhase || []).length) s.dm.last = null;
  s.dm.activatedThisPhase = [];
  s.phase = 'hero';
  if (roundDone(s)) newRound(s);
  return s;
}

function newRound(s) {
  s.round++; s.acted = [];
  log(s, `Round ${s.round}.`, 'turn');
  if (s.variants.sunTracker === 'round') flipSun(s, 1, 'new round', { kind: 'round' });
}

export function dmSummon(s, area) {
  if (s.phase !== 'dm') fail('Only on the Dungeon Master\'s turn.');
  checkTrim(s);
  if (s.dm.active || s.pending || s.dm.thenMove || (sharedDM(s) && s.dm.limit != null)) fail('Summon only at the start of an empty DM turn.');
  if (!area || !AREAS[area]) fail("Pick an area to summon into first.");
  if (activatable(s).length) fail('Summoning is only allowed when the Dungeon Master has no active creatures.');
  if (s.dm.hand.length < 3) fail('The Dungeon Master needs three cards in hand to summon.');
  if (!s.zones[zoneOf(area)].active) fail('Summon into an active zone.');
  if (heroesIn(s, area).length || creaturesIn(s, area).length) fail('Summon into an unoccupied area.');
  s.dm.discard.push(...s.dm.hand.splice(0, 3));
  const id = `summon-${++s.uid}`;
  s.creatures[id] = newCreature({ id, type: LEVEL.summonCreature, area, summoned: true });
  s.dm.activationsLeft = sharedDM(s) ? 2 : Math.max(1, s.dm.activationsLeft);
  log(s, `The Dungeon Master summons a ${CREATURES[LEVEL.summonCreature].name} in ${AREAS[area].name}.`, 'dm');
  return s;
}

// ------------------------------------------------------------------ movement

function stepCheck(s, unit, from, to) {
  if (!to || !AREAS[to]) fail("Pick an area to move to first (Area picker or click the map).");
  const c = connectionBetween(from, to);
  if (!c) fail(`${AREAS[from].name} is not adjacent to ${AREAS[to].name}.`);
  if (!canPass(s, c)) fail(`The way from ${AREAS[from].name} to ${AREAS[to].name} is blocked.`);
  if (occupants(s, to) >= AREAS[to].capacity) fail(`${AREAS[to].name} is full.`);
  return c;
}

// Move a hero along `path` (list of area ids). Returns false if movement was interrupted by a trap.
function moveHero(s, h, path) {
  for (const to of path) {
    const from = h.area;
    const c = stepCheck(s, h, from, to);
    if (c.door) s.doors[c.id].open = true;
    // spring door trap
    if (c.door && c.door.springTrap && s.doors[c.id].springArmed && to === 'receiving') {
      h.area = to; h.moved = true;
      springTheDoor(s, c.id, h);
      enterArea(s, h, to);
      return false;
    }
    h.area = to; h.moved = true;
    const stop = enterArea(s, h, to);
    if (stop) return false;
  }
  return true;
}

function springTheDoor(s, connId, h) {
  const d = s.doors[connId];
  d.springArmed = false; d.open = false; d.locked = true; d.health = 3; d.damage = 0;
  log(s, `${HEROES[h.id].short} is through the door. ${ROOMS.receiving.onEntry.replace("[If the trap isn't disarmed] ", '')}`, 'story');
}

function moveCreature(s, c, to) {
  stepCheck(s, c, c.area, to);
  const conn = connectionBetween(c.area, to);
  if (conn.door) s.doors[conn.id].open = true;
  c.area = to;
  checkActivation(s);
}

// Called when a hero enters an area (or at setup). Returns true if the hero's turn must stop.
// Player-view map: an area is revealed once a hero stands in it. Areas joined by an open boundary
// (the Mead Hall bays) belong to the same room and are revealed together.
export function revealArea(s, area) {
  if (!s.revealed) s.revealed = {};
  const stack = [area]; const seen = new Set();
  while (stack.length) {
    const a = stack.pop(); if (seen.has(a)) continue;
    seen.add(a); s.revealed[a] = true;
    for (const c of CONNECTIONS) if (!c.door && (c.a === a || c.b === a)) stack.push(c.a === a ? c.b : c.a);
  }
}

// The dart fires on entry, so the disarm window has to be on the approach.
const dartApproach = (area) => area === 'meadEast' || area === 'eastWing';
function onApproach(s, h, area) {
  function show(text) {
    log(s, text, 'story');
    addFinding(s, { kind: 'room', room: AREAS[area].room, area, hero: h.id, lines: [text] });
  }
  if (area === 'hallway' && s.doors['d-hall-rec'].springArmed && !s.flags.springKnown) {
    s.flags.springKnown = true;
    show('A spring will lock the Receiving Room behind the first hero through. Drop a card on your hero here to disarm it.');
  }
  if (dartApproach(area) && s.flags.dartArmed && !s.flags.dartKnown) {
    s.flags.dartKnown = true;
    show('Dart trap ahead in the Overflow. Drop a card on your hero here to disarm it before crossing.');
  }
  if (area === 'distillery' && !s.onceUsed.objective) {
    s.onceUsed.objective = true;
    show('The keg is empty! Take a lock of the sleeping Honor Guard’s beard and escape the room before he wakes. If he wakes, clear the blue zone.');
  }
}

function enterArea(s, h, area) {
  if (h) revealArea(s, area);
  if (h) log(s, `${HEROES[h.id].short} moves to ${AREAS[area].name}.`);
  const z = zoneOf(area);
  if (!s.zones[z].active) { s.zones[z].active = true; if (creaturesInZone(s, z).length) log(s, `The ${z} zone is now active.`, 'dm'); }
  if (h && investigationPaused(s)) onApproach(s, h, area);
  const room = ROOMS[AREAS[area].room];
  if (h && room.onEntry && area !== 'receiving' && !s.onceUsed['entry-' + area]) { s.onceUsed['entry-' + area] = true; log(s, room.onEntry, 'story'); }
  checkActivation(s);
  if (h && area === 'overflow' && s.flags.dartArmed) {
    s.flags.dartArmed = false; s.flags.dartKnown = true;
    log(s, `A drugged dart shoots from the south wall and strikes ${HEROES[h.id].short}! Turn over, one wound, and the next turn is lost.`, 'trap');
    applyWounds(s, h, 1, null, 'dart trap');
    h.skipNext = true;
    h.played = 99; // ends the turn: no more cards
    return true;
  }
  return false;
}

const creaturesInZone = (s, z) => liveCreatures(s).filter((c) => zoneOf(c.area) === z);

// Discover visible areas and activate zones whose creatures can see a hero.
export function checkActivation(s) {
  for (const h of Object.values(s.heroes)) {
    for (const a of visibleFrom(s, h.area)) {
      s.discovered[a] = true;
      const z = zoneOf(a);
      // only the zone's own creatures raise the alarm: one that wandered in from another zone doesn't wake it (Bridged)
      if (!s.zones[z].active && creaturesIn(s, a).some((c) => zoneOf(c.home || c.area) === z)) { s.zones[z].active = true; log(s, `Enemies in ${AREAS[a].name} spot the Heroes. The ${z} zone is now active.`, 'dm'); }
    }
  }
}

// ------------------------------------------------------------------ hero actions

function heroCardDef(c) { const d = HERO_CARDS[c.key]; if (!d) fail('Unknown card'); return d; }

// Wake check: every card a hero plays while entering, inside or leaving the Distillery.
function wakeCheck(s, h, wasIn) {
  if (s.flags.dhgAwake || s.result) return;
  if (!(wasIn || h.area === 'distillery')) return;
  const dhg = s.creatures.dhg; if (!dhg || dhg.dead) return;
  const roll = withRng(s, (rng) => rng.d6());
  const wakesOn = s.variants.wakeRoll === 'v1' ? 4 : 5;
  if (roll >= wakesOn) {
    log(s, `Sneak roll: ${roll}. The Honor Guard wakes!`, 'roll');
    wakeBoss(s);
  } else log(s, `Sneak roll: ${roll}. He snores on.`, 'roll');
}
function wakeBoss(s) {
  s.flags.dhgAwake = true;
  for (const c of liveCreatures(s)) if (zoneOf(c.area) === 'blue' || c.id === 'dhg') c.asleep = false;
  s.zones.blue.active = true;
  log(s, WIN_TEXT.wake, 'story');
}

function afterHeroAction(s, h, wasInDistillery) {
  wakeCheck(s, h, wasInDistillery);
  if (s.result) return;
  // Sneak win: beard holder has left the Distillery without waking the boss.
  if (s.flags.beardBy === h.id && !s.flags.dhgAwake && wasInDistillery && h.area !== 'distillery') {
    endGame(s, 'heroes', WIN_TEXT.sneak, 'sneak');
  }
}

// Discard any card to move one area, investigate, or disarm (V1 Rules).
export function discardFor(s, id, uid, purpose, params = {}) {
  const h = requireActive(s, id);
  const was = h.area === 'distillery';
  if (purpose === 'investigate' && investigationPaused(s)) fail('Investigation and Size Up are paused.');
  if (h.downed && !['move', 'investigate', 'disarm'].includes(purpose)) fail('A downed hero can only move, investigate or disarm.');
  spendPlay(s, h, null);
  const c = takeFromHand(h, uid);
  h.discard.push(c);
  if (purpose === 'move') {
    const leaving = inFight(s, h);
    if (leaving && !params.extraDiscard) { h.hand.push(h.discard.pop()); h.played--; fail('Leaving a fight costs a second discarded card.'); }
    if (leaving) h.discard.push(takeFromHand(h, params.extraDiscard));
    const steps = h.gear.includes('handMeDownBoots') && params.path && params.path.length === 2 ? params.path : [params.to];
    moveHero(s, h, steps);
  } else if (purpose === 'investigate') {
    investigate(s, h, params);
  } else if (purpose === 'disarm') {
    disarm(s, h, params);
  } else if (purpose === 'snip') {
    if (h.area !== 'distillery') fail('You have to be in the Distillery.');
    if (s.flags.dhgAwake) fail('He is awake. Too late for a trim.');
    if (s.flags.beardBy) fail('You already have the lock of beard.');
    s.flags.beardBy = h.id; log(s, WIN_TEXT.beard, 'story');
  } else fail('Unknown purpose.');
  afterHeroAction(s, h, was);
  return s;
}

function investigate(s, h, params) {
  if (params.creature) {
    const c = s.creatures[params.creature];
    if (!c || c.area !== h.area) fail('Investigate a creature in your area.');
    s.know = s.know || {}; s.know[c.type] = { str: true, armour: true, health: true };
    if (s.variants.sizeUp === 'tiers') {
      s.sizeUp = s.sizeUp || {}; const lvl = s.sizeUp[c.type] || 0; const nm = CREATURES[c.type].name;
      if (lvl >= 3) { log(s, `There is nothing more to learn about the ${nm}.`, 'story'); return; }
      s.sizeUp[c.type] = lvl + 1;
      const sk = CREATURES[c.type].skills || [];
      if (lvl === 0) log(s, ENEMY_LORE[c.type].text, 'story');
      else if (lvl === 1) log(s, sk[0] ? `Sized up the ${nm} (2 of 3): it can use ${sk[0].name}. ${sk[0].text || ''}` : `Sized up the ${nm} (2 of 3).`, 'story');
      else log(s, `Sized up the ${nm} (3 of 3): ${sk.slice(1).map((x) => x.name).join(', ') || 'no other skills'}. Heroes now roll one extra die against every ${nm}.`, 'story');
      addFinding(s, { kind: 'lore', type: c.type, area: c.area, hero: h.id, lines: [s.log[s.log.length - 1].text] });
      return;
    }
    s.journal[c.type] = true;
    log(s, ENEMY_LORE[c.type].text, 'story');
    addFinding(s, { kind: 'lore', type: c.type, area: c.area, hero: h.id, lines: [ENEMY_LORE[c.type].text] });
    return;
  }
  const area = params.area || h.area;
  if (area !== h.area && s.variants.investigateRange === 'here') fail('You can only investigate the area you are in.');
  if (area !== h.area && s.variants.investigateRange === 'sight' && !hasLOS(s, h.area, area)) fail('You can only investigate your area or an adjacent area through an open door.');
  if (area !== h.area && !hasLOS(s, h.area, area)) {
    const c = connectionBetween(h.area, area);
    if (!c || (c.door && s.doors[c.id].hidden)) fail('You can only investigate your area or an adjacent one.');
    // looking in through a closed door opens it; the hero stays put (Brent, Dec 19). Opening is not stepping through, so the spring trap holds.
    const d = c.door && s.doors[c.id];
    if (d && d.locked) fail(`The door to ${AREAS[area].name} is locked, so you can't look in.`);
    if (d) { d.open = true; log(s, `${HEROES[h.id].short} opens the door to ${AREAS[area].name} and looks in without stepping through.`); checkActivation(s); }
  }
  const roomKey = AREAS[area].room;
  const room = ROOMS[roomKey];
  const step = s.investigated[roomKey] || 0;
  if (step >= room.investigate.length) { log(s, `There's nothing more to find in ${AREAS[area].name}.`, 'story'); return; }
  const entry = room.investigate[step];
  s.investigated[roomKey] = step + 1;
  const from = s.log.length;
  log(s, entry.text, 'story');
  if (entry.effect) applyRoomEffect(s, h, entry.effect);
  addFinding(s, { kind: 'room', room: roomKey, area, hero: h.id, lines: s.log.slice(from).map((l) => l.text) });
  if (entry.prompt) s.prompt = { heroId: h.id, room: roomKey, text: entry.text, options: entry.prompt.map((o) => o.label) };
}

export function answerPrompt(s, index) {
  if (!s.prompt) fail('No question is open.');
  const { heroId, room } = s.prompt;
  const step = s.investigated[room] - 1;
  const opt = ROOMS[room].investigate[step].prompt[index];
  if (!opt) fail('No such option.');
  s.prompt = null;
  const from = s.log.length;
  log(s, `${HEROES[heroId].short}: ${opt.label}.`);
  if (opt.effect) applyRoomEffect(s, s.heroes[heroId], opt.effect);
  const f = [...(s.findings || [])].reverse().find((x) => x.kind === 'room' && x.room === room);
  if (f) f.lines.push(...s.log.slice(from).map((l) => l.text));
  return s;
}

// What investigating turned up, kept per room so the player can bring it back later.
function addFinding(s, f) {
  s.findings ||= [];
  s.findingSeq = (s.findingSeq || 0) + 1;
  s.findings.push({ seq: s.findingSeq, ...f });
}

function applyRoomEffect(s, h, e) {
  if (e.once) { if (s.onceUsed[e.once]) { log(s, 'Already done.'); return; } s.onceUsed[e.once] = true; }
  if (e.revealTrap) s.flags.springKnown = true;
  if (e.disarmSpring) {
    const d = s.doors[e.disarmSpring];
    if (!d.springArmed) { log(s, 'The trap has already gone off.'); return; }
    if (HEROES[h.id].moronic) {
      log(s, `${HEROES[h.id].short} fumbles the spring. It fires, forcing ${HEROES[h.id].short} through the door, which locks behind.`, 'trap');
      if (occupants(s, 'receiving') >= AREAS.receiving.capacity) fail('Receiving Room is full.');
      h.area = 'receiving'; s.doors[e.disarmSpring].open = true;
      springTheDoor(s, e.disarmSpring, h); enterArea(s, h, 'receiving');
    } else { d.springArmed = false; log(s, 'You successfully disarm the trap.', 'trap'); }
  }
  if (e.healInvestigator) { h.wounds = Math.max(0, h.wounds - e.healInvestigator); log(s, `${HEROES[h.id].short} removes a wound.`); }
  if (e.giveItem) { h.items.push(e.giveItem); s.flags.keyHolder = h.id; log(s, `${HEROES[h.id].short} takes the key.`); }
  if (e.revealPowder) s.flags.powderKnown = true;
  if (e.drawGear) drawGear(s, h);
  if (e.killsInvestigator) { h.kills += e.killsInvestigator; log(s, `${HEROES[h.id].short} gains ${e.killsInvestigator} kills.`); }
  if (e.revealDart) s.flags.dartKnown = true;
  if (e.springDart) {
    if (!s.flags.dartArmed) { log(s, 'The trap has already been triggered.'); return; }
    s.flags.dartArmed = false;
    if (HEROES[h.id].moronic) { if (investigationPaused(s)) h.played = 99; log(s, `${HEROES[h.id].short} clumsily triggers the trap and is struck. One wound, and the next turn is lost.`, 'trap'); applyWounds(s, h, 1, null, 'dart trap'); h.skipNext = true; }
    else { for (const c of creaturesIn(s, 'overflow')) applyWounds(s, c, 1, h, 'dart trap'); log(s, 'The dart trap fires harmlessly across the room (striking any enemies in its path).', 'trap'); }
  }
  if (e.revealHiddenDoor) { s.flags.hiddenDoorKnown = true; }
  if (e.openChest) {
    if (s.flags.chestOpen) { log(s, 'The chest is already empty.'); return; }
    if (!h.items.includes('treasuryKey')) { s.investigated.treasury = 0; log(s, "It's locked tight. Somebody around here has the key."); return; }
    s.flags.chestOpen = true; drawGear(s, h, e.gearTier);
  }
}

function drawGear(s, h, tier = null) {
  let i = tier ? s.gearDeck.findIndex((k) => GEAR[k].tier === tier) : 0;
  if (i < 0) i = 0;
  const key = s.gearDeck.splice(i, 1)[0];
  if (!key) { log(s, 'The gear deck is empty.'); return; }
  const g = GEAR[key];
  if (g.type === 'Consumable') h.consumables.push(key); else h.gear.push(key);
  log(s, `${HEROES[h.id].short} finds ${g.name}: ${g.text}`, 'loot');
}

function disarm(s, h, params) {
  if (h.area === 'hallway' && s.doors['d-hall-rec'].springArmed && s.flags.springKnown) return applyRoomEffect(s, h, { disarmSpring: 'd-hall-rec' });
  if ((h.area === 'overflow' || (investigationPaused(s) && dartApproach(h.area))) && s.flags.dartArmed && s.flags.dartKnown) return applyRoomEffect(s, h, { springDart: true });
  fail('There is no known trap here to disarm.');
}

export function useConsumable(s, id, key, params = {}) {
  const h = requireActive(s, id);
  const i = h.consumables.indexOf(key); if (i < 0) fail('Not carried.');
  const u = GEAR[key].use;
  if (u.healSelf) h.wounds = Math.max(0, h.wounds - u.healSelf);
  if (u.healAll) for (const x of Object.values(s.heroes)) x.wounds = Math.max(0, x.wounds - u.healAll);
  if (u.allKills) for (const x of Object.values(s.heroes)) x.kills += u.allKills;
  if (u.revive) reviveHero(s, h, params.target, true);
  if (u.unlockDoor) { const d = s.doors[params.door]; if (!d) fail('Pick a door.'); d.locked = false; d.open = true; }
  h.consumables.splice(i, 1);
  log(s, `${HEROES[id].short} uses ${GEAR[key].name}.`);
  return s;
}

export function buyCard(s, id, key) {
  const h = requireActive(s, id);
  const def = HERO_CARDS[key];
  if (!def || (def.hero && def.hero !== id)) fail('That card is not in this hero\'s market.');
  if (h.kills < def.cost) fail(`${def.name} costs ${def.cost} kills.`);
  h.kills -= def.cost; h.discard.push(card(s, key));
  log(s, `${HEROES[id].short} buys ${def.name} for ${def.cost} kills.`, 'loot');
  return s;
}
export function trainOut(s, id, uid) {
  const h = requireActive(s, id);
  if (h.kills < 3) fail('Training a card out costs 3 kills.');
  let c; const i = h.discard.findIndex((x) => x.uid === uid);
  if (i >= 0) c = h.discard.splice(i, 1)[0]; else c = takeFromHand(h, uid);
  h.kills -= 3; log(s, `${HEROES[id].short} trains ${HERO_CARDS[c.key].name} out of the deck.`);
  return s;
}

// Trade In Value: discard for no effect and draw another card. Does not count as a play.
// Helter Skelter (Decks_V1B supplemental): discard for no effect, shuffle the discard pile into the deck, draw two.
export function helterSkelter(s, id, uid) {
  const h = requireActive(s, id);
  const c = h.hand.find((x) => x.uid === uid);
  if (!c || !(heroCardDef(c).keywords || []).includes('Helter Skelter')) fail('That card has no Helter Skelter.');
  h.discard.push(takeFromHand(h, uid));
  withRng(s, (rng) => { h.deck = rng.shuffle([...h.deck, ...h.discard]); h.discard = []; drawCards(s, rng, h, 2); });
  log(s, `${HEROES[id].short} goes Helter Skelter with ${heroCardDef(c).name}: discard pile shuffled in, two cards drawn.`);
  return s;
}

export function tradeIn(s, id, uid) {
  const h = requireActive(s, id);
  const c = h.hand.find((x) => x.uid === uid);
  if (!c || !(heroCardDef(c).keywords || []).includes('Trade In Value')) fail('That card has no Trade In Value.');
  h.discard.push(takeFromHand(h, uid));
  withRng(s, (rng) => drawCards(s, rng, h, 1));
  log(s, `${HEROES[id].short} trades in ${heroCardDef(c).name}.`);
  return s;
}

// Play a card for its printed effect.
// params: { mode, target, targets, area, path, ally, extraDiscard }
export function playCard(s, id, uid, params = {}) {
  const h = requireActive(s, id);
  const c = h.hand.find((x) => x.uid === uid); if (!c) fail('That card is not in hand.');
  const def = heroCardDef(c);
  let impl = def.impl;
  if (params.cheapShot) { if (!(def.keywords || []).includes('Cheap Shot')) fail('No Cheap Shot on this card.'); impl = { kind: 'attack', base: 2, dice: 'str', range: 0, targets: 'one' }; }
  if (h.downed && !(impl.kind === 'basic' || impl.kind === 'move')) fail('A downed hero can only move, investigate, disarm or make a Basic attack.');
  if (h.snared && (impl.kind === 'move' || impl.kind === 'moveAttack' || (impl.kind === 'basic' && params.mode !== 'disarm'))) fail('Snared: no moving or Basic attacks this turn.');
  if (h.gear.includes('plateMail') && (def.type === 'Spell' || def.type === 'Skill')) fail('Plate Mail of Pandering: no Spell or Skill cards.');
  if (impl.kind === 'reduce' || impl.kind === 'negate' || impl.kind === 'takeCover') fail(`${def.name} is played in response to an attack roll.`);
  const was = h.area === 'distillery';
  spendPlay(s, h, def);
  takeFromHand(h, uid);
  try {
    resolveHeroCard(s, h, def, impl, params);
  } catch (e) { h.hand.push(c); if (countsTowardLimit(def)) h.played--; throw e; }
  h.discard.push(c);
  log(s, `${HEROES[id].short} plays ${def.name}.`, 'play');
  afterHeroAction(s, h, was);
  return s;
}

function resolveHeroCard(s, h, def, impl, p) {
  switch (impl.kind) {
    case 'basic':
      if (p.mode === 'move') return heroMove(s, h, [p.to], false, p);
      if (p.mode === 'attack') return heroAttack(s, h, def, impl.attack, p);
      if (p.mode === 'disarm') return disarm(s, h, p);
      return fail('Choose move, attack or disarm.');
    case 'attack': return heroAttack(s, h, def, impl, p);
    case 'move': {
      const path = p.path || [p.to];
      if (path.length > impl.areas) fail(`Move up to ${impl.areas} area(s).`);
      const ok = heroMove(s, h, path, impl.ignoreFight, p);
      if (impl.nextAttackBonus) h.nextAttackBonus += impl.nextAttackBonus;
      // Moved fewer areas than the card allows: the hero may keep going, one room at a time.
      if (ok && path.length < impl.areas && !h.downed && !s.result) h.moveLeft = { n: impl.areas - path.length, ignoreFight: !!impl.ignoreFight, card: def.name };
      return;
    }
    case 'moveAttack': {
      const path = p.path || (p.to ? [p.to] : []);
      if (path.length > impl.areas) fail(`Move up to ${impl.areas} area(s).`);
      if (path.length) heroMove(s, h, path, impl.ignoreFight, p);
      if (p.target && !s.pending) return heroAttack(s, h, def, impl.attack, p);
      return;
    }
    case 'revive': return reviveHero(s, h, p.ally, false);
    case 'portal': {
      const ally = s.heroes[p.ally]; if (!ally || ally.id === h.id) fail('Pick an ally.');
      if (p.direction === 'toAlly') { h.area = ally.area; enterArea(s, h, ally.area); } else { ally.area = h.area; enterArea(s, ally, h.area); }
      return;
    }
    case 'heal': {
      const t = s.heroes[p.ally || h.id];
      if (t.area !== h.area) fail('Heal someone in your area.');
      t.wounds = Math.max(0, t.wounds - impl.amount); log(s, `${HEROES[t.id].short} removes a wound.`); return;
    }
    case 'status': h.statuses[impl.status] = true; return;
    case 'pullAdjacent': {
      const c = s.creatures[p.target]; if (!c || distance(c.area, h.area) !== 1) fail('Target an enemy in an adjacent area.');
      moveCreature(s, c, h.area); if (impl.weaken) c.weaken = impl.weaken; return;
    }
    case 'spotWeakness': {
      const c = s.creatures[p.target]; if (!c || c.area !== h.area) fail('Target an enemy in your area.');
      const r = withRng(s, (rng) => rng.d6());
      const effects = ['rolls one fewer dice when attacking', 'takes one wound', 'cannot move out of a fight', 'plays one fewer cards per turn', 'cannot use skills', 'wild: choose any of the above'];
      c.weakness = r; log(s, `Spot Weakness rolls ${r}: ${CREATURES[c.type].name} ${effects[r - 1]}.`, 'roll');
      if (r === 2) applyWounds(s, c, 1, h, 'Spot Weakness');
      return;
    }
    case 'draw': withRng(s, (rng) => drawCards(s, rng, h, impl.amount)); return;
    case 'manual': log(s, `[Manual] ${def.name}: ${def.text} Resolve it with the manual tools.`, 'manual'); return;
    default: fail('This card cannot be played this way.');
  }
}

function heroMove(s, h, path, ignoreFight, p) {
  if (!path.length || path.some((x) => !x)) fail('Pick where to move.');
  if (!ignoreFight && inFight(s, h)) {
    if (!p.extraDiscard) fail('Leaving a fight costs a second discarded card.');
    h.discard.push(takeFromHand(h, p.extraDiscard));
  }
  return moveHero(s, h, path);
}

// Keep going with a move card that still has areas left (Charge: "move through up to two areas").
export function continueMove(s, id, to) {
  const h = requireActive(s, id);
  const ml = h.moveLeft; if (!ml || ml.n < 1) fail('No movement left.');
  if (s.pending || s.prompt) fail('Resolve the open roll or question first.');
  if (h.snared) fail('Snared: no moving this turn.');
  if (!ml.ignoreFight && inFight(s, h)) fail('Leaving a fight ends the move.');
  const was = h.area === 'distillery';
  const ok = moveHero(s, h, [to]);
  ml.n--; if (!ok || ml.n < 1 || h.downed) h.moveLeft = null;
  log(s, `${HEROES[id].short} keeps going with ${ml.card}.`, 'play');
  afterHeroAction(s, h, was);
  return s;
}
export function stopMove(s, id) { const h = s.heroes[id]; if (h) h.moveLeft = null; return s; }

function reviveHero(s, h, allyId, viaItem) {
  const ally = s.heroes[allyId];
  if (!ally || !ally.downed) fail('Pick a downed ally.');
  if (ally.area !== h.area) fail('The ally must be in your area.');
  if (!viaItem && inFight(s, h)) fail("you can't revive an ally while in a fight, and there's an awake enemy in your area (V1 Rules). Defeat it or move the fight first.");
  if (s.dm.blackSpot && !s.zones[s.dm.blackSpot].cleared) fail(`The Black Spot is on the ${s.dm.blackSpot} zone: no one can be revived until that zone is cleared.`);
  ally.downed = false; ally.wounds = woundCap(s, ally) - 1;
  log(s, `${HEROES[ally.id].short} is revived, with one wound to spare.`, 'story');
}

// ------------------------------------------------------------------ combat

export function diceCount(spec, str) {
  if (typeof spec === 'number') return spec;
  if (spec === 'str') return str;
  if (spec === 'str+1') return str + 1;
  if (spec === 'str-1') return str - 1;
  return str;
}

// Valid targets for an attack spec from a given area.
function inRange(s, fromArea, toArea, spec) {
  const r = spec.range ?? 0;
  if (spec.notOwnArea && fromArea === toArea) return false;
  if (spec.onlyAdjacent && distance(fromArea, toArea) !== 1) return false;
  if (r === 'los') return hasLOS(s, fromArea, toArea);
  if (r === 0) return fromArea === toArea;
  if (spec.noLOS) return distance(fromArea, toArea) <= r;
  return distance(fromArea, toArea) <= r && (r === 1 ? !!connectionBetween(fromArea, toArea) : true);
}

function heroAttack(s, h, def, spec, p) {
  if (spec.requiresAllyInArea && !heroesIn(s, h.area).some((x) => x.id !== h.id && !x.downed)) fail('Backstab needs an ally in your area.');
  if (spec.extraDiscard) { if (!p.extraDiscard) fail('Discard another card as an additional cost.'); h.discard.push(takeFromHand(h, p.extraDiscard)); }
  const str = statsOf(s, h).str;
  let dice = diceCount(spec.dice, str) + h.nextAttackBonus;
  h.nextAttackBonus = 0;
  if (spec.woundedBonus && h.wounds > 0) dice += spec.woundedBonus;
  for (const g of h.gear) { const m = GEAR[g].mod; if (m.extraDie === cardKeyOf(def)) dice++; if (m.extraDieAll) dice++; }
  if (spec.spell && s.dm.powers.includes('dampening')) dice--;
  // targets
  let targets = [];
  // an area attack dropped on a prop still hits the whole area (Thrash: all enemies + every prop)
  const areaWide = /allIn/.test(spec.targets || '');
  if (p.door || (p.prop && !areaWide)) {
    return attackObject(s, h, def, spec, p, dice);
  }
  if (spec.targets === 'allInArea') targets = creaturesIn(s, h.area);
  else if (spec.targets === 'allInOwnAndAdjacent') targets = liveCreatures(s).filter((c) => distance(h.area, c.area) <= 1 && hasLOS(s, h.area, c.area));
  else if (spec.targets === 'allInTargetArea' || spec.targets === 'allInTargetAndAdjacent') {
    if (!p.area || !inRange(s, h.area, p.area, spec)) fail('Pick a target area in range.');
    targets = spec.targets === 'allInTargetArea' ? creaturesIn(s, p.area) : liveCreatures(s).filter((c) => distance(p.area, c.area) <= 1);
  } else {
    const c = s.creatures[p.target];
    if (!c || c.dead) fail('Pick a target.');
    if (!inRange(s, h.area, c.area, spec)) fail('Target is out of range.');
    targets = [c];
  }
  if (spec.destroyProps) destroyProps(s, spec.targets === 'allInTargetArea' ? p.area : h.area, h, spec.targets === 'allInOwnAndAdjacent');
  if (!targets.length) { log(s, 'No enemies to hit.'); return; }
  // fully sized up (tier 3): one extra die when every target is of a mastered kind
  if (!investigationPaused(s) && s.variants.sizeUp === 'tiers' && targets.every((t) => ((s.sizeUp || {})[t.type] || 0) >= 3)) { dice++; log(s, `+1 die: the Heroes know the ${CREATURES[targets[0].type].name}'s weak spots.`); }
  rollAttack(s, { kind: 'hero', id: h.id }, targets.map((t) => ({ kind: 'creature', id: t.id })), { base: spec.base, dice, spell: !!spec.spell, ignoreHealth: !!spec.ignoreHealth, onHit: spec.onHit, onKill: spec.onKill, ifMovedDraw: spec.ifMovedDraw, extraSpecial: (def.keywords || []).includes('Extra Special'), cardName: def.name, thenMoveWithTargets: spec.thenMoveWithTargets });
}
const cardKeyOf = (def) => Object.keys(HERO_CARDS).find((k) => HERO_CARDS[k] === def);

function destroyProps(s, area, by, includeAdjacent = false) {
  for (const p of Object.values(s.props)) {
    if (p.destroyed || p.kind === 'chest' || p.kind === 'greatKeg') continue;
    if (p.area === area || (includeAdjacent && distance(area, p.area) === 1)) destroyProp(s, p, by);
  }
}
function destroyProp(s, p, by) {
  if (p.destroyed) return;
  p.destroyed = true;
  log(s, `A ${p.kind} in ${AREAS[p.area].name} is smashed.`);
  if (p.powder) explode(s, p, by);
}
// Black powder keg: 4 damage + 3 dice to every character in the area and adjacent areas. Destroy all props.
function explode(s, p, by) {
  log(s, 'KABOOM! The black powder keg explodes!', 'trap');
  const areas = Object.keys(AREAS).filter((a) => a === p.area || distance(a, p.area) === 1);
  const victims = [
    ...liveCreatures(s).filter((c) => areas.includes(c.area)).map((c) => ({ kind: 'creature', id: c.id })),
    ...Object.values(s.heroes).filter((h) => areas.includes(h.area) && !h.downed).map((h) => ({ kind: 'hero', id: h.id })),
  ];
  for (const q of Object.values(s.props)) if (!q.destroyed && areas.includes(q.area) && q.kind !== 'chest' && q.kind !== 'greatKeg') { q.destroyed = true; if (q.powder) log(s, 'The second powder keg goes up with it!', 'trap'); }
  if (victims.length) rollAttack(s, { kind: 'explosion', by: by ? (by.type ? { kind: 'creature', id: by.id } : { kind: 'hero', id: by.id }) : null }, victims, { base: 4, dice: 3, spell: false, cardName: 'Black powder explosion', noSpecial: true });
}

function attackObject(s, unit, def, spec, p, dice) {
  if (p.prop) {
    const pr = s.props[p.prop];
    if (!pr || pr.destroyed || !inRange(s, unit.area, pr.area, spec)) fail('Pick a prop in range.');
    destroyProp(s, pr, unit);
    return;
  }
  const d = s.doors[p.door]; const conn = CONNECTIONS.find((c) => c.id === p.door);
  if (!d || (conn.a !== unit.area && conn.b !== unit.area)) fail('Pick a door next to you.');
  if (!d.hidden && !d.locked) fail('That door is not barred.');
  const roll = withRng(s, (rng) => rollCombat(rng, dice, diceKey(s)));
  const dmg = (s.variants.defense === 'health' ? spec.base : 0) + skullTotal(roll);
  d.damage += dmg;
  log(s, `Attack on the door: ${dmg} damage (${d.damage}/${d.health}).`, 'roll');
  if (d.damage >= d.health) { d.hidden = false; d.locked = false; d.open = true; log(s, p.door === 'd-over-tres' ? 'The wet mortar crumbles, revealing the Treasure Room!' : 'The door bursts open!', 'story'); checkActivation(s); }
}

// Create a pending attack. Damage is not applied until resolveAttack() so defenders can respond.
function rollAttack(s, attacker, targets, opts) {
  const v = s.variants;
  withRng(s, (rng) => {
    let roll = rollCombat(rng, opts.dice, diceKey(s));
    const attUnit = attacker.kind === 'hero' ? s.heroes[attacker.id] : attacker.kind === 'creature' ? s.creatures[attacker.id] : null;
    const specialFace = opts.noSpecial || v.special === 'off' ? null : SPECIAL_DICE[v.special][rng.int(6)];
    const atkSpecial = attUnit && specialSucceeds(s, attUnit, specialFace, opts.extraSpecial) ? specialOf(s, attUnit, 'atk') : null;
    const notes = [];
    if (atkSpecial) {
      if (atkSpecial.key === 'bash') { roll = roll.map((f) => (f.skull ? f : COMBAT_DICE[diceKey(s)][rng.int(6)])); notes.push('Bash: rerolled non-skulls'); }
      if (atkSpecial.key === 'stumble') { roll = roll.map((f) => (f.skull && (v.stats === 'sep' || f.skull <= 2) ? COMBAT_DICE[diceKey(s)][rng.int(6)] : f)); notes.push('Stumble: rerolled skulls'); }
    }
    let skulls = skullTotal(roll);
    if (atkSpecial && atkSpecial.key === 'confuse') { const alt = nonSkullCount(roll); if (alt > skulls) { skulls = alt; notes.push('Confuse: counted the other faces'); } }
    const tgts = targets.map((t) => {
      const u = t.kind === 'hero' ? s.heroes[t.id] : s.creatures[t.id];
      const defSucc = specialSucceeds(s, u, specialFace) && !!specialOf(s, u, 'def');
      const entry = { ...t, defSpecial: defSucc ? specialOf(s, u, 'def') : null };
      if (v.defense === 'block_dodge') {
        const st = statsOf(s, u);
        entry.defenseRoll = opts.spell ? [] : rollCombat(rng, Math.max(0, st.speed - (u.weakness === 2 ? 1 : 0)), diceKey(s));
      } else if (v.defense === 'fort_roll') {
        const st = statsOf(s, u);
        entry.defenseRoll = rollCombat(rng, opts.spell ? st.int : st.fort, diceKey(s));
      }
      return entry;
    });
    // Swagger Dice: the attacker may reroll the blanks once (heroes and creatures; not explosions)
    const canSwagger = watchThis(s) ? attacker.kind === 'hero' : swaggerOn(s) && !!attUnit;
    s.pending = { attacker, targets: tgts, roll, skulls, base: opts.base, spell: opts.spell, ignoreHealth: opts.ignoreHealth, specialFace, atkSpecial, notes, opts, canSwagger, swaggered: false, faceplant: false };
    const who = attacker.kind === 'hero' ? HEROES[attacker.id].short : attacker.kind === 'creature' ? CREATURES[s.creatures[attacker.id].type].name : 'The explosion';
    log(s, `${who} attacks with ${opts.cardName}: rolls ${roll.map(faceShort).join(' ')}${specialFace != null ? ` | special die: ${specialFace}` : ''}${atkSpecial ? ` (${atkSpecial.name}!)` : ''}${notes.length ? ' | ' + notes.join('; ') : ''}`, 'roll');
  });
}
const faceShort = (f) => (f.skull ? `☠${f.skull}` : f.shield ? `⛨${f.shield}` : f.oops ? 'Oops' : '·');

// Swagger (once per attack): reroll every blank; skulls and Oopses stay. If the Oopses now outnumber the skulls
// (a tie is safe, Brent Dec 20), the attacker faceplants: the attack deals nothing. A hero's turn then ends and the
// DM draws a card; a creature skips its next activation and plays no more cards now.
export function swaggerAvailable(s) {
  const P = s.pending;
  return !!(P && P.canSwagger && !P.swaggered && P.roll.some(isBlank));
}
export function swagger(s) {
  const P = s.pending;
  if (!P) fail('No attack to reroll.');
  if (watchThis(s) && P.attacker.kind !== 'hero') fail('Only heroes can call Watch This!');
  if (!P.canSwagger) fail('Swagger is only part of Swagger Dice (⚙).');
  if (P.swaggered) fail('You can only reroll blanks once per attack.');
  if (!P.roll.some(isBlank)) fail('No blanks to reroll.');
  const originalOops = oopsTotal(P.roll);
  withRng(s, (rng) => { P.roll = P.roll.map((f) => (isBlank(f) ? COMBAT_DICE.swagger[rng.int(6)] : f)); });
  P.swaggered = true;
  P.skulls = skullTotal(P.roll);
  const oops = oopsTotal(P.roll);
  const who = P.attacker.kind === 'hero' ? HEROES[P.attacker.id].short : CREATURES[s.creatures[P.attacker.id].type].name;
  if (watchThis(s)) {
    P.faceplant = oops > originalOops;
    if (P.atkSpecial?.key === 'confuse') {
      P.notes = P.notes.filter((n) => !n.startsWith('Confuse:'));
      const other = nonSkullCount(P.roll);
      if (other > P.skulls) { P.skulls = other; P.notes.push('Confuse: counted the other faces'); }
    }
    log(s, `${who} calls Watch This! ${P.roll.map(faceShort).join(' ')}${P.faceplant ? ' · Faceplant! No damage.' : ''}`, 'roll');
    return s;
  }
  if (oops > P.skulls) { P.faceplant = true; log(s, `${who} swaggers: ${P.roll.map(faceShort).join(' ')}. ${oops} Oops against ${P.skulls} skull(s): FACEPLANT!`, 'roll'); }
  else log(s, `${who} swaggers: ${P.roll.map(faceShort).join(' ')}.`, 'roll');
  return s;
}

export function specialOf(s, u, which) {
  if (u.type) { const d = CREATURES[u.type]; const sp = which === 'atk' ? d.atkSpecial : d.defSpecial; return sp ? sp[s.variants.stats] : null; }
  return heroSpecials(s, u.id)[which];
}

// Preview damage for each pending target given defender choices (used by UI and resolve).
export function previewDamage(s, choices = {}) {
  const P = s.pending; if (!P) return [];
  const v = s.variants;
  return P.targets.map((t, i) => {
    const ch = choices[i] || {};
    const u = t.kind === 'hero' ? s.heroes[t.id] : s.creatures[t.id];
    const st = statsOf(s, u);
    if (P.faceplant) return { target: t, wounds: 0, healOne: false, parts: ['0 skulls', 'Faceplant'] };
    let raw = (v.defense === 'health' ? P.base || 0 : 0) + P.skulls;
    const parts = [v.defense === 'skulls' ? `${raw} skulls` : `${raw} damage`];
    let reduce = 0; let negate = false; let healOne = false;
    const attacker = P.attacker.kind === 'creature' ? s.creatures[P.attacker.id] : null;
    if (attacker && attacker.weaken) { reduce += attacker.weaken; parts.push(`-${attacker.weaken} taunted`); }
    if (attacker && attacker.weakness === 1) { /* handled in dice */ }
    if (t.defSpecial) {
      const k = t.defSpecial.key;
      if (k === 'guard') { reduce += 1; healOne = true; parts.push('-1 Guard'); }
      if (k === 'shrugoff') { if (v.stats === 'sep' && t.defenseRoll) { reduce += shieldTotal(t.defenseRoll); parts.push('Shrug Off: shields count double'); } else { reduce += 2; parts.push('-2 Shrug Off'); } }
      if (k === 'evade' && ch.evadeTo) { negate = true; parts.push('Evade'); }
      if (k === 'forcefield' && ch.forcefieldDiscard) { if (v.stats === 'sep' && t.defenseRoll) { reduce += t.defenseRoll.length - shieldTotal(t.defenseRoll); parts.push('Forcefield: all dice dodge'); } else { reduce += 1; parts.push('-1 Forcefield'); } }
    }
    for (const inst of ch.instants || []) {
      const def = cardDef(inst.card);
      const im = def.impl;
      if (im.kind === 'reduce') { reduce += im.amount; parts.push(`-${im.amount} ${def.name}`); }
      if (im.kind === 'negate') { negate = true; parts.push(def.name); }
      if (im.kind === 'takeCover' && Object.values(s.props).some((p) => p.area === u.area && !p.destroyed)) { negate = true; parts.push('Take Cover'); }
      if ((def.keywords || []).includes('Tuck and Roll') && im.kind !== 'reduce') { reduce += 1; parts.push('-1 Tuck and Roll'); }
    }
    if (!u.type) {
      for (const g of u.gear) { const m = GEAR[g].mod; if (m.physicalReduce && !P.spell) { reduce += m.physicalReduce; parts.push(`-${m.physicalReduce} ${GEAR[g].name}`); } if (m.magicReduce && P.spell) { reduce += m.magicReduce; parts.push(`-${m.magicReduce} ${GEAR[g].name}`); } }
      const troll = s.heroes.troll;
      if (troll.statuses.brickWall && troll.area === u.area) { negate = true; parts.push('Brick Wall'); }
      if (troll.statuses.meatShield && troll.area === u.area && u.id !== 'troll') { negate = true; parts.push('Meat Shield'); }
    }
    let soak = 0;
    if (v.defense === 'health') soak = P.ignoreHealth ? 0 : st.health;
    else if (v.defense === 'skulls') { soak = P.spell || P.ignoreHealth ? 0 : armourOf(s, u); if (soak) parts.push(`-${soak} Armour`); }
    else if (v.defense === 'block_dodge') {
      soak = P.spell ? st.int : st.fort;
      const dodge = t.defenseRoll ? t.defenseRoll.reduce((n, f) => n + (f.shield ? f.shield : (!f.skull && (COMBAT_DICE[diceKey(s)].every((x) => !x.shield) || (u.gear && u.gear.includes('highTail'))) ? 1 : 0)), 0) : 0;
      soak += dodge; if (dodge) parts.push(`-${dodge} dodge`);
    } else if (v.defense === 'fort_roll') {
      soak = t.defenseRoll ? t.defenseRoll.reduce((n, f) => n + (f.shield || (!f.skull && COMBAT_DICE[diceKey(s)].every((x) => !x.shield) ? 1 : 0)), 0) : 0;
      if (soak) parts.push(`-${soak} shields`);
    }
    if (v.defense === 'health' && soak) parts.push(`-${soak} ${P.ignoreHealth ? '' : 'Health'}`);
    if (v.defense === 'block_dodge') parts.push(`-${P.spell ? st.int : st.fort} ${P.spell ? 'Int' : 'block'}`);
    let wounds = negate ? 0 : Math.max(0, raw - reduce - soak);
    if (P.atkSpecial && P.atkSpecial.key === 'plunge' && !negate) { wounds += 1; parts.push('+1 Plunge'); }
    return { target: t, wounds, healOne, parts };
  });
}

// choices[i] = { evadeTo, forcefieldDiscard, instants: [{ owner: 'dm'|heroId, uid }] }
export function resolveAttack(s, choices = {}) {
  const P = s.pending; if (!P) fail('No attack to resolve.');
  // Defense choices selected before a failed push must never consume a card.
  if (P.faceplant && watchThis(s)) choices = {};
  // turn instant uids into cards for preview
  const norm = {};
  for (const [i, ch] of Object.entries(choices)) {
    if (!P.targets[i]) fail('Defence choice for an unknown target.');
    norm[i] = { ...ch, instants: (ch.instants || []).map((x) => {
      const owner = x.owner === 'dm' ? s.dm : s.heroes[x.owner];
      const c = owner.hand.find((y) => y.uid === x.uid); if (!c) fail('Instant not in hand.');
      return { ...x, card: c };
    }) };
  }
  const results = previewDamage(s, norm);
  // pay costs
  for (const [i, ch] of Object.entries(norm)) {
    for (const x of ch.instants) { const owner = x.owner === 'dm' ? s.dm : s.heroes[x.owner]; owner.discard.push(takeFromHand(owner, x.uid)); log(s, `${x.owner === 'dm' ? 'The Dungeon Master' : HEROES[x.owner].short} plays ${cardDef(x.card).name}.`, 'play'); }
    const t = P.targets[i];
    if (ch.forcefieldDiscard && t.kind === 'hero') { const h = s.heroes[t.id]; h.discard.push(takeFromHand(h, ch.forcefieldDiscard)); }
    if (ch.evadeTo && t.kind === 'hero' && t.defSpecial && t.defSpecial.key === 'evade') { const h = s.heroes[t.id]; stepCheck(s, h, h.area, ch.evadeTo); h.area = ch.evadeTo; enterArea(s, h, ch.evadeTo); }
  }
  s.pending = null;
  const attackerUnit = P.attacker.kind === 'hero' ? s.heroes[P.attacker.id] : P.attacker.kind === 'creature' ? s.creatures[P.attacker.id] : P.attacker.by ? (P.attacker.by.kind === 'hero' ? s.heroes[P.attacker.by.id] : s.creatures[P.attacker.by.id]) : null;
  let killedAny = false;
  for (const r of results) {
    const u = r.target.kind === 'hero' ? s.heroes[r.target.id] : s.creatures[r.target.id];
    if (r.healOne && u.wounds > 0) { u.wounds--; }
    const name = u.type ? CREATURES[u.type].name : HEROES[u.id].short;
    log(s, `${name}: ${r.parts.join(', ')} → ${r.wounds} wound(s).`, 'damage');
    if (u.type && P.attacker.kind === 'hero' && s.variants.defense === 'skulls' && !P.spell && !P.ignoreHealth && !u.dead) learn(s, u.type, 'armour', armourOf(s, u));
    const before = u.wounds;
    if (r.wounds > 0) {
      const killed = applyWounds(s, u, r.wounds, attackerUnit, P.opts.cardName, before === 0);
      if (killed) killedAny = true;
      if (u.type && !u.dead) {
        if (P.opts.onHit === 'poison') u.poisoned = true;
        if (P.opts.onHit === 'stun') u.stunned = true;
        if (P.opts.onHit === 'trip') u.tripped = true;
      }
      if (!u.type && P.attacker.kind === 'creature') {
        const sk = P.opts.onHit;
        if (sk === 'discard' && u.hand.length) { const c = u.hand.splice(withRng(s, (rng) => rng.int(u.hand.length)), 1)[0]; u.discard.push(c); log(s, `${HEROES[u.id].short} discards ${HERO_CARDS[c.key].name}.`); }
      }
    }
    if (u.type && P.opts.pullIn && !u.dead) {}
  }
  if (P.faceplant && !watchThis(s)) {
    if (P.attacker.kind === 'hero') {
      log(s, `${HEROES[P.attacker.id].short} faceplants: the turn ends and the Dungeon Master draws a card.`, 'story');
      dmDraw(s, 1);
    } else if (P.attacker.kind === 'creature') {
      const c = s.creatures[P.attacker.id];
      if (c && !c.dead) { c.stunned = true; log(s, `${CREATURES[c.type].name} faceplants: it skips its next activation.`, 'story'); }
      if (s.dm.active === P.attacker.id) s.dm.playsLeft = 0;
    }
  }
  if (!P.faceplant && P.atkSpecial && P.atkSpecial.key === 'rebound' && P.attacker.kind === 'hero' && P.spell && P.opts.dice > 1) {
    s.rebound = { heroId: P.attacker.id, dice: P.opts.dice - 1, base: P.base, cardName: P.opts.cardName };
    log(s, 'Rebound! Warren may cast the spell again with one fewer die at a new target.', 'roll');
  }
  if (P.attacker.kind === 'hero') {
    const h = s.heroes[P.attacker.id];
    if (killedAny && P.opts.onKill === 'draw') withRng(s, (rng) => drawCards(s, rng, h, 1));
    if (P.opts.ifMovedDraw && h.moved) withRng(s, (rng) => drawCards(s, rng, h, 1));
    if (P.opts.thenMoveWithTargets && P.opts.moveTo) {}
  }
  if (s.phase === 'dm' && P.opts.thenMove && P.attacker.kind === 'creature') {
    const c = s.creatures[P.attacker.id];
    if (P.opts.moveTo) moveCreature(s, c, P.opts.moveTo);
    // no area picked up front (phone UI): the DM now picks where the creature moves (Barge)
    else if (c && !c.dead && thenMoveOptions(s, c).length) { s.dm.thenMove = c.id; log(s, `${CREATURES[c.type].name} moves on: pick an adjacent area.`, 'dm'); }
  }
  if (s.phase === 'dm' && P.opts.pullIn && P.attacker.kind === 'creature') for (const t of P.targets) if (t.kind === 'hero') { const h = s.heroes[t.id]; h.area = s.creatures[P.attacker.id].area; log(s, `${HEROES[h.id].short} is dragged into ${AREAS[h.area].name}.`); }
  checkWin(s);
  if (P.faceplant && !watchThis(s) && P.attacker.kind === 'hero' && !s.result && s.phase === 'hero' && s.activeHero === P.attacker.id && !s.prompt && !s.pending) endHeroTurn(s, P.attacker.id, []);
  return s;
}

export function rebound(s, targetId) {
  const R = s.rebound; if (!R) fail('No rebound available.');
  const h = s.heroes[R.heroId]; const c = s.creatures[targetId];
  if (!c || c.dead || distance(h.area, c.area) > 3) fail('Pick a target within three areas.');
  s.rebound = null;
  rollAttack(s, { kind: 'hero', id: h.id }, [{ kind: 'creature', id: c.id }], { base: R.base, dice: R.dice, spell: true, cardName: `${R.cardName} (Rebound)`, noSpecial: true });
  return s;
}
export function skipRebound(s) { s.rebound = null; return s; }

// Returns true if the unit was killed or downed.
function applyWounds(s, u, n, by, why, wasFresh = false) {
  if (u.type) {
    if (u.dead) return false;
    if (u.asleep && u.id === 'dhg' && !s.flags.dhgAwake) wakeBoss(s);
    u.wounds += n;
    if (u.wounds >= woundCap(s, u)) {
      u.dead = true;
      log(s, `${CREATURES[u.type].name} is knocked out!`, 'kill');
      learn(s, u.type, 'health', woundCap(s, u));
      if (u.id === 'dhg') s.flags.dhgDefeated = true;
      if (by && !by.type) { by.kills++; log(s, `${HEROES[by.id].short} takes a kill (${by.kills}).`); }
      if (!watchThis(s) && wasFresh && by && !by.type) unflipSun(s, 'one-shot kill');
      checkZoneCleared(s, zoneOf(u.area), by);
      return true;
    }
    return false;
  }
  if (u.downed) return false;
  u.wounds += n;
  if (u.wounds >= woundCap(s, u)) {
    u.downed = true; u.wounds = woundCap(s, u);
    log(s, `${HEROES[u.id].short} is downed!`, 'kill');
    {
      s.dm.kos++;
      flipSun(s, s.variants.koFlips === 'one' ? 1 : HEROES[u.id].vp, `${HEROES[u.id].short} downed`, { kind: 'downed', hero: u.id });
      // a KO earns the DM a Dungeon Power card to hold and play later (root Notes.docx: "When the DM gets a kill, he draws a card from ... the global powers deck")
      const p = s.dm.powerDeck.shift();
      if (p) { (s.dm.powerHand = s.dm.powerHand || []).push(p); log(s, 'The Dungeon Master draws a Dungeon Power card.', 'dm'); }
    }
    if (Object.values(s.heroes).every((h) => h.downed)) tko(s);
    return true;
  }
  return false;
}

function tko(s) {
  if (s.result) return;
  s.dm.tkos++;
  log(s, 'TOTAL KNOCK OUT! The whole party is down.', 'kill');
  flipSun(s, 1, 'TKO', { kind: 'tko' });
  if (s.result) return;
  s.dm.powers = []; s.dm.powerHand = []; s.dm.blackSpot = null; // a TKO discards all Dungeon Power cards (Decks_V1 Proposed Rules)
  // Reset uncleared zones that are active, return heroes to the checkpoint.
  for (const [z, st] of Object.entries(s.zones)) {
    if (st.cleared || !st.active) continue;
    st.active = false;
    for (const e of ENEMIES) if (zoneOf(e.area) === z) { s.creatures[e.id] = newCreature(e); if (e.id === 'dhg' || e.id === 'me-dist') s.creatures[e.id].asleep = !s.flags.dhgAwake ? true : false; }
  }
  for (const id of Object.keys(s.creatures)) if (s.creatures[id].summoned) delete s.creatures[id];
  for (const h of Object.values(s.heroes)) { h.downed = false; h.wounds = 0; h.area = s.checkpoint; h.poisoned = false; h.skipNext = false; }
  s.pending = null; s.activeHero = null; s.dm.active = null;
  s.dm.thenMove = null;
  if (sharedDM(s)) Object.assign(s.dm, { fatigued: null, nextFatigue: null, excess: 0, activatedThisPhase: [] });
  s.phase = 'hero'; s.acted = [];
  log(s, `The Heroes regroup in ${AREAS[s.checkpoint].name}. The zone that beat them resets.`, 'story');
  checkActivation(s);
}

function checkZoneCleared(s, z, by) {
  const st = s.zones[z];
  if (st.cleared || creaturesInZone(s, z).length) return;
  st.cleared = true;
  const heroHere = Object.values(s.heroes).find((h) => zoneOf(h.area) === z && !h.downed);
  if (heroHere) s.checkpoint = heroHere.area;
  log(s, `The ${z} zone is cleared.`, 'dm');
  if (s.dm.blackSpot === z) { s.dm.blackSpot = null; s.dm.powers = s.dm.powers.filter((p) => p !== 'blackSpot'); log(s, 'The Black Spot lifts: heroes can be revived again.', 'dm'); }
  if (s.variants.zoneClearHeals === 'on') for (const h of Object.values(s.heroes)) if (!h.downed) h.wounds = 0;
}

function checkWin(s) {
  if (s.result) return;
  const dhg = s.creatures.dhg;
  if (dhg && s.flags.dhgDefeated && creaturesInZone(s, 'blue').length === 0) {
    const winner = Object.values(s.heroes).find((h) => h.area === 'distillery' && !h.downed) || Object.values(s.heroes)[0];
    winner.gear.push('cuirass');
    endGame(s, 'heroes', WIN_TEXT.fight, 'fight');
  }
}

// ------------------------------------------------------------------ DM actions

function activeCreature(s) {
  if (s.result) fail('The game is over.');
  if (s.pending) fail('Resolve the open roll first.');
  if (s.phase !== 'dm' || !s.dm.active) fail('Activate a creature first.');
  if (s.dm.thenMove) fail('Finish the move first.');
  if (sharedDM(s) && !creatureCanAct(s, s.creatures[s.dm.active])) fail('This creature cannot act here.');
  if (s.dm.playsLeft <= 0) fail('This creature has played all its cards.');
  return s.creatures[s.dm.active];
}

// params: { to, target, area, moveTo }
export function dmPlayCard(s, uid, params = {}) {
  if (s.dm.thenMove) fail('Finish the move first: pick an adjacent area.');
  const c = activeCreature(s);
  const cd = s.dm.hand.find((x) => x.uid === uid); if (!cd) fail('Card not in hand.');
  const def = DM_CARDS[cd.key];
  if (def.type === 'Instant' && !(def.impl.orNextAttackBonus && params.digIn)) fail(`${def.name} is played in response to an attack.`);
  takeFromHand(s.dm, uid);
  try {
    dmResolve(s, c, def, params);
  } catch (e) { s.dm.hand.push(cd); throw e; }
  s.dm.discard.push(cd); spendDmAction(s, c);
  log(s, `${CREATURES[c.type].name} plays ${def.name}.`, 'play');
  return s;
}

// Any card can be discarded to move one area (V1 Rules applies to all players).
export function dmDiscardMove(s, uid, to, extraUid) {
  const c = activeCreature(s);
  const cd = takeFromHand(s.dm, uid); s.dm.discard.push(cd);
  if (inFight(s, c)) { if (!extraUid) { s.dm.hand.push(s.dm.discard.pop()); fail('Leaving a fight costs a second card.'); } s.dm.discard.push(takeFromHand(s.dm, extraUid)); }
  try { moveCreature(s, c, to); } catch (e) { s.dm.hand.push(s.dm.discard.pop()); throw e; }
  spendDmAction(s, c);
  log(s, `${CREATURES[c.type].name} moves to ${AREAS[to].name}.`);
  return s;
}

function dmResolve(s, c, def, p) {
  const im = def.impl;
  const d = CREATURES[c.type];
  if (im.kind === 'reduce' && p.digIn) { c.digIn += im.orNextAttackBonus; return; }
  if (im.kind === 'move') {
    const path = p.path || [p.to];
    if (path.length > im.areas) fail(`Move up to ${im.areas} area(s).`);
    if (!im.ignoreFight && inFight(s, c)) { if (!p.extraDiscard) fail('Leaving a fight costs a second card.'); s.dm.discard.push(takeFromHand(s.dm, p.extraDiscard)); }
    for (const to of path) moveCreature(s, c, to);
    return;
  }
  if (im.kind === 'attack') return creatureAttack(s, c, { ...im, range: d.reach ? 1 : 0, dice: statsOf(s, c).str, strDice: true }, def.name, p);
  if (im.kind === 'slot') {
    const sk = d.skills[im.slot];
    if (!sk) { log(s, `${d.name} has no Slot ${im.slot + 1} skill, so it plays as a basic Attack.`); return creatureAttack(s, c, { base: 2, dice: statsOf(s, c).str, range: d.reach ? 1 : 0, strDice: true }, 'Attack', p); }
    if (c.weakness === 5) fail('Spot Weakness: this creature cannot use skills.');
    return creatureSkill(s, c, sk, p);
  }
  fail('Cannot play that card.');
}

function creatureSkill(s, c, sk, p) {
  switch (sk.kind) {
    case 'attack': {
      const spec = { ...sk };
      if (sk.name === 'Bow Shot') spec.dice = sk.dice + c.takeAim;
      return creatureAttack(s, c, spec, sk.name, p);
    }
    case 'pursue': {
      const h = s.heroes[p.target];
      if (!h || !hasLOS(s, c.area, h.area)) fail('The hound needs line of sight to its target.');
      if (h.area !== c.area) moveCreature(s, c, h.area);
      log(s, `${CREATURES[c.type].name} pursues ${HEROES[h.id].short}.`);
      return;
    }
    case 'whip': {
      const t = s.creatures[p.target];
      if (!t || t.type !== 'hound' || t.dead) fail('Target a Wolf Hound.');
      t.strBonus += 1; log(s, `Crack! The Wolf Hound's strength rises to ${statsOf(s, t).str}.`); return;
    }
    case 'lasso': {
      const h = s.heroes[p.target];
      if (!h || distance(c.area, h.area) > 2 || !hasLOS(s, c.area, h.area) && distance(c.area, h.area) === 1 || distance(c.area, h.area) === 0) fail('Target a hero one or two areas away, in line of sight.');
      const step = Object.keys(AREAS).find((a) => connectionBetween(h.area, a) && distance(a, c.area) < distance(h.area, c.area) && canPass(s, connectionBetween(h.area, a)));
      if (step) { h.area = step; log(s, `${HEROES[h.id].short} is lassoed into ${AREAS[step].name}!`); checkActivation(s); }
      return;
    }
    case 'snare': {
      const h = s.heroes[p.target]; if (!h || h.area !== c.area) fail('Target a hero in your area.');
      h.snared = true; log(s, `${HEROES[h.id].short} is snared: no moving or Basic attacks next turn.`); return;
    }
    case 'takeAim': c.takeAim++; log(s, 'The Hunter takes aim (+1 die on the next Bow Shot).'); return;
    default: fail('Unknown skill.');
  }
}

function creatureAttack(s, c, spec, name, p) {
  let dice = (typeof spec.dice === 'number' ? spec.dice : statsOf(s, c).str) + c.digIn;
  if ((spec.strDice || typeof spec.dice !== 'number') && !p.door && !p.prop) learn(s, c.type, 'str', statsOf(s, c).str);
  c.digIn = 0;
  if (c.weakness === 1) dice--;
  if (spec.requires === 'snared') { const h = s.heroes[p.target]; if (!h || !h.snared) fail('Only against a snared hero.'); }
  let targets;
  if (p.door || (p.prop && !/allIn/.test(spec.targets || ''))) return attackObject(s, c, { name }, spec, p, dice);
  if (spec.targets === 'allInArea') targets = heroesIn(s, c.area).filter((h) => !h.downed);
  else if (spec.targets === 'allInTargetArea') {
    if (!p.area || distance(c.area, p.area) !== 1 || !hasLOS(s, c.area, p.area)) fail('Pick an adjacent area in line of sight.');
    targets = heroesIn(s, p.area).filter((h) => !h.downed);
  } else {
    const h = s.heroes[p.target]; if (!h || h.downed) fail('Pick a standing hero.');
    const r = spec.range ?? 0;
    const ok = r === 'los' ? hasLOS(s, c.area, h.area) && !(spec.notOwnArea && h.area === c.area) : spec.onlyAdjacent ? distance(c.area, h.area) === 1 && hasLOS(s, c.area, h.area) : distance(c.area, h.area) <= r && hasLOS(s, c.area, h.area);
    if (!ok) fail('Target is out of range.');
    targets = [h];
  }
  if (spec.destroyProps) destroyProps(s, c.area, c);
  if (!targets.length) { log(s, 'No heroes to hit.'); return; }
  rollAttack(s, { kind: 'creature', id: c.id }, targets.map((h) => ({ kind: 'hero', id: h.id })), { base: spec.base, dice, spell: false, cardName: name, onHit: spec.onHit, thenMove: spec.thenMove, moveTo: p.moveTo, pullIn: spec.pullIn });
}

// ------------------------------------------------------------------ manual tools (the person is the referee)

export function manual(s, action) {
  const { op } = action;
  const pickUnit = () => { const u = s.heroes[action.id] || s.creatures[action.id]; if (!u) fail('Pick a hero or creature first.'); return u; };
  if ((op === 'kills' || op === 'draw') && action.owner !== 'dm' && !s.heroes[action.id ?? action.owner]) fail('Pick a hero first.');
  if (op === 'door' && !s.doors[action.id]) fail('Pick a door first.');
  if (op === 'activateZone' && !s.zones[action.zone]) fail('Pick a zone first.');
  if (op === 'move' && !AREAS[action.to]) fail('Pick an area first.');
  if (op === 'wound') { const u = pickUnit(); if (action.delta > 0) applyWounds(s, u, action.delta, null, 'manual'); else { u.wounds = Math.max(0, u.wounds + action.delta); if (u.downed && u.wounds < woundCap(s, u)) u.downed = false; } }
  else if (op === 'move') { const u = pickUnit(); u.area = action.to; checkActivation(s); }
  else if (op === 'kills') { s.heroes[action.id].kills = Math.max(0, s.heroes[action.id].kills + action.delta); }
  else if (op === 'door') { const d = s.doors[action.id]; Object.assign(d, action.set); checkActivation(s); }
  else if (op === 'wake') wakeBoss(s);
  else if (op === 'activateZone') { s.zones[action.zone].active = true; }
  else if (op === 'draw') { if (action.owner === 'dm') dmDraw(s, 1); else withRng(s, (rng) => drawCards(s, rng, s.heroes[action.owner], 1)); }
  else if (op === 'discard') { const o = action.owner === 'dm' ? s.dm : s.heroes[action.owner]; o.discard.push(takeFromHand(o, action.uid)); }
  else fail('Unknown manual op');
  log(s, `[Manual] ${op} ${JSON.stringify(action)}`, 'manual');
  return s;
}

// ------------------------------------------------------------------ dispatcher

// Any other hero or DM action ends a move that still had areas left.
const KEEPS_MOVE = new Set(['continueMove', 'answerPrompt', 'resolveAttack', 'rebound', 'skipRebound', 'manual']);
export function act(s, a) {
  if (!KEEPS_MOVE.has(a.type)) for (const h of Object.values(s.heroes)) h.moveLeft = null;
  switch (a.type) {
    case 'continueMove': return continueMove(s, a.hero, a.to);
    case 'stopMove': return stopMove(s, a.hero);
    case 'startHeroTurn': return startHeroTurn(s, a.hero);
    case 'playCard': return playCard(s, a.hero, a.uid, a.params);
    case 'discardFor': return discardFor(s, a.hero, a.uid, a.purpose, a.params);
    case 'tradeIn': return tradeIn(s, a.hero, a.uid);
    case 'helterSkelter': return helterSkelter(s, a.hero, a.uid);
    case 'endHeroTurn': return endHeroTurn(s, a.hero, a.discard || []);
    case 'answerPrompt': return answerPrompt(s, a.index);
    case 'resolveAttack': return resolveAttack(s, a.choices || {});
    case 'swagger': return swagger(s);
    case 'rebound': return rebound(s, a.target);
    case 'skipRebound': return skipRebound(s);
    case 'buyCard': return buyCard(s, a.hero, a.key);
    case 'trainOut': return trainOut(s, a.hero, a.uid);
    case 'useConsumable': return useConsumable(s, a.hero, a.key, a.params);
    case 'dmTrim': return dmTrim(s, a.uid);
    case 'dmActivate': return dmActivate(s, a.creature);
    case 'dmPlayCard': return dmPlayCard(s, a.uid, a.params);
    case 'dmDiscardMove': return dmDiscardMove(s, a.uid, a.to, a.extra);
    case 'dmEndActivation': return dmEndActivation(s);
    case 'dmThenMove': return dmThenMove(s, a.to);
    case 'dmEndPhase': return dmEndPhase(s);
    case 'dmSummon': return dmSummon(s, a.area);
    case 'dmPlayPower': return dmPlayPower(s, a.key, a.params);
    case 'manual': return manual(s, a);
    default: fail(`Unknown action ${a.type}`);
  }
}
