// Browser UI. Bundled into one HTML file by build.mjs; engine functions are available on `E`.
/* global E, VARIANTS, defaultVariants, HEROES, HERO_ORDER, CREATURES, HERO_CARDS, DM_CARDS, GEAR, STORY_GEAR, DUNGEON_POWERS,
   AREAS, CONNECTIONS, ROOMS, LEVEL, portraitSvg, portraitInner, ENEMY_LORE, SUPPLEMENTAL, COMBAT_DICE, skullDistribution, BRIDGED */

const ui = {
  map3d: true, deckStack: (() => { try { return localStorage.getItem('bh-deck-stack') !== '0'; } catch (_) { return true; } })(), feed: (() => { try { return !!localStorage.getItem('bh-feed'); } catch (_) { return false; } })(), tilt: false, knownAreas: null, revealAt: {}, discovered: null, tokenPos: {}, tokenGlide: {}, s: null, history: [], dmEyes: false, view: { mode: 'close', scale: 1, dx: 0, dy: 0, key: '' }, dragged: false, sheet: null, armed: null, pending: null, toastFrom: null, sunSeen: 0, sunQuick: false, error: '', modal: null, sel: {}, endDiscards: new Set(), defense: {}, showManual: false,
};

const $ = (sel, root = document) => root.querySelector(sel);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};
const html = (markup) => { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstChild; };
const svg = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); }
  for (const kid of kids.flat()) if (kid) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};

const ZONE_COLORS = { purple: '#a68cc0', green: '#bcd98a', yellow: '#fcef8c', orange: '#f2c886', red: '#e98f7f', teal: '#a0d4c0', taupe: '#c8b89c', blue: '#8cc4ea' };
const bridgedBadge = (why) => h('span', { class: 'bridged', title: why }, 'Bridged');

// ------------------------------------------------------------------ state + actions

