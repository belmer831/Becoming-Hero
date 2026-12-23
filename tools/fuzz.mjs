// Random-play fuzzer: drives the engine with random (often illegal) actions and reports any crash
// that is not a RuleError, plus simple invariant breaks. Usage: node tools/fuzz.mjs [games] [steps]
import * as E from '../src/engine.js';
import { AREAS } from '../src/data/cellars.js';
import { VARIANTS } from '../src/variants.js';
import { HERO_CARDS } from '../src/data/cards.js';

const games = Number(process.argv[2] || 300), steps = Number(process.argv[3] || 400);
let seedR = 99; const r = () => { seedR = (seedR * 16807) % 2147483647; return seedR / 2147483647; };
const pick = (arr) => arr[Math.floor(r() * arr.length)];
const areaIds = Object.keys(AREAS);
let crashes = 0, results = {}; const seen = new Set();

for (let g = 0; g < games; g++) {
  const variants = {}; for (const [k, v] of Object.entries(VARIANTS)) variants[k] = pick(Object.keys(v.options));
  let s; try { s = E.createGame({ seed: g + 1, variants }); } catch (e) { console.log('createGame crash', variants, e); process.exit(1); }
  for (let i = 0; i < steps && !s.result; i++) {
    const heroIds = Object.keys(s.heroes); const crIds = Object.keys(s.creatures).filter((c) => !s.creatures[c].dead);
    const targets = [...crIds, ...heroIds];
    const params = () => ({ target: r() < .9 ? pick(targets) : undefined, to: r() < .9 ? pick(areaIds) : undefined, to2: pick(areaIds), ally: pick(heroIds), prop: pick(Object.keys(s.props)), door: pick(Object.keys(s.doors)), extraDiscard: undefined, area: pick(areaIds) });
    const cands = [];
    if (s.prompt) cands.push({ type: 'answerPrompt', index: Math.floor(r() * s.prompt.options.length) });
    if (s.rebound) cands.push({ type: 'rebound', target: pick(targets) }, { type: 'skipRebound' });
    if (s.pending) {
      const ch = {}; if (r() < .3) s.pending.targets.forEach((t, k) => { ch[k] = { evadeTo: pick(areaIds) }; });
      cands.push({ type: 'resolveAttack', choices: ch });
      if (E.swaggerAvailable(s)) cands.push({ type: 'swagger' }, { type: 'swagger' });
    }
    if (s.phase === 'hero') {
      if (!s.activeHero) cands.push({ type: 'startHeroTurn', hero: pick(heroIds) });
      else {
        const h = s.heroes[s.activeHero];
        for (const c of h.hand) {
          cands.push({ type: 'playCard', hero: h.id, uid: c.uid, params: params() });
          cands.push({ type: 'discardFor', hero: h.id, uid: c.uid, purpose: pick(['move', 'investigate', 'disarm', 'snip']), params: params() });
        }
        if (h.hand.length) cands.push({ type: 'tradeIn', hero: h.id, uid: pick(h.hand).uid });
        cands.push({ type: 'buyCard', hero: h.id, key: pick(Object.keys(HERO_CARDS)) });
        for (const k of h.consumables || []) cands.push({ type: 'useConsumable', hero: h.id, key: k, params: params() });
        for (let k = 0; k < 4; k++) cands.push({ type: 'endHeroTurn', hero: h.id, discard: h.hand.filter(() => r() < .3).map((c) => c.uid) });
      }
    } else if (s.phase === 'dm') {
      if (s.dm.excess) cands.push({ type: 'dmTrim', uid: pick(s.dm.hand).uid });
      const can = crIds.filter((c) => !s.creatures[c].asleep);
      if (!s.dm.active && can.length) cands.push({ type: 'dmActivate', creature: pick(can) }, { type: 'dmActivate', creature: pick(can) });
      for (const c of s.dm.hand) { cands.push({ type: 'dmPlayCard', uid: c.uid, params: params() }); cands.push({ type: 'dmDiscardMove', uid: c.uid, to: pick(areaIds) }); }
      cands.push({ type: 'dmEndActivation' }, { type: 'dmEndPhase' }, { type: 'dmSummon', area: pick(areaIds) });
    }
    if (!cands.length) { console.log('no actions', g, i, s.phase); break; }
    const a = pick(cands);
    const snap = JSON.stringify(s);
    try { E.act(s, a); }
    catch (e) {
      s = JSON.parse(snap);
      if (!(e instanceof E.RuleError)) {
        const key = e.message + (e.stack || '').split('\n')[1];
        if (!seen.has(key)) { seen.add(key); console.log(`CRASH g${g} step${i}`, JSON.stringify(a), '\n', e.stack.split('\n').slice(0, 4).join('\n')); }
        crashes++; break;
      }
    }
    // invariants
    for (const h of Object.values(s.heroes)) if (h.wounds < 0 || !AREAS[h.area]) { console.log('INVARIANT hero', g, i, JSON.stringify(a), h.id, h.wounds, h.area); crashes++; }
    for (const c of Object.values(s.creatures)) if (!c.dead && (c.wounds < 0 || !AREAS[c.area])) { console.log('INVARIANT creature', g, i, JSON.stringify(a), c.id, c.wounds, c.area); crashes++; }
  }
  const k = s.result ? (s.result.winner || JSON.stringify(s.result)) : 'unfinished'; results[k] = (results[k] || 0) + 1;
}
console.log('games', games, 'crashes', crashes, 'results', results);
