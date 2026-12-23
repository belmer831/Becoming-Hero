import * as E from '../src/engine.js';
export { E };
// The classic rule tests pin Swagger Dice off (its own tests turn it on); the game default is on since Dec 21 2026.
export const game = (variants = {}, seed = 7) => E.createGame({ seed, variants: { swagger: 'off', special: 'runes', dmDraw: 'limit', investigateRange: 'adjacent', ...variants } });
// Put a specific card into a hero's hand and return its uid.
export function give(s, heroId, key) {
  const uid = ++s.uid; s.heroes[heroId].hand.push({ uid, key }); return uid;
}
export function giveDm(s, key) { const uid = ++s.uid; s.dm.hand.push({ uid, key }); return uid; }
export function place(s, id, area) { const u = s.heroes[id] || s.creatures[id]; u.area = area; }
export function startTurn(s, id) { E.startHeroTurn(s, id); return s.heroes[id]; }
// Clear every creature except those listed (keeps tests focused).
export function only(s, ids) { for (const c of Object.values(s.creatures)) if (!ids.includes(c.id)) c.dead = true; }