function newGame(variants, seed) {
  ui.s = E.createGame({ seed: seed ?? Math.floor(Math.random() * 1e9), variants }); ui.s.mig1 = true; ui.s.mig2 = true;
  ui.history = []; ui.error = ''; ui.sel = {}; ui.tokenPos = {}; ui.tokenGlide = {}; ui.knownAreas = null; ui.revealAt = {}; ui.discovered = null; ui.endDiscards.clear(); ui.defense = {}; ui.sunSeen = 0; ui.findSeen = 0; ui.findOpen = null;
  save(); render();
}
function dispatch(action) {
  const snap = JSON.stringify(ui.s);
  ui.toastFrom = ui.s.log.length; ui.pending = null; ui.radial = null;
  // who acts, for the board's attack effects (a smashed prop or door has no attack roll to name the attacker)
  ui.fxActor = action.type === 'playCard' || action.type === 'discardFor' ? action.hero : action.type === 'dmPlayCard' ? ui.s.dm.active : null;
  const before = handSnapshot();
  try {
    E.act(ui.s, action);
    ui.history.push(snap); if (ui.history.length > 200) ui.history.shift();
    ui.error = ''; ui.sel = Object.fromEntries(Object.entries(ui.sel).filter(([k]) => /^m[A-Z]/.test(k)));
    if (action.type === 'resolveAttack') ui.defense = {};
  } catch (e) {
    ui.s = JSON.parse(snap);
    ui.error = e.message;
    if (!(e instanceof E.RuleError)) console.error(e);
  }
  save(); render();
  if (!ui.error) consumeCards(before);
}
// ---- a played or discarded card visibly leaves the hand: it flares where it was used, then flies to the discard pile
function handSnapshot() {
  const m = new Map();
  for (const el of document.querySelectorAll('.hand-fan .hcard[data-uid]')) {
    const r = el.getBoundingClientRect(); if (!r.width) continue;
    m.set(Number(el.dataset.uid), { rect: r, html: el.outerHTML });
  }
  return m;
}
function consumeCards(before) {
  if (!before.size || typeof document === 'undefined') return;
  const st = ui.s; const hand = st.phase === 'dm' ? st.dm.hand : st.activeHero ? st.heroes[st.activeHero].hand : [];
  const still = new Set(hand.map((c) => c.uid));
  const gone = [...before.entries()].filter(([u]) => !still.has(u));
  // a whole hand swept away at the end of a turn is not a "use"; skip it
  if (!gone.length || (gone.length === before.size && !ui.lastDrop)) { ui.lastDrop = null; return; }
  const pile = document.querySelector('.discard-pile');
  const pr = pile ? pile.getBoundingClientRect() : { left: innerWidth - 40, top: innerHeight - 60, width: 30, height: 40 };
  const drop = ui.lastDrop && Date.now() - ui.lastDrop.t < 4000 ? ui.lastDrop : null; ui.lastDrop = null;
  ui.consumed = (ui.consumed || 0) + gone.length;
  gone.forEach(([uid, g], i) => {
    const holder = document.createElement('div'); holder.className = 'card-ghost'; holder.innerHTML = g.html;
    const el = holder.firstElementChild; el.classList.remove('armed', 'dragging', 'marked', 'can-pay', 'dim', 'paying'); el.removeAttribute('data-uid');
    const r = g.rect; const w = r.width, hgt = r.height;
    Object.assign(holder.style, { left: r.left + 'px', top: r.top + 'px', width: w + 'px', height: hgt + 'px' });
    document.body.append(holder);
    const to = { x: pr.left + pr.width / 2 - w / 2 - r.left, y: pr.top + pr.height / 2 - hgt / 2 - r.top };
    const T = (x, y, sc, rot = 0) => `translate(${x}px,${y}px) scale(${sc}) rotate(${rot}deg)`;
    const glow = 'brightness(1.6) drop-shadow(0 0 16px #ffd27a)';
    const end = { transform: T(to.x, to.y, 0.16, 160 + i * 40), opacity: 0.25, filter: 'brightness(.7)' };
    let frames;
    if (drop && i === 0) {
      // played onto the map: it appears where it was dropped, flares, then is swept to the discard pile
      const dx = drop.x - w / 2 - r.left, dy = drop.y - hgt / 2 - r.top;
      frames = [
        { transform: T(dx, dy, 0.45), opacity: 0, filter: glow },
        { transform: T(dx, dy, 0.7), opacity: 1, filter: glow, offset: 0.18 },
        { transform: T(dx, dy, 0.66), opacity: 1, filter: 'brightness(1.15) drop-shadow(0 0 8px #ffd27a)', offset: 0.45 },
        end,
      ];
    } else {
      frames = [
        { transform: T(0, 0, 1), opacity: 1, filter: 'brightness(1)' },
        { transform: T(0, -50, 1.04), opacity: 1, filter: glow, offset: 0.3 },
        end,
      ];
    }
    const anim = holder.animate(frames, { duration: 1100, delay: i * 140, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' });
    anim.onfinish = () => {
      holder.remove(); ui.consumed = Math.max(0, (ui.consumed || 0) - 1);
      const p = document.querySelector('.discard-pile'); if (p) { p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
    };
  });
}
function undo() { if (!ui.history.length) return; ui.s = JSON.parse(ui.history.pop()); ui.error = ''; ui.sunSeen = Math.min(ui.sunSeen, ui.s.sunSeq || 0); ui.findSeen = Math.min(ui.findSeen || 0, ui.s.findingSeq || 0); ui.findOpen = null; save(); render(); }
function save() { try { localStorage.setItem('bh-proto', JSON.stringify(ui.s)); } catch (_) {} }
// One-time fix-ups for games saved under older defaults.
function migrate(s) {
  const v = s.variants || {};
  if (!s.mig1 && (v.investigateRange === 'sight' || v.investigateRange === 'here')) v.investigateRange = 'adjacent'; // Brent, Dec 19: look through closed doors
  s.mig1 = true;
  if (!s.mig2) { if (s.variants) s.variants.sizeUp = 'tiers'; s.mig2 = true; } // Brent, Dec 19: try tiered Size Up as the default
  // Dungeon Powers used to switch on by themselves when drawn; now the DM holds and plays them
  if (s.dm && !s.dm.powerHand) {
    const auto = (s.dm.powers || []).filter((p) => p !== 'dampening');
    s.dm.powerHand = auto; s.dm.powers = (s.dm.powers || []).filter((p) => p === 'dampening'); s.dm.blackSpot = null;
  }
}
function load() { try { const t = localStorage.getItem('bh-proto'); if (t) { ui.s = JSON.parse(t); migrate(ui.s); return true; } } catch (_) {} return false; }

// ------------------------------------------------------------------ helpers

const s = () => ui.s;
const unitName = (u) => (u.type ? CREATURES[u.type].name : HEROES[u.id].short);
const areaOptions = (filter = () => true) => Object.entries(AREAS).filter(([id]) => filter(id)).map(([id, a]) => [id, a.name]);
const adjacentAreas = (from) => CONNECTIONS.filter((c) => c.a === from || c.b === from).map((c) => (c.a === from ? c.b : c.a));
function select(name, options, { blank = '—', onchange } = {}) {
  const el = h('select', { onchange: (e) => { ui.sel[name] = e.target.value; onchange && onchange(e.target.value); } },
    blank != null ? h('option', { value: '' }, blank) : null,
    options.map(([v, l]) => h('option', { value: v, selected: ui.sel[name] === v ? true : null }, l)));
  return el;
}
const val = (name) => ui.sel[name] || undefined;
// The damage line on a card follows the active defence rule:
// "every skull is a wound" (and the Sep/Aug models) show only the dice; the Oct Health model shows "base + dice".
function attackSpecOf(impl) { return !impl ? null : impl.kind === 'attack' ? impl : impl.attack || null; }
// Top-right corner: the card's type as a coloured icon, with its key number (dice for attacks, areas for moves)
const TYPE_ICON = { Attack: '⚔', Spell: '✦', Move: '➜', Skill: '◆', Instant: '⚡', Basic: '●', Revive: '✚' };
function typeBadge(def, str, typeName) {
  const t = typeName || def.type || ''; const im = def.impl || {}; const atk = attackSpecOf(im);
  let num = '';
  if (atk && atk.dice != null) num = String(Math.max(0, E.diceCount(atk.dice, str)));
  else if (im.kind === 'move' && im.areas) num = String(im.areas);
  const what = atk ? `${t}: roll ${num} dice` : im.kind === 'move' ? `${t}: up to ${num} area${num === '1' ? '' : 's'}` : t;
  return h('span', { class: 'hc-badge t-' + t.toLowerCase(), title: what, 'aria-label': what }, h('span', { class: 'ic' }, TYPE_ICON[t] || '•'), num ? h('b', {}, num) : null);
}
function diceSource(d) { return typeof d === 'number' ? '' : d === 'str' ? 'Str' : String(d).replace('str', 'Str'); }
function damageLine(st, spec, str) {
  if (!st || !spec || spec.dice == null) return null;
  const n = Math.max(0, E.diceCount(spec.dice, str));
  const withBase = st.variants.defense === 'health' && spec.base != null;
  const src = diceSource(spec.dice);
  const srcTxt = src === 'Str' ? 'Strength' : src.startsWith('Str') ? `Strength ${src.slice(3).replace(/([+-])/, '$1')}` : src;
  const dmg = h('span', { class: 'hc-box hc-dmg', title: withBase ? `${spec.base} damage plus ${n} dice` : `Roll ${n} dice: each skull is a wound` },
    h('span', { class: 'hb-val big' }, withBase ? h('b', {}, String(spec.base)) : null, withBase ? h('span', { class: 'pl' }, '+') : null,
      h('span', { class: 'die1' }), h('b', {}, `×${n}`)),
    srcTxt ? h('em', {}, srcTxt) : null);
  return h('span', { class: 'hc-boxes' }, dmg, rangeBox(spec));
}
// Range as a strip of rooms: the dark one is yours, lit ones can be targeted
const FIG = '<svg viewBox="0 0 10 14" width="7" height="10"><circle cx="5" cy="3.2" r="2.6"/><path d="M0.6 14c0-4 1.8-6.4 4.4-6.4s4.4 2.4 4.4 6.4z"/></svg>';
function rangeBox(spec) {
  const r = spec.range; const own = !spec.notOwnArea;
  let reach = 0, cap = '';
  if (r === 'los') { reach = 3; cap = 'in sight'; } else { reach = Number(r) || 0; cap = reach ? `${reach} area${reach === 1 ? '' : 's'}` : 'your area'; }
  if (spec.onlyAdjacent) cap = 'next area';
  if (spec.noLOS) cap += ' · no sight';
  const n = Math.max(2, Math.min(3, reach || 2));
  const rooms = [h('i', { class: 'you' + (own && !spec.onlyAdjacent ? ' lit' : '') })];
  for (let i = 1; i <= n; i++) rooms.push(h('i', { class: (i <= reach && !(spec.onlyAdjacent && i > 1) ? 'lit' : '') + (r === 'los' ? ' los' : '') }));
  // who gets hit: one enemy, or every enemy in the area (Thrash, Barge, Blaze...)
  const all = /allIn/.test(spec.targets || '');
  const who = all ? (spec.targets === 'allInOwnAndAdjacent' || spec.targets === 'allInTargetAndAdjacent' ? 'all, + next areas' : 'all enemies') : '1 enemy';
  const figs = h('span', { class: 'figs' + (all ? ' all' : ''), html: all ? FIG + FIG + FIG : FIG });
  return h('span', { class: 'hc-box hc-rng' + (all ? ' aoe' : ''), title: `Range: ${cap}, ${who}` }, h('span', { class: 'hb-val rooms' }, ...rooms, figs), h('em', {}, cap));
}
// rules text without the base damage when the active rule has none
function cardText(st, text) { return st && st.variants.defense !== 'health' ? text.replace(/\s*\(base \d+\)/g, '') : text; }
function heroStr(st, heroKey) { const id = heroKey || st.activeHero; return id && st.heroes[id] ? E.statsOf(st, st.heroes[id]).str : 0; }
function cardFace(def, { bridged, extra } = {}) {
  const typeClass = (def.type || '').toLowerCase();
  return h('div', { class: `card ${typeClass}` },
    h('div', { class: 'card-head' }, h('b', {}, def.name), def.cost != null ? h('span', { class: 'cost', title: 'Cost in kills' }, def.cost) : null),
    h('div', { class: 'card-type' }, `${def.type}${def.level ? ' · Lvl ' + def.level : ''}`),
    ui.s && def.hero ? damageLine(ui.s, attackSpecOf(def.impl), heroStr(ui.s, def.hero)) : null,
    h('div', { class: 'card-text' }, cardText(ui.s, def.text)),
    def.keywords ? h('div', { class: 'card-kw' }, def.keywords.map((k) => h('span', { title: SUPPLEMENTAL[k] || '' }, k))) : null,
    def.impl && def.impl.kind === 'manual' ? h('div', { class: 'manual-tag', title: 'The prototype shows this card but you resolve it with the manual tools.' }, 'Manual resolve') : null,
    (bridged || def.bridged) ? bridgedBadge(bridged || def.bridged) : null,
    extra || null);
}

// ------------------------------------------------------------------ render

// render() rebuilds the whole screen. To keep that invisible, anything that was already on screen keeps
// its animations where they were: an entry animation that had finished does not play again (no re-pop),
// and a looping glow carries on from the same point instead of jumping back to its start.
function uiKey(el, counts) {
  const cls = (el.getAttribute('class') || '').replace(/\b(armed|dragging|picked|on|lit|ready|certain|preview|solid|marked|done|active|rest)\b/g, '').replace(/\s+/g, ' ').trim();
  const txt = el.childElementCount ? '' : (el.textContent || '').trim().slice(0, 24);
  const par = el.parentElement ? el.parentElement.getAttribute('class') || el.parentElement.tagName : '';
  const base = `${el.tagName}.${cls}|${txt}|${par}`;
  const n = (counts.get(base) || 0) + 1; counts.set(base, n);
  return base + '#' + n;
}
function animState(root) {
  const out = new Map(); const counts = new Map();
  for (const el of root.querySelectorAll('*')) {
    const k = uiKey(el, counts);
    const anims = el.getAnimations ? el.getAnimations({ subtree: false }).filter((a) => a.animationName) : [];
    const v = anims.map((a) => ({ n: a.animationName, t: a.currentTime }));
    if (el.scrollTop || el.scrollLeft) v.scroll = [el.scrollLeft, el.scrollTop]; // a scrolled list stays where it was
    out.set(k, v);
  }
  return out;
}
function keepAnimations(root, before) {
  const counts = new Map();
  for (const el of root.querySelectorAll('*')) {
    const k = uiKey(el, counts);
    if (!before.has(k) || !el.getAnimations) continue;
    const old = before.get(k);
    if (old.scroll) { el.scrollLeft = old.scroll[0]; el.scrollTop = old.scroll[1]; }
    for (const a of el.getAnimations({ subtree: false })) {
      if (!a.animationName) continue;
      const o = old.find((x) => x.n === a.animationName);
      try {
        if (o && o.t != null) a.currentTime = o.t;
        else if (!o && Number.isFinite(a.effect.getComputedTiming().iterations)) a.finish();
      } catch (_) { /* an animation that cannot be moved just plays */ }
    }
  }
}
ui.afterRender = [];
function render() {
  const root = $('#app');
  const before = root.childElementCount ? animState(root) : null;
  root.innerHTML = ''; root.className = 'play';
  const st = s();
  ui.dmSees = ui.dmEyes || st.phase === 'dm'; // the Dungeon Master's turn shows the whole level
  root.append(hud(st));
  dmCamera(st);
  ui.cardTargets = ui.sheet && ui.sheet.kind === 'card' && st.activeHero && !blockingPanel(st) ? cardOptionsDetailed(st, ui.sheet.uid).targets
    : st.phase === 'dm' ? (thenMoveTargets(st) || dmActivateTargets(st)) : moveOnTargets(st);
  ui.dmCue = dmCue(st);
  const mv = ui.map3d && typeof THREE !== 'undefined' && map3dSupported() ? map3dView(st) : mapView(st);
  root.append(mv);
  root.append(dock(st));
  const fd = findingDialog(st); if (fd) mv.append(fd);
  const block = st.prompt && !st.result && !st.pending ? null : blockingPanel(st);
  if (block) root.append(sheetView(null, block, { modal: true }));
  else if (ui.sheet) { const sh = sheetFor(st, ui.sheet); if (sh) root.append(sh); }
  if (ui.modal === 'sun') root.append(sunStage(st, []));
  else if (ui.modal) root.append(modal());
  else {
    const fresh = (st.sunFeed || []).filter((e) => e.seq > ui.sunSeen);
    const show = fresh.filter((e) => !(ui.sunQuick && (e.kind === 'turn' || e.kind === 'round')));
    if (show.length) root.append(sunStage(st, show));
    else if (fresh.length) ui.sunSeen = st.sunSeq;
  }
  // layout fix-ups that need sizes run now, before the browser paints, so nothing shows in the wrong place for a frame
  const jobs = ui.afterRender; ui.afterRender = []; for (const f of jobs) try { f(); } catch (e) { console.error(e); }
  if (before) keepAnimations(root, before);
}

function topBar(st) {
  const sc = E.score(st);
  return h('div', { class: 'top' },
    h('h1', {}, 'Becoming Hero · The Cellars'),
    h('span', { class: 'pill' }, `Round ${st.round}`),
    h('button', { class: 'pill sun', title: 'Open the Sun Tracker', onclick: () => { ui.modal = 'sun'; render(); } }, `☀ ${st.sun.remaining} left`),
    h('span', { class: 'pill' }, st.phase === 'dm' ? "Dungeon Master's turn" : st.phase === 'over' ? 'Game over' : st.activeHero ? `${HEROES[st.activeHero].short}'s turn` : 'Pick a hero'),
    h('span', { class: 'pill', title: 'Par score so far' }, `Heroes ${sc.heroVP} VP · DM ${sc.dmVP} VP (${sc.kos} KO)`),
    h('span', { class: 'grow' }),
    h('label', { class: 'toggle', title: 'Off is the players\' view: only rooms the heroes have entered, no DM hand or hidden traps' }, h('input', { type: 'checkbox', checked: ui.dmEyes ? true : null, onchange: (e) => { ui.dmEyes = e.target.checked; render(); } }), 'DM eyes'),
    h('button', { onclick: undo, disabled: ui.history.length ? null : true }, 'Undo'),
    h('button', { onclick: () => { ui.showManual = !ui.showManual; render(); } }, ui.showManual ? 'Hide manual tools' : 'Manual tools'),
    h('button', { onclick: () => { ui.modal = 'rules'; render(); } }, 'Rule variants'),
    h('button', { onclick: () => { ui.modal = 'bridged'; render(); } }, `Bridged content (${BRIDGED.length})`),
    h('button', { onclick: () => { ui.modal = 'help'; render(); } }, 'How to play'),
  );
}

// ------------------------------------------------------------------ map

function centroid(poly) { const xs = poly.map((p) => p[0]); const ys = poly.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }

// What the players can see: areas a hero has stood in (plus the rest of that room). DM eyes shows all.
// Rebuilt each render so that saves from older versions (before rooms were tracked) still show every
// room a hero has walked into: the engine's list, where the heroes stand, and every "moves to" in the log.
const AREA_BY_NAME = Object.fromEntries(Object.entries(AREAS).map(([id, a]) => [a.name, id]));
const HERO_SHORTS = Object.values(HEROES).map((x) => x.short).join('|');
let revealCache = { key: '', val: null };
function revealedAreas(st) {
  const key = `${st.log.length}|${Object.keys(st.revealed || {}).length}|${Object.values(st.heroes).map((x) => x.area).join(',')}|${st.seed}`;
  if (revealCache.key === key) return revealCache.val;
  const tmp = { revealed: {} };
  const seeds = new Set([...Object.keys(st.revealed || {}), ...Object.values(st.heroes).map((x) => x.area), LEVEL.heroStart]);
  const re = new RegExp(`^(?:${HERO_SHORTS}) moves to (.+)\\.$`);
  for (const l of st.log) { const m = re.exec(l.text); if (m && AREA_BY_NAME[m[1]]) seeds.add(AREA_BY_NAME[m[1]]); }
  for (const a of seeds) E.revealArea(tmp, a);
  revealCache = { key, val: tmp.revealed };
  return tmp.revealed;
}
function visibleFn(st) { const rev = revealedAreas(st); return (id) => ui.dmSees || !!rev[id]; }
function doorKnown(st, c) { const ds = st.doors[c.id]; return !ds.hidden || ui.dmSees || st.flags.hiddenDoorKnown; }
// Doorways leading from a seen area into an unseen one (player view only).
function ghostDoors(st) {
  if (ui.dmSees) return [];
  const vis = visibleFn(st);
  return CONNECTIONS.filter((c) => c.door && doorKnown(st, c) && vis(c.a) !== vis(c.b)).map((c) => ({ c, from: vis(c.a) ? c.a : c.b, to: vis(c.a) ? c.b : c.a }));
}
// Area choices for hero pickers: seen areas, plus "through the door" entries for unexplored ones.
function heroAreaOptions(st) {
  const vis = visibleFn(st);
  const opts = areaOptions(vis);
  for (const g of ghostDoors(st)) opts.push([g.to, `Unexplored, through the door from ${AREAS[g.from].name}`]);
  return opts;
}
function areaPoly(id) { return id === 'eastWing' ? [[1426, 725], [1814, 725], [1814, 1110], [1426, 1110]] : AREAS[id].poly; }
function bbox(points, pad) {
  const xs = points.map((p) => p[0]); const ys = points.map((p) => p[1]);
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
}
const FULL_BOX = [380, 500, 1830, 1260];
function focusArea(st) {
  if (st.phase === 'dm' && st.dm.active && st.creatures[st.dm.active]) return st.creatures[st.dm.active].area;
  const hero = st.heroes[st.activeHero] || st.heroes[ui.sel.ally] || (st.heroes[ui.sel.target]) || Object.values(st.heroes)[0];
  return hero.area;
}
function baseBox(st) {
  const vis = visibleFn(st);
  if (ui.view.mode === 'level') {
    if (ui.dmSees) return FULL_BOX;
    const pts = [];
    for (const id of Object.keys(AREAS)) if (vis(id)) pts.push(...areaPoly(id));
    for (const g of ghostDoors(st)) pts.push(g.c.door.at);
    return bbox(pts, 90);
  }
  // close-up: the focus area's room and its doorways
  const tmp = { revealed: {} }; E.revealArea(tmp, focusArea(st));
  const room = Object.keys(tmp.revealed);
  const pts = room.flatMap((id) => areaPoly(id));
  for (const c of CONNECTIONS) if (c.door && (room.includes(c.a) || room.includes(c.b)) && doorKnown(st, c)) pts.push(c.door.at);
  let [x0, y0, x1, y1] = bbox(pts, 110);
  const minW = 640, minH = 460;
  if (x1 - x0 < minW) { const m = (x0 + x1) / 2; x0 = m - minW / 2; x1 = m + minW / 2; }
  if (y1 - y0 < minH) { const m = (y0 + y1) / 2; y0 = m - minH / 2; y1 = m + minH / 2; }
  return [x0, y0, x1, y1];
}
function viewBoxFor(st) {
  const key = `${ui.view.mode}|${ui.view.mode === 'close' ? focusArea(st) : ''}|${ui.dmSees}`;
  if (key !== ui.view.key) { ui.view.key = key; ui.view.scale = 1; ui.view.dx = 0; ui.view.dy = 0; }
  const [x0, y0, x1, y1] = baseBox(st);
  const w = (x1 - x0) / ui.view.scale, hgt = (y1 - y0) / ui.view.scale;
  const cx = (x0 + x1) / 2 + ui.view.dx, cy = (y0 + y1) / 2 + ui.view.dy;
  return [cx - w / 2, cy - hgt / 2, w, hgt];
}
function pickArea(id, doorId) { ui.sel.mapArea = id; ui.sel.to = id; ui.sel.area = id; if (doorId) ui.sel.door = doorId; mapTap({ kind: 'area', area: id, door: doorId }); }

// The flat map as a "board": what the drag code needs to find, light up and project targets.
function svgBoard(g) {
  const all = () => [...g.querySelectorAll('[data-tap]')];
  return {
    live: () => g.isConnected,
    candidates: (keys) => all().filter((el) => keys.has(el.getAttribute('data-tap'))).map((el) => (el.tagName === 'polygon'
      ? { key: el.getAttribute('data-tap'), kind: 'area' }
      : { key: el.getAttribute('data-tap'), kind: 'point', x: Number(el.getAttribute('data-x')), y: Number(el.getAttribute('data-y')) })),
    screen: (x, y) => toScreen(g, x, y),
    areaAt: (cx, cy) => { const el = document.elementsFromPoint(cx, cy).find((e) => e.tagName === 'polygon' && e.getAttribute('data-tap')); return el ? el.getAttribute('data-tap') : null; },
    mark: (keys, cls, on) => { const set = new Set(keys); all().forEach((el) => { if (set.has(el.getAttribute('data-tap'))) el.classList.toggle(cls, on); }); },
    unmarkAll: () => all().forEach((el) => el.classList.remove('drag-target', 'drag-snap')),
    unitAt: (id) => { const el = g.querySelector(`[data-id="${id}"]`); return el ? [Number(el.getAttribute('data-x')), Number(el.getAttribute('data-y'))] : null; },
  };
}
// Map point (SVG user units) -> screen point. Works when the map is tilted in 3D, where
// getScreenCTM() ignores the perspective: a throwaway marker is measured instead.
function toScreen(g, x, y) {
  const m = svg('circle', { cx: x, cy: y, r: 0.5, fill: 'none' }); g.append(m);
  const r = m.getBoundingClientRect(); m.remove();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
const REVEAL_MS = 1500;
const perimeter = (pts) => pts.reduce((n, p, i) => n + Math.hypot(p[0] - pts[(i + 1) % pts.length][0], p[1] - pts[(i + 1) % pts.length][1]), 0);
// Rooms seen for the first time get a reveal: outline traces in, then the floor fades up.
function trackReveals(st, vis) {
  const now = performance.now();
  // only rooms the heroes have found: the DM turn's full view is not a discovery
  const rev = revealedAreas(st); const ids = Object.keys(AREAS).filter((id) => ui.dmEyes ? vis(id) : rev[id]);
  if (!ui.knownAreas || ui.dmEyes) { ui.knownAreas = new Set(ids); return; }
  const fresh = ids.filter((id) => !ui.knownAreas.has(id));
  for (const id of fresh) { ui.knownAreas.add(id); ui.revealAt[id] = now; }
  if (fresh.length) {
    const names = [...new Set(fresh.map((id) => (AREAS[id].room === 'meadhall' ? 'The Mead Hall' : AREAS[id].name)))];
    ui.discovered = { names, at: now };
  }
  for (const id of Object.keys(ui.revealAt)) if (now - ui.revealAt[id] > REVEAL_MS) delete ui.revealAt[id];
}
function revealAttrs(id) {
  const t = ui.revealAt[id]; if (t == null) return {};
  const el = performance.now() - t;
  return { class: ' revealing', style: `--per:${Math.ceil(perimeter(areaPoly(id)))};animation-delay:${-el}ms` };
}
function discoveredBanner() {
  const d = ui.discovered; if (!d) return null;
  const el = performance.now() - d.at; if (el > 2600) { ui.discovered = null; return null; }
  return h('div', { class: 'discovered', style: `animation-delay:${-el}ms` }, h('small', {}, 'New room discovered'), h('b', {}, d.names.join(' · ')));
}

function mapView(st) {
  const vis = visibleFn(st);
  trackReveals(st, vis);
  const vb = viewBoxFor(st);
  const g = svg('svg', { viewBox: vb.join(' '), class: 'map' + (ui.view.mode === 'close' ? ' close' : ''), preserveAspectRatio: 'xMidYMid meet' });
  for (const [id, a] of Object.entries(AREAS)) {
    if (id === 'distillery' || !vis(id)) continue;
    const zone = st.zones[a.zone];
    const rv = revealAttrs(id);
    g.append(svg('polygon', { points: areaPoly(id).map((p) => p.join(',')).join(' '), fill: ZONE_COLORS[a.zone], stroke: '#222', 'stroke-width': 4, style: rv.style, class: 'area' + (rv.class || '') + (ui.sel.mapArea === id ? ' picked' : '') + (ui.cardTargets && ui.cardTargets.has('area:' + id) ? ' targetable' : ''), 'data-tap': 'area:' + id, onclick: () => pickArea(id) },
      svg('title', {}, `${a.name} — ${a.zone} zone${zone.active ? ' (active)' : ''}${zone.cleared ? ' (cleared)' : ''}`)));
  }
  // distillery sits inside the east wing: unseen, it is a dark hole
  const d = AREAS.distillery;
  if (vis('distillery') || vis('eastWing')) {
    const seen = vis('distillery');
    g.append(svg('polygon', { points: d.poly.map((p) => p.join(',')).join(' '), fill: seen ? ZONE_COLORS.blue : '#0e0c0a', stroke: '#222', 'stroke-width': 4, class: 'area' + (ui.sel.mapArea === 'distillery' ? ' picked' : ''), 'data-tap': seen ? 'area:distillery' : null, onclick: () => (seen ? pickArea('distillery') : null) }, svg('title', {}, seen ? 'The Distillery' : 'Unexplored')));
  }
  // labels
  for (const [id, a] of Object.entries(AREAS)) {
    if (!vis(id)) continue;
    const [x, y] = id === 'eastWing' ? [1690, 1080] : centroid(a.poly);
    const rl = revealAttrs(id);
    g.append(svg('text', { x, y: id === 'eastWing' ? y : y - (a.room === 'meadhall' && id !== 'meadCenter' ? 28 : 48), class: 'area-label' + (rl.class || ''), style: rl.style, 'text-anchor': 'middle' }, a.name.replace('Mead Hall ', '').replace(/[()]/g, '')));
  }
  // props
  for (const p of Object.values(st.props)) {
    if (p.destroyed || !vis(p.area)) continue;
    const [cx, cy] = propPos(p);
    const powder = p.powder && (ui.dmSees || st.flags.powderKnown);
    if (ui.cardTargets && ui.cardTargets.has('prop:' + p.id)) g.append(svg('circle', { cx, cy, r: 28, class: 'target-ring' }));
    g.append(svg('rect', { x: cx - 16, y: cy - 16, width: 32, height: 32, rx: p.kind === 'keg' || p.kind === 'greatKeg' ? 16 : 4, fill: powder ? '#2b2b2b' : '#bbb', stroke: ui.sel.prop === p.id ? '#ff0' : powder ? '#d33' : '#555', 'stroke-width': 4, class: 'prop', 'data-tap': 'prop:' + p.id, 'data-x': cx, 'data-y': cy, onclick: () => { ui.sel.prop = p.id; mapTap({ kind: 'prop', id: p.id, area: p.area }); } }, svg('title', {}, `${p.kind}${powder ? ' (black powder!)' : ''}`)));
  }
  // doors between seen areas
  const here = st.activeHero ? st.heroes[st.activeHero].area : null;
  for (const c of CONNECTIONS) {
    if (!c.door || !doorKnown(st, c) || !(vis(c.a) && vis(c.b))) continue;
    const ds = st.doors[c.id];
    const [x, y] = c.door.at;
    const color = ds.hidden ? '#7a5' : ds.locked ? '#c33' : ds.open ? '#eee' : '#777';
    const other = here === c.a ? c.b : here === c.b ? c.a : null;
    g.append(svg('circle', { cx: x, cy: y, r: 13, fill: color, stroke: ui.sel.door === c.id ? '#ff0' : '#111', 'stroke-width': ui.sel.door === c.id ? 5 : 3, class: 'door', 'data-tap': 'door:' + c.id, 'data-x': x, 'data-y': y, onclick: () => { ui.sel.door = c.id; if (other) pickArea(other, c.id); else mapTap({ kind: 'door', door: c.id }); } },
      svg('title', {}, `Door ${AREAS[c.a].name} ↔ ${AREAS[c.b].name}: ${ds.hidden ? 'hidden (mortared)' : ds.locked ? `locked (${ds.damage}/${ds.health})` : ds.open ? 'open' : 'closed'}${ds.springArmed && (ui.dmSees || st.flags.springKnown) ? ' · SPRING TRAP' : ''}`)));
  }
  // ghosted doorways into unexplored areas (player view)
  for (const gd of ghostDoors(st)) {
    const ds = st.doors[gd.c.id];
    const [x, y] = gd.c.door.at;
    const picked = ui.sel.to === gd.to;
    g.append(svg('g', { class: 'ghost-door' + (picked ? ' picked' : '') + (ui.cardTargets && ui.cardTargets.has('area:' + gd.to) ? ' targetable' : ''), 'data-tap': 'area:' + gd.to, 'data-x': x, 'data-y': y, onclick: (e) => { e.stopPropagation(); pickArea(gd.to, gd.c.id); } },
      svg('circle', { cx: x, cy: y, r: 30, class: 'ghost-ring' }),
      svg('circle', { cx: x, cy: y, r: 13, fill: ds.locked ? '#c33' : ds.hidden ? '#7a5' : '#777', stroke: '#111', 'stroke-width': 3 }),
      svg('text', { x, y: y + 6, 'text-anchor': 'middle', class: 'ghost-q' }, '?'),
      svg('title', {}, `Unexplored doorway from ${AREAS[gd.from].name}${ds.locked ? ' (locked)' : ''}. Tap to choose it as your destination.`)));
  }
  for (const c of CONNECTIONS) {
    if (!c.door) continue;
    const ds = st.doors[c.id];
    const [x, y] = c.door.at;
    if (ds.springArmed && (ui.dmSees || st.flags.springKnown) && (vis(c.a) || vis(c.b))) g.append(svg('text', { x: x + 16, y: y - 12, class: 'trap-mark' }, '⚠'));
  }
  if (st.flags.dartArmed && (ui.dmSees || st.flags.dartKnown) && vis('overflow')) g.append(svg('text', { x: 1320, y: 950, class: 'trap-mark' }, '⚠ darts'));
  // tokens
  const seenTokens = new Set();
  for (const { u, x, y } of tokenLayout(st, vis)) {
    {
      const hero = !u.type;
      const picked = ui.sel.target === u.id;
      const tokEl = svg('g', { class: 'token' + (picked ? ' picked' : ''), 'data-tap': (hero ? 'hero:' : 'creature:') + u.id, 'data-id': u.id, 'data-x': x, 'data-y': y, onclick: (e) => { e.stopPropagation(); ui.sel.target = u.id; ui.sel.ally = hero ? u.id : ui.sel.ally; mapTap({ kind: hero ? 'hero' : 'creature', id: u.id, area: u.area }); } },
        ui.cardTargets && ui.cardTargets.has((hero ? 'hero:' : 'creature:') + u.id) ? svg('circle', { cx: x, cy: y, r: 31, class: 'target-ring' }) : null,
        ui.tilt ? pawnBody(x, y, hero ? HEROES[u.id].color : (u.asleep ? '#555' : '#2a2a2a'), hero && u.downed) : null,
        hero ? heroToken(u.id, x, y, u.downed) : svg('circle', { cx: x, cy: y, r: 23, fill: u.asleep ? '#666' : '#222' }),
        svg('circle', { cx: x, cy: y, r: 23, fill: 'none', stroke: picked ? '#ff0' : hero && st.activeHero === u.id ? '#fff' : hero ? HEROES[u.id].color : '#000', 'stroke-width': picked ? 6 : hero ? 4 : 3 }),
        hero ? null : svg('text', { x, y: y + 7, 'text-anchor': 'middle', class: 'token-text' }, CREATURES[u.type].abbr),
        (u.wounds ? svg('text', { x: x + 18, y: y - 14, class: 'wound-text' }, '✖' + u.wounds) : null),
        svg('title', {}, `${unitName(u)}${u.asleep ? ' (asleep)' : ''}${hero && u.downed ? ' (downed)' : ''} · ${hero ? `wounds ${u.wounds}/${E.woundCap(st, u)}` : foeWounds(st, u)}`));
      if (ui.tilt) tokEl.querySelectorAll(':scope > svg, :scope > circle:not(.target-ring):not(.pawn-shadow), :scope > text').forEach((el) => el.setAttribute('transform', `translate(0 ${-PAWN_RISE})`));
      g.append(tokEl);
      glide(tokEl, u.id, x, y, seenTokens);
    }
  }
  for (const id of Object.keys(ui.tokenPos)) if (!seenTokens.has(id)) delete ui.tokenPos[id];
  ui.board = svgBoard(g);
  enablePan(g);
  g.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
  if (ui.radial) g.append(svg('circle', { cx: ui.radial.at[0], cy: ui.radial.at[1], r: 34, class: 'tap-mark' }));
  return mapChrome(st, g, ui.tilt ? ' tilt' : '');
}
const zoomBy = (f) => { ui.view.scale = Math.min(4, Math.max(0.5, ui.view.scale * f)); render(); };
// Everything that floats over the map, whichever renderer draws it.
// A move card with areas left (Charge): the rooms the hero can keep going into.
function moveOnTargets(st) {
  const hero = st.phase === 'hero' && st.activeHero && st.heroes[st.activeHero];
  if (!hero || !hero.moveLeft || blockingPanel(st)) return null;
  const out = new Set();
  for (const c of CONNECTIONS) {
    const to = c.a === hero.area ? c.b : c.b === hero.area ? c.a : null;
    if (to && !trialAct(st, { type: 'continueMove', hero: hero.id, to })) out.add('area:' + to);
  }
  return out.size ? out : null;
}
function moveOnBar(st) {
  const hero = st.phase === 'hero' && st.activeHero && st.heroes[st.activeHero];
  if (!hero || !hero.moveLeft || blockingPanel(st)) return null;
  const n = hero.moveLeft.n; const any = moveOnTargets(st);
  return h('div', { class: 'move-on' },
    h('span', {}, h('b', {}, hero.moveLeft.card), any ? ` · ${n} more room${n > 1 ? 's' : ''}: tap a glowing room` : ' · nowhere left to go'),
    (() => { const b = h('button', { class: 'move-stop' }, 'Stop here'); pressable(b, () => dispatch({ type: 'stopMove', hero: hero.id })); return b; })());
}

function mapChrome(st, mapEl, extraClass = '') {
  const fab = h('div', { class: 'map-fab' },
    findingsFor(st, selectedArea(st)).length ? h('button', { class: 'eye-drawer', title: 'What you found here', onclick: () => { ui.findOpen = selectedArea(st); render(); } }, html(EYE_SVG)) : null,
    h('button', { title: ui.view.mode === 'close' ? 'Show the whole level' : 'Close-up on the active hero', onclick: () => { ui.view.mode = ui.view.mode === 'close' ? 'level' : 'close'; render(); } }, ui.view.mode === 'close' ? '⤢' : '⌖'),
    h('button', { title: 'Zoom in', onclick: () => zoomBy(1.25) }, '+'),
    h('button', { title: 'Zoom out', onclick: () => zoomBy(1 / 1.25) }, '−'));
  const wrap = h('div', { class: 'map-wrap' + extraClass }, mapEl, fab, toastView(st), discoveredBanner(), moveOnBar(st), dmPrompt(st), drawCallout(st));
  const rad = radialMenu(st, null, wrap); if (rad) wrap.append(rad);
  const ci = creatureInfo(st); if (ci) wrap.append(ci);
  else { const ri = roomInfo(st); if (ri) wrap.append(ri); }
  return wrap;
}

// Tokens glide from where they were last drawn to where they are now (heroes and enemies alike).
function glide(el, id, x, y, seen) {
  seen.add(id);
  if (!el.animate || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { ui.tokenPos[id] = [x, y]; return; }
  const prev = ui.tokenPos[id]; ui.tokenPos[id] = [x, y];
  const now = performance.now();
  let g = ui.tokenGlide[id];
  if (prev && (prev[0] !== x || prev[1] !== y)) {
    const dx = prev[0] - x, dy = prev[1] - y; const far = Math.hypot(dx, dy);
    g = ui.tokenGlide[id] = { dx, dy, t0: now, dur: glideMs(far), hop: far > 60 };
  }
  if (!g) return;
  const elapsed = now - g.t0;
  if (elapsed >= g.dur) { delete ui.tokenGlide[id]; return; }
  // pick the piece up, carry it over, set it down (a small shuffle inside a room just slides)
  const L = g.hop ? 18 : 0, S = g.hop ? 1.18 : 1;
  const frames = [
    { offset: 0, transform: `translate(${g.dx}px,${g.dy}px) scale(1)` },
    { offset: 0.2, transform: `translate(${g.dx}px,${g.dy - L}px) scale(${S})`, easing: 'cubic-bezier(.45,0,.25,1)' },
    { offset: 0.82, transform: `translate(0px,${-L}px) scale(${S})` },
    { offset: 1, transform: 'translate(0px,0px) scale(1)' },
  ];
  const anim = el.animate(frames, { duration: g.dur, easing: 'ease-in-out' });
  anim.currentTime = elapsed;
  // a re-render mid-move picks it up where it was
}
const glideMs = (far) => Math.round(Math.min(1800, 1000 + far * 1.5));
// Where each visible unit stands (map units): up to three abreast per area.
function tokenLayout(st, vis) {
  const byArea = {}; const out = [];
  for (const hero of Object.values(st.heroes)) (byArea[hero.area] ||= []).push(hero);
  for (const c of Object.values(st.creatures)) if (!c.dead && vis(c.area)) (byArea[c.area] ||= []).push(c);
  for (const [area, units] of Object.entries(byArea)) {
    const [cx, cy] = area === 'eastWing' ? [1490, 900] : centroid(AREAS[area].poly);
    units.forEach((u, i) => {
      const cols = Math.min(units.length, 3);
      out.push({ u, x: cx + ((i % cols) - (cols - 1) / 2) * 52, y: cy + Math.floor(i / cols) * 52 + (AREAS[area].room === 'meadhall' && area !== 'meadCenter' ? 10 : 18) });
    });
  }
  return out;
}
// Tabletop view: each token stands on a simple pawn (base, body, head = the portrait disc).
const PAWN_RISE = 30;
function pawnBody(x, y, color, downed) {
  const b = y + 4, top = y - PAWN_RISE;
  return svg('g', { class: 'pawn', opacity: downed ? 0.5 : 1 },
    svg('ellipse', { cx: x + 3, cy: b + 6, rx: 26, ry: 10, class: 'pawn-shadow' }),
    svg('ellipse', { cx: x, cy: b, rx: 22, ry: 9, fill: color, stroke: '#111', 'stroke-width': 3 }),
    svg('path', { d: `M${x - 15} ${b - 2} Q${x - 9} ${top + 18} ${x} ${top + 12} Q${x + 9} ${top + 18} ${x + 15} ${b - 2} Z`, fill: color, stroke: '#111', 'stroke-width': 3 }),
    svg('path', { d: `M${x - 7} ${b - 4} Q${x - 4} ${top + 22} ${x} ${top + 18}`, stroke: 'rgba(255,255,255,.35)', 'stroke-width': 3, fill: 'none' }));
}
function heroToken(id, x, y, downed) {
  const el = svg('svg', { x: x - 23, y: y - 23, width: 46, height: 46, viewBox: '0 0 100 100', opacity: downed ? 0.45 : 1 });
  el.innerHTML = portraitInner(id);
  return el;
}

// Drag the map to pan. A drag of more than a few pixels swallows the click that follows.
function enablePan(g) {
  g.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const ctm = g.getScreenCTM(); if (!ctm) return;
    const sx = e.clientX, sy = e.clientY, dx0 = ui.view.dx, dy0 = ui.view.dy, k = 1 / ctm.a;
    let moved = false;
    const move = (ev) => {
      const mx = ev.clientX - sx, my = ev.clientY - sy;
      if (!moved && Math.hypot(mx, my) < 6) return;
      moved = true;
      ui.view.dx = dx0 - mx * k; ui.view.dy = dy0 - my * k;
      const vb = g.viewBox.baseVal; const [x0, y0, x1, y1] = baseBox(s());
      const w = vb.width, hh = vb.height;
      g.setAttribute('viewBox', `${(x0 + x1) / 2 + ui.view.dx - w / 2} ${(y0 + y1) / 2 + ui.view.dy - hh / 2} ${w} ${hh}`);
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (moved) ui.dragged = true; };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
  g.addEventListener('click', (e) => { if (ui.dragged) { ui.dragged = false; e.stopPropagation(); e.preventDefault(); } }, true);
}
function propPos(p) {
  const fixed = { 'p-rec-keg': [622, 563], 'p-rec-table': [525, 692], 'p-qnw-keg1': [750, 627], 'p-qnw-keg2': [686, 692], 'p-mn-keg': [980, 660], 'p-mc-table1': [943, 822], 'p-mc-table2': [943, 950], 'p-mc-powder1': [1007, 840], 'p-mc-powder2': [878, 938], 'p-me-keg': [1170, 835], 'p-qne-bed': [1170, 627], 'p-off-table': [720, 1142], 'p-lib-shelf': [1170, 1142], 'p-tres-chest': [1330, 692], 'p-dist-keg': [1686, 918] };
  return fixed[p.id] || centroid(AREAS[p.area].poly);
}

// ------------------------------------------------------------------ controls

function controls(st) {
  const box = h('div', { class: 'controls' });
  if (st.result) {
    box.append(h('div', { class: 'result' }, h('h2', {}, st.result.winner === 'heroes' ? 'The Heroes win!' : 'The Dungeon Master wins'), h('p', {}, st.result.text),
      h('p', {}, `Heroes ${st.result.score.heroVP} VP (${st.result.score.turns} Sun Tracker cards) · Dungeon Master ${st.result.score.dmVP} VP (${st.result.score.kos} KOs, ${st.result.score.tkos} TKOs)`),
      h('button', { onclick: () => newGame(st.variants) }, 'Play again')));
    return box;
  }
  if (st.pending) { box.append(attackPanel(st)); return box; }
  if (st.prompt) {
    box.append(h('div', { class: 'panel prompt' }, h('h3', {}, 'Choose'), h('p', {}, st.prompt.text),
      st.prompt.options.map((o, i) => h('button', { onclick: () => dispatch({ type: 'answerPrompt', index: i }) }, o))));
    return box;
  }
  if (st.rebound) {
    box.append(h('div', { class: 'panel' }, h('h3', {}, 'Rebound!'), h('p', {}, `Cast again with ${st.rebound.dice} dice at a target within three areas.`),
      select('rebTarget', Object.values(st.creatures).filter((c) => !c.dead).map((c) => [c.id, `${CREATURES[c.type].name} (${AREAS[c.area].name})`])),
      h('button', { onclick: () => dispatch({ type: 'rebound', target: val('rebTarget') || val('target') }) }, 'Rebound'),
      h('button', { onclick: () => dispatch({ type: 'skipRebound' }) }, 'Skip')));
  }
  if (st.phase === 'hero') box.append(heroControls(st));
  if (st.phase === 'dm') box.append(dmControls(st));
  box.append(heroSummary(st));
  if (ui.dmSees) box.append(dmSummary(st));
  return box;
}

function heroSummary(st) {
  return h('div', { class: 'panel heroes' }, h('h3', {}, 'Heroes'),
    HERO_ORDER.map((id) => {
      const hero = st.heroes[id]; const stt = E.statsOf(st, hero); const sp = E.heroSpecials(st, id);
      return h('div', { class: 'hero-row' + (st.acted.includes(id) ? ' acted' : '') + (hero.downed ? ' downed' : '') },
        html(portraitSvg(id, 52, 'row-portrait')),
        h('b', { style: `color:${HEROES[id].color}` }, HEROES[id].name),
        h('span', {}, ` Str ${stt.str} · ${st.variants.defense === 'health' ? 'Health' : 'Fort'} ${E.woundCap(st, hero)}${stt.speed != null && st.variants.defense === 'block_dodge' ? ` · Spd ${stt.speed}` : ''}${st.variants.special === 'intelligence' ? ` · Int ${stt.int}` : ''} · wounds ${hero.wounds} · kills ${hero.kills}${hero.downed ? ' · DOWNED' : ''}${hero.skipNext ? ' · loses next turn' : ''}${hero.snared ? ' · snared' : ''}`),
        h('div', { class: 'small' }, `Atk: ${sp.atk.name} (${sp.atk.text}) · Def: ${sp.def.name} (${sp.def.text})`),
        hero.gear.length || hero.consumables.length || hero.items.length ? h('div', { class: 'small' }, 'Gear: ', [...hero.gear.map((g) => (GEAR[g] || STORY_GEAR[g]).name), ...hero.consumables.map((g) => GEAR[g].name + ' (1 use)'), ...hero.items.map((i) => (i === 'treasuryKey' ? 'Treasury key' : i))].join(', ')) : null,
        h('div', { class: 'small' }, `Deck ${hero.deck.length} · Discard ${hero.discard.length}`));
    }));
}

function dmSummary(st) {
  const live = Object.values(st.creatures).filter((c) => !c.dead);
  return h('div', { class: 'panel dm' }, h('h3', {}, 'Dungeon Master'),
    h('div', { class: 'small' }, `Hand ${st.dm.hand.length} · Deck ${st.dm.deck.length} · KOs ${st.dm.kos} · TKOs ${st.dm.tkos}`),
    st.dm.powers.length ? h('div', {}, 'Dungeon Powers in play: ', st.dm.powers.map((p) => h('span', { class: 'power', title: DUNGEON_POWERS[p].text }, DUNGEON_POWERS[p].name, DUNGEON_POWERS[p].bridged ? bridgedBadge(DUNGEON_POWERS[p].bridged) : null))) : null,
    h('details', {}, h('summary', {}, `Creatures (${live.length} standing)`),
      live.map((c) => { const d = CREATURES[c.type]; const stt = E.statsOf(st, c); return h('div', { class: 'small' }, h('b', {}, `${d.name} `), `${AREAS[c.area].name} · Str ${stt.str} · ${st.variants.defense === 'health' ? 'Health' : 'Fort'} ${E.woundCap(st, c)} · wounds ${c.wounds}${c.asleep ? ' · asleep' : ''}${st.zones[AREAS[c.area].zone].active ? '' : ' · inactive zone'} · ${d.intelligence}`); })));
}

function heroControls(st) {
  const box = h('div', { class: 'panel' });
  if (!st.activeHero) {
    const el = E.eligibleHeroes(st);
    box.append(h('h3', {}, 'Whose turn?'), h('p', { class: 'small' }, st.variants.turnOrder === 'free' ? 'Heroes may go in any order. The Dungeon Master takes a turn after each hero.' : ''),
      h('div', { class: 'turn-picks' }, ...el.map((id) => h('button', { class: 'big hero-pick', style: `border-color:${HEROES[id].color}`, onclick: () => dispatch({ type: 'startHeroTurn', hero: id }) }, html(portraitSvg(id, 72)), h('span', {}, `Start ${HEROES[id].short}'s turn`)))));
    return box;
  }
  const id = st.activeHero; const hero = st.heroes[id];
  box.append(h('h3', { class: 'active-head' }, html(portraitSvg(id, 56)), `${HEROES[id].name}`, h('span', { class: 'small' }, ` · in ${AREAS[hero.area].name} · played ${hero.played}/${E.playLimit(st, hero)}${hero.downed ? ' · DOWNED (1 card: move, investigate, disarm or Basic attack)' : ''}${hero.nextAttackBonus ? ` · +${hero.nextAttackBonus} die on next attack` : ''}`)));
  // shared pickers
  const others = Object.values(st.heroes).filter((x) => x.id !== id);
  box.append(h('div', { class: 'pickers' },
    h('label', {}, 'Target ', select('target', Object.values(st.creatures).filter((c) => !c.dead && visibleFn(st)(c.area)).map((c) => [c.id, `${CREATURES[c.type].name} (${AREAS[c.area].name})`]))),
    h('label', {}, 'Area ', select('to', heroAreaOptions(st), { onchange: (v) => { ui.sel.area = v; } })),
    h('label', {}, '2nd area ', select('to2', heroAreaOptions(st))),
    h('label', {}, 'Ally ', select('ally', others.map((x) => [x.id, `${HEROES[x.id].short}${x.downed ? ' (downed)' : ''}`]))),
    h('label', {}, 'Prop ', select('prop', Object.values(st.props).filter((p) => !p.destroyed && p.area === hero.area || (!p.destroyed && E.distance(p.area, hero.area) <= 1)).map((p) => [p.id, `${p.kind}${p.powder && st.flags.powderKnown ? ' (powder)' : ''} in ${AREAS[p.area].name}`]))),
    h('label', {}, 'Door ', select('door', CONNECTIONS.filter((c) => c.door && (c.a === hero.area || c.b === hero.area)).map((c) => [c.id, `${AREAS[c.a === hero.area ? c.b : c.a].name}${st.doors[c.id].locked ? ' (locked)' : ''}`]))),
    h('label', {}, 'Extra discard ', select('extra', hero.hand.map((c) => [String(c.uid), HERO_CARDS[c.key].name]))),
  ));
  box.append(h('p', { class: 'small hint' }, 'Pick a target, area or ally above (or click the map), then use a card. Moving out of an area with enemies needs an extra discard.'));
  // hand
  const hand = h('div', { class: 'hand' });
  for (const c of hero.hand) {
    const def = HERO_CARDS[c.key];
    const params = () => {
      const p = { to: val('to'), area: val('to'), target: val('target'), ally: val('ally'), extraDiscard: val('extra') ? Number(val('extra')) : undefined, prop: val('prop'), door: val('door') };
      if (val('to2')) p.path = [val('to'), val('to2')];
      if (def.impl.kind === 'attack' || def.impl.kind === 'moveAttack') { if (p.prop || p.door) p.target = undefined; }
      return p;
    };
    const actions = [];
    if (def.impl.kind === 'basic') {
      actions.push(h('button', { onclick: () => dispatch({ type: 'playCard', hero: id, uid: c.uid, params: { ...params(), mode: 'move' } }) }, 'Move'));
      actions.push(h('button', { onclick: () => dispatch({ type: 'playCard', hero: id, uid: c.uid, params: { ...params(), mode: 'attack' } }) }, 'Attack'));
      actions.push(h('button', { onclick: () => dispatch({ type: 'playCard', hero: id, uid: c.uid, params: { mode: 'disarm' } }) }, 'Disarm'));
    } else if (!['reduce', 'negate', 'takeCover'].includes(def.impl.kind)) {
      actions.push(h('button', { onclick: () => dispatch({ type: 'playCard', hero: id, uid: c.uid, params: { ...params(), direction: val('portalDir') } }) }, 'Play'));
      if (def.impl.kind === 'portal') actions.push(select('portalDir', [['toMe', 'bring ally to me'], ['toAlly', 'go to ally']], { blank: null }));
      if ((def.keywords || []).includes('Cheap Shot')) actions.push(h('button', { onclick: () => dispatch({ type: 'playCard', hero: id, uid: c.uid, params: { ...params(), cheapShot: true } }) }, 'Cheap Shot'));
    } else actions.push(h('span', { class: 'small' }, 'Play when attacked'));
    if ((def.keywords || []).includes('Trade In Value')) actions.push(h('button', { onclick: () => dispatch({ type: 'tradeIn', hero: id, uid: c.uid }) }, 'Trade in'));
    const disc = h('div', { class: 'discard-row' }, 'Discard to: ',
      h('button', { onclick: () => dispatch({ type: 'discardFor', hero: id, uid: c.uid, purpose: 'move', params: params() }) }, 'Move'),
      !E.investigationPaused(st) && h('button', { onclick: () => dispatch({ type: 'discardFor', hero: id, uid: c.uid, purpose: 'investigate', params: { area: val('to') && val('to') !== hero.area ? val('to') : undefined } }) }, 'Investigate'),
      !E.investigationPaused(st) && h('button', { onclick: () => dispatch({ type: 'discardFor', hero: id, uid: c.uid, purpose: 'investigate', params: { creature: val('target') } }) }, 'Size up target'),
      h('button', { onclick: () => dispatch({ type: 'discardFor', hero: id, uid: c.uid, purpose: 'disarm', params: {} }) }, 'Disarm'),
      hero.area === 'distillery' && !st.flags.beardBy ? h('button', { class: 'gold', onclick: () => dispatch({ type: 'discardFor', hero: id, uid: c.uid, purpose: 'snip', params: {} }) }, 'Snip beard') : null);
    const keep = h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: ui.endDiscards.has(c.uid) ? true : null, onchange: (e) => { e.target.checked ? ui.endDiscards.add(c.uid) : ui.endDiscards.delete(c.uid); } }), ' discard at end of turn');
    hand.append(cardFace(def, { extra: h('div', { class: 'card-actions' }, actions, disc, keep) }));
  }
  box.append(hand);
  // consumables
  if (hero.consumables.length) box.append(h('div', {}, 'Use: ', hero.consumables.map((k) => h('button', { title: GEAR[k].text, onclick: () => dispatch({ type: 'useConsumable', hero: id, key: k, params: { target: val('ally'), door: val('door') } }) }, GEAR[k].name))));
  box.append(h('div', { class: 'row' },
    h('button', { class: 'big primary', onclick: () => { const d = [...ui.endDiscards].filter((u) => hero.hand.some((c) => c.uid === u)); ui.endDiscards.clear(); dispatch({ type: 'endHeroTurn', hero: id, discard: d }); } }, 'End turn (draw up to 3)'),
    h('button', { onclick: () => { ui.modal = 'market'; render(); } }, `Market (${hero.kills} kills)`)));
  return box;
}

function dmTrimControls(st) {
  return h('div', { class: 'dm-trim' },
    h('b', {}, `Discard ${st.dm.excess} to keep ${st.dm.limit} cards`),
    h('div', { class: 'dm-pick' }, st.dm.hand.map(c =>
      h('button', { class: 'dm-pick-c', onclick: () => dispatch({ type: 'dmTrim', uid: c.uid }) },
        DM_CARDS[c.key].name))));
}
function dmControls(st) {
  const box = h('div', { class: 'panel dmturn' });
  if (st.dm.excess) return dmTrimControls(st);
  box.append(h('h3', {}, "Dungeon Master's turn", h('span', { class: 'small' }, ` · ${E.sharedDM(st) ? 'actions' : 'activations'} left ${st.dm.activationsLeft}`)));
  if (!st.dm.active) {
    const can = Object.values(st.creatures).filter((c) => !c.dead && !c.asleep && st.zones[AREAS[c.area].zone].active);
    if (!can.length) box.append(h('p', {}, 'No active creatures. ', st.dm.hand.length >= 3 ? 'With three cards in hand you may summon a Wolf Hound into an empty area of an active zone (discards 3).' : ''),
      st.dm.hand.length >= 3 ? h('span', {}, select('summonArea', areaOptions(a => !trialAct(st, { type: 'dmSummon', area: a }))), h('button', { onclick: () => dispatch({ type: 'dmSummon', area: val('summonArea') }) }, 'Summon Hound')) : null);
    else if (st.dm.activationsLeft > 0) box.append(h('div', { class: 'activate' }, can.map((c) => h('button', { disabled: trialAct(st, { type: 'dmActivate', creature: c.id }) ? true : null, onclick: () => dispatch({ type: 'dmActivate', creature: c.id }) }, `${CREATURES[c.type].name} · ${AREAS[c.area].name}${st.dm.last === c.id && can.length > 1 && st.variants.turnOrder !== 'round' ? ' · acted last turn' : ''}`))));
    box.append(h('button', { class: 'big primary', onclick: () => dispatch({ type: 'dmEndPhase' }) }, 'End DM turn'));
    box.append(dmHandView(st, false));
    return box;
  }
  const c = st.creatures[st.dm.active]; const d = CREATURES[c.type];
  box.append(h('div', {}, h('b', {}, d.name), ` in ${AREAS[c.area].name} · plays left ${st.dm.playsLeft}`, d.notes ? h('div', { class: 'small' }, d.notes.join(' ')) : null,
    h('div', { class: 'small' }, d.skills.map((sk, i) => h('div', {}, h('b', {}, `Slot ${i + 1}: ${sk.name}`), ` ${sk.base != null ? `(${sk.base} + ${sk.dice} dice) ` : ''}${sk.text}`)))));
  box.append(h('div', { class: 'pickers' },
    h('label', {}, 'Target ', select('target', [...Object.values(st.heroes).filter((x) => !x.downed).map((x) => [x.id, `${HEROES[x.id].short} (${AREAS[x.area].name})`]), ...Object.values(st.creatures).filter((x) => !x.dead && x.type === 'hound').map((x) => [x.id, `Wolf Hound (${AREAS[x.area].name})`])])),
    h('label', {}, 'Area ', select('to', areaOptions())),
    h('label', {}, 'Then move to ', select('moveTo', areaOptions())),
    h('label', {}, 'Extra discard ', select('extra', st.dm.hand.map((x) => [String(x.uid), DM_CARDS[x.key].name]))),
    h('label', {}, 'Prop ', select('prop', Object.values(st.props).filter((p) => !p.destroyed && E.distance(p.area, c.area) <= 1).map((p) => [p.id, `${p.kind} in ${AREAS[p.area].name}`])))));
  box.append(dmHandView(st, true));
  box.append(h('button', { class: 'big primary', onclick: () => dispatch({ type: 'dmEndActivation' }) }, 'End activation'));
  return box;
}

function dmHandView(st, active) {
  const hand = h('div', { class: 'hand' });
  for (const c of st.dm.hand) {
    const def = DM_CARDS[c.key];
    const p = () => ({ target: val('target'), to: val('to'), area: val('to'), moveTo: val('moveTo'), extraDiscard: val('extra') ? Number(val('extra')) : undefined, prop: val('prop') });
    const actions = active ? [
      def.type !== 'Instant' ? h('button', { onclick: () => dispatch({ type: 'dmPlayCard', uid: c.uid, params: p() }) }, 'Play') : def.impl.orNextAttackBonus ? h('button', { onclick: () => dispatch({ type: 'dmPlayCard', uid: c.uid, params: { digIn: true } }) }, 'Dig in (+2 dice next attack)') : h('span', { class: 'small' }, 'Play when attacked'),
      h('button', { onclick: () => dispatch({ type: 'dmDiscardMove', uid: c.uid, to: val('to'), extra: val('extra') ? Number(val('extra')) : undefined }) }, 'Discard: move'),
    ] : [];
    hand.append(cardFace(def, { bridged: c.key.startsWith('slot') ? null : null, extra: h('div', { class: 'card-actions' }, actions) }));
  }
  return h('div', {}, h('div', { class: 'small' }, 'DM hand'), hand);
}

// ------------------------------------------------------------------ attack resolution

function attackPanel(st) {
  const P = st.pending;
  const box = h('div', { class: 'panel attack' });
  const who = P.attacker.kind === 'hero' ? HEROES[P.attacker.id].short : P.attacker.kind === 'creature' ? CREATURES[st.creatures[P.attacker.id].type].name : 'Explosion';
  box.append(h('h3', {}, `${who}: ${P.opts.cardName}`));
  const choices = ui.defense;
  const preview = E.previewDamage(st, Object.fromEntries(Object.entries(choices).map(([i, ch]) => [i, { ...ch, instants: (ch.instants || []).map((x) => ({ ...x, card: (x.owner === 'dm' ? st.dm : st.heroes[x.owner]).hand.find((c) => c.uid === x.uid) })) }])));
  box.append(combatStage(st, P, preview));
  P.targets.forEach((t, i) => {
    if (P.faceplant && E.watchThis(st)) return;
    const u = t.kind === 'hero' ? st.heroes[t.id] : st.creatures[t.id];
    const ch = (choices[i] ||= { instants: [] });
    const row = h('div', { class: 'target' });
    if (t.defSpecial) row.append(h('div', { class: 'small' }, `Defense special: ${t.defSpecial.name} — ${t.defSpecial.text}`));
    if (t.defSpecial && t.defSpecial.key === 'evade') row.append(h('div', {}, 'Evade to ', h('select', { onchange: (e) => { ch.evadeTo = e.target.value || undefined; render(); } }, h('option', { value: '' }, "don't evade"), adjacentAreas(u.area).map((a) => h('option', { value: a, selected: ch.evadeTo === a ? true : null }, AREAS[a].name)))));
    if (t.defSpecial && t.defSpecial.key === 'forcefield') row.append(h('div', {}, 'Forcefield: discard ', h('select', { onchange: (e) => { ch.forcefieldDiscard = e.target.value ? Number(e.target.value) : undefined; render(); } }, h('option', { value: '' }, "don't use"), u.hand.map((c) => h('option', { value: c.uid, selected: ch.forcefieldDiscard === c.uid ? true : null }, HERO_CARDS[c.key].name)))));
    // instants available to the defender
    const inst = [];
    if (t.kind === 'hero') {
      for (const hero of Object.values(st.heroes)) for (const c of hero.hand) {
        const def = HERO_CARDS[c.key];
        const usable = (hero.id === u.id && (def.impl.kind === 'reduce' || def.impl.kind === 'negate' || (def.keywords || []).includes('Tuck and Roll'))) || (hero.id === 'troll' && def.impl.kind === 'status' && hero.area === u.area);
        if (usable) inst.push({ owner: hero.id, c, label: `${HEROES[hero.id].short}: ${def.name}${(def.keywords || []).includes('Tuck and Roll') && def.impl.kind !== 'reduce' ? ' (Tuck and Roll)' : ''}` });
      }
    } else if (ui.dmSees || E.sharedDM(st)) {
      for (const c of st.dm.hand) { const def = DM_CARDS[c.key]; if (def.type === 'Instant') inst.push({ owner: 'dm', c, label: `DM: ${def.name}` }); }
    }
    if (inst.length) row.append(h('div', { class: 'small' }, 'Respond with: ', inst.map((x) => h('label', {}, h('input', { type: 'checkbox', checked: ch.instants.some((y) => y.uid === x.c.uid) ? true : null, onchange: (e) => {
      if (e.target.checked) { if (x.owner !== 'dm' && HERO_CARDS[x.c.key].impl.kind === 'status') { dispatchStatus(x.owner, x.c.uid); return; } ch.instants.push({ owner: x.owner, uid: x.c.uid }); } else ch.instants = ch.instants.filter((y) => y.uid !== x.c.uid); render(); } }), x.label, ' '))));
    if (row.childNodes.length) { row.prepend(h('b', {}, unitName(u) + ': ')); box.append(row); }
  });
  if (E.swaggerAvailable(st)) {
    const n = P.roll.filter((f) => !f.skull && !f.shield && !f.oops).length;
    box.append(h('button', { class: 'big swag', onclick: () => dispatch({ type: 'swagger' }) }, `${E.watchThis(st) ? 'Watch This!' : 'Swagger!'} Reroll ${n} blank${n === 1 ? '' : 's'}`),
      h('div', { class: 'small swag-note' }, E.watchThis(st) ? 'Any new Oops loses all damage. Your turn continues.' : 'More Oopses than skulls after the reroll = faceplant.'));
  }
  box.append(h('button', { class: 'big primary', onclick: () => dispatch({ type: 'resolveAttack', choices: ui.defense }) }, P.faceplant && E.watchThis(st) ? 'Continue' : P.faceplant ? (P.attacker.kind === 'hero' ? 'Faceplant: end turn' : 'Faceplant') : 'Apply damage'));
  return box;
}
// ---- the dice, step by step: roll, keep the skulls, add the base, take off the defence, wounds
const dieFace = (f) => (f.skull ? h('span', { class: 'df' }, '☠', f.skull > 1 ? h('sub', {}, String(f.skull)) : null) : f.shield ? h('span', { class: 'df' }, '⛨', f.shield > 1 ? h('sub', {}, String(f.shield)) : null) : f.oops ? h('span', { class: 'df' }, '🍌') : h('span', { class: 'df' }, ''));
const dieCls = (f) => 'die3 ' + (f.skull ? 'skull' : f.shield ? 'shield' : f.oops ? 'oops' : 'blank');
const RUNE = { moon: '☾', triangle: '▲', square: '■', star: '★', crescent: '☾', sun: '☀', blank: '·' };
// The one rune die is checked against BOTH sides: the attacker's attack special and each defender's defence special
// can trigger off the same face. Show each side's runes, whether the face matches, and what the special does.
function runeCheck(st, P, att, attName) {
  const face = P.specialFace; const glyph = RUNE[face] ?? String(face);
  const mode = st.variants.special;
  const sideRow = (u, name, which, sp, extra) => {
    const def = E.specialOf(st, u, which);
    const hit = !!sp;
    const req = mode === 'runes' || mode === 'affinity'
      ? h('span', { class: 'rc-runes' }, ...E.runesFor(st, u).map((r) => h('i', { class: r === face && def ? 'm' : '' }, RUNE[r] ?? r)))
      : h('span', { class: 'rc-runes' }, `Int ${E.statsOf(st, u).int} ≥ ${face}?`);
    return h('div', { class: 'rc-row ' + (hit ? 'hit' : 'miss') + (which === 'def' ? ' def' : ' atk') },
      h('div', { class: 'rc-who' }, h('b', {}, name), h('small', {}, which === 'atk' ? ' attack special' : ' defence special'), req),
      hit ? h('div', { class: 'rc-fire' }, h('span', { class: 'rc-badge' }, `${sp.name}!`), h('span', { class: 'rc-what' }, sp.text, extra ? h('em', {}, ` ${extra}`) : null))
        : h('div', { class: 'rc-none' }, def ? `${def.name} · no match` : `has no ${which === 'atk' ? 'attack' : 'defence'} special`));
  };
  const rows = [];
  if (att) rows.push(sideRow(att, attName, 'atk', P.atkSpecial, P.notes.length ? `(${P.notes.join('; ')})` : ''));
  P.targets.forEach((t) => { const u = t.kind === 'hero' ? st.heroes[t.id] : st.creatures[t.id]; if (u) rows.push(sideRow(u, unitName(u), 'def', t.defSpecial)); });
  const any = !!P.atkSpecial || P.targets.some((t) => t.defSpecial);
  return h('div', { class: 'cs-runes' + (any ? ' fired' : '') },
    h('div', { class: 'rc-head' }, h('span', { class: 'rc-die' }, glyph), h('span', {}, h('b', {}, 'Rune die'), h('small', {}, any ? ' · checked against both sides' : ' · no one matched, no specials'))),
    ...rows);
}
function combatStage(st, P, preview) {
  const key = JSON.stringify([P.attacker, P.roll, P.opts && P.opts.cardName, P.targets.map((t) => t.id)]);
  const settled = ui.rollSeen === key; ui.rollSeen = key;
  const v = st.variants; const healthModel = v.defense === 'health'; const skullModel = v.defense === 'skulls';
  const att = P.attacker.kind === 'hero' ? st.heroes[P.attacker.id] : P.attacker.kind === 'creature' ? st.creatures[P.attacker.id] : null;
  const attName = att ? unitName(att) : 'The blast';
  const D = (i) => ({ style: `--d:${i}` });
  const box = h('div', { class: 'cstage' + (settled ? ' settled' : '') });
  // 1. the attacker's dice
  const skullN = P.roll.filter((f) => f.skull).length;
  box.append(h('div', { class: 'cs-line cs-say' }, `${attName} ${P.swaggered ? (E.watchThis(st) ? 'calls Watch This! ·' : 'swaggers') : 'rolls'} ${P.roll.length} ${P.roll.length === 1 ? 'die' : 'dice'}`, h('small', {}, (skullModel ? ' · each ☠ is a wound' : healthModel ? ' · each ☠ adds 1' : ' · ☠ hits, ⛨ blocks') + (P.canSwagger ? ' · 🍌 Oops' : ''))));
  box.append(h('div', { class: 'cs-dice' }, P.roll.map((f, i) => h('span', { class: dieCls(f), ...D(i) }, dieFace(f))),
    P.specialFace != null ? h('span', { class: 'die3 rune', ...D(P.roll.length), title: 'Special die' }, h('span', { class: 'df' }, RUNE[P.specialFace] ?? String(P.specialFace))) : null));
  if (P.faceplant) box.append(h('div', { class: 'cs-faceplant' }, h('b', {}, 'FACEPLANT!'), h('small', {}, E.watchThis(st) ? ' No damage. Your turn continues.' : P.attacker.kind === 'hero' ? ' No damage, the turn ends, and the Dungeon Master draws a card.' : ' No damage, and it skips its next activation.')));
  if (P.specialFace != null) box.append(runeCheck(st, P, att, attName));
  else if (P.notes.length) box.append(h('div', { class: 'cs-note' }, P.notes.join('; ')));
  // 2. damage = base + skulls
  const base = healthModel && P.base != null ? P.base : 0;
  if (!skullModel) box.append(h('div', { class: 'cs-line cs-eq' },
    base ? h('span', { class: 'chip base' }, h('small', {}, 'card'), String(base)) : null, base ? h('span', { class: 'op' }, '+') : null,
    h('span', { class: 'chip skulls' }, h('small', {}, `${skullN} ☠`), String(P.skulls)),
    skullModel ? null : h('span', { class: 'op' }, '='),
    skullModel ? null : h('span', { class: 'chip dmg' }, h('small', {}, 'damage'), String(base + P.skulls))));
  // 3. each target: its own dice (if it rolls), what it takes off, the wounds
  P.targets.forEach((t, i) => {
    const u = t.kind === 'hero' ? st.heroes[t.id] : st.creatures[t.id]; const r = preview[i];
    const row = h('div', { class: 'cs-target' }, h('div', { class: 'cs-say' }, unitName(u), u.type ? h('small', {}, ` · ${foeWounds(st, u)} so far`) : null));
    if (t.defenseRoll && t.defenseRoll.length) row.append(h('div', { class: 'cs-dice def' }, t.defenseRoll.map((f, j) => h('span', { class: dieCls(f), style: `--d:${j}` }, dieFace(f)))));
    const minus = r.parts.slice(1).map((p) => {
      const m = /^([+-])\s*(\d+)\s*(.*)$/.exec(p);
      const spName = [t.defSpecial && t.defSpecial.name, P.atkSpecial && P.atkSpecial.name].filter(Boolean);
      const isSp = spName.some((n) => p.includes(n.split(' ')[0]));
      return m ? h('span', { class: 'chip ' + (m[1] === '-' ? 'soak' : 'plus') + (isSp ? ' sp' : '') }, h('small', {}, (isSp ? '★ ' : '') + (m[3] || '')), (m[1] === '-' ? '−' : '+') + m[2]) : h('span', { class: 'chip soak' + (isSp ? ' sp' : '') }, h('small', {}, isSp ? '★ special' : ''), p);
    });
    const res = r.wounds > 0 ? h('span', { class: 'chip wound' }, h('small', {}, r.wounds === 1 ? 'wound' : 'wounds'), String(r.wounds)) : h('span', { class: 'chip blocked' }, h('small', {}, '0 wounds'), 'Blocked');
    row.append(h('div', { class: 'cs-line cs-eq' }, h('span', { class: 'chip ' + (skullModel ? 'skulls' : 'dmg') }, h('small', {}, skullModel ? '☠ skulls' : 'damage'), r.parts[0].replace(/\D+/g, '') || '0'), ...minus.flatMap((m) => [m]), h('span', { class: 'op' }, '='), res));
    box.append(row);
  });
  return box;
}
// Meat Shield / Brick Wall: set Terrence's status then re-preview.
// Instant status cards (Brick Wall, Meat Shield) played in response to an attack: apply now, keep undo.
function dispatchStatus(heroId, uid) {
  ui.history.push(JSON.stringify(ui.s));
  const hero = ui.s.heroes[heroId]; const i = hero.hand.findIndex((c) => c.uid === uid);
  const c = hero.hand.splice(i, 1)[0]; hero.discard.push(c); hero.statuses[HERO_CARDS[c.key].impl.status] = true;
  E.log(ui.s, `${HEROES[heroId].short} plays ${HERO_CARDS[c.key].name}.`, 'play'); save(); render();
}

// ------------------------------------------------------------------ manual tools, log, odds

function manualTools(st) {
  const all = [...Object.values(st.heroes).map((x) => [x.id, HEROES[x.id].short]), ...Object.values(st.creatures).filter((c) => !c.dead).map((c) => [c.id, `${CREATURES[c.type].name} (${AREAS[c.area].name})`])];
  return h('div', { class: 'panel manual' }, h('h3', {}, 'Manual tools (referee)'),
    h('p', { class: 'small' }, 'For cards marked "Manual resolve" and anything the engine does not cover. Every use is logged.'),
    h('div', {}, select('mUnit', all), ' ',
      h('button', { onclick: () => dispatch({ type: 'manual', op: 'wound', id: val('mUnit'), delta: 1 }) }, '+1 wound'),
      h('button', { onclick: () => dispatch({ type: 'manual', op: 'wound', id: val('mUnit'), delta: -1 }) }, '−1 wound'),
      select('mTo', areaOptions()), h('button', { onclick: () => dispatch({ type: 'manual', op: 'move', id: val('mUnit'), to: val('mTo') }) }, 'Place')),
    h('div', {}, select('mHero', HERO_ORDER.map((x) => [x, HEROES[x].short])),
      h('button', { onclick: () => dispatch({ type: 'manual', op: 'kills', id: val('mHero'), delta: 1 }) }, '+1 kill'),
      h('button', { onclick: () => dispatch({ type: 'manual', op: 'draw', owner: val('mHero') }) }, 'Hero draws'),
      h('button', { onclick: () => dispatch({ type: 'manual', op: 'draw', owner: 'dm' }) }, 'DM draws')),
    h('div', {}, select('mDoor', CONNECTIONS.filter((c) => c.door).map((c) => [c.id, `${AREAS[c.a].name} ↔ ${AREAS[c.b].name}`])),
      h('button', { onclick: () => dispatch({ type: 'manual', op: 'door', id: val('mDoor'), set: { open: true, locked: false, hidden: false } }) }, 'Open'),
      h('button', { onclick: () => dispatch({ type: 'manual', op: 'door', id: val('mDoor'), set: { open: false } }) }, 'Close'),
      h('button', { onclick: () => dispatch({ type: 'manual', op: 'door', id: val('mDoor'), set: { locked: true, open: false } }) }, 'Lock')),
    h('div', {}, h('button', { onclick: () => dispatch({ type: 'manual', op: 'wake' }) }, 'Wake the Honor Guard'),
      select('mZone', Object.keys(st.zones).map((z) => [z, z])), h('button', { onclick: () => dispatch({ type: 'manual', op: 'activateZone', zone: val('mZone') }) }, 'Activate zone')),
    h('div', {}, h('button', { onclick: () => { const r = 1 + Math.floor(Math.random() * 6); E.log(ui.s, `[Manual] d6 roll: ${r}`, 'roll'); render(); } }, 'Roll a d6'),
      select('mDice', [1,2,3,4,5,6,7,8].map((n) => [String(n), `${n} dice`])), h('button', { onclick: () => { const n = Number(val('mDice')) || 1; const f = COMBAT_DICE[E.diceKey(ui.s)]; const r = Array.from({ length: n }, () => f[Math.floor(Math.random() * 6)]); E.log(ui.s, `[Manual] ${n} dice: ${r.map((x) => (x.skull ? '☠' + x.skull : x.shield ? '⛨' + x.shield : '·')).join(' ')}`, 'roll'); render(); } }, 'Roll combat dice')));
}

function logView(st) {
  const box = h('div', { class: 'log' });
  for (const l of st.log.slice(-80).reverse()) box.append(h('div', { class: 'log-' + l.kind }, l.text));
  return h('div', { class: 'panel' }, h('h3', {}, 'Log'), box);
}

function oddsPanel() {
  const v = E.diceKey(ui.s);
  const rows = [];
  for (let n = 1; n <= 6; n++) {
    const d = skullDistribution(n, v); const at = (k) => [...d].filter(([x]) => x >= k).reduce((a, [, p]) => a + p, 0);
    rows.push(h('tr', {}, h('td', {}, n), [1, 2, 3, 4, 5].map((k) => h('td', {}, Math.round(at(k) * 100) + '%'))));
  }
  return h('details', { class: 'panel' }, h('summary', {}, `Dice odds (current dice: ${v === 'swagger' ? '3 skulls, 2 blanks, 1 Oops' : VARIANTS.dice.options[v].label})`),
    h('table', { class: 'odds' }, h('tr', {}, h('th', {}, 'Dice'), [1, 2, 3, 4, 5].map((k) => h('th', {}, `≥${k} skulls`))), rows));
}

// ------------------------------------------------------------------ modals

function modal() {
  const close = () => { ui.modal = null; render(); };
  let body;
  if (ui.modal === 'rules') {
    const draft = (ui.draftVariants ||= { ...ui.s.variants });
    body = h('div', {}, h('h2', {}, 'Rule variants'),
      h('p', {}, 'Reset to defaults for the current playtest. Starting a game replaces this save.'),
      Object.entries(VARIANTS).map(([k, def]) => h('div', { class: 'variant' }, h('b', {}, def.label),
        Object.entries(def.options).map(([ok, o]) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: k, checked: draft[k] === ok ? true : null, onchange: () => { draft[k] = ok; } }), ` ${o.label} `, h('span', { class: 'src' }, o.source))))),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: () => { const v = ui.draftVariants; ui.draftVariants = null; ui.modal = null; newGame(v); } }, 'Start new game with these rules'),
        h('button', { onclick: () => { ui.draftVariants = defaultVariants(); render(); } }, 'Reset to defaults'),
        h('label', {}, ' Seed ', h('input', { id: 'seed', size: 10, placeholder: 'random' })),
        h('button', { onclick: () => { const seed = Number($('#seed').value) || undefined; const v = ui.draftVariants; ui.draftVariants = null; ui.modal = null; newGame(v, seed); } }, 'Start with seed')));
  } else if (ui.modal === 'bridged') {
    body = h('div', {}, h('h2', {}, 'Bridged content'), h('p', {}, 'Everything here is invented to fill a gap in the design files. Each one carries a yellow "Bridged" badge wherever it shows up in play.'),
      h('ol', {}, BRIDGED.map((b) => h('li', {}, h('b', {}, b.what), ': ', b.why))));
  } else if (ui.modal === 'market') {
    const id = ui.s.activeHero; const hero = ui.s.heroes[id];
    const cards = Object.entries(HERO_CARDS).filter(([, d]) => d.hero === id).sort((a, b) => a[1].level - b[1].level || a[1].cost - b[1].cost);
    body = h('div', {}, h('h2', {}, `${HEROES[id].name}: market (${hero.kills} kills)`), h('p', {}, 'Spend kills to buy a card into your discard pile. Train a card out of your deck for 3 kills.'),
      h('div', { class: 'hand' }, cards.map(([k, d]) => cardFace(d, { extra: h('button', { disabled: hero.kills < d.cost ? true : null, onclick: () => { ui.modal = null; dispatch({ type: 'buyCard', hero: id, key: k }); } }, `Buy (${d.cost})`) }))),
      h('h3', {}, 'Train out (3 kills)'), h('div', {}, [...hero.hand, ...hero.discard].map((c) => h('button', { disabled: hero.kills < 3 ? true : null, onclick: () => { ui.modal = null; dispatch({ type: 'trainOut', hero: id, uid: c.uid }); } }, HERO_CARDS[c.key].name))));
  } else if (ui.modal === 'help') {
    body = h('div', { class: 'help' }, h('h2', {}, 'How to play this prototype'),
      h('p', {}, 'Pick a hero, play cards and end the turn. ' + (E.sharedDM(ui.s) ? 'Spend two DM actions together or split them. A boss taking both earns a third. Two or more actions leave that creature just one next turn.' : 'Then activate a creature.') + ' Escape with the sleeping Honor Guard’s beard or clear the blue zone before daylight runs out.'),
      h('ul', {},
        h('li', {}, E.investigationPaused(ui.s) ? 'Enemy stats and skills are visible. Discard a card to move or to disarm a trap from its approach.' : 'Any card can be discarded to move one area, investigate your area or an adjacent one through an open door, disarm a known trap, or size up an enemy.'),
        h('li', {}, 'Leaving an area that holds an enemy costs an extra discard. Choose it in "Extra discard".'),
        h('li', {}, 'Attacks roll, then wait so the defender can answer with instants, Evade, or Forcefield. Press "Apply damage".'),
        h('li', {}, 'Every card played in, into or out of the Distillery rolls to wake the Honor Guard.'),
        h('li', {}, 'Cards marked "Manual resolve" are shown but not automated. Use Manual tools to apply them.'),
        h('li', {}, '"DM eyes" off hides what the heroes should not know. Undo steps back one action.'),
        h('li', {}, 'Rule variants switch the open design questions. Bridged content lists everything invented.')));
  }
  return h('div', { class: 'modal-bg', onclick: (e) => { if (e.target.classList.contains('modal-bg')) close(); } }, h('div', { class: 'modal' }, h('button', { class: 'close', onclick: close }, '×'), body));
}

