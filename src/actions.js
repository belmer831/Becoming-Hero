// What a hero's cards can do at a spot on the map, and how the phone UI presents it.
// Pure rules over the game state (no DOM), so it can be unit tested.
import { act } from './engine.js';
import { HERO_CARDS } from './data/cards.js';
import { HEROES, CREATURES } from './data/units.js';
import { AREAS, CONNECTIONS } from './data/cellars.js';

const adjOf = (from) => CONNECTIONS.filter((c) => c.a === from || c.b === from).map((c) => (c.a === from ? c.b : c.a));
function twoStepPath(from, to) {
  for (const mid of adjOf(from)) if (adjOf(mid).includes(to)) return [mid, to];
  return null;
}
// Try an action on a copy of the state: null if it is legal, else the rule's message.
export function trialAct(s, action) {
  const copy = JSON.parse(JSON.stringify(s));
  try { act(copy, action); return null; } catch (e) { return e.message || 'Not allowed'; }
}
export const needsExtra = (msg) => /second (discarded )?card|additional cost|another card/i.test(msg || '');

// tap: { kind: 'area'|'door'|'creature'|'prop'|'hero'|'self', ... }
// uid: only this card; armed: the card the player has picked up (ignored when uid is given).
export function optionsAt(s, tap, { uid = null, armed = null, nameOf = (dest) => AREAS[dest].name } = {}) {

  const st = s; const id = st.activeHero; const hero = st.heroes[id]; const out = [];
  const P = (uid, params) => ({ type: 'playCard', hero: id, uid, params });
  const D = (uid, purpose, params) => ({ type: 'discardFor', hero: id, uid, purpose, params });
  const add = (c, group, label, act) => out.push({ c, group, label, act });
  let dest = tap.kind === 'area' ? tap.area : null;
  if (tap.kind === 'door') { const c = CONNECTIONS.find((x) => x.id === tap.door); dest = c.a === hero.area ? c.b : c.b === hero.area ? c.a : null; }
  for (const c of hero.hand) {
    const def = HERO_CARDS[c.key]; const k = def.impl.kind;
    const attacky = k === 'attack' || k === 'moveAttack' || (def.keywords || []).includes('Cheap Shot');
    if (dest && dest !== hero.area) {
      const adj = adjOf(hero.area).includes(dest);
      const path = adj ? [dest] : twoStepPath(hero.area, dest);
      const nm = nameOf(dest, hero.area);
      if (k === 'basic' && adj) add(c, 'play', `Move to ${nm}`, P(c.uid, { mode: 'move', to: dest }));
      if ((k === 'move' || k === 'moveAttack') && path && path.length <= def.impl.areas) add(c, 'play', `Move to ${nm}`, P(c.uid, { to: path[0], path }));
      if (adj) add(c, 'discard', `Discard to move to ${nm}`, D(c.uid, 'move', { to: dest }));
      if (adj) add(c, 'discard', `Discard to investigate ${nm}`, D(c.uid, 'investigate', { area: dest }));
    }
    if (tap.door || tap.kind === 'door') {
      const door = tap.door; const dc = CONNECTIONS.find((x) => x.id === door);
      const far = dc.a === hero.area ? dc.b : dc.b === hero.area ? dc.a : dc.b;
      const dn = `Attack the door to ${nameOf(far, hero.area)}`;
      if (k === 'basic') add(c, 'play', dn, P(c.uid, { mode: 'attack', door }));
      if (k === 'attack') add(c, 'play', dn, P(c.uid, { door }));
    }
    if ((tap.kind === 'area' && tap.area === hero.area) || tap.kind === 'self') {
      if (k === 'basic') add(c, 'play', 'Disarm a trap here', P(c.uid, { mode: 'disarm' }));
      add(c, 'discard', `Discard to investigate ${AREAS[hero.area].name}`, D(c.uid, 'investigate', {}));
      add(c, 'discard', 'Discard to disarm a trap here', D(c.uid, 'disarm', {}));
      if (hero.area === 'distillery' && !st.flags.beardBy) add(c, 'discard', "Discard to snip the Honor Guard's beard", D(c.uid, 'snip', {}));
      if (k === 'attack' && /allIn/.test(def.impl.targets || '')) add(c, 'play', `${def.name} the room`, P(c.uid, { area: hero.area }));
      if (['status', 'draw', 'manual'].includes(k) || (k === 'heal')) add(c, 'play', `Play ${def.name}`, P(c.uid, { ally: id }));
    }
    if (tap.kind === 'creature') {
      const cr = st.creatures[tap.id]; const nm = CREATURES[cr.type].name;
      if (k === 'basic') add(c, 'play', `Attack the ${nm}`, P(c.uid, { mode: 'attack', target: tap.id, area: cr.area }));
      if (k === 'attack' || k === 'moveAttack') add(c, 'play', `${def.name}: the ${nm}`, P(c.uid, { target: tap.id, area: cr.area }));
      if ((def.keywords || []).includes('Cheap Shot')) add(c, 'play', `Cheap Shot the ${nm}`, P(c.uid, { target: tap.id, cheapShot: true }));
      if (k === 'pullAdjacent' || k === 'spotWeakness') add(c, 'play', `${def.name}: the ${nm}`, P(c.uid, { target: tap.id }));
      add(c, 'discard', `Discard to size up the ${nm}`, D(c.uid, 'investigate', { creature: tap.id }));
      void attacky;
    }
    if (tap.kind === 'prop') {
      const pr = st.props[tap.id];
      if (k === 'basic') add(c, 'play', `Smash the ${pr.kind}`, P(c.uid, { mode: 'attack', prop: tap.id, area: pr.area }));
      if (k === 'attack') add(c, 'play', `${def.name}: the ${pr.kind}`, P(c.uid, { prop: tap.id, area: pr.area }));
    }
    if (tap.kind === 'hero' && tap.id !== id) {
      const nm = HEROES[tap.id].short;
      if (k === 'revive') add(c, 'play', `Revive ${nm}`, P(c.uid, { ally: tap.id }));
      if (k === 'heal') add(c, 'play', `Heal ${nm}`, P(c.uid, { ally: tap.id }));
      if (k === 'portal') { add(c, 'play', `Bring ${nm} to you`, P(c.uid, { ally: tap.id, direction: 'toMe' })); add(c, 'play', `Go to ${nm}`, P(c.uid, { ally: tap.id, direction: 'toAlly' })); }
    }
  }
  // keep the legal ones; flag the ones that only need an extra discard
  const legal = []; let why = ''; const seen = new Set();
  for (const o of out) {
    const key = `${o.c.key}|${o.label}`; if (seen.has(key)) continue;
    if (uid != null ? o.c.uid !== uid : (armed && o.c.uid !== armed)) continue;
    const err = trialAct(st, o.act);
    if (!err) { legal.push(o); seen.add(key); }
    else if (needsExtra(err)) { legal.push({ ...o, extra: true }); seen.add(key); }
    else if (!why) why = err;
  }
  return { options: collapseOptions(legal), why };
}

