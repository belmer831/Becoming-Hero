import * as E from '../src/engine.js';
export { E };
export const game = (variants = {}, seed = 7) => E.createGame({ seed, variants });
// Put a specific card into a hero's hand and return its uid.
export function give(s, heroId, key) {
  const uid = ++s.uid; s.heroes[heroId].hand.push({ uid, key }); return uid;
}
export function giveDm(s, key) { const uid = ++s.uid; s.dm.hand.push({ uid, key }); return uid; }
export function place(s, id, area) { const u = s.heroes[id] || s.creatures[id]; u.area = area; }
export function startTurn(s, id) { E.startHeroTurn(s, id); return s.heroes[id]; }
// Clear every creature except those listed (keeps tests focused).
export function only(s, ids) { for (const c of Object.values(s.creatures)) if (!ids.includes(c.id)) c.dead = true; }