// ------------------------------------------------------------------ boot
function boot(data) {
  try { ui.sunQuick = localStorage.getItem('bh-sun-quick') === '1'; ui.map3d = localStorage.getItem('bh-3d') !== '0'; } catch (_) {}
  if (/flat/.test(location.hash || '')) ui.map3d = false;
  if (data && data.s && data.s.heroes) { ui.s = data.s; ui.sunSeen = ui.s.sunSeq || 0; ui.findSeen = ui.s.findingSeq || 0; render(); return; }
  // #seed=N starts a fresh, repeatable game (used by the browser tests)
  const seeded = /seed=(\d+)/.exec(location.hash || '');
  if (seeded) { newGame(defaultVariants(), Number(seeded[1])); return; }
  if (!load() || !ui.s.heroes) newGame(defaultVariants());
  else { ui.sunSeen = ui.s.sunSeq || 0; ui.findSeen = ui.s.findingSeq || 0; render(); }
}
function start() {
  window.claude?.hot?.snapshot?.(() => ({ s: ui.s }));
  window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
}
if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start); else start();

// ------------------------------------------------------------------ Sun Tracker stage and par track

// Hero par bands from the level sheet: [last card of the band, VP].
function parBands() {
  const out = []; let from = 1;
  for (const [max, vp] of LEVEL.par.heroes) {
    const to = Math.min(max, LEVEL.sunTrackerCards - 1);
    if (to >= from) out.push({ from, to, vp });
    from = to + 1;
  }
  return out;
}
function paceText(st) {
  const f = st.sun.flipped; const bands = parBands();
  const band = bands.find((b) => f <= b.to) || bands[bands.length - 1];
  const left = st.sun.remaining;
  if (band.vp > 0) {
    const next = band.to - f;
    return { vp: band.vp, line: `On pace for ${band.vp} VP. ${next === 0 ? 'One more card and it drops' : `${next} more card${next === 1 ? '' : 's'} before it drops`} to ${band.vp - 1} VP.` };
  }
  return { vp: 0, line: `Past par, but the quest goes on: ${left} card${left === 1 ? '' : 's'} left before the sun sets on the Cellars.` };
}
function parTrack(st, { big = false, highlight = 0 } = {}) {
  const total = LEVEL.sunTrackerCards; const f = st.sun.flipped;
  const bands = parBands();
  const cells = [];
  for (let i = 1; i <= total; i++) {
    const band = bands.find((b) => i <= b.to);
    const cls = band ? `vp${band.vp}` : 'lost';
    const isNew = i > f - highlight && i <= f;
    cells.push(h('span', { class: `cell ${cls}${i <= f ? ' flipped' : ''}${isNew ? ' new' : ''}${i === f ? ' here' : ''}`, title: `Card ${i}${band ? ` · ${band.vp} VP if the heroes finish here` : ' · the Sun Tracker runs out: Dungeon lost'}` }));
  }
  const labels = [...bands.map((b) => h('span', { class: `band vp${b.vp}`, style: `flex:${b.to - b.from + 1}` }, big ? `${b.vp} VP · cards ${b.from}–${b.to}` : `${b.vp} VP`)), h('span', { class: 'band lost', style: 'flex:1', title: 'Card 42: the Sun Tracker runs out and the Dungeon is lost' }, '☾')];
  return h('div', { class: 'par-track' + (big ? ' big' : '') }, h('div', { class: 'bands' }, labels), h('div', { class: 'cells' }, cells));
}
function parStrip(st) {
  const p = paceText(st); const sc = E.score(st);
  const dmNext = LEVEL.par.dm.slice().reverse().find(([min, vp]) => vp > 0 && st.dm.kos < min);
  return h('div', { class: 'par-strip', onclick: () => { ui.modal = 'sun'; render(); }, title: 'Open the Sun Tracker' },
    h('div', { class: 'par-head' }, h('b', {}, `☀ Sun Tracker: ${st.sun.flipped} flipped, ${st.sun.remaining} left`), h('span', {}, p.line),
      h('span', { class: 'small dm-par' }, `Dungeon Master: ${sc.kos} KO${sc.kos === 1 ? '' : 's'}${dmNext ? ` (${dmNext[0]} for ${dmNext[1]} VP)` : ''}`)),
    parTrack(st));
}
const sunFace = (sad) => { const mouth = sad ? '<path d="M41 61 Q50 54 59 61" stroke="#8a4b10" stroke-width="2.4" fill="none" stroke-linecap="round"/>' : '<path d="M41 57 Q50 64 59 57" stroke="#8a4b10" stroke-width="2.4" fill="none" stroke-linecap="round"/>'; return `<svg viewBox="0 0 100 100" class="sun-face"><defs><radialGradient id="sunG" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff6c8"/><stop offset=".55" stop-color="#ffcc4d"/><stop offset="1" stop-color="#e88a1a"/></radialGradient></defs>${Array.from({ length: 12 }, (_, i) => `<path d="M50 4 L55 20 L45 20 Z" fill="#f4a72a" transform="rotate(${i * 30} 50 50)"/>`).join('')}<circle cx="50" cy="50" r="27" fill="url(#sunG)" stroke="#c8741a" stroke-width="2"/><path d="M40 47 Q43 44 46 47 M54 47 Q57 44 60 47" stroke="#8a4b10" stroke-width="2.4" fill="none" stroke-linecap="round"/>${mouth}</svg>`; };
const MOON_BACK = `<svg viewBox="0 0 100 100" class="sun-back"><path d="M60 22 A30 30 0 1 0 72 72 A24 24 0 1 1 60 22 Z" fill="#cfd8f2" opacity=".9"/>${[[22, 24], [78, 30], [30, 80], [82, 82], [50, 12]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#e8ecff"/>`).join('')}</svg>`;

function sunMeaning(st, e) {
  const name = e.hero ? HEROES[e.hero].short : '';
  switch (e.kind) {
    case 'turn': return { title: `${name}'s turn`, text: `Every hero turn burns one card of daylight. The heroes must finish the Cellars before the pile runs out.` };
    case 'round': return { title: 'A new round', text: 'Under this rule variant the Sun Tracker flips once per round.' };
    case 'downed': return { title: `${name} is down!`, text: st.variants.koFlips === 'one' ? 'When the Dungeon Master downs a hero, one card flips (V1 Rules variant).' : `When the Dungeon Master downs a hero, the team loses Sun Tracker cards equal to that hero's VP value. ${name}'s VP value is ${HEROES[e.hero].vp}.` };
    case 'tko': return { title: 'Total knockout', text: 'Every hero is down. One extra card flips, and the party regroups at the last zone they cleared.' };
    case 'oneShot': return { title: 'One clean blow!', text: 'A creature fell from full health in a single attack. One flipped card goes back on the pile.' };
    default: return { title: 'The Sun Tracker', text: e.why || '' };
  }
}

