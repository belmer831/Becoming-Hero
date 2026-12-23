// What a hero's cards can do at a spot on the map, and how the phone UI presents it.
// Pure rules over the game state (no DOM), so it can be unit tested.
import { act, investigationPaused } from './engine.js';
import { HERO_CARDS, DM_CARDS } from './data/cards.js';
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
      if (adj && !investigationPaused(st) && st.variants.investigateRange !== 'here') add(c, 'discard', `Discard to investigate ${nm}`, D(c.uid, 'investigate', { area: dest }));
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
      if (!investigationPaused(st)) add(c, 'discard', `Discard to investigate ${AREAS[hero.area].name}`, D(c.uid, 'investigate', {}));
      add(c, 'discard', 'Discard to disarm a trap here', D(c.uid, 'disarm', {}));
      if (hero.area === 'distillery' && !st.flags.beardBy) add(c, 'discard', "Discard to snip the Honor Guard's beard", D(c.uid, 'snip', {}));
      if (k === 'attack' && /allIn/.test(def.impl.targets || '')) add(c, 'play', `${def.name} the room`, P(c.uid, { area: hero.area }));
      if (['status', 'draw', 'manual'].includes(k) || (k === 'heal')) add(c, 'play', `Play ${def.name}`, P(c.uid, { ally: id }));
    }
    if (tap.kind === 'creature') {
      const cr = st.creatures[tap.id]; const nm = CREATURES[cr.type].name;
      if (k === 'basic') add(c, 'play', `Attack the ${nm}`, P(c.uid, { mode: 'attack', target: tap.id, area: cr.area }));
      if ((k === 'attack' && !/allIn/.test(def.impl.targets || '')) || k === 'moveAttack') add(c, 'play', `${def.name}: the ${nm}`, P(c.uid, { target: tap.id, area: cr.area }));
      if (k === 'attack' && /allIn/.test(def.impl.targets || '') && (/Target/.test(def.impl.targets) || cr.area === hero.area)) add(c, 'play', cr.area === hero.area ? `${def.name} the room` : `${def.name}: ${AREAS[cr.area].name}`, P(c.uid, { target: tap.id, area: cr.area }));
      if ((def.keywords || []).includes('Cheap Shot')) add(c, 'play', `Cheap Shot the ${nm}`, P(c.uid, { target: tap.id, cheapShot: true }));
      if (k === 'pullAdjacent' || k === 'spotWeakness') add(c, 'play', `${def.name}: the ${nm}`, P(c.uid, { target: tap.id }));
      if (!investigationPaused(st)) add(c, 'discard', `Discard to size up the ${nm}`, D(c.uid, 'investigate', { creature: tap.id }));
      void attacky;
    }
    if (tap.kind === 'prop') {
      const pr = st.props[tap.id];
      if (k === 'basic') add(c, 'play', `Smash the ${pr.kind}`, P(c.uid, { mode: 'attack', prop: tap.id, area: pr.area }));
      const tg = def.impl.targets || '';
      if (k === 'attack' && !/allIn/.test(tg)) add(c, 'play', `${def.name}: the ${pr.kind}`, P(c.uid, { prop: tap.id, area: pr.area }));
      // area attacks (Thrash) hit the whole room, not just the prop they were dropped on
      if (k === 'attack' && /allIn/.test(tg) && (/Target/.test(tg) || pr.area === hero.area)) add(c, 'play', pr.area === hero.area ? `${def.name} the room` : `${def.name}: ${AREAS[pr.area].name}`, P(c.uid, { area: pr.area }));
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
  if (o.verb) return o.verb;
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

// ---------------------------------------------------------------- the Dungeon Master's options
// The activated creature's cards dropped on a spot. Same shape as the heroes' options; each carries its verb.
// A move out of a fight that needs a second card gets the first other card in hand as that extra discard.
export function dmOptionsAt(s, tap, { uid = null } = {}) {
  const cr = s.dm && s.dm.active && s.creatures[s.dm.active];
  if (!cr) return { options: [], why: '' };
  const d = CREATURES[cr.type]; const out = [];
  const add = (c, group, verb, label, act) => out.push({ c, group, verb, label, act });
  const P = (u, params) => ({ type: 'dmPlayCard', uid: u, params });
  const dest = tap.kind === 'area' ? tap.area : null;
  const self = tap.kind === 'self' || (tap.kind === 'area' && tap.area === cr.area) || (tap.kind === 'creature' && tap.id === cr.id);
  for (const c of s.dm.hand) {
    if (uid != null && c.uid !== uid) continue;
    const def = DM_CARDS[c.key]; const im = def.impl;
    const sk = im.kind === 'slot' ? d.skills[im.slot] || null : null;
    const atk = im.kind === 'attack' || (im.kind === 'slot' && (!sk || sk.kind === 'attack'));
    const atkName = sk ? sk.name : def.name.replace('Attack - ', '');
    if (tap.kind === 'hero') {
      const nm = HEROES[tap.id].short;
      if (atk && !(sk && /allIn/.test(sk.targets || ''))) add(c, 'play', atkName, `${atkName}: ${nm}`, P(c.uid, { target: tap.id, area: s.heroes[tap.id].area }));
      if (atk && sk && sk.targets === 'allInTargetArea') add(c, 'play', atkName, `${atkName}: ${AREAS[s.heroes[tap.id].area].name}`, P(c.uid, { area: s.heroes[tap.id].area }));
      if (sk && ['lasso', 'snare', 'pursue'].includes(sk.kind)) add(c, 'play', sk.name, `${sk.name}: ${nm}`, P(c.uid, { target: tap.id }));
    }
    if (tap.kind === 'creature' && !self && sk && sk.kind === 'whip') add(c, 'play', sk.name, `${sk.name}: ${CREATURES[s.creatures[tap.id].type].name}`, P(c.uid, { target: tap.id }));
    if (dest && dest !== cr.area) {
      const adj = adjOf(cr.area).includes(dest); const path = adj ? [dest] : twoStepPath(cr.area, dest);
      if (im.kind === 'move' && path && path.length <= im.areas) add(c, 'play', 'Move', `${def.name} to ${AREAS[dest].name}`, P(c.uid, { to: path[0], path }));
      if (adj) add(c, 'discard', 'Move', `Discard to move to ${AREAS[dest].name}`, { type: 'dmDiscardMove', uid: c.uid, to: dest });
      if (atk && sk && sk.targets === 'allInTargetArea') add(c, 'play', atkName, `${atkName}: ${AREAS[dest].name}`, P(c.uid, { area: dest }));
    }
    if (self) {
      if (sk && sk.kind === 'takeAim') add(c, 'play', sk.name, sk.name, P(c.uid, {}));
      if (atk && sk && sk.targets === 'allInArea') add(c, 'play', atkName, `${atkName}: everyone here`, P(c.uid, {}));
      if (im.kind === 'reduce' && im.orNextAttackBonus) add(c, 'play', 'Dig in', 'Dig in (+2 dice on the next attack)', P(c.uid, { digIn: true }));
    }
    if (tap.kind === 'prop' && atk && !(sk && /allIn/.test(sk.targets || ''))) add(c, 'play', 'Smash', `${atkName}: the ${s.props[tap.id].kind}`, P(c.uid, { prop: tap.id }));
    if (tap.kind === 'prop' && atk && sk && sk.targets === 'allInArea' && s.props[tap.id].area === cr.area) add(c, 'play', atkName, `${atkName}: everyone here`, P(c.uid, {}));
  }
  const legal = []; let why = ''; const seen = new Set();
  for (const o of out) {
    const key = `${o.c.uid}|${o.label}`; if (seen.has(key)) continue;
    let err = trialAct(s, o.act);
    if (err && needsExtra(err)) {
      const other = s.dm.hand.find((x) => x.uid !== o.c.uid);
      if (other) {
        const act = o.act.type === 'dmDiscardMove' ? { ...o.act, extra: other.uid } : { ...o.act, params: { ...o.act.params, extraDiscard: other.uid } };
        const err2 = trialAct(s, act);
        if (!err2) { legal.push({ ...o, act, label: `${o.label} (also discards ${DM_CARDS[other.key].name})`, extraCard: other.uid }); seen.add(key); continue; }
        err = err2;
      }
    }
    if (!err) { legal.push(o); seen.add(key); } else if (!why) why = err;
  }
  return { options: collapseOptions(legal), why };
}

// The text a DM card shows for the activated creature: slot cards name that creature's skill.
export function dmCardText(s, card) {
  const def = DM_CARDS[card.key]; const cr = s.dm && s.dm.active && s.creatures[s.dm.active];
  if (def.impl.kind !== 'slot' || !cr) return { name: def.name, text: def.text, attack: def.impl.kind === 'attack' ? def.impl : null };
  const sk = CREATURES[cr.type].skills[def.impl.slot];
  if (!sk) return { name: def.name, text: 'No skill in this slot: plays as a basic Attack.', attack: null };
  return { name: sk.name, text: sk.text, attack: sk.kind === 'attack' ? sk : null };
}