// The verb a player would call an option: what shows on the action pill.
export function optionVerb(o) {
  const a = o.act; const def = HERO_CARDS[o.c.key];
  if (a.type === 'discardFor') return { move: 'Move', investigate: a.params.creature ? 'Size up' : 'Investigate', disarm: 'Disarm', snip: 'Snip the beard' }[a.purpose] || 'Discard';
  const p = a.params || {}; const k = def.impl.kind;
  if (p.mode === 'move') return 'Move';
  if (p.mode === 'disarm') return 'Disarm';
  if (p.mode === 'attack' || p.cheapShot) return 'Attack';
  if ((k === 'attack' || k === 'moveAttack') && (p.target || p.prop || p.door || p.area)) return 'Attack';
  if (k === 'move' || k === 'moveAttack') return 'Move';
  if (k === 'portal') return p.direction === 'toAlly' ? 'Go to ally' : 'Bring ally here';
  return def.name;
}

// One card, one verb: when a card can do the same thing by playing it or by discarding it,
// keep only the play (its primary use). The discard stays when the play is not legal.
export function collapseOptions(opts) {
  const played = new Set(opts.filter((o) => o.group === 'play').map((o) => o.c.uid + '|' + optionVerb(o)));
  return opts.filter((o) => o.group === 'play' || !played.has(o.c.uid + '|' + optionVerb(o)));
}

// After a card is dropped on a spot: one possible action runs at once, more open the radial menu.
export function releasePlan(opts) {
  if (!opts.length) return { kind: 'none' };
  if (opts.length === 1) return { kind: 'auto', option: opts[0] };
  return { kind: 'menu', options: opts };
}

// How long the Sun deck stays up after its cards land before moving on by itself (ms).
export const SUN_HOLD = { normal: 1050, knockout: 1700 };
// then the stage fades out over this long (ms)
export const SUN_FADE = 300;
export function sunHoldMs(events) {
  const last = events[events.length - 1];
  return last && (last.kind === 'downed' || last.kind === 'tko') ? SUN_HOLD.knockout : SUN_HOLD.normal;
}