// The centre-stage overlay: cards fly from the daylight pile to the flipped pile, then it moves on by itself.
function sunPile(n, kind) {
  const layers = Math.min(n, 7);
  const pile = h('div', { class: `pile ${kind}${n ? '' : ' empty'}` });
  for (let i = 0; i < layers; i++) pile.append(h('div', { class: 'layer', style: `--i:${layers - 1 - i}`, html: kind === 'sun' ? (i === layers - 1 ? sunFace(false) : '') : (i === layers - 1 ? MOON_BACK : '') }));
  if (!n) pile.append(h('div', { class: 'layer ghost' }));
  pile.append(h('div', { class: 'pile-count' }, String(n)));
  return pile;
}
function sunStage(st, events) {
  clearTimeout(ui.sunTimer);
  let leaving = false;
  const finish = () => { clearTimeout(ui.sunTimer); ui.sunSeen = st.sunSeq || 0; if (ui.modal === 'sun') ui.modal = null; render(); };
  // fade out, then hand back to the game
  const done = () => { if (leaving) return; leaving = true; clearTimeout(ui.sunTimer); if (!bg.isConnected) return finish(); bg.classList.add('leaving'); setTimeout(finish, SUN_FADE); };
  const latest = events[events.length - 1];
  const flips = []; let delay = 250;
  const total = events.filter((e) => e.dir === 'flip').reduce((n, e) => n + e.n, 0) - events.filter((e) => e.dir === 'return').length;
  for (const e of events) {
    for (let i = 0; i < Math.max(1, e.n); i++) {
      flips.push(h('div', { class: `sun-card fly ${e.dir === 'flip' ? 'to-moon' : 'to-sun'} k-${e.kind}`, style: `animation-delay:${delay}ms` },
        h('div', { class: 'face front', html: sunFace(e.kind === 'downed' || e.kind === 'tko') }),
        h('div', { class: 'face back', html: MOON_BACK })));
      delay += 450;
    }
  }
  const animEnd = delay + 700;
  // before the flips: the piles as they were; the numbers tick over when the cards land
  const before = { left: st.sun.remaining + total, flipped: st.sun.flipped - total };
  const piles = h('div', { class: 'sun-piles' + (flips.length ? '' : ' still') },
    sunPile(flips.length ? before.left : st.sun.remaining, 'sun'),
    sunPile(flips.length ? before.flipped : st.sun.flipped, 'moon'),
    ...flips);
  const title = latest ? { turn: `${latest.hero ? HEROES[latest.hero].short + "'s turn" : 'A new turn'}`, round: 'A new round', downed: `${latest.hero ? HEROES[latest.hero].short : 'A hero'} is down!`, tko: 'Total knockout', oneShot: 'One clean blow!' }[latest.kind] || 'The Sun Tracker' : 'The Sun Tracker';
  const portrait = latest && latest.hero ? html(portraitSvg(latest.hero, 64, 'stage-portrait')) : null;
  const box = h('div', { class: 'sun-stage', role: 'dialog', 'aria-label': 'Sun Tracker' },
    h('div', { class: 'stage-head' }, portrait, h('h2', {}, title)),
    piles,
    h('div', { class: 'stage-track', style: `animation-delay:${Math.max(0, delay - 200)}ms;--d:${delay}ms` }, parTrack(st, { big: true, highlight: Math.max(0, total) })));
  const bg = h('div', { class: 'stage-bg', onclick: done }, box);
  if (flips.length) {
    // swap the pile counts as the cards land
    setTimeout(() => { const c = piles.querySelectorAll('.pile-count'); if (c[0]) { c[0].textContent = st.sun.remaining; c[1].textContent = st.sun.flipped; c.forEach((x) => x.classList.add('tick')); } }, animEnd - 300);
    ui.sunTimer = setTimeout(() => { if (bg.isConnected) done(); }, animEnd + sunHoldMs(events));
  }
  bg.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') done(); });
  return bg;
}

// ------------------------------------------------------------------ phone play layout

// Top: the victory track, plus undo and the debug menu.
function hud(st) {
  const p = paceText(st);
  return h('div', { class: 'hud' },
    h('div', { class: 'hud-track', role: 'button', title: 'Open the Sun Tracker', onclick: () => { ui.modal = 'sun'; render(); } },
      h('div', { class: 'hud-line' }, h('b', {}, `☀ ${st.sun.remaining}`), h('span', {}, ` left · ${p.vp} VP pace`), h('span', { class: 'hud-round' }, ` · round ${st.round}`)),
      parTrack(st)),
    bagButton(st),
    h('button', { class: 'icon', title: 'Undo', disabled: ui.history.length ? null : true, onclick: undo }, '↶'),
    h('button', { class: 'icon', title: 'Menu', onclick: () => { ui.sheet = { kind: 'menu' }; render(); } }, '⚙'));
}

// ---- the party's inventory: a small pouch in the top bar; tap it for what everyone carries
const ITEM_INFO = {
  treasuryKey: { name: 'Treasury key', text: "From the Supervisor's desk. Opens the Treasury chest." },
  beard: { name: "The Honor Guard's beard", text: 'Snipped in the Distillery. Get it out without waking him.' },
};
const BAG_SVG = '<svg viewBox="0 0 32 32" class="bag-svg"><path d="M9 11c0-4 3-7 7-7s7 3 7 7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M6 12h20l-2 15H8z" fill="currentColor" opacity=".9"/><path d="M12 17h8" stroke="#15110d" stroke-width="2" stroke-linecap="round"/></svg>';
function partyInventory(st) {
  const out = [];
  for (const id of HERO_ORDER) {
    const hr = st.heroes[id];
    for (const k of hr.items) out.push({ hero: id, key: 'item:' + k, ...(ITEM_INFO[k] || { name: k, text: '' }), kind: 'Item' });
    for (const g of hr.gear) { const d = GEAR[g] || STORY_GEAR[g]; out.push({ hero: id, key: 'gear:' + g, name: d.name, text: d.text, kind: 'Gear' }); }
    for (const g of hr.consumables) out.push({ hero: id, key: 'use:' + g, name: GEAR[g].name, text: GEAR[g].text, kind: 'One use' });
    if (st.flags.beardBy === id) out.push({ hero: id, key: 'item:beard', ...ITEM_INFO.beard, kind: 'Item' });
  }
  return out;
}
function bagButton(st) {
  const inv = partyInventory(st); const n = inv.length;
  const fresh = n > (ui.bagSeen ?? n);
  if (ui.bagSeen == null || n < ui.bagSeen) ui.bagSeen = n;
  return h('button', { class: 'icon bag' + (n ? '' : ' empty') + (fresh ? ' fresh' : ''), title: 'Party inventory', onclick: () => { ui.bagSeen = n; ui.sheet = { kind: 'inventory' }; render(); } },
    html(BAG_SVG), n ? h('span', { class: 'bag-n' }, String(n)) : null);
}
function inventorySheet(st) {
  const inv = partyInventory(st);
  if (!inv.length) return h('p', { class: 'small muted' }, 'Nothing yet. Keys, gear and anything else the heroes pick up shows here.');
  return h('div', { class: 'inv' }, HERO_ORDER.filter((id) => inv.some((i) => i.hero === id)).map((id) => h('div', { class: 'inv-hero' },
    h('div', { class: 'inv-who' }, html(portraitSvg(id, 28)), h('b', { style: `color:${HEROES[id].color}` }, HEROES[id].short)),
    inv.filter((i) => i.hero === id).map((i) => h('div', { class: 'inv-item' }, h('b', {}, i.name), h('small', {}, ` · ${i.kind}`), i.text ? h('div', { class: 'small' }, i.text) : null)))));
}

// Latest happenings float over the top of the map for a moment.
function toastView(st) {
  const box = h('div', { class: 'toasts' });
  if (ui.error) box.append(h('div', { class: 'toast err', onclick: () => { ui.error = ''; render(); } }, ui.error));
  const from = Math.min(ui.toastFrom ?? st.log.length, st.log.length);
  const shown = new Set(freshFindings(st).flatMap((f) => f.lines));
  if (!ui.feed) return box; // the action feed is off unless turned on in the ⚙ menu (the full Game log is always there)
  for (const l of st.log.slice(from).filter((x) => x.kind !== 'sun' && x.kind !== 'turn' && !shown.has(x.text)).slice(-3)) box.append(h('div', { class: 'toast fade log-' + l.kind, onclick: () => { ui.sheet = { kind: 'log' }; render(); } }, l.text));
  return box;
}

// Big stat tiles on the hero sheet, following the active rules
function heroStatTiles(st, u) {
  const stt = E.statsOf(st, u); const cap = E.woundCap(st, u); const left = Math.max(0, cap - u.wounds);
  const gearMod = (k) => u.gear.reduce((n, g) => n + (((GEAR[g] || STORY_GEAR[g] || {}).mod || {})[k] || 0), 0);
  const phys = gearMod('physicalReduce'), mag = gearMod('magicReduce');
  const tile = (label, val, note) => h('div', { class: 'stat-tile' }, h('small', {}, label), h('b', {}, val), note ? h('em', {}, note) : null);
  const tiles = [
    tile('Strength', String(stt.str), 'dice per attack'),
    tile('Health', `${left}/${cap}`, u.downed ? 'downed' : 'wounds left'),
  ];
  const own = E.armourOf(st, u);
  if (st.variants.defense === 'skulls') tiles.push(tile('Armour', String(own + phys), own || phys || mag ? `skulls cancelled${mag ? ` · +${mag} vs magic` : ''}` : 'none: gear adds it'));
  else if (st.variants.defense === 'block_dodge') tiles.push(tile('Fortitude', String(stt.fort), 'blocks'), tile('Speed', String(stt.speed), 'dodge dice'));
  else if (st.variants.defense === 'fort_roll') tiles.push(tile('Fortitude', String(stt.fort), 'defence dice'));
  tiles.push(tile('Cards', String(E.playLimit(st, u)), 'per turn'));
  return h('div', { class: 'stat-tiles' }, ...tiles);
}
// What the heroes know of an enemy (the DM always knows): size-up teaches everything, fighting one stat at a time.
const kn = (st, c, f) => !!ui.dmSees || E.knows(st, c.type, f);
// "2/4 wounds" once its Health is known, otherwise just the wounds dealt
function foeWounds(st, u) { return kn(st, u, 'health') ? `${u.wounds}/${E.woundCap(st, u)} wounds` : `${u.wounds} wound${u.wounds === 1 ? '' : 's'} dealt`; }
// Enemy stats: hidden until a hero sizes this kind of creature up or learns them in a fight. The DM always sees them.
function creatureStatTiles(st, c, known) {
  const stt = E.statsOf(st, c); const cap = E.woundCap(st, c); const left = Math.max(0, cap - c.wounds);
  const q = (v, f) => (known || (f && kn(st, c, f)) ? String(v) : '?');
  const hk = known || kn(st, c, 'health');
  const tile = (label, val, note) => h('div', { class: 'stat-tile' + (val === '?' ? ' hidden' : '') }, h('small', {}, label), h('b', {}, val), note ? h('em', {}, note) : null);
  const tiles = [tile('Strength', q(stt.str, 'str'), 'dice per attack'), tile('Health', hk ? `${left}/${cap}` : '?', hk ? 'wounds left' : `${c.wounds} wound${c.wounds === 1 ? '' : 's'} dealt`)];
  if (st.variants.defense === 'skulls') tiles.push(tile('Armour', q(E.armourOf(st, c), 'armour'), 'skulls cancelled'));
  else if (st.variants.defense === 'block_dodge') tiles.push(tile('Fortitude', q(stt.fort), 'blocks'), tile('Speed', q(stt.speed), 'dodge dice'));
  else if (st.variants.defense === 'fort_roll') tiles.push(tile('Fortitude', q(stt.fort), 'defence dice'));
  tiles.push(tile('Actions', q(CREATURES[c.type].playLimit || 2), 'per activation'));
  return h('div', { class: 'stat-tiles ci-tiles' + (known ? '' : ' unknown') }, ...tiles);
}
// the hero picker: cards in hand (downed heroes may play only one)
function pickCards(st, u) {
  const n = u.hand.length;
  return h('small', { class: 'pick-cards' + (u.downed ? ' downed' : '') }, u.downed ? `Downed · plays 1 of ${n}` : `${n} card${n === 1 ? '' : 's'}`);
}
function hearts(st, u) {
  const cap = E.woundCap(st, u); const left = Math.max(0, cap - u.wounds);
  return h('span', { class: 'hearts', title: `${left} of ${cap} health left` }, '♥'.repeat(left), h('span', { class: 'lost-h' }, '♥'.repeat(cap - left)));
}

// Bottom: whose turn / active hero chip and hand / Dungeon Master controls.
function discardPile(n, heroId) {
  const kids = [h('span', { class: 'dp-card' }), h('span', { class: 'dp-card' }), h('b', {}, String(n))];
  if (!heroId) return h('div', { class: 'discard-pile', title: `${n} in the discard pile` }, ...kids);
  return h('button', { class: 'discard-pile', title: `${n} in the discard pile. Tap to review your deck.`, onclick: () => { ui.sheet = { kind: 'deck', id: heroId, tab: 'discard' }; render(); } }, ...kids);
}
// ---- deck review: what is left to draw (composition only, never the order), the hand, the discard pile, and every card you own.
// Upgrades will be managed from here; for now it links to the market.
const TYPE_ORDER = ['Basic', 'Attack', 'Move', 'Spell', 'Skill', 'Instant'];
function deckGroups(cards) {
  const m = new Map();
  for (const c of cards) { const g = m.get(c.key) || { key: c.key, def: HERO_CARDS[c.key], n: 0 }; g.n++; m.set(c.key, g); }
  const rank = (d) => { const i = TYPE_ORDER.indexOf(d.type); return i < 0 ? 99 : i; };
  return [...m.values()].sort((a, b) => rank(a.def) - rank(b.def) || (a.def.level || 0) - (b.def.level || 0) || a.def.name.localeCompare(b.def.name));
}
function deckView(st, sh) {
  const id = sh.id; const hero = st.heroes[id]; const tab = sh.tab || 'deck';
  const piles = { deck: hero.deck, hand: hero.hand, discard: hero.discard, all: [...hero.deck, ...hero.hand, ...hero.discard] };
  const label = { deck: 'Draw pile', hand: 'Hand', discard: 'Discard', all: 'All cards' };
  const note = {
    deck: 'Shuffled. This shows what is left to draw, not the order.',
    hand: 'The cards you are holding now.',
    discard: 'Played and discarded cards. They are shuffled back in when the draw pile runs out.',
    all: 'Every card you own. This is where upgrades will live.',
  };
  const tabs = h('div', { class: 'deck-tabs' }, ...['deck', 'hand', 'discard', 'all'].map((t) =>
    h('button', { class: 'deck-tab' + (t === tab ? ' on' : ''), onclick: () => { ui.sheet = { ...sh, tab: t }; render(); } }, h('b', {}, String(piles[t].length)), h('span', {}, label[t]))));
  const cards = piles[tab];
  const typeOf = (c) => HERO_CARDS[c.key].type || 'Other';
  const filter = sh.filter && cards.some((c) => typeOf(c) === sh.filter) ? sh.filter : null;
  const setSheet = (patch) => { ui.sheet = { ...sh, ...patch }; render(); };
  // composition strip: how much of the pile is each type; tap a type to show only those, tap it again (or off the strip) to clear
  const byType = new Map(); for (const c of cards) byType.set(typeOf(c), (byType.get(typeOf(c)) || 0) + 1);
  const strip = cards.length ? h('div', { class: 'deck-strip' + (filter ? ' filtered' : '') }, ...[...byType.entries()].sort((a, b) => (TYPE_ORDER.indexOf(a[0]) + 1 || 99) - (TYPE_ORDER.indexOf(b[0]) + 1 || 99)).map(([t, n]) =>
    h('button', { class: 'ds-seg ' + t.toLowerCase() + (filter === t ? ' on' : ''), style: `flex:${n}`, title: filter === t ? 'Show all cards' : `Show only ${t}`, onclick: (e) => { e.stopPropagation(); setSheet({ filter: filter === t ? null : t }); } }, `${t} ${n}`))) : null;
  const stacked = ui.deckStack !== false;
  const shown = filter ? cards.filter((c) => typeOf(c) === filter) : cards;
  const groups = stacked ? deckGroups(shown) : deckGroups(shown).flatMap((g) => Array.from({ length: g.n }, () => ({ ...g, n: 1 })));
  const face = (g) => h('div', { class: `hcard deck-tile ${(g.def.type || '').toLowerCase()}` },
    g.def.cost != null ? h('span', { class: 'hc-buy', title: 'Market price in kills' }, `⚔ ${g.def.cost}`) : null,
    h('b', { class: 'hc-name' }, g.def.name),
    typeBadge(g.def, E.statsOf(st, hero).str),
    g.def.level ? h('span', { class: 'hc-type' }, `Lvl ${g.def.level}`) : null,
    damageLine(st, attackSpecOf(g.def.impl), E.statsOf(st, hero).str),
    h('span', { class: 'hc-text' }, cardText(st, g.def.text)));
  // duplicates sit on a little pile of their copies (up to 3 edges show), with the count on the corner
  const grid = h('div', { class: 'deck-grid' + (stacked ? ' stacked' : '') }, ...groups.map((g, i) => h('div', { class: 'deck-slot', style: `--d:${Math.min(i, 12) * 25}ms` },
    ...Array.from({ length: Math.min(g.n - 1, 3) }, (_, k) => h('div', { class: `deck-under ${(g.def.type || '').toLowerCase()}`, style: `--k:${k + 1}` })),
    face(g),
    g.n > 1 ? h('span', { class: 'deck-count' }, `×${g.n}`) : null)));
  const toggle = h('div', { class: 'deck-toggle', role: 'group' },
    h('button', { class: stacked ? 'on' : '', title: 'Stack duplicates', onclick: () => { ui.deckStack = true; try { localStorage.setItem('bh-deck-stack', '1'); } catch (_) {} render(); } }, html('<svg viewBox="0 0 20 20" width="16" height="16"><rect x="6" y="2" width="10" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".5"/><rect x="3" y="5" width="10" height="13" rx="2" fill="currentColor"/></svg>'), 'Stacked'),
    h('button', { class: stacked ? '' : 'on', title: 'Show every card', onclick: () => { ui.deckStack = false; try { localStorage.setItem('bh-deck-stack', '0'); } catch (_) {} render(); } }, html('<svg viewBox="0 0 20 20" width="16" height="16"><rect x="1.5" y="4" width="7.5" height="12" rx="1.5" fill="currentColor"/><rect x="11" y="4" width="7.5" height="12" rx="1.5" fill="currentColor"/></svg>'), 'Every card'));
  const upgrades = h('div', { class: 'deck-upgrades' },
    h('div', {}, h('b', {}, 'Upgrades'), h('small', {}, ` ${hero.kills} kill${hero.kills === 1 ? '' : 's'} to spend`)),
    id === st.activeHero && !blockingPanel(st)
      ? h('button', { onclick: () => { ui.sheet = null; ui.modal = 'market'; render(); } }, 'Buy or train out cards')
      : h('small', {}, 'Open this on the hero\'s turn to buy or train out cards.'));
  return sheetView(null, h('div', { class: 'deck-view', style: `--hc:${HEROES[id].color}`, onclick: (e) => { if (filter && !e.target.closest('button')) setSheet({ filter: null }); } },
    h('div', { class: 'deck-head' }, html(portraitSvg(id, 44)), h('div', {}, h('h3', {}, `${HEROES[id].short}'s deck`), h('small', {}, `${piles.all.length} cards in all`)),
      h('button', { class: 'icon', onclick: () => { ui.sheet = null; render(); }, title: 'Close' }, '×')),
    tabs, h('div', { class: 'deck-bar' }, h('p', { class: 'deck-note' }, filter ? `Showing ${filter} only. Tap it again, or anywhere else, to see all.` : note[tab]), toggle), strip,
    cards.length ? grid : h('div', { class: 'deck-empty' }, tab === 'discard' ? 'Nothing discarded yet.' : 'No cards here.'),
    upgrades));
}
function dock(st) {
  const box = h('div', { class: 'dock' });
  if (st.result) { box.append(h('div', { class: 'dock-msg' }, st.result.winner === 'heroes' ? 'The Heroes win!' : 'The Dungeon Master wins')); return box; }
  if (st.phase === 'dm') { dmDock(st, box); return box; }
  if (!st.activeHero) {
    const el = E.eligibleHeroes(st);
    box.append(h('div', { class: 'dock-title' }, 'Whose turn?'),
      h('div', { class: 'turn-picks' }, ...el.map((id) => h('button', { class: 'hero-pick', style: `border-color:${HEROES[id].color}`, onclick: () => { ui.armed = null; dispatch({ type: 'startHeroTurn', hero: id }); } },
        html(portraitSvg(id, 64)), h('b', {}, HEROES[id].short), hearts(st, st.heroes[id]), pickCards(st, st.heroes[id])))));
    return box;
  }
  const id = st.activeHero; const hero = st.heroes[id]; const stt = E.statsOf(st, hero);
  box.append(h('div', { class: 'chip-row' },
    h('button', { class: 'hero-chip', style: `border-color:${HEROES[id].color}`, onclick: () => { ui.sheet = { kind: 'hero', id }; render(); } },
      html(portraitSvg(id, 44)),
      h('span', { class: 'chip-text' }, h('b', {}, HEROES[id].short), h('span', {}, ` Str ${stt.str} `), hearts(st, hero),
        h('small', {}, `${AREAS[hero.area].name} · cards ${hero.played}/${E.playLimit(st, hero)}${hero.downed ? ' · downed' : ''}${hero.nextAttackBonus ? ` · +${hero.nextAttackBonus} die` : ''}`))),
    discardPile(hero.discard.length, id),
    h('button', { class: 'end-turn', onclick: () => { const d = [...ui.endDiscards].filter((u) => hero.hand.some((c) => c.uid === u)); ui.endDiscards.clear(); ui.armed = null; dispatch({ type: 'endHeroTurn', hero: id, discard: d }); } }, 'End turn')));
  if (ui.armed && hero.hand.some((c) => c.uid === ui.armed)) box.append(h('div', { class: 'armed-hint' }, `Tap a door, room, enemy or prop to use ${HERO_CARDS[hero.hand.find((c) => c.uid === ui.armed).key].name}.`, h('button', { onclick: () => { ui.armed = null; render(); } }, 'Cancel')));
  const hand = h('div', { class: 'hand-fan' });
  const ps = pendingState(st);
  const payers = ps && ps.v ? new Set(ps.v.opts.map((o) => o.c.uid)) : null;
  hero.hand.forEach((c) => {
    const def = HERO_CARDS[c.key];
    const chosen = ps && ps.choice && ps.choice.c.uid === c.uid;
    const cls = payers ? (chosen ? ' paying' : payers.has(c.uid) ? ' can-pay' : ' dim') : '';
    const btn = h('button', { 'data-uid': c.uid, class: `hcard ${(def.type || '').toLowerCase()}${ui.armed === c.uid || (ui.radial && ui.radial.uid === c.uid) ? ' armed' : ''}${ui.endDiscards.has(c.uid) ? ' marked' : ''}${cls}`, onclick: () => { if (ui.dragSwallow) { ui.dragSwallow = false; return; } if (payers && payers.has(c.uid)) { pickPayer(st, c.uid); return; } ui.pending = null; ui.radial = null; ui.sheet = { kind: 'card', uid: c.uid }; render(); } },
      chosen ? h('span', { class: 'hc-pay' }, ps.choice.group === 'play' ? 'PLAY' : 'DISCARD') : null,
      typeBadge(def, E.statsOf(st, hero).str),
      h('b', { class: 'hc-name' }, def.name),
      damageLine(st, attackSpecOf(def.impl), E.statsOf(st, hero).str),
      h('span', { class: 'hc-text' }, cardText(st, def.text)),
      def.impl.kind === 'manual' ? h('span', { class: 'hc-tag' }, 'manual') : null,
      ui.endDiscards.has(c.uid) ? h('span', { class: 'hc-tag' }, 'discard at end') : null);
    const n = hero.hand.length, off = hero.hand.indexOf(c) - (n - 1) / 2;
    btn.style.setProperty('--rot', `${off * 5}deg`); btn.style.setProperty('--lift', `${Math.abs(off) ** 2 * 5}px`);
    enableCardDrag(btn, c.uid);
    hand.append(btn);
  });
  if (!hero.hand.length) hand.append(h('div', { class: 'dock-msg' }, 'No cards in hand. End your turn to draw.'));
  box.append(hand);
  return box;
}

function blockingPanel(st) {
  if (st.result || st.pending || st.prompt || st.rebound) return controls(st);
  return null;
}

function sheetView(title, body, { modal = false, onClose } = {}) {
  const close = onClose || (() => { ui.sheet = null; render(); });
  const bg = h('div', { class: 'sheet-bg' + (modal ? ' modal-sheet' : ''), onclick: (e) => { if (e.target === bg && !modal) close(); } },
    h('div', { class: 'sheet' }, h('div', { class: 'grab' }),
      title ? h('div', { class: 'sheet-head' }, h('h3', {}, title), modal ? null : h('button', { class: 'icon', onclick: close, title: 'Close' }, '×')) : null,
      body));
  return bg;
}

// Try an action on a copy of the state: returns null if legal, else the rule message.
function destName(st, dest, from) {
  if (visibleFn(st)(dest)) return AREAS[dest].name;
  const [ax, ay] = centroid(AREAS[from].poly); const [bx, by] = centroid(AREAS[dest].poly);
  const dx = bx - ax, dy = by - ay;
  const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north');
  return `the unexplored room to the ${dir}`;
}
// Everything the active hero could do with the thing tapped on the map (rules live in actions.js).
function contextOptions(st, tap, onlyUid = null) {
  if (st.phase === 'dm') return dmOptionsAt(st, tap, { uid: onlyUid });
  return optionsAt(st, tap, { uid: onlyUid, armed: ui.armed, nameOf: (dest, from) => destName(st, dest, from) });
}

function tapTitle(st, tap) {
  const hero = st.heroes[st.activeHero];
  if (tap.kind === 'creature') { const c = st.creatures[tap.id]; return `${CREATURES[c.type].name}${c.asleep ? ' (asleep)' : ''} · ${foeWounds(st, c)}`; }
  if (tap.kind === 'prop') return `A ${st.props[tap.id].kind}`;
  if (tap.kind === 'hero') return HEROES[tap.id].name;
  if (tap.kind === 'door') return 'A door';
  if (tap.area === hero.area) return `${AREAS[hero.area].name} (you are here)`;
  return visibleFn(st)(tap.area) ? AREAS[tap.area].name : 'An unexplored doorway';
}

function mapTap(tap) {
  const st = s();
  if (ui.quietUntil && Date.now() < ui.quietUntil) return; // the ghost click after a pill press
  if (ui.radial) { ui.radial = null; render(); return; }
  if (tap.kind !== 'creature' || tap.id !== ui.inspect) ui.inspectMore = false;
  ui.inspect = tap.kind === 'creature' ? tap.id : null;
  ui.roomInfo = tap.kind === 'area' && !(ui.radial) ? tap.area : null;
  // Dungeon Master: after Barge, tap a glowing room to move the creature there
  if (st.phase === 'dm' && st.dm.thenMove && tap.kind === 'area' && !blockingPanel(st)) {
    const t = thenMoveTargets(st);
    if (t && t.has('area:' + tap.area)) { ui.roomInfo = null; dispatch({ type: 'dmThenMove', to: tap.area }); return; }
  }
  // Dungeon Master: tap a glowing creature to activate it
  if (st.phase === 'dm' && !st.dm.active && tap.kind === 'creature' && !blockingPanel(st)) {
    const t = dmActivateTargets(st);
    if (t && t.has('creature:' + tap.id)) { ui.inspect = null; dispatch({ type: 'dmActivate', creature: tap.id }); return; }
  }
  if (st.phase !== 'hero' || !st.activeHero || blockingPanel(st)) { render(); return; }
  if (tap.kind === 'hero' && tap.id === st.activeHero) tap = { kind: 'self' };
  // keep going with a move card (Charge) by tapping a glowing room
  const moveOn = !ui.armed && !(ui.sheet && ui.sheet.kind === 'card') && tap.kind === 'area' ? moveOnTargets(st) : null;
  if (moveOn && moveOn.has('area:' + tap.area)) { dispatch({ type: 'continueMove', hero: st.activeHero, to: tap.area }); return; }
  if (ui.sheet && ui.sheet.kind === 'card') ui.armed = ui.sheet.uid;
  if (ui.armed) {
    // a card picked up from the hand, then a tap on its target
    const plays = contextOptions(st, tap).options.filter((o) => o.group === 'play');
    if (plays.length === 1 && !plays[0].extra) { const a = plays[0].act; ui.armed = null; ui.sheet = null; dispatch(a); return; }
    ui.sheet = { kind: 'context', tap }; render(); return;
  }
  // Actions come from dragging a card onto the map; a plain tap only selects (rooms) or inspects (enemies).
  ui.sheet = null; ui.pending = null; ui.error = '';
  render();
}

// ---- tap-a-place: verbs on the map, the paying card in the tray
const verbOf = optionVerb;
function verbGroups(options) {
  const map = new Map();
  for (const o of options) { const v = verbOf(o); if (!map.has(v)) map.set(v, []); map.get(v).push(o); }
  const order = ['Move', 'Attack', 'Investigate', 'Size up', 'Disarm', 'Snip the beard'];
  return [...map.entries()].sort((a, b) => ((order.indexOf(a[0]) + 1) || 99) - ((order.indexOf(b[0]) + 1) || 99)).map(([verb, opts]) => ({ verb, opts }));
}
// Default payer: the cheapest card that can do it; a card's own play beats discarding it.
function bestOption(opts) {
  return [...opts].sort((a, b) => (HERO_CARDS[a.c.key].cost ?? 0) - (HERO_CARDS[b.c.key].cost ?? 0) || (a.group === 'play' ? -1 : 1) - (b.group === 'play' ? -1 : 1))[0];
}
function tapPoint(st, tap) {
  if (tap.kind === 'door') return CONNECTIONS.find((c) => c.id === tap.door).door.at;
  if (tap.kind === 'prop') return propPos(st.props[tap.id]);
  const area = tap.kind === 'area' ? tap.area : tap.kind === 'self' ? (st.phase === 'dm' ? st.creatures[st.dm.active].area : st.heroes[st.activeHero].area) : (st.creatures[tap.id] || st.heroes[tap.id]).area;
  if (tap.door) return CONNECTIONS.find((c) => c.id === tap.door).door.at;
  return area === 'eastWing' ? [1490, 900] : centroid(AREAS[area].poly);
}
function pendingState(st) {
  const P = ui.pending; if (!P || st.phase !== 'hero' || !st.activeHero || blockingPanel(st)) return null;
  const verbs = verbGroups(contextOptions(st, P.tap).options);
  if (!verbs.length) return null;
  const v = P.verb != null ? verbs[P.verb] : null;
  let choice = null;
  if (v) choice = (P.pick && v.opts.find((o) => o.c.uid === P.pick.uid && o.group === P.pick.group)) || bestOption(v.opts);
  return { verbs, v, choice };
}
function pickPayer(st, uid) {
  const ps = pendingState(st); if (!ps || !ps.v) return false;
  const mine = ps.v.opts.filter((o) => o.c.uid === uid); if (!mine.length) return false;
  const cur = ps.choice && ps.choice.c.uid === uid ? ps.choice : null;
  // tapping the chosen card again flips between playing it and discarding it, when both work
  const next = cur && mine.length > 1 ? mine.find((o) => o.group !== cur.group) : (mine.find((o) => o.group === 'play') || mine[0]);
  ui.pending.pick = { uid, group: next.group };
  render(); return true;
}
function verbOverlay(st, g, wrap) {
  const ps = pendingState(st); if (!ps) return null;
  const box = h('div', { class: 'verbs' });
  ps.verbs.forEach((v, i) => box.append(h('button', { class: 'verb' + (ps.v === v ? ' on' : ''), onclick: (e) => { e.stopPropagation(); ui.pending.verb = i; ui.pending.pick = null; render(); } }, v.verb)));
  box.append(h('button', { class: 'verb x', title: 'Cancel', onclick: (e) => { e.stopPropagation(); ui.pending = null; render(); } }, '×'));
  requestAnimationFrame(() => {
    const m = g.getScreenCTM(); if (!m) return;
    const pt = g.createSVGPoint(); [pt.x, pt.y] = ui.pending ? ui.pending.at : [0, 0];
    const sp = pt.matrixTransform(m); const r = wrap.getBoundingClientRect();
    const w = box.offsetWidth, hh = box.offsetHeight;
    let x = sp.x - r.left - w / 2, y = sp.y - r.top - hh - 26;
    if (y < 6) y = sp.y - r.top + 26;
    box.style.left = Math.max(6, Math.min(r.width - w - 6, x)) + 'px';
    box.style.top = Math.max(6, Math.min(r.height - hh - 70, y)) + 'px';
    box.style.visibility = 'visible';
  });
  return box;
}
function confirmBar(st) {
  const ps = pendingState(st); if (!ps || !ps.choice) return null;
  const o = ps.choice; const def = HERO_CARDS[o.c.key];
  const many = new Set(ps.v.opts.map((x) => x.c.uid)).size > 1;
  return h('div', { class: 'confirm-bar' },
    h('div', { class: 'cb-text' }, h('b', {}, o.label.replace(/^Discard to (\w)/, (_, ch) => ch.toUpperCase())),
      h('small', {}, `${o.group === 'play' ? 'Plays' : 'Discards'} ${def.name}${o.extra ? ' + one more card (leaving a fight)' : ''}${many ? ' · tap a glowing card to use another' : ''}`)),
    h('button', { class: 'cb-go', onclick: () => { ui.pending = null; runOption(o); } }, 'Do it'));
}

function runOption(o) {
  ui.sheet = null;
  if (o.extra) { ui.sheet = { kind: 'extra', act: o.act }; render(); return; }
  ui.armed = null;
  dispatch(o.act);
}

function optionList(st, options) {
  const play = options.filter((o) => o.group === 'play'); const disc = options.filter((o) => o.group === 'discard');
  const row = (o) => h('button', { class: 'opt' + (o.group === 'discard' ? ' disc' : ''), onclick: () => runOption(o) },
    h('span', { class: 'opt-card ' + (HERO_CARDS[o.c.key].type || '').toLowerCase() }, HERO_CARDS[o.c.key].name),
    h('span', { class: 'opt-label' }, o.label, o.extra ? h('small', {}, ' + discard one more card (leaving a fight)') : null));
  return h('div', { class: 'opts' },
    play.length ? h('div', { class: 'opt-group' }, play.map(row)) : null,
    disc.length ? h('details', { class: 'opt-group', open: play.length ? null : true }, h('summary', {}, `Or discard a card (${disc.length} option${disc.length === 1 ? '' : 's'})`), disc.map(row)) : null);
}

function sheetFor(st, sh) {
  const close = () => { ui.sheet = null; render(); };
  const hero = st.heroes[st.activeHero];
  switch (sh.kind) {
    case 'inventory': return sheetView('Party inventory', inventorySheet(st));
    case 'context': {
      if (!hero) return null;
      const { options, why } = contextOptions(st, sh.tap);
      const body = options.length ? optionList(st, options) : h('p', { class: 'muted' }, why || 'Nothing your cards can do there right now.');
      const extra = [];
      if (sh.tap.kind === 'creature') { const c = st.creatures[sh.tap.id]; const stt = E.statsOf(st, c); extra.push(h('p', { class: 'small muted' }, ui.dmSees || E.investigationPaused(st) || E.sizeUpLevel(st, c.type) >= 1 ? `Str ${stt.str} · Health ${E.woundCap(st, c)} · ${(ENEMY_LORE[c.type] || {}).text || ''}` : `Not sized up yet · ${foeWounds(st, c)}`)); }
      return sheetView(tapTitle(st, sh.tap), h('div', {}, extra, body));
    }
    case 'card': return floatingCard(st, sh.uid);
    case 'dmcard': return dmFloatingCard(st, sh.uid);
    case 'deck': return deckView(st, sh);
    case 'extra': {
      const used = sh.act.uid;
      return sheetView('Leaving a fight costs one more card', h('div', { class: 'opts' }, hero.hand.filter((c) => c.uid !== used).map((c) =>
        h('button', { class: 'opt', onclick: () => { ui.sheet = null; ui.armed = null; dispatch({ ...sh.act, params: { ...sh.act.params, extraDiscard: c.uid } }); } }, h('span', { class: 'opt-card' }, HERO_CARDS[c.key].name), h('span', { class: 'opt-label' }, 'Discard this one')))));
    }
    case 'hero': {
      const u = st.heroes[sh.id]; const stt = E.statsOf(st, u); const sp = E.heroSpecials(st, sh.id);
      return sheetView(null, h('div', { class: 'char-card', style: `--hc:${HEROES[sh.id].color}` },
        h('div', { class: 'char-top' }, html(portraitSvg(sh.id, 80)), h('div', {}, h('h2', {}, HEROES[sh.id].name), h('div', { class: 'small' }, `Kills ${u.kills} · VP value ${HEROES[sh.id].vp}`), h('button', { class: 'deck-open', onclick: () => { ui.sheet = { kind: 'deck', id: sh.id, tab: 'deck' }; render(); } }, 'Review deck'))),
        heroStatTiles(st, u),
        h('div', { class: 'char-sp' }, h('span', { class: 'rc-runes' }, ...(['runes', 'affinity'].includes(st.variants.special) ? E.runesFor(st, u).map((r) => h('i', { class: 'm' }, RUNE[r] ?? r)) : [])), h('div', {}, h('b', {}, `Attack special · ${sp.atk.name}`), h('div', {}, sp.atk.text))),
        h('div', { class: 'char-sp def' }, h('span', { class: 'rc-runes' }, ...(['runes', 'affinity'].includes(st.variants.special) ? E.runesFor(st, u).map((r) => h('i', { class: 'm' }, RUNE[r] ?? r)) : [])), h('div', {}, h('b', {}, `Defence special · ${sp.def.name}`), h('div', {}, sp.def.text))),
        u.gear.length || u.items.length ? h('p', { class: 'small' }, 'Gear: ', [...u.gear.map((g) => (GEAR[g] || STORY_GEAR[g]).name), ...u.items.map((i) => (i === 'treasuryKey' ? 'Treasury key' : i))].join(', ')) : null,
        u.consumables.length && sh.id === st.activeHero ? h('div', {}, 'Use: ', u.consumables.map((k) => h('button', { title: GEAR[k].text, onclick: () => { ui.sheet = null; dispatch({ type: 'useConsumable', hero: sh.id, key: k, params: { target: val('ally') } }); } }, GEAR[k].name))) : null,
        sh.id === st.activeHero ? h('button', { onclick: () => { ui.sheet = null; ui.modal = 'market'; render(); } }, `Market (${u.kills} kills to spend)`) : null));
    }
    case 'menu': {
      const go = (fn) => () => { ui.sheet = null; fn(); render(); };
      return sheetView('Menu', h('div', { class: 'menu-grid' },
        h('label', { class: 'menu-toggle' }, h('input', { type: 'checkbox', checked: ui.dmEyes ? true : null, onchange: (e) => { ui.dmEyes = e.target.checked; render(); } }), ' DM eyes (see the whole map)'),
        h('label', { class: 'menu-toggle' }, h('input', { type: 'checkbox', checked: ui.feed ? true : null, onchange: (e) => { ui.feed = e.target.checked; try { localStorage.setItem('bh-feed', ui.feed ? '1' : ''); } catch (_) {} render(); } }), ' Action feed over the map'),
        h('button', { onclick: () => { ui.sheet = { kind: 'log' }; render(); } }, 'Game log'),
        h('button', { onclick: go(() => { ui.modal = 'help'; }) }, 'How to play'),
        h('button', { onclick: go(() => { ui.modal = 'rules'; }) }, 'Rule variants'),
        h('button', { onclick: go(() => { ui.modal = 'bridged'; }) }, `Bridged content (${BRIDGED.length})`),
        h('button', { onclick: () => { ui.sheet = { kind: 'manual' }; render(); } }, 'Manual tools'),
        h('button', { onclick: () => { ui.sheet = { kind: 'odds' }; render(); } }, 'Dice odds'),
        h('button', { onclick: go(() => { ui.modal = 'sun'; }) }, 'Sun Tracker'),
        h('label', { class: 'menu-toggle' }, h('input', { type: 'checkbox', checked: ui.map3d ? true : null, onchange: (ev) => { ui.map3d = ev.target.checked; try { localStorage.setItem('bh-3d', ui.map3d ? '1' : '0'); } catch (_) {} render(); } }), ' 3D map (off: flat map)'),
        h('button', { class: 'danger' + (ui.restartArmed ? ' armed' : ''), onclick: () => {
          if (!ui.restartArmed) { ui.restartArmed = true; render(); setTimeout(() => { if (ui.restartArmed) { ui.restartArmed = false; render(); } }, 4000); return; }
          ui.restartArmed = false; ui.sheet = null; ui.modal = null; ui.pending = null; ui.radial = null; ui.inspect = null; ui.view = { mode: 'close', scale: 1, dx: 0, dy: 0, key: '' }; newGame(s().variants);
        } }, ui.restartArmed ? 'Tap again to restart the level' : 'Restart the level'),
        h('label', { class: 'menu-toggle' }, h('input', { type: 'checkbox', checked: ui.sunQuick ? true : null, onchange: (ev) => { ui.sunQuick = ev.target.checked; try { localStorage.setItem('bh-sun-quick', ui.sunQuick ? '1' : '0'); } catch (_) {} } }), ' Skip the Sun deck for ordinary turn flips')));
    }
    case 'log': return sheetView('Game log', logView(st));
    case 'manual': return sheetView('Manual tools', manualTools(st));
    case 'odds': return sheetView('Dice odds', oddsPanel());
    default: return null;
  }
}

// Every legal use of one card: try it against each door, room, enemy, prop and ally the hero can reach.
function cardTaps(st) {
  const hero = st.heroes[st.activeHero]; const vis = visibleFn(st);
  const taps = [{ kind: 'self' }];
  const near = new Set([hero.area]);
  for (const a of adjacentAreas(hero.area)) { near.add(a); for (const b of adjacentAreas(a)) near.add(b); }
  for (const a of near) if (a !== hero.area) taps.push({ kind: 'area', area: a });
  for (const c of CONNECTIONS) if (c.door && (c.a === hero.area || c.b === hero.area) && doorKnown(st, c)) taps.push({ kind: 'door', door: c.id, onlyDoor: true });
  for (const c of Object.values(st.creatures)) if (!c.dead && vis(c.area) && E.distance(c.area, hero.area) <= 3) taps.push({ kind: 'creature', id: c.id, area: c.area });
  for (const p of Object.values(st.props)) if (!p.destroyed && vis(p.area) && E.distance(p.area, hero.area) <= 1) taps.push({ kind: 'prop', id: p.id, area: p.area });
  for (const x of Object.values(st.heroes)) if (x.id !== hero.id) taps.push({ kind: 'hero', id: x.id });
  return taps;
}
function tapKey(tap) {
  if (tap.kind === 'area') return 'area:' + tap.area;
  if (tap.kind === 'door') return 'door:' + tap.door;
  if (tap.kind === 'self') return 'self';
  return tap.kind + ':' + tap.id;
}
function cardOptionsDetailed(st, uid) {
  const out = []; const seen = new Set(); const targets = new Set();
  for (const tap of cardTaps(st)) {
    for (const o of contextOptions(st, tap.onlyDoor ? { kind: 'door', door: tap.door } : tap, uid).options) {
      if (tap.onlyDoor && !/door/i.test(o.label)) continue;
      if (o.group === 'play') targets.add(tapKey(tap));
      const k = o.group + '|' + o.label; if (seen.has(k)) continue; seen.add(k); out.push(o);
    }
  }
  return { options: out, targets };
}
function cardOptions(st, uid) { return cardOptionsDetailed(st, uid).options; }

// A tapped card floats over the lower half of the screen as a card; the map above stays live.
// DM hand: tapping a card lifts it into a big readable preview, like the heroes' cards.
function dmFloatingCard(st, uid) {
  const c = st.dm.hand.find((x) => x.uid === uid); if (!c) return null;
  const def = DM_CARDS[c.key]; const t = dmCardText(st, c);
  const cr = st.dm.active && st.creatures[st.dm.active]; const str = cr ? E.statsOf(st, cr).str : null;
  const close = () => { ui.sheet = null; render(); };
  const how = cr ? (t.attack || def.impl.kind !== 'slot' ? 'Drag it onto the map to play it, or discard it to move.' : 'Drag it onto the map to use this skill.') : 'Choose a creature to activate first. Slot cards become that creature\'s own skill.';
  return h('div', { class: `float-card dm-float ${(def.type || '').toLowerCase()}`, role: 'dialog', 'aria-label': t.name },
    h('div', { class: 'fc-head' }, h('div', {}, h('b', {}, t.name), h('small', {}, `${t.name !== def.name ? def.name + ' · ' : ''}${def.type || 'DM card'}${cr ? ' · ' + CREATURES[cr.type].name : ''}`)),
      cr ? typeBadge({ type: def.type, impl: t.attack || def.impl }, str) : null,
      h('button', { class: 'fc-close', title: 'Put the card back', onclick: close }, '×')),
    h('div', { class: 'fc-body' },
      cr ? damageLine(st, t.attack, str) : null,
      h('p', { class: 'fc-text' }, cardText(st, t.text || '')),
      h('p', { class: 'fc-note' }, how)));
}
function floatingCard(st, uid) {
  const hero = st.heroes[st.activeHero]; if (!hero) return null;
  const c = hero.hand.find((x) => x.uid === uid); if (!c) return null;
  const def = HERO_CARDS[c.key]; const kw = def.keywords || [];
  const opts = cardOptions(st, c.uid);
  const play = opts.filter((o) => o.group === 'play'); const disc = opts.filter((o) => o.group === 'discard');
  const close = () => { ui.sheet = null; ui.armed = null; render(); };
  const chip = (o) => h('button', { class: 'fc-opt' + (o.group === 'discard' ? ' disc' : ''), onclick: () => runOption(o) }, o.group === 'discard' ? o.label.replace(/^Discard to (\w)/, (_, ch) => ch.toUpperCase()) : o.label, o.extra ? h('small', {}, ' +1 discard') : null);
  const instant = ['reduce', 'negate', 'takeCover'].includes(def.impl.kind) || kw.includes('Tuck and Roll') || (def.type === 'Instant' && def.impl.kind === 'status');
  const other = [];
  if (kw.includes('Trade In Value')) other.push(h('button', { class: 'fc-opt', onclick: () => { ui.sheet = null; dispatch({ type: 'tradeIn', hero: hero.id, uid: c.uid }); } }, 'Trade in, draw a new card'));
  if (kw.includes('Helter Skelter')) other.push(h('button', { class: 'fc-opt', onclick: () => { ui.sheet = null; dispatch({ type: 'helterSkelter', hero: hero.id, uid: c.uid }); } }, 'Helter Skelter: reshuffle, draw two'));
  other.push(h('button', { class: 'fc-opt quiet', onclick: () => { ui.endDiscards.has(c.uid) ? ui.endDiscards.delete(c.uid) : ui.endDiscards.add(c.uid); render(); } }, ui.endDiscards.has(c.uid) ? '✓ Discard when the turn ends' : 'Discard when the turn ends'));
  const left = E.playLimit(st, hero) - hero.played;
  return h('div', { class: `float-card ${(def.type || '').toLowerCase()}`, role: 'dialog', 'aria-label': def.name },
    h('div', { class: 'fc-head' }, h('div', {}, h('b', {}, def.name), h('small', {}, `${def.type}${def.level ? ' · Lvl ' + def.level : ''}`)),
      null,
      h('button', { class: 'fc-close', title: 'Put the card back', onclick: close }, '×')),
    h('div', { class: 'fc-body' },
      damageLine(st, attackSpecOf(def.impl), E.statsOf(st, hero).str),
      h('p', { class: 'fc-text' }, cardText(st, def.text)),
      kw.length ? h('div', { class: 'card-kw' }, kw.map((k) => h('span', { title: SUPPLEMENTAL[k] || '' }, k))) : null,
      h('div', { class: 'fc-sec' }, h('h4', {}, 'Play it', h('small', {}, ` · ${left} of ${E.playLimit(st, hero)} plays left`)),
        play.length ? h('div', { class: 'fc-opts' }, play.map(chip)) : h('p', { class: 'fc-note' }, instant ? 'Played when someone is attacked: it appears on the attack screen.' : (cardWhy(st, c.uid) || 'Nothing in reach right now.')),
        play.length ? h('p', { class: 'fc-note' }, 'Or tap a glowing target on the map.') : null),
      h('div', { class: 'fc-sec' }, h('h4', {}, 'Or discard it to…'), disc.length ? h('div', { class: 'fc-opts' }, disc.map(chip)) : h('p', { class: 'fc-note' }, 'No discard actions available.')),
      kw.includes('Steroids') ? h('p', { class: 'fc-note' }, 'Steroids: discard after an attack roll for +1 damage (manual tools for now).') : null,
      h('div', { class: 'fc-sec' }, h('div', { class: 'fc-opts' }, other))));
}
function cardWhy(st, uid) {
  for (const tap of cardTaps(st)) { const r = contextOptions(st, tap, uid); if (r.why) return r.why; }
  return '';
}

// a creature, prop or door grabs the drop only when the finger is this close (px); elsewhere the room under the finger wins (Brent: smaller hit boxes)
const UNIT_SNAP = 34;
// ---- drag a card onto the map: a line and reticle snap to what the card can reach,
// the actions preview there while you hover, and turn solid when you let go.
function dragBlockedReason(st, uid, targets) {
  if (st.phase !== 'hero' || !st.activeHero) return '';
  const c = st.heroes[st.activeHero].hand.find((x) => x.uid === uid); if (!c) return '';
  const def = HERO_CARDS[c.key];
  // V1 Rules: a downed hero plays one card, and only to move, investigate, disarm or make a Basic attack
  if (st.heroes[st.activeHero].downed && !['basic', 'move'].includes(def.impl.kind)) return `${HEROES[st.activeHero].short} is downed: only a Basic attack or a move can be played (V1 Rules). This card can still be discarded to move, investigate or disarm.`;
  if (def.impl.kind === 'revive') {
    const down = Object.values(st.heroes).filter((x) => x.downed && x.id !== st.activeHero);
    if (!down.length) return 'No one is down. Revive brings back a downed ally in your area.';
    if (down.some((x) => targets.has('hero:' + x.id))) return '';
    const r = contextOptions(st, { kind: 'hero', id: down[0].id }, uid).why;
    return r ? `Can't revive ${HEROES[down[0].id].short}: ${r}` : '';
  }
  return '';
}
function dragTargets(st, uid) {
  if (st.phase === 'dm') return dmDragTargets(st, uid);
  const hero = st.heroes[st.activeHero]; const map = new Map();
  for (const tap of cardTaps(st)) {
    const t = tap.onlyDoor ? { kind: 'door', door: tap.door } : tap;
    let opts = contextOptions(st, t, uid).options;
    if (tap.onlyDoor) opts = opts.filter((o) => /door/i.test(o.label));
    if (!opts.length) continue;
    // your own room is one target, anchored at its centre (not on your hero's token)
    if (tap.kind === 'self') map.set('area:' + hero.area, { tap: t, opts });
    else map.set(tapKey(tap), { tap: t, opts });
  }
  return map;
}
function radialItems(opts) {
  const verbs = opts.map(verbOf);
  return opts.map((o, i) => {
    const dup = verbs.filter((v) => v === verbs[i]).length > 1;
    let label = dup ? o.label.replace(/^Discard to (\w)/, (_, ch) => ch.toUpperCase()) : verbs[i];
    if (label.length > 26) label = verbs[i];
    return { o, label, disc: o.group === 'discard' };
  });
}
// Pills around a centre point. `place(box)` positions the container; children sit on an arc.
function radialPills(opts, { solid, onPick, onCancel }) {
  const items = radialItems(opts);
  const box = h('div', { class: 'radial' + (solid ? ' solid' : ' preview') });
  const n = items.length;
  const span = n <= 1 ? 0 : n <= 3 ? 110 : n <= 5 ? 170 : 300;
  const R = n <= 3 ? 74 : 92;
  items.forEach((it, i) => {
    const ang = (-90 - span / 2 + (n <= 1 ? span / 2 : (span * i) / (n - 1))) * Math.PI / 180;
    const b = h(solid ? 'button' : 'div', { class: 'rpill' + (it.disc ? ' disc' : ''), style: `left:${Math.cos(ang) * R}px;top:${Math.sin(ang) * R}px` },
      it.label, it.disc ? h('small', {}, 'discard') : null, it.o.extra ? h('small', {}, '+1 card') : null);
    if (solid) pressable(b, () => onPick(it.o));
    box.append(b);
  });
  if (solid) { const x = h('button', { class: 'rpill rx', title: 'Put the card back' }, '×'); pressable(x, onCancel); box.append(x); }
  return box;
}
// Fire on pointerup (as well as click): after a touch drag some browsers drop the next click.
function pressable(el, fn) {
  let down = false, done = false;
  const go = (e) => { e.stopPropagation(); e.preventDefault(); if (done) return; done = true; ui.quietUntil = Date.now() + 400; fn(); };
  el.addEventListener('pointerdown', (e) => { down = true; e.stopPropagation(); });
  el.addEventListener('pointerup', (e) => { if (down) go(e); });
  el.addEventListener('click', go);
}
// keep every pill on screen by nudging the whole menu
function clampRadial(box, bounds) {
  let dx = 0, dy = 0;
  for (const el of box.children) {
    const r = el.getBoundingClientRect();
    if (r.left + dx < bounds.left + 6) dx = bounds.left + 6 - r.left;
    if (r.right + dx > bounds.right - 6) dx = bounds.right - 6 - r.right;
    if (r.top + dy < bounds.top + 6) dy = bounds.top + 6 - r.top;
    if (r.bottom + dy > bounds.bottom - 6) dy = bounds.bottom - 6 - r.bottom;
  }
  box.style.transform = `translate(${dx}px,${dy}px)`;
}
function radialMenu(st, g, wrap) {
  const R = ui.radial; if (!R || !dragTurn(st) || blockingPanel(st)) return null;
  if (!handOf(st).some((c) => c.uid === R.uid)) { ui.radial = null; return null; }
  const { options } = contextOptions(st, R.tap, R.uid);
  if (!options.length) { ui.radial = null; return null; }
  const box = radialPills(options, { solid: true, onPick: (o) => { ui.radial = null; runOption(o); }, onCancel: () => { ui.radial = null; render(); } });
  box.style.visibility = 'hidden';
  requestAnimationFrame(() => {
    if (!ui.board || !ui.board.live()) return;
    const sp = ui.board.screen(R.at[0], R.at[1]); const r = wrap.getBoundingClientRect();
    box.style.left = (sp.x - r.left) + 'px'; box.style.top = (sp.y - r.top) + 'px';
    clampRadial(box, r);
    box.style.visibility = 'visible';
  });
  return box;
}
// Whose cards can be dragged onto the map right now: the active hero's, or the activated creature's (DM).
function dragTurn(st) { return (st.phase === 'hero' && !!st.activeHero) || (st.phase === 'dm' && !!st.dm.active); }
function handOf(st) { return st.phase === 'dm' ? st.dm.hand : st.activeHero ? st.heroes[st.activeHero].hand : []; }

// ---- the Dungeon Master's turn
// DM turn cues on the board: who can activate now, and who is resting after acting last cycle
function dmCue(st) {
  if (st.phase !== 'dm' || st.result) return null;
  if (st.dm.active) return { ready: new Set(), resting: new Set(), active: st.dm.active };
  const t = dmActivateTargets(st);
  const ready = new Set(t ? [...t].map((k) => k.split(':')[1]) : []);
  const resting = new Set();
  const last = st.dm.last && st.creatures[st.dm.last];
  if (last && st.variants.turnOrder !== 'round' && E.creatureCanAct(st, last) && !ready.has(last.id)) resting.add(last.id);
  return { ready, resting };
}
function dmPrompt(st) {
  const c = ui.dmCue; if (!c) return null;
  if (st.dm.excess) return null;
  if (c.active) {
    const cr = st.creatures[c.active]; if (!cr) return null; const n = st.dm.playsLeft;
    if (st.dm.thenMove && !st.pending) return h('div', { class: 'dm-prompt active' }, `${CREATURES[st.creatures[st.dm.thenMove].type].name} moves on · tap a glowing room`);
    if (E.sharedDM(st) && !st.pending) {
      const who = CREATURES[cr.type].name;
      const info = n <= 0 ? (st.dm.used >= 2 ? 'Fatigued next turn' : 'Action spent')
        : st.dm.used === 2 ? 'Bonus boss action'
        : st.dm.fatigued === cr.id ? 'Fatigued · 1 action' : `${n} action${n === 1 ? '' : 's'} left`;
      return h('div', { class: 'dm-prompt active' }, `${who} · ${info}`);
    }
    if (n <= 0 && !st.pending) return h('div', { class: 'dm-prompt done' }, `${CREATURES[cr.type].name} is done · tap End activation`);
    return h('div', { class: 'dm-prompt active' }, `${CREATURES[cr.type].name} is active · ${n} action${n === 1 ? '' : 's'} left`);
  }
  const rest = [...c.resting].map((id) => CREATURES[st.creatures[id].type].name);
  if (E.sharedDM(st) && c.ready.size) return h('div', { class: 'dm-prompt' },
    st.dm.activationsLeft === 1 ? 'Choose another creature for the last action' : 'Choose a creature');
  const text = c.ready.size && st.dm.activationsLeft > 0 ? 'Choose a creature to activate'
    : rest.length ? `${rest[0]} is resting this cycle` : st.dm.activationsLeft > 0 ? 'No creature can act' : '';
  if (!text) return null;
  return h('div', { class: 'dm-prompt' + (c.ready.size ? '' : ' rest') }, text);
}
// "The DM draws N" at the start of the DM turn, so the hand change is noticed
function drawCallout(st) {
  if (st.phase !== 'dm' || !st.dm.drawSeq) return null;
  const now = Date.now();
  if (st.dm.drawSeq > (ui.drawSeen || 0)) { ui.drawSeen = st.dm.drawSeq; ui.drawAt = now; setTimeout(() => render(), 2500); }
  const age = now - (ui.drawAt || 0); if (age > 2400) return null;
  const n = st.dm.drawn || 0;
  const lim = E.sharedDM(st) ? st.dm.limit : E.dmHandLimit(st);
  const backs = n <= 0 ? null : h('div', { class: 'dc-backs' }, ...Array.from({ length: Math.min(n, 8) }, (_, i) => h('span', { class: 'dc-back', style: `--i:${i};--n:${Math.min(n, 8)};animation-delay:${i * 90 - age}ms` })));
  return h('div', { class: 'draw-call', style: `animation-delay:${-age}ms` },
    backs,
    h('b', {}, n > 0 ? `+${n} card${n === 1 ? '' : 's'}` : n < 0 ? `−${-n} card${n === -1 ? '' : 's'}` : 'No cards drawn'),
    n < 0 ? h('small', {}, 'Discarded down to the hand limit') : null,
    h('small', {}, `Dungeon Master's hand ${st.dm.hand.length}${lim != null ? ` / limit ${lim}` : ''}`));
}
// Barge-style "attack, then move": the rooms the creature can step into glow; tap one
function thenMoveTargets(st) {
  const id = st.phase === 'dm' && st.dm.thenMove; if (!id || st.pending) return null;
  return new Set(E.thenMoveOptions(st, st.creatures[id]).map((a) => 'area:' + a));
}
function dmActivateTargets(st) {
  if (st.phase !== 'dm' || st.dm.active || st.dm.activationsLeft <= 0 || blockingPanel(st)) return null;
  const out = new Set();
  for (const c of Object.values(st.creatures)) if (!c.dead && !trialAct(st, { type: 'dmActivate', creature: c.id })) out.add('creature:' + c.id);
  return out.size ? out : null;
}
function dmDragTargets(st, uid) {
  const cr = st.creatures[st.dm.active]; const map = new Map();
  const taps = [{ kind: 'self' }];
  const near = new Set([cr.area]);
  for (const a of adjacentAreas(cr.area)) { near.add(a); for (const b of adjacentAreas(a)) near.add(b); }
  for (const a of near) if (a !== cr.area) taps.push({ kind: 'area', area: a });
  for (const x of Object.values(st.heroes)) taps.push({ kind: 'hero', id: x.id });
  for (const c of Object.values(st.creatures)) if (!c.dead && c.id !== cr.id) taps.push({ kind: 'creature', id: c.id, area: c.area });
  for (const p of Object.values(st.props)) if (!p.destroyed && E.distance(p.area, cr.area) <= 1) taps.push({ kind: 'prop', id: p.id, area: p.area });
  for (const t of taps) {
    const opts = dmOptionsAt(st, t, { uid }).options; if (!opts.length) continue;
    map.set(t.kind === 'self' ? 'area:' + cr.area : tapKey(t), { tap: t, opts });
  }
  return map;
}
// The camera follows the DM's turn: it stays put while choosing a creature, closes in on it once activated,
// and goes back to the close-up on the heroes after.
function dmCamera(st) {
  const k = st.phase === 'dm' ? (st.dm.active ? 'act:' + st.dm.active : 'pick') : 'hero';
  if (k === ui.dmCamKey) return;
  const was = ui.dmCamKey; ui.dmCamKey = k;
  if (was == null && k === 'hero') return;
  if (k === 'pick') return; // the DM's turn starts in the same view; the other rooms just appear
  Object.assign(ui.view, { mode: 'close', dx: 0, dy: 0, scale: 1 });
}
function dmDock(st, box) {
  if (st.dm.excess) { box.append(dmTrimControls(st)); return; }
  const shared = E.sharedDM(st);
  const limit = shared ? st.dm.limit : E.dmHandLimit(st);
  const cr = st.dm.active && st.creatures[st.dm.active];
  if (!cr) {
    const targets = dmActivateTargets(st);
    box.append(h('div', { class: 'chip-row' },
      h('div', { class: 'hero-chip dm-chip' }, h('span', { class: 'dm-badge' }, 'DM'),
        h('span', { class: 'chip-text' }, h('b', {}, 'Dungeon Master'),
          h('small', {}, `${st.dm.activationsLeft} ${shared ? 'action' : 'activation'}${st.dm.activationsLeft === 1 ? '' : 's'} · ${st.dm.hand.length}${limit == null ? '' : '/' + limit} cards`))),
      discardPile(st.dm.discard.length),
      h('button', { class: 'end-turn', onclick: () => dispatch({ type: 'dmEndPhase' }) }, 'End DM turn')));
    const powers = dmPowersRow(st); if (powers) box.append(powers);
    const resting = ui.dmCue && [...ui.dmCue.resting][0];
    const tip = st.dm.activationsLeft <= 0 ? 'No activations left. End the DM turn.' : targets ? '' : resting ? `${CREATURES[st.creatures[resting].type].name} acted last cycle and is resting. End the DM turn.` : 'No creature can act right now.';
    if (shared) {
      const info = !targets ? (st.dm.limit == null && !st.dm.activatedThisPhase.length ? 'No active creatures. One card drawn.' : 'No more creatures can act.')
        : st.dm.activationsLeft === 2 ? 'Use both actions together or split them.' : 'One action left.';
      box.append(h('div', { class: 'dm-tip' }, info));
    } else box.append(h('div', { class: 'dm-tip' }, tip, h('span', { class: 'dm-legend' }, h('i', { class: 'lg-ready' }), 'can activate', h('i', { class: 'lg-rest' }), 'resting', h('i', { class: 'lg-dim' }), 'not found', h('i', { class: 'lg-grey' }), 'inactive zone')));
    if (targets) {
      const last = st.dm.last && st.creatures[st.dm.last];
      box.append(h('div', { class: 'dm-pick' }, [...targets].map((k) => st.creatures[k.split(':')[1]]).map((c) => {
        const b = h('button', { class: 'dm-pick-c' }, h('span', { class: 'ci-token' }, CREATURES[c.type].abbr), h('span', {}, h('b', {}, CREATURES[c.type].name), h('small', {}, AREAS[c.area].name,
          shared && c.id === st.dm.fatigued ? ' · Fatigued (1)' : shared && CREATURES[c.type].boss && st.dm.activationsLeft === 2 ? ' · Boss (+1)' : '')));
        pressable(b, () => { ui.inspect = null; dispatch({ type: 'dmActivate', creature: c.id }); });
        return b;
      })));
      if (last && !targets.has('creature:' + last.id) && !last.dead) box.append(h('div', { class: 'dm-legend dm-cool' }, `${CREATURES[last.type].name} (${AREAS[last.area].name}) acted last cycle and is resting.`));
    }
    const summon = !targets && !resting && st.dm.hand.length >= 3 && !E.liveCreatures(st).some(c => E.creatureCanAct(st, c))
      && Object.keys(AREAS).some(area => !trialAct(st, { type: 'dmSummon', area }));
    if (summon && (!shared || st.dm.limit == null)) {
      box.append(h('div', { class: 'dm-tip' }, 'Summon a Wolf Hound (discards 3 cards): ', select('summonArea', areaOptions(a => !trialAct(st, { type: 'dmSummon', area: a }))),
        h('button', { onclick: () => dispatch({ type: 'dmSummon', area: val('summonArea') }) }, 'Summon')));
    }
    if (shared || !targets) box.append(dmHandFan(st, false));
    return;
  }
  const d = CREATURES[cr.type]; const cap = E.woundCap(st, cr);
  const spent = (st.dm.playsLeft <= 0 || (shared && !E.creatureCanAct(st, cr))) && !st.pending && !st.dm.thenMove;
  const canSwitch = shared && st.dm.activationsLeft > 0 && E.liveCreatures(st).some(c =>
    c.id !== cr.id && E.creatureCanAct(st, c) && !st.dm.activatedThisPhase.includes(c.id));
  const finish = shared && !canSwitch;
  const label = shared ? (finish ? 'End DM turn' : 'Switch') : (spent ? 'End activation' : 'Done');
  box.append(h('div', { class: 'chip-row' },
    h('button', { class: 'hero-chip dm-chip', onclick: () => { ui.inspect = cr.id; ui.inspectMore = true; render(); } },
      h('span', { class: 'ci-token' }, d.abbr),
      h('span', { class: 'chip-text' }, h('b', {}, d.name), h('span', {}, ` Str ${E.statsOf(st, cr).str} `), h('span', { class: 'hearts' }, '♥'.repeat(Math.max(0, cap - cr.wounds)), h('span', { class: 'lost-h' }, '♥'.repeat(Math.min(cap, cr.wounds)))),
        h('small', {}, `${AREAS[cr.area].name} · `, actionPips(st.dm.playsLeft, shared ? st.dm.used + st.dm.playsLeft : d.playLimit || 2)))),
    h('button', { class: 'end-turn' + (spent ? ' ready' : ''), disabled: !!st.dm.thenMove, onclick: () => dispatch({ type: finish ? 'dmEndPhase' : 'dmEndActivation' }) }, label)));
  // all actions used: say so plainly, park the hand, and point at the button that ends the activation
  if (st.dm.thenMove && !st.pending) {
    const opts = E.thenMoveOptions(st, st.creatures[st.dm.thenMove]);
    box.append(h('div', { class: 'dm-spent then-move' }, `${d.name} moves to an adjacent area.`, h('span', {}, 'Tap a glowing room, or pick one:'),
      h('div', { class: 'tm-opts' }, ...opts.map((a) => h('button', { class: 'fc-opt', onclick: () => dispatch({ type: 'dmThenMove', to: a }) }, AREAS[a].name)))));
    return;
  }
  if (shared && !st.pending) {
    const info = spent ? (canSwitch ? 'Switch creatures to spend the remaining action.' : 'No more actions here.')
      : st.dm.used === 1 && st.dm.playsLeft ? 'Act again and this creature gets only one action next turn.' : '';
    if (info) box.append(h('div', { class: 'dm-tip' }, info));
  }
  if (spent && !shared) box.append(h('div', { class: 'dm-spent' }, `${d.name} has used all ${d.playLimit || 2} actions.`, h('span', {}, 'Tap End activation to finish.')));
  box.append(dmHandFan(st, !spent));
}
// Dungeon Power cards the DM holds: tap one to read it and play it (Black Spot asks for a zone).
function dmPowersRow(st) {
  const hand = st.dm.powerHand || [];
  const inPlay = st.dm.powers.map((p) => DUNGEON_POWERS[p].name + (p === 'blackSpot' && st.dm.blackSpot ? ` (${ZONE_NAMES[st.dm.blackSpot] || st.dm.blackSpot} zone)` : ''));
  if (!hand.length && !inPlay.length) return null;
  const open = ui.powerOpen && hand.includes(ui.powerOpen) ? ui.powerOpen : null;
  const row = h('div', { class: 'dm-powers' }, h('span', { class: 'dp-label' }, 'Dungeon Powers'),
    ...hand.map((k) => { return h('button', { class: 'dp-card' + (open === k ? ' on' : ''), onclick: () => { ui.powerOpen = open === k ? null : k; render(); } }, DUNGEON_POWERS[k].name); }),
    inPlay.length ? h('span', { class: 'dp-inplay' }, 'In play: ' + inPlay.join(', ')) : null);
  if (!open) return row;
  const P = DUNGEON_POWERS[open];
  const play = (params) => { ui.powerOpen = null; dispatch({ type: 'dmPlayPower', key: open, params }); };
  const zones = open === 'blackSpot' ? E.blackSpotZones(st) : null;
  return h('div', {}, row, h('div', { class: 'dp-sheet' }, h('b', {}, P.name), P.bridged ? bridgedBadge(P.bridged) : null, h('div', { class: 'dp-text' }, P.text),
    zones ? (zones.length ? h('div', { class: 'tm-opts' }, ...zones.map((z) => h('button', { class: 'fc-opt', onclick: () => play({ zone: z }) }, `Play on ${ZONE_NAMES[z] || z} zone`)))
      : h('small', {}, 'No active zone to place it on yet.'))
      : h('div', { class: 'tm-opts' }, h('button', { class: 'fc-opt', onclick: () => play({}) }, 'Play it'))));
}
function actionPips(left, total) {
  return h('span', { class: 'pips', title: `${left} of ${total} actions left` }, ...Array.from({ length: total }, (_, i) => h('i', { class: i < left ? 'on' : '' })), ` ${left} action${left === 1 ? '' : 's'} left`);
}
function dmHandFan(st, live) {
  const hand = h('div', { class: 'hand-fan' + (live ? '' : ' idle') });
  st.dm.hand.forEach((c, i) => {
    const def = DM_CARDS[c.key]; const t = dmCardText(st, c);
    const btn = h('button', { 'data-uid': c.uid, class: `hcard dmcard ${(def.type || '').toLowerCase()}${ui.radial && ui.radial.uid === c.uid ? ' armed' : ''}`, onclick: () => { if (ui.dragSwallow) { ui.dragSwallow = false; return; } ui.radial = null; ui.sheet = { kind: 'dmcard', uid: c.uid }; render(); } },
      h('b', { class: 'hc-name' }, t.name),
      st.dm.active && st.creatures[st.dm.active] ? typeBadge({ type: def.type, impl: t.attack || def.impl }, E.statsOf(st, st.creatures[st.dm.active]).str) : null,
      t.name !== def.name ? h('span', { class: 'hc-type' }, def.name) : null,
      st.dm.active && st.creatures[st.dm.active] ? damageLine(st, t.attack, E.statsOf(st, st.creatures[st.dm.active]).str) : null,
      h('span', { class: 'hc-text' }, t.text));
    const n = st.dm.hand.length, off = i - (n - 1) / 2;
    btn.style.setProperty('--rot', `${off * 5}deg`); btn.style.setProperty('--lift', `${Math.abs(off) ** 2 * 5}px`);
    if (live) enableCardDrag(btn, c.uid);
    hand.append(btn);
  });
  if (!st.dm.hand.length) hand.append(h('div', { class: 'dock-msg' }, 'No cards in hand.'));
  return hand;
}

function enableCardDrag(card, uid) {
  // iOS Safari can ignore touch-action and start a native scroll, which cancels the pointer
  // stream mid-drag. Claim upward pulls at the touch level so the drag keeps its events;
  // sideways swipes still scroll the hand.
  let t0 = null, claimed = false;
  card.addEventListener('touchstart', (e) => { const t = e.touches[0]; t0 = t ? [t.clientX, t.clientY] : null; claimed = false; }, { passive: true });
  card.addEventListener('touchmove', (e) => {
    if (!t0 || e.touches.length !== 1) return;
    const t = e.touches[0]; const dx = t.clientX - t0[0], dy = t.clientY - t0[1];
    if (!claimed && dy < 0 && Math.abs(dy) > Math.abs(dx)) claimed = true;
    if (claimed && e.cancelable) e.preventDefault();
  }, { passive: false });
  card.addEventListener('touchend', () => { t0 = null; claimed = false; }, { passive: true });
  card.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const st = s(); if (!dragTurn(st) || blockingPanel(st)) return;
    const sx = e.clientX, sy = e.clientY; let drag = null;
    const begin = () => {
      const board = ui.board; if (!board || !board.live()) return null;
      const targets = dragTargets(st, uid);
      ui.pending = null; ui.radial = null;
      if (ui.sheet) { ui.sheet = null; document.querySelectorAll('#app .float-card, #app .sheet-bg').forEach((x) => x.remove()); }
      document.querySelectorAll('#app .verbs, #app .confirm-bar').forEach((x) => x.remove());
      const cands = board.candidates(new Set(targets.keys()));
      board.mark(cands.map((c) => c.key), 'drag-target', true);
      card.classList.add('dragging');
      const cr = card.getBoundingClientRect();
      const layer = svg('svg', { class: 'drag-layer', width: '100%', height: '100%' });
      const line = svg('line', { x1: cr.left + cr.width / 2, y1: cr.top + 8, x2: sx, y2: sy, class: 'drag-line' });
      const ret = svg('g', { class: 'reticle', style: 'display:none' }, svg('circle', { r: 26 }), svg('path', { d: 'M-36 0H-16M16 0H36M0 -36V-16M0 16V36' }));
      const dot = svg('circle', { r: 7, class: 'drag-dot' });
      layer.append(line, ret, dot);
      const holder = h('div', { class: 'drag-wrap' }, layer);
      // say why a card can't be used where you'd expect (e.g. Revive while in a fight)
      const why = dragBlockedReason(st, uid, targets);
      if (why) holder.append(h('div', { class: 'drag-why' }, why));
      document.body.append(holder);
      try { card.setPointerCapture(e.pointerId); } catch (_) {}
      return { board, targets, cands, layer, line, ret, dot, holder, snap: null, preview: null, why };
    };
    const snapAt = (d, x, y) => {
      const inArea = d.board.areaAt(x, y);
      // the finger right on a pawn, prop or door: that's the target
      const onObj = d.board.objectAt ? d.board.objectAt(x, y) : null;
      let best = null;
      for (const c of d.cands) {
        if (c.kind === 'area') {
          if (c.key !== inArea) continue;
          const t = d.targets.get(c.key); const [ax, ay] = tapPoint(st, t.tap.kind === 'self' ? { kind: 'self' } : t.tap);
          const sp = d.board.screen(ax, ay);
          if (!best || UNIT_SNAP + 18 < best.score) best = { key: c.key, score: UNIT_SNAP + 18, x: sp.x, y: sp.y, sx: ax, sy: ay };
        } else {
          const sp = d.board.screen(c.x, c.y);
          const dist = c.key === onObj ? 0 : Math.hypot(sp.x - x, sp.y - y);
          // hysteresis: the target already held lets go a little further out, so a finger hovering on the
          // edge does not flicker between the doorway and the room (Brent's up-and-down glitch)
          const reach = d.snap && d.snap.key === c.key ? UNIT_SNAP + 18 : UNIT_SNAP;
          if (dist < reach && (!best || dist < best.score)) best = { key: c.key, score: dist, x: sp.x, y: sp.y, sx: c.x, sy: c.y };
        }
      }
      return best;
    };
    const move = (ev) => {
      if (!drag) {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (dy > -14 || Math.abs(dy) < Math.abs(dx) * 1.2) { if (Math.hypot(dx, dy) > 24) cleanup(); return; }
        drag = begin(); if (!drag) { cleanup(); return; }
      }
      ev.preventDefault();
      const x = ev.clientX, y = ev.clientY;
      const sn = snapAt(drag, x, y);
      const tx = sn ? sn.x : x, ty = sn ? sn.y : y;
      drag.line.setAttribute('x2', tx); drag.line.setAttribute('y2', ty);
      drag.ret.setAttribute('transform', `translate(${tx},${ty})`);
      drag.ret.classList.toggle('on', !!sn);
      // the reticle marks the snapped target only; the 3D board draws its own on the target
      drag.ret.style.display = sn && !drag.board.ownReticle ? '' : 'none';
      drag.dot.setAttribute('cx', x); drag.dot.setAttribute('cy', y);
      if ((sn && sn.key) !== (drag.snap && drag.snap.key)) {
        if (drag.snap) drag.board.mark([drag.snap.key], 'drag-snap', false);
        if (drag.preview) { drag.preview.remove(); drag.preview = null; }
        if (sn) {
          drag.board.mark([sn.key], 'drag-snap', true);
          const pOpts = drag.targets.get(sn.key).opts; const pv = radialPills(pOpts, { solid: false });
          if (releasePlan(pOpts).kind === 'auto') pv.classList.replace('preview', 'certain');
          pv.style.left = sn.x + 'px'; pv.style.top = sn.y + 'px';
          drag.holder.append(pv); clampRadial(pv, { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
          drag.preview = pv;
        }
      } else if (sn && drag.preview && (Math.abs(sn.x - drag.snap.x) > 2 || Math.abs(sn.y - drag.snap.y) > 2)) {
        // same target but it moved on screen: follow it and keep it inside the screen
        drag.preview.style.left = sn.x + 'px'; drag.preview.style.top = sn.y + 'px';
        clampRadial(drag.preview, { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
      }
      window.bhDragSwitches = (window.bhDragSwitches || 0) + ((sn && sn.key) !== (drag.snap && drag.snap.key) ? 1 : 0);
      drag.snap = sn;
    };
    const up = () => {
      const d = drag; cleanup();
      if (!d) return;
      ui.dragSwallow = true; setTimeout(() => { ui.dragSwallow = false; }, 400);
      d.holder.remove(); d.board.unmarkAll(); card.classList.remove('dragging');
      if (d.snap) {
        const t = d.targets.get(d.snap.key);
        const sp = { x: d.snap.sx, y: d.snap.sy };
        ui.error = '';
        ui.lastDrop = { x: d.snap.x, y: d.snap.y, t: Date.now() };
        const plan = releasePlan(contextOptions(s(), t.tap, uid).options);
        if (plan.kind === 'auto') { ui.radial = null; ui.sheet = null; runOption(plan.option); return; }
        if (plan.kind === 'menu') ui.radial = { uid, tap: t.tap, at: [sp.x, sp.y] };
      } else ui.error = d.why || 'Drop the card on a glowing spot to use it.';
      render();
    };
    function cleanup() { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); }
    const cancel = () => { const d = drag; cleanup(); if (d) { d.holder.remove(); d.board.unmarkAll(); card.classList.remove('dragging'); render(); } };
    window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
  });
}

// ---- investigate findings: a centred dialog with an eye; closing tucks it into a small eye button
const EYE_SVG = `<svg viewBox="0 0 100 64" class="eye-svg"><g class="lid"><path d="M4 32 Q50 -8 96 32 Q50 72 4 32Z" fill="#fdf6e3" stroke="#5b3a10" stroke-width="5"/><g class="iris"><circle cx="50" cy="32" r="17" fill="#3f8f6c"/><circle cx="50" cy="32" r="17" fill="none" stroke="#1f4f3a" stroke-width="3"/><circle cx="50" cy="32" r="8" fill="#111"/><circle cx="44" cy="26" r="4" fill="#fff"/></g><path d="M20 18 L14 10 M35 10 L33 2 M50 7 V-1 M65 10 L67 2 M80 18 L86 10" stroke="#5b3a10" stroke-width="4" stroke-linecap="round"/></g></svg>`;
function selectedArea(st) {
  if (ui.sel.mapArea && AREAS[ui.sel.mapArea]) return ui.sel.mapArea;
  return st.activeHero ? st.heroes[st.activeHero].area : null;
}
function findingsFor(st, area) {
  if (!area) return [];
  const room = AREAS[area].room; const here = new Set(Object.values(st.creatures).filter((c) => !c.dead && c.area === area).map((c) => c.type));
  const seenLore = new Set();
  return (st.findings || []).filter((f) => {
    if (f.kind === 'room') return f.room === room;
    if (f.kind === 'lore' && here.has(f.type) && !seenLore.has(f.type)) { seenLore.add(f.type); return true; }
    return false;
  });
}
function freshFindings(st) { return (st.findings || []).filter((f) => f.seq > (ui.findSeen || 0)); }
function findingTitle(f) {
  if (f.kind === 'lore') return CREATURES[f.type].name;
  return AREAS[f.area] ? (AREAS[f.area].room === 'meadhall' ? 'The Mead Hall' : AREAS[f.area].name) : 'What you found';
}
function findingDialog(st) {
  let list, title, options = null, closable = true, area = null;
  if (st.prompt && !st.result && !st.pending) {
    const f = freshFindings(st).filter((x) => x.kind === 'room' && x.room === st.prompt.room).pop();
    title = f ? findingTitle(f) : 'You find something';
    list = [{ lines: [st.prompt.text] }];
    options = st.prompt.options; closable = false;
  } else if (freshFindings(st).length && !blockingPanel(st)) {
    list = freshFindings(st); title = findingTitle(list[list.length - 1]); area = list[list.length - 1].area;
  } else if (ui.findOpen) {
    list = findingsFor(st, ui.findOpen); area = ui.findOpen;
    if (!list.length) { ui.findOpen = null; return null; }
    title = AREAS[area].room === 'meadhall' ? 'The Mead Hall' : AREAS[area].name;
  } else return null;
  const close = () => {
    const card = bg.querySelector('.find-card'); const from = card.getBoundingClientRect();
    const ghost = card.cloneNode(true);
    ui.findSeen = st.findingSeq || 0; ui.findOpen = null; ui.toastFrom = st.log.length;
    if (area) ui.sel.mapArea = area;
    render();
    const eye = document.querySelector('.eye-drawer');
    if (!eye) return;
    const to = eye.getBoundingClientRect();
    Object.assign(ghost.style, { position: 'fixed', left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px', margin: 0, zIndex: 60, transformOrigin: 'center', transition: 'transform .42s cubic-bezier(.5,0,.75,0), opacity .42s ease-in', pointerEvents: 'none' });
    ghost.classList.add('tucking');
    document.body.append(ghost);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
    requestAnimationFrame(() => requestAnimationFrame(() => { ghost.style.transform = `translate(${dx}px,${dy}px) scale(.06)`; ghost.style.opacity = '.4'; }));
    setTimeout(() => { ghost.remove(); eye.classList.add('pulse'); }, 450);
  };
  const body = h('div', { class: 'find-body' });
  list.forEach((f, i) => {
    if (list.length > 1 && f.kind === 'lore') body.append(h('h4', {}, CREATURES[f.type].name));
    f.lines.forEach((l, j) => body.append(h('p', { class: j === 0 ? 'lead' : '' }, l)));
    if (i < list.length - 1) body.append(h('hr'));
  });
  const card = h('div', { class: 'find-card', role: 'dialog', 'aria-label': title },
    h('div', { class: 'find-eye', html: EYE_SVG }),
    closable ? h('button', { class: 'find-x', title: 'Close', onclick: close }, '×') : null,
    h('h3', {}, title),
    body,
    options ? h('div', { class: 'find-opts' }, options.map((o, i) => h('button', { onclick: () => dispatch({ type: 'answerPrompt', index: i }) }, o)))
      : h('button', { class: 'find-ok', onclick: close }, 'Got it'));
  const bg = h('div', { class: 'find-bg' }, card);
  return bg;
}

// ---- tap an enemy: its card, at the bottom of the map
// Tap a room: what there is to know about it. The DM's view adds what the heroes have not found.
const ZONE_NAMES = { purple: 'Purple', green: 'Green', yellow: 'Yellow', orange: 'Orange', red: 'Red', teal: 'Teal', taupe: 'Taupe', blue: 'Blue' };
function roomInfo(st) {
  const id = ui.roomInfo; const a = id && AREAS[id];
  if (!a || !visibleFn(st)(id)) { ui.roomInfo = null; return null; }
  const dm = !!ui.dmSees; const found = !!revealedAreas(st)[id]; const zone = st.zones[a.zone];
  const close = () => { ui.roomInfo = null; render(); };
  const facts = [];
  const fact = (icon, text, cls = '') => facts.push(h('li', { class: cls }, h('span', { class: 'ri-ic' }, icon), text));
  const here = Object.values(st.creatures).filter((c) => !c.dead && c.area === id);
  for (const c of here) fact(CREATURES[c.type].abbr, `${CREATURES[c.type].name} · ${kn(st, c, 'health') ? `${E.woundCap(st, c) - c.wounds}/${E.woundCap(st, c)} health` : foeWounds(st, c)}${c.asleep ? ' · asleep' : ''}`, 'ri-foe');
  for (const x of Object.values(st.heroes).filter((x) => x.area === id)) fact('★', `${HEROES[x.id].short}${x.downed ? ' (downed)' : ''}`);
  for (const p of Object.values(st.props).filter((p) => p.area === id && !p.destroyed)) {
    const powder = p.powder && (dm || st.flags.powderKnown);
    fact(powder ? '💥' : '▪', `${p.kind === 'greatKeg' ? 'Great keg' : p.kind[0].toUpperCase() + p.kind.slice(1)}${powder ? ': powder keg, explodes when smashed' : ''}${p.locked ? ' (locked)' : ''}`, powder ? 'ri-warn' : '');
  }
  for (const c of CONNECTIONS.filter((c) => c.door && (c.a === id || c.b === id))) {
    const ds = st.doors[c.id]; const other = AREAS[c.a === id ? c.b : c.a].name;
    if (ds.hidden && !(dm || st.flags.hiddenDoorKnown)) continue;
    const state = ds.hidden ? `hidden behind wet mortar (${ds.damage}/${ds.health})` : ds.locked ? `locked (${ds.damage}/${ds.health})` : ds.open ? 'open' : 'closed';
    fact('🚪', `Door to ${other}: ${state}`);
    if (ds.springArmed && (dm || st.flags.springKnown)) fact('⚠', `Spring trap on the door to ${other}: slams and locks behind the first hero through`, 'ri-warn');
  }
  if (id === 'overflow' && st.flags.dartArmed && (dm || st.flags.dartKnown)) fact('⚠', 'Dart trap: the first hero in takes a wound and loses the next turn', 'ri-warn');
  if (!facts.length) fact('·', 'Nothing here.');
  const room = ROOMS[a.room]; const step = st.investigated[a.room] || 0;
  const dmNotes = [];
  if (dm) {
    if (room.onEntry) dmNotes.push(h('p', {}, h('b', {}, 'On entry: '), room.onEntry));
    if (!E.investigationPaused(st) && room.investigate && room.investigate.length) dmNotes.push(h('p', {}, h('b', {}, step >= room.investigate.length ? 'Investigate: nothing left' : `Next investigate (${step + 1} of ${room.investigate.length}): `), step < room.investigate.length ? room.investigate[step].text : ''));
  } else {
    const seen = findingsFor(st, id).filter((f) => f.kind === 'room').length;
    if (seen && E.investigationPaused(st)) dmNotes.push(h('p', {}, 'Tap the eye to review your discoveries.'));
    else if (seen) dmNotes.push(h('p', {}, `You investigated here ${seen === 1 ? 'once' : seen + ' times'}: tap the eye to read it again.`));
  }
  const box = h('div', { class: 'creature-info room-info', role: 'dialog', 'aria-label': a.name },
    h('div', { class: 'ci-head' },
      h('span', { class: 'ri-swatch', style: `background:${ZONE_COLORS[a.zone]}` }),
      h('div', { class: 'ci-title' }, h('b', {}, a.name), h('small', {}, `${ZONE_NAMES[a.zone] || a.zone} zone · ${zone.active ? 'active' : 'asleep'}${dm && !found ? ' · heroes have not found it' : ''}`)),
      h('button', { class: 'ci-x', title: 'Close', onclick: close }, '×')),
    h('ul', { class: 'ri-facts' }, facts),
    dmNotes.length ? h('div', { class: 'ri-notes' }, dmNotes) : null);
  requestAnimationFrame(() => {
    const wrap = box.parentElement; if (!wrap || !ui.board || !ui.board.live()) return;
    const [x, y] = id === 'eastWing' ? [1490, 900] : centroid(a.poly); const t = ui.board.screen(x, y); const w = wrap.getBoundingClientRect();
    if (t.y > w.top + w.height * 0.45) box.classList.add('ci-top');
  });
  return box;
}

function creatureInfo(st) {
  const c = ui.inspect && st.creatures[ui.inspect];
  if (!c || c.dead || !visibleFn(st)(c.area)) { ui.inspect = null; return null; }
  const d = CREATURES[c.type]; const stt = E.statsOf(st, c); const cap = E.woundCap(st, c);
  const lvl = E.sizeUpLevel(st, c.type); const tiers = !E.investigationPaused(st) && st.variants.sizeUp === 'tiers';
  const known = ui.dmSees || E.investigationPaused(st) || lvl >= 1;
  const nSk = ui.dmSees ? (d.skills || []).length : E.skillsKnown(st, c.type);
  const lore = known && ENEMY_LORE[c.type] ? ENEMY_LORE[c.type].text : null;
  const hk = known || kn(st, c, 'health');
  const pips = h('span', { class: 'ci-wounds', title: `${c.wounds} of ${cap} wounds` }, ...Array.from({ length: cap }, (_, i) => h('i', { class: i < c.wounds ? 'hit' : '' })));
  const close = () => { ui.inspect = null; ui.inspectMore = false; render(); };
  const more = !!ui.inspectMore;
  const box = h('div', { class: 'creature-info' + (ui.pending ? ' with-bar' : '') + (more ? ' more' : ''), role: 'dialog', 'aria-label': d.name },
    h('div', { class: 'ci-head' },
      h('span', { class: 'ci-token' }, d.abbr),
      h('div', { class: 'ci-title' }, h('b', {}, d.name), h('small', {}, `${c.asleep ? 'Asleep · ' : ''}${d.boss ? 'Boss · ' : ''}${AREAS[c.area].name}`)),
      h('button', { class: 'ci-x', title: 'Close', onclick: close }, '×')),
    creatureStatTiles(st, c, known),
    h('div', { class: 'ci-stats' }, h('span', { class: 'ci-hint' }, known ? (tiers && !ui.dmSees ? `Sized up ${lvl}/3${lvl >= 3 ? ' · +1 attack die' : ''}` : '') : 'Not sized up yet'),
      h('button', { class: 'ci-more', onclick: () => { ui.inspectMore = !more; render(); } }, more ? 'Less ▴' : known ? 'Skills & lore ▾' : 'What do we know? ▾')),
    more ? h('div', { class: 'ci-body' },
      d.description ? h('p', { class: 'ci-desc' }, d.description) : null,
      ...(d.skills || []).slice(0, nSk).map((sk) => h('div', { class: 'ci-skill' }, h('b', {}, sk.name), sk.kind === 'attack' ? damageLine(st, sk, stt.str) : null, h('span', {}, ` ${cardText(st, sk.text || '')}`))),
      (d.skills || []).length > nSk ? h('p', { class: 'ci-skill unknown' }, nSk ? `${(d.skills || []).length - nSk} more skill${(d.skills || []).length - nSk === 1 ? '' : 's'}, unknown.` : `${(d.skills || []).length} skills, unknown.`) : null,
      lore ? h('p', { class: 'ci-lore' }, '👁 ', lore) : null,
      !known ? h('p', { class: 'ci-hint' }, tiers ? 'Size it up to learn its stats (then again for its skills): drag any card onto it from its area and pick “size up”.' : 'Size it up to learn its stats and skills: drag any card onto it from its area and pick “size up”.')
        : tiers && !ui.dmSees && lvl < 3 ? h('p', { class: 'ci-hint' }, lvl === 1 ? 'Size it up again to learn its first skill.' : 'Size it up once more to learn the rest and roll +1 die against its kind.') : null) : null);
  // Sit on the half of the map away from the creature, so it and its action pills stay in view. Decided before
  // the first paint and kept while the same creature is shown, so the card never hops;
  // when it grows or shrinks (Skills & lore), slide it to its new place instead of letting it jump.
  const keep = ui.ciTop && ui.ciTop.id === c.id && ui.ciTop.area === c.area;
  if (keep && ui.ciTop.top) box.classList.add('ci-top');
  ui.afterRender.push(() => {
    if (!keep) {
      const wrap = box.parentElement; const pos = ui.board && ui.board.live() && ui.board.unitAt(c.id);
      if (pos && wrap) {
        const t = ui.board.screen(pos[0], pos[1]); const w = wrap.getBoundingClientRect();
        const top = t.y > w.top + w.height * 0.45;
        if (top) box.classList.add('ci-top');
        ui.ciTop = { id: c.id, area: c.area, top };
      }
    }
    const r = box.getBoundingClientRect(); const last = ui.ciRect;
    ui.ciRect = { id: c.id, top: r.top };
    if (keep && last && last.id === c.id && Math.abs(last.top - r.top) > 2) box.animate([{ transform: `translateY(${last.top - r.top}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
  });
  return box;
}
