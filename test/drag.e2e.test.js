// Browser tests for dragging a card from the hand onto the map, at iPhone size with touch input.
// Needs Playwright and a Chromium; skipped when they are not installed.
// Run on their own with `npm run e2e`; `npm test` runs them too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as E from '../src/engine.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function loadPlaywright() {
  for (const spec of ['playwright', '/opt/node22/lib/node_modules/playwright/index.mjs']) {
    try { return await import(spec); } catch (_) { /* try the next */ }
  }
  return null;
}
async function launch(chromium) {
  const gl = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];  // WebGL for the 3D map without a GPU
  const tries = [{ args: gl }, { executablePath: process.env.BH_CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', ...gl] }, { executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', ...gl] }];
  for (const o of tries) { try { return await chromium.launch(o); } catch (_) { /* next */ } }
  return null;
}
// A seed where Terrence starts with two Basics in hand, so the tests know what they are dragging.
function seedWithBasic() {
  for (let seed = 1; seed < 500; seed++) {
    const s = E.createGame({ seed }); E.startHeroTurn(s, 'troll');
    if (s.heroes.troll.hand.filter((c) => c.key === 'basic').length >= 2) return seed;
  }
  throw new Error('no seed found');
}

const pw = await loadPlaywright();
const browser = pw ? await launch(pw.chromium) : null;
const skip = browser ? false : 'Playwright/Chromium not available';
const SEED = seedWithBasic();
const CHARGE_SEED = (() => { for (let seed = 1; seed < 500; seed++) { const s = E.createGame({ seed }); E.startHeroTurn(s, 'troll'); if (s.heroes.troll.hand.some((c) => c.key === 'charge')) return seed; } throw new Error('no Charge seed'); })();
if (browser) execFileSync('node', ['build.mjs'], { cwd: root });
const url = 'file://' + path.join(root, 'dist/index.html') + '#seed=' + SEED;

async function openGame({ touchAction, flat = true, seed = SEED, investigateRange = 'sight', variants = {}, classic = true } = {}) {
  if (classic) variants = { swagger: 'on', special: 'runes', dmDraw: 'limit', ...variants };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url.replace(/#seed=\d+/, '#seed=' + seed) + (flat ? '&flat' : '')); await p.waitForSelector('.hero-pick');
  // Terrence's turn; tap through the Sun deck
  await p.locator('.hero-pick').first().tap();
  await p.waitForSelector('.stage-bg'); await p.locator('.stage-bg').tap(); await p.waitForSelector('.stage-bg', { state: 'detached' });
  // most tests want a doorway drop to move at once, so they look in only through open doors ('sight')
  if (investigateRange !== 'paused' || Object.keys(variants).length) {
    await p.evaluate(([v, more]) => { const s = JSON.parse(localStorage.getItem('bh-proto')); Object.assign(s.variants, { investigateRange: v }, more); localStorage.setItem('bh-proto', JSON.stringify(s)); }, [investigateRange, variants]);
    await p.goto('about:blank'); await p.goto(url.replace(/#.*/, '') + (flat ? '#flat' : '')); await p.waitForSelector('.hcard');
  }
  // iOS Safari may not honour touch-action on the cards: emulate that when asked
  if (touchAction) await p.addStyleTag({ content: `.hcard{touch-action:${touchAction}!important}` });
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  async function drag(card, target, { steps = 14, release = true } = {}) {
    const a = await card.boundingBox(); const b = typeof target === 'object' && 'x' in target ? target : await target.boundingBox();
    const sx = a.x + a.width / 2, sy = a.y + 40, tx = b.x + (b.width || 0) / 2, ty = b.y + (b.height || 0) / 2;
    await touch('touchStart', sx, sy);
    for (let i = 1; i <= steps; i++) { await touch('touchMove', sx + ((tx - sx) * i) / steps, sy + ((ty - sy) * i) / steps); await p.waitForTimeout(12); }
    if (release) { await touch('touchEnd'); await p.waitForTimeout(250); }
  }
  const area = async () => (await p.locator('.chip-text small').innerText()).split(' · ')[0];
  return { ctx, p, errors, drag, touch, area, basic: () => p.locator('.hcard', { hasText: 'Basic' }).first() };
}

test('drag: with adjacent investigation a card on a closed door can open it and look in without moving (Brent, Dec 19)', { skip }, async () => {
  const g = await openGame({ investigateRange: 'adjacent' });
  assert.equal(await g.area(), 'The Entrance');
  await g.drag(g.basic(), g.p.locator('.ghost-door').first());
  const pills = await g.p.locator('.radial.solid .rpill').allInnerTexts();
  assert.ok(pills.some((x) => /^Investigate/.test(x)) && pills.some((x) => /^Move/.test(x)), `Move and Investigate on offer (${pills})`);
  await g.p.locator('.radial.solid .rpill', { hasText: 'Investigate' }).tap(); await g.p.waitForTimeout(500);
  assert.equal(await g.area(), 'The Entrance', 'Terrence stays put');
  assert.equal(await g.p.evaluate(() => JSON.parse(localStorage.getItem('bh-proto')).doors['d-ent-hall'].open), true, 'looking in opens the door');
  assert.ok(await g.p.evaluate(() => JSON.parse(localStorage.getItem('bh-proto')).investigated.hallway === 1));
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('drag: Basic onto the doorway with a single action moves at once', { skip }, async () => {
  const g = await openGame();
  assert.equal(await g.area(), 'The Entrance');
  await g.drag(g.basic(), g.p.locator('.ghost-door').first());
  assert.equal(await g.area(), 'Hallway');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('drag: still works when the browser ignores touch-action (iOS Safari)', { skip }, async () => {
  const g = await openGame({ touchAction: 'auto' });
  await g.drag(g.basic(), g.p.locator('.ghost-door').first());
  assert.equal(await g.area(), 'Hallway');
  await g.ctx.close();
});

test('the hand scrolls sideways only, so it cannot swallow an upward drag', { skip }, async () => {
  const g = await openGame();
  const [sh, ch] = await g.p.evaluate(() => { const f = document.querySelector('.hand-fan'); return [f.scrollHeight, f.clientHeight]; });
  assert.ok(sh <= ch, `hand is vertically scrollable (${sh} > ${ch})`);
  assert.equal(await g.p.evaluate(() => getComputedStyle(document.querySelector('.hand-fan')).overflowY), 'hidden');
  await g.ctx.close();
});

test('drag: while dragging, legal spots glow and the actions preview; several actions open a menu on release', { skip }, async () => {
  const g = await openGame();
  await g.drag(g.basic(), g.p.locator('.ghost-door').first());               // into the Hallway
  const bw = g.p.locator('g.token', { hasText: 'BW' }).first();
  await g.drag(g.basic(), bw, { release: false });
  assert.ok(await g.p.locator('.map .drag-target').count() > 0, 'targets glow');
  assert.deepEqual(await g.p.locator('.radial.preview .rpill').allInnerTexts(), ['Attack', 'Size up\ndiscard']);
  await g.touch('touchEnd'); await g.p.waitForTimeout(250);
  assert.deepEqual(await g.p.locator('.radial.solid .rpill').allInnerTexts(), ['Attack', 'Size up\ndiscard', '×']);
  await g.p.locator('.radial.solid .rpill', { hasText: 'Attack' }).tap();
  await g.p.waitForTimeout(300);
  assert.equal(await g.p.locator('.radial').count(), 0, 'menu closes after choosing');
  assert.ok(/attack|Attack|rolls|Roll/.test(await g.p.locator('#app').innerText()), 'the attack started');
  await g.ctx.close();
});

test('drag: letting go over empty map puts the card back and changes nothing', { skip }, async () => {
  const g = await openGame();
  const before = await g.p.locator('.hcard').count();
  await g.drag(g.basic(), { x: 30, y: 300 });
  assert.equal(await g.p.locator('.hcard').count(), before);
  assert.equal(await g.area(), 'The Entrance');
  assert.equal(await g.p.locator('.drag-wrap').count(), 0, 'drag layer cleaned up');
  await g.ctx.close();
});

test('a sideways swipe in the hand does not start a drag', { skip }, async () => {
  const g = await openGame();
  const a = await g.p.locator('.hcard').first().boundingBox();
  await g.touch('touchStart', a.x + 80, a.y + 60);
  for (let i = 1; i <= 8; i++) await g.touch('touchMove', a.x + 80 - i * 8, a.y + 61);
  assert.equal(await g.p.locator('.drag-wrap').count(), 0);
  await g.touch('touchEnd');
  assert.equal(await g.area(), 'The Entrance');
  await g.ctx.close();
});

test('tapping a room only selects it: no action buttons appear', { skip }, async () => {
  const g = await openGame();
  await g.p.locator('[data-tap="area:entrance"]').first().tap({ position: { x: 20, y: 20 }, force: true });
  await g.p.waitForTimeout(250);
  assert.equal(await g.p.locator('.verbs, .radial, .confirm-bar').count(), 0);
  await g.p.locator('.ghost-door').first().tap({ force: true }); await g.p.waitForTimeout(250);
  assert.equal(await g.p.locator('.verbs, .radial, .confirm-bar').count(), 0);
  assert.equal(await g.area(), 'The Entrance', 'tapping a doorway does not move you');
  await g.ctx.close();
});

test('tapping an enemy shows its info card but no action buttons', { skip }, async () => {
  const g = await openGame();
  await g.drag(g.basic(), g.p.locator('.ghost-door').first());
  await g.p.locator('g.token', { hasText: 'BW' }).first().dispatchEvent('click'); await g.p.waitForTimeout(250);
  assert.equal(await g.p.locator('.creature-info').count(), 1);
  assert.equal(await g.p.locator('.verbs, .radial, .confirm-bar').count(), 0);
  await g.ctx.close();
});

test('dragging onto your own room anchors the actions at the room centre, not on your hero', { skip }, async () => {
  const g = await openGame();
  const room = await g.p.locator('[data-tap="area:entrance"]').first().boundingBox();
  const me = await g.p.locator('g.token').first().boundingBox();  // Terrence, the active hero
  // drop right on the hero token
  await g.drag(g.basic(), me, { release: false });
  const ret = await g.p.locator('.reticle').boundingBox();
  const rc = [ret.x + ret.width / 2, ret.y + ret.height / 2];
  const centre = [room.x + room.width / 2, room.y + room.height / 2];
  const heroC = [me.x + me.width / 2, me.y + me.height / 2];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  assert.ok(dist(rc, centre) < 6, `reticle at room centre (off by ${dist(rc, centre).toFixed(1)}px)`);
  assert.ok(dist(rc, heroC) > 10, 'reticle is not on the hero token');
  assert.ok((await g.p.locator('.radial .rpill').allInnerTexts()).some((t) => /Investigate/.test(t)));
  const preview = await g.p.locator('.radial .rpill').allInnerTexts();
  await g.touch('touchEnd'); await g.p.waitForTimeout(300);
  if (preview.length === 1) {
    // Investigate is Basic's only action here, so it runs at once and the findings open
    assert.equal(await g.p.locator('.find-card').count(), 1);
  } else {
    const rad = await g.p.locator('.radial.solid .rx').boundingBox();
    assert.ok(dist([rad.x + rad.width / 2, rad.y + rad.height / 2], centre) < 30, 'menu sits on the room centre');
  }
  await g.ctx.close();
});

test('tokens glide to their new room instead of jumping', { skip }, async () => {
  const g = await openGame();
  await g.drag(g.basic(), g.p.locator('.ghost-door').first(), { release: false });
  await g.touch('touchEnd');
  await g.p.waitForTimeout(80);
  const mid = await g.p.evaluate(() => {
    const t = document.querySelector('#app g.token[data-id="troll"]');
    return { running: t.getAnimations().length, transform: getComputedStyle(t).transform };
  });
  assert.ok(mid.running >= 1, 'a glide animation is running on the moved hero');
  assert.notEqual(mid.transform, 'none', 'mid-glide the token is offset from its new spot');
  await g.p.waitForTimeout(2100);
  const end = await g.p.evaluate(() => { const t = document.querySelector('#app g.token[data-id="troll"]'); return { running: t.getAnimations().length, transform: getComputedStyle(t).transform }; });
  assert.equal(end.running, 0, 'the glide finishes');
  assert.ok(end.transform === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(end.transform), 'and the token rests on its spot');
  assert.equal(await g.area(), 'Hallway');
  await g.ctx.close();
});

test('entering a new room plays the reveal: outline traces in and a "New room discovered" banner shows', { skip }, async () => {
  const g = await openGame();
  await g.drag(g.basic(), g.p.locator('.ghost-door').first(), { release: false });
  await g.touch('touchEnd'); await g.p.waitForTimeout(120);
  assert.ok(await g.p.locator('polygon.area.revealing[data-tap="area:hallway"]').count() === 1, 'the Hallway is revealing');
  assert.equal(await g.p.locator('polygon.area.revealing[data-tap="area:entrance"]').count(), 0, 'rooms already seen do not replay');
  assert.match(await g.p.locator('.discovered').innerText(), /New room discovered[\s\S]*Hallway/i);
  await g.p.waitForTimeout(3600);  // the banner waits for the pawn to land, then fades
  const after = await g.p.evaluate(() => { const el = document.querySelector('polygon[data-tap="area:hallway"]'); const b = document.querySelector('.discovered'); return { fill: getComputedStyle(el).fillOpacity, banner: b ? getComputedStyle(b).opacity : '0' }; });
  assert.equal(Number(after.fill), 1, 'the floor has faded fully in');
  assert.equal(Number(after.banner), 0, 'the banner has faded away');
  await g.ctx.close();
});

// ---------------------------------------------------------------- the 3D map (the default view)
const settle = (g) => g.p.waitForTimeout(2600);   // the pawn is carried over, then the camera eases to the new room
const at = (g, key) => g.p.evaluate((k) => bhMap.screenOf(k), key);
const bw3d = (g) => g.p.evaluate(() => bhMap.creatures().find((c) => c.type === 'brewzur' || /^bw/i.test(c.id) || /BW/.test(c.type)));

test('3D: the map is a WebGL board with floors, walls, doorways and pawns', { skip }, async () => {
  const g = await openGame({ flat: false });
  const info = await g.p.evaluate(() => ({ mode: window.bhMap && bhMap.mode, canvas: !!document.querySelector('.map3d canvas, canvas.map3d, .map3d'), floors: bhMap.floors(), ghosts: bhMap.ghosts(), pawns: bhMap.pawns(), walls: bhMap.walls() }));
  assert.equal(info.mode, '3d');
  assert.ok(info.canvas, 'a canvas is on screen');
  assert.deepEqual(info.floors, ['entrance'], 'only the Entrance is revealed at the start');
  assert.ok(info.ghosts.includes('area:hallway'), 'the Hallway doorway is shown as a ghost');
  assert.deepEqual(info.pawns, ['troll', 'thief', 'wizard']);
  assert.ok(info.walls >= 4, 'the room has walls');
  assert.equal(await g.p.locator('svg.map polygon.area').count(), 0, 'the flat map is not drawn');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('3D: dragging Basic onto a doorway moves the pawn with a lift-and-carry, and reveals the room', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.drag(g.basic(), await at(g, 'area:hallway'), { release: false });
  assert.ok((await g.p.evaluate(() => bhMap.marked().target)).includes('area:hallway'), 'the doorway glows as a target');
  await g.touch('touchEnd'); await g.p.waitForTimeout(350);
  assert.equal(await g.area(), 'Hallway');
  const mid = await g.p.evaluate(() => ({ moving: bhMap.moving('troll'), lift: bhMap.lift('troll'), revealing: bhMap.revealing() }));
  assert.ok(mid.moving, 'the pawn is gliding');
  assert.ok(mid.lift > 0.05, `the pawn is lifted off the board (y=${mid.lift})`);
  assert.ok(mid.revealing.includes('hallway'), 'the Hallway is revealing');
  assert.match(await g.p.locator('.discovered').innerText(), /New room discovered[\s\S]*Hallway/i);
  await g.p.waitForTimeout(2600);
  const end = await g.p.evaluate(() => ({ moving: bhMap.moving('troll'), lift: bhMap.lift('troll'), floors: bhMap.floors(), op: bhMap.floorOpacity('hallway') }));
  assert.equal(end.moving, false); assert.ok(Math.abs(end.lift) < 0.01, 'set back down');
  assert.ok(end.floors.includes('hallway')); assert.equal(end.op, 1, 'the floor has faded fully in');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('3D: dragging onto an enemy pawn snaps to it and previews its actions; release opens the menu', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  const bw = await bw3d(g); assert.ok(bw, 'a Brew-zur stands in the Hallway');
  const pt = await at(g, 'creature:' + bw.id);
  await g.drag(g.basic(), { x: pt.x + 12, y: pt.y + 10 }, { release: false });
  assert.ok((await g.p.evaluate(() => bhMap.marked().snap)).includes('creature:' + bw.id), 'snapped to the enemy');
  assert.deepEqual(await g.p.locator('.radial.preview .rpill').allInnerTexts(), ['Attack', 'Size up\ndiscard']);
  await g.touch('touchEnd'); await g.p.waitForTimeout(250);
  await g.p.locator('.radial.solid .rpill', { hasText: 'Attack' }).tap(); await g.p.waitForTimeout(300);
  assert.equal(await g.p.locator('.radial').count(), 0);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('3D: tapping the floor or a doorway only selects; tapping an enemy pawn shows its info', { skip }, async () => {
  const g = await openGame({ flat: false });
  const c = await g.p.evaluate(() => bhMap.areaCentre('entrance'));
  await g.p.touchscreen.tap(c.x + 30, c.y + 30); await g.p.waitForTimeout(250);
  const d = await at(g, 'area:hallway'); await g.p.touchscreen.tap(d.x, d.y); await g.p.waitForTimeout(250);
  assert.equal(await g.p.locator('.verbs, .radial, .confirm-bar').count(), 0);
  assert.equal(await g.area(), 'The Entrance', 'tapping a doorway does not move you');
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  const bw = await bw3d(g); const pt = await at(g, 'creature:' + bw.id);
  await g.p.touchscreen.tap(pt.x, pt.y); await g.p.waitForTimeout(250);
  assert.equal(await g.p.locator('.creature-info').count(), 1);
  assert.equal(await g.p.locator('.verbs, .radial, .confirm-bar').count(), 0);
  await g.ctx.close();
});

test('3D: dropping on your own room anchors at the room centre; dropping off the board changes nothing', { skip }, async () => {
  const g = await openGame({ flat: false });
  const me = await at(g, 'hero:troll'); const centre = await g.p.evaluate(() => bhMap.areaCentre('entrance'));
  await g.drag(g.basic(), me, { release: false });
  assert.equal(await g.p.locator('.reticle').isVisible(), false, 'no reticle follows the finger on the 3D board');
  const ret = await g.p.evaluate(() => bhMap.snapReticle());
  const off = Math.hypot(ret.x - centre.x, ret.y - centre.y);
  assert.ok(off < 6, `the board's reticle sits at the room centre (off by ${off.toFixed(1)}px)`);
  await g.touch('touchMove', 20, 140); await g.touch('touchEnd'); await g.p.waitForTimeout(250);
  assert.equal(await g.p.locator('.radial').count(), 0);
  assert.equal(await g.area(), 'The Entrance');
  assert.equal(await g.p.locator('.drag-wrap').count(), 0, 'drag layer cleaned up');
  await g.ctx.close();
});

test('3D: the close-up keeps one fixed zoom from room to room; the whole level is a top-down view with fixed-size names', { skip }, async () => {
  const g = await openGame({ flat: false });
  const d0 = await g.p.evaluate(() => ({ cam: bhMap.camera(), dist: bhMap.dist(), labels: bhMap.labelsVisible(), tags: bhMap.tags() }));
  assert.equal(d0.cam, 'persp'); assert.ok(d0.labels, 'room names painted on the floor'); assert.deepEqual(d0.tags, []);
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  assert.equal(await g.p.evaluate(() => bhMap.dist()), d0.dist, 'same zoom in the Hallway');
  await g.p.locator('button[title="Show the whole level"]').tap(); await settle(g);
  const lv = await g.p.evaluate(() => ({ cam: bhMap.camera(), labels: bhMap.labelsVisible(), tags: bhMap.tags() }));
  assert.equal(lv.cam, 'ortho', 'an orthographic camera looking straight down');
  assert.equal(lv.labels, false, 'painted floor names are hidden');
  assert.deepEqual(lv.tags.map((t) => t.text).sort(), ['Hallway', 'The Entrance']);
  await g.p.locator('button[title="Zoom in"]').tap(); await settle(g);
  assert.deepEqual((await g.p.evaluate(() => bhMap.tags())).map((t) => t.size), lv.tags.map((t) => t.size), 'names keep their size when zooming');
  await g.p.locator('button[title="Close-up on the active hero"]').tap(); await settle(g);
  assert.equal(await g.p.evaluate(() => bhMap.camera()), 'persp');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('3D: Charge moves into one room, then keeps going into a second room by tapping it', { skip }, async () => {
  const g = await openGame({ flat: false, seed: CHARGE_SEED });
  const charge = g.p.locator('.hcard', { hasText: 'Charge' }).first();
  await g.drag(charge, await at(g, 'area:hallway')); await settle(g);
  assert.equal(await g.area(), 'Hallway');
  assert.match(await g.p.locator('.move-on').innerText(), /Charge[\s\S]*1 more room/);
  const next = await at(g, 'area:meadWest');
  await g.p.touchscreen.tap(next.x, next.y); await g.p.waitForTimeout(400);
  assert.match(await g.area(), /west bay/i);
  assert.equal(await g.p.locator('.move-on').count(), 0, 'both rooms used');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('Charge can stop after one room', { skip }, async () => {
  const g = await openGame({ seed: CHARGE_SEED });
  await g.drag(g.p.locator('.hcard', { hasText: 'Charge' }).first(), g.p.locator('.ghost-door').first());
  assert.equal(await g.area(), 'Hallway');
  await g.p.locator('.move-stop').tap(); await g.p.waitForTimeout(250);
  assert.equal(await g.p.locator('.move-on').count(), 0);
  assert.equal(await g.area(), 'Hallway');
  await g.ctx.close();
});

// ---------------------------------------------------------------- the Dungeon Master's turn
async function toDmTurn(g) {
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  await g.p.locator('.end-turn').tap(); await g.p.waitForTimeout(400);
  if (await g.p.locator('.stage-bg').count()) { await g.p.locator('.stage-bg').tap(); await g.p.waitForSelector('.stage-bg', { state: 'detached' }); }
  await g.p.waitForSelector('.dm-chip'); await settle(g);
}

test('DM turn: the whole level shows, with unfound rooms and sleeping creatures marked', { skip }, async () => {
  const g = await openGame({ flat: false });
  await toDmTurn(g);
  const v = await g.p.evaluate(() => ({ cam: bhMap.camera(), floors: bhMap.floors().length, unexplored: bhMap.unexplored(), dormant: bhMap.dormant(), tags: bhMap.tags() }));
  assert.equal(v.cam, 'persp', 'the DM turn keeps the same perspective view');
  assert.equal(v.floors, 16, 'every room is on the board');
  assert.ok(!v.unexplored.includes('hallway') && !v.unexplored.includes('entrance') && v.unexplored.includes('treasury'), 'rooms the heroes have not found are marked');
  assert.ok(v.dormant.includes('h-mn') && !v.dormant.includes('bw-hall'), 'creatures in sleeping zones are greyed');
  assert.match(await g.p.locator('.dm-prompt').innerText(), /Choose a creature to activate/);
  assert.deepEqual(await g.p.locator('.dm-pick-c b').allInnerTexts(), ['Brew-zur'], 'the creatures that can act are offered first');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('DM turn: tap a creature to activate it, then drag a DM card onto a hero to attack', { skip }, async () => {
  const g = await openGame({ flat: false });
  await toDmTurn(g);
  // a sleeping-zone creature does not activate; it only shows its info
  const hn = await at(g, 'creature:h-mn'); await g.p.touchscreen.tap(hn.x, hn.y); await g.p.waitForTimeout(300);
  assert.match(await g.p.locator('.dm-chip').innerText(), /Dungeon Master/);
  const bw = await at(g, 'creature:bw-hall'); await g.p.touchscreen.tap(bw.x, bw.y); await settle(g);
  assert.match(await g.p.locator('.dm-chip').innerText(), /Brew-zur[\s\S]*Hallway/);
  assert.equal(await g.p.evaluate(() => bhMap.camera()), 'persp', 'close-up on the activated creature');
  const names = await g.p.locator('.hcard.dmcard .hc-name').allInnerTexts();
  assert.ok(!names.some((n) => /^Slot \d$/.test(n)), `slot cards show the creature's skill names (${names})`);
  const card = g.p.locator('.hcard.dmcard').first();
  const before = await g.p.locator('.hand-fan .hcard.dmcard').count();
  await g.drag(card, await at(g, 'hero:troll'), { release: false });
  assert.ok((await g.p.evaluate(() => bhMap.marked().snap)).includes('hero:troll'), 'snapped to Terrence');
  await g.touch('touchEnd'); await g.p.waitForTimeout(400);
  if (await g.p.locator('.radial.solid .rpill:not(.rx)').count()) await g.p.locator('.radial.solid .rpill:not(.rx)').first().tap();
  await g.p.waitForTimeout(400);
  assert.ok(await g.p.locator('.hand-fan .hcard.dmcard').count() < before, 'the card was played');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('the top bar has a small party pouch; no "<hero>\'s turn" line since the hero chip shows it', { skip }, async () => {
  const g = await openGame({ flat: false });
  assert.ok(!(await g.p.locator('.toast').allInnerTexts()).some((t) => /'s turn/.test(t)));
  await g.p.locator('.hud .bag').tap(); await g.p.waitForTimeout(250);
  assert.match(await g.p.locator('.sheet').innerText(), /Party inventory[\s\S]*Nothing yet/);
  await g.ctx.close();
});

test('DM turn: choosing a creature from the prompt activates it', { skip }, async () => {
  const g = await openGame({ flat: false });
  await toDmTurn(g);
  await g.p.locator('.dm-pick-c', { hasText: 'Brew-zur' }).tap(); await settle(g);
  assert.match(await g.p.locator('.dm-chip').innerText(), /Brew-zur[\s\S]*Hallway/);
  assert.ok(await g.p.locator('.hcard.dmcard').count() > 0, 'the DM hand appears once a creature is active');
  await g.ctx.close();
});

test('3D: the top-down view keeps a fixed zoom centred on the hero, whatever has been explored', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.p.locator('button[title="Show the whole level"]').tap(); await settle(g);
  const d0 = await g.p.evaluate(() => bhMap.dist());
  await g.p.locator('button[title="Close-up on the active hero"]').tap(); await settle(g);
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  await g.p.locator('button[title="Show the whole level"]').tap(); await settle(g);
  assert.equal(await g.p.evaluate(() => bhMap.dist()), d0, 'same zoom with more rooms found');
  const me = await at(g, 'hero:troll'); const vp = g.p.viewportSize();
  assert.ok(Math.abs(me.x - vp.width / 2) < 120, 'centred near the hero');
  await g.ctx.close();
});

test('3D: while dragging, the snapped target gets the reticle; nothing follows the finger', { skip }, async () => {
  const g = await openGame({ flat: false });
  const door = await at(g, 'area:hallway');
  await g.drag(g.basic(), { x: door.x + 14, y: door.y + 12 }, { release: false });
  assert.equal(await g.p.locator('.reticle').isVisible(), false);
  const r = await g.p.evaluate(() => bhMap.snapReticle());
  assert.ok(r && Math.hypot(r.x - door.x, r.y - door.y) < 8, 'the reticle sits on the doorway');
  await g.touch('touchMove', 30, 300); await g.p.waitForTimeout(50);
  assert.equal(await g.p.evaluate(() => bhMap.snapReticle()), null, 'off target: no reticle');
  await g.touch('touchEnd'); await g.ctx.close();
});

// ---------------------------------------------------------------- attacks you can see
test('3D: an enemy hides its full health until known, shows wounds dealt; attacking lunges, and the result floats up', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  const u0 = await g.p.evaluate(() => bhMap.health('bw-hall'));
  assert.ok(u0 && !u0.shown && u0.cap === null, `unhurt and not sized up: no health bar (${JSON.stringify(u0)})`);
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.journal = { brewzur: true }; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.hcard'); await settle(g);
  const h0 = await g.p.evaluate(() => bhMap.health('bw-hall'));
  assert.ok(h0 && h0.shown && h0.cap >= 1 && h0.left === h0.cap, `sized up: health pips shown (${JSON.stringify(h0)})`);
  assert.equal(await g.p.evaluate(() => bhMap.health('troll')), null, 'an unhurt hero shows none (the chip has hearts)');
  await g.drag(g.basic(), await at(g, 'creature:bw-hall')); await g.p.waitForTimeout(300);
  await g.p.locator('.radial.solid .rpill', { hasText: 'Attack' }).tap(); await g.p.waitForTimeout(120);
  assert.ok(await g.p.evaluate(() => bhMap.lunging('troll')), 'Terrence lunges at the Brew-zur');
  await g.p.waitForTimeout(500);
  await g.p.locator('button', { hasText: 'Apply damage' }).first().tap(); await g.p.waitForTimeout(150);
  assert.ok(await g.p.evaluate(() => bhMap.hitting('bw-hall')), 'the target flashes and shakes');
  assert.ok(await g.p.evaluate(() => bhMap.fx()) >= 1, 'the damage (or "Blocked") floats over it');
  const h1 = await g.p.evaluate(() => bhMap.health('bw-hall') || { left: 0 });
  await g.p.waitForTimeout(1500);
  assert.equal(await g.p.evaluate(() => bhMap.fx()), 0, 'effects clear away');
  assert.ok(h1.left <= h0.left);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('3D: smashing furniture breaks it apart before it is gone', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.drag(g.basic(), await at(g, 'area:office')); await settle(g);
  assert.ok((await g.p.evaluate(() => bhMap.props())).includes('prop:p-off-table'));
  await g.drag(g.basic(), await at(g, 'prop:p-off-table')); await g.p.waitForTimeout(120);
  if (await g.p.locator('.radial.solid .rpill:not(.rx)').count()) { await g.p.locator('.radial.solid .rpill', { hasText: /Attack|Smash/ }).first().tap(); await g.p.waitForTimeout(100); }
  assert.ok(await g.p.evaluate(() => bhMap.fx()) >= 10, 'pieces fly');
  assert.ok(!(await g.p.evaluate(() => bhMap.props())).includes('prop:p-off-table'), 'the table is gone from the board');
  await g.p.waitForTimeout(1800);
  assert.equal(await g.p.evaluate(() => bhMap.fx()), 0);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('the attack sheet rolls the dice, then lines up skulls against the defence', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  await g.drag(g.basic(), await at(g, 'creature:bw-hall')); await g.p.waitForTimeout(300);
  await g.p.locator('.radial.solid .rpill', { hasText: 'Attack' }).tap(); await g.p.waitForTimeout(200);
  assert.equal(await g.p.locator('.cstage .cs-dice:not(.def) .die3:not(.rune)').count(), 4, 'Terrence (Str 4) rolls 4 dice');
  assert.match(await g.p.locator('.cstage').innerText(), /each ☠ is a wound/, 'every skull is a wound (default)');
  assert.match(await g.p.locator('.cs-target').innerText(), /Brew-zur[\s\S]*SKULLS[\s\S]*ARMOUR[\s\S]*−1/i, 'Brew-zur Armour cancels one');
  assert.equal(await g.p.locator('.cs-target .chip.wound, .cs-target .chip.blocked').count(), 1, 'and the result shows');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('Swagger Dice (⚙): Oops faces, a Swagger button that rerolls the blanks once, and a faceplant banner', { skip }, async () => {
  const g = await openGame({ flat: false, variants: { swagger: 'on' } });
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  await g.drag(g.basic(), await at(g, 'creature:bw-hall')); await g.p.waitForTimeout(300);
  await g.p.locator('.radial.solid .rpill', { hasText: 'Attack' }).tap(); await g.p.waitForTimeout(200);
  assert.match(await g.p.locator('.cstage').innerText(), /Oops/, 'the sheet names the Oops face');
  // force a known throw with blanks, then swagger
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.pending.roll = [{ skull: 1 }, {}, {}, { oops: 1 }]; s.pending.skulls = 1; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.reload(); await g.p.waitForSelector('.cstage');
  const btn = g.p.locator('button.swag'); assert.match(await btn.innerText(), /Reroll 2 blanks/);
  await btn.tap(); await g.p.waitForTimeout(300);
  assert.equal(await g.p.locator('button.swag').count(), 0, 'only once');
  assert.match(await g.p.locator('.cstage').innerText(), /swaggers/);
  const fp = await g.p.evaluate(() => JSON.parse(localStorage.getItem('bh-proto')).pending.faceplant);
  assert.equal(await g.p.locator('.cs-faceplant').count(), fp ? 1 : 0, 'faceplant banner only on a faceplant');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('DM turn: sleeping zones are hatched; tapping a room shows what the DM needs to know', { skip }, async () => {
  const g = await openGame({ flat: false });
  await toDmTurn(g);
  const sl = await g.p.evaluate(() => bhMap.sleeping());
  assert.ok(sl.includes('meadWest') && !sl.includes('hallway'), 'rooms of sleeping zones are marked');
  const c = await g.p.evaluate(() => bhMap.areaCentre('meadWest')); await g.p.touchscreen.tap(c.x, c.y); await g.p.waitForTimeout(300);
  const txt = await g.p.locator('.room-info').innerText();
  assert.match(txt, /Mead Hall \(west bay\)[\s\S]*asleep[\s\S]*not found/);
  assert.match(txt, /Next investigate/);
  await g.ctx.close();
});

test('a hero tapping a room sees its card too, without the DM\'s notes', { skip }, async () => {
  const g = await openGame({ flat: false });
  const c = await g.p.evaluate(() => bhMap.areaCentre('entrance')); await g.p.touchscreen.tap(c.x + 30, c.y + 30); await g.p.waitForTimeout(300);
  const txt = await g.p.locator('.room-info').innerText();
  assert.match(txt, /The Entrance/); assert.match(txt, /Terrence/);
  assert.doesNotMatch(txt, /Next investigate/);
  assert.equal(await g.p.locator('.verbs, .radial').count(), 0, 'still no action buttons');
  await g.ctx.close();
});

test.after(async () => { if (browser) await browser.close(); });

test('a played card flares where it was used and flies into the discard pile; no action feed over the map', { skip }, async () => {
  const g = await openGame();
  const pile = () => g.p.locator('.discard-pile b').innerText();
  assert.equal(await pile(), '0');
  await g.drag(g.basic(), g.p.locator('.ghost-door').first());
  assert.equal(await g.area(), 'Hallway');
  assert.equal(await g.p.locator('.card-ghost').count(), 1, 'the used card is in flight');
  assert.equal(await pile(), '1');
  assert.equal(await g.p.locator('.toast').count(), 0, 'the action feed is off by default');
  await g.p.waitForTimeout(1300);
  assert.equal(await g.p.locator('.card-ghost').count(), 0, 'and it has landed');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('the discard pile opens a deck review: draw pile composition (no order), hand, discard and all cards', { skip }, async () => {
  const g = await openGame();
  await g.drag(g.basic(), g.p.locator('.ghost-door').first());
  await g.p.waitForTimeout(1300);
  await g.p.locator('.discard-pile').tap();
  await g.p.waitForSelector('.deck-view');
  const tabs = await g.p.locator('.deck-tab').allInnerTexts();
  const n = (i) => Number(tabs[i].split('\n')[0]);
  assert.equal(n(2), 1, 'one card in the discard');
  assert.equal(n(0) + n(1) + n(2), n(3), 'the piles add up to every card owned');
  assert.equal(await g.p.locator('.deck-tile').count(), 1);
  assert.match(await g.p.locator('.deck-tile').innerText(), /Basic/);
  await g.p.locator('.deck-tab').first().tap();
  const tiles = await g.p.locator('.deck-tile .hc-name').allInnerTexts();
  assert.deepEqual(tiles, [...tiles].sort((a, b) => (a === 'Basic' ? -1 : b === 'Basic' ? 1 : 0)), 'grouped by type, Basic first');
  assert.ok(await g.p.locator('.deck-upgrades').isVisible());
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('DM turn: a turning ring marks creatures that can activate, a prompt sits at the top, and the draw is called out; the last one to act rests a cycle', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  await g.p.locator('.end-turn').tap(); await g.p.waitForTimeout(400);
  if (await g.p.locator('.stage-bg').count()) { await g.p.locator('.stage-bg').tap(); await g.p.waitForSelector('.stage-bg', { state: 'detached' }); }
  await g.p.waitForSelector('.dm-chip');
  assert.equal(await g.p.locator('.draw-call').count(), 1, 'the draw is called out');
  await settle(g);
  assert.equal(await g.p.locator('.draw-call').count(), 0, 'and it clears by itself');
  assert.equal(await g.p.evaluate(() => bhMap.cue('bw-hall')), 'ready');
  assert.match(await g.p.locator('.dm-prompt').innerText(), /Choose a creature to activate/);
  const bw = await at(g, 'creature:bw-hall'); await g.p.touchscreen.tap(bw.x, bw.y); await settle(g);
  assert.equal(await g.p.evaluate(() => bhMap.cue('bw-hall')), 'active', 'marked as the active creature');
  await g.p.locator('.end-turn').tap(); await g.p.waitForTimeout(600);
  await g.p.locator('.hero-pick').first().tap(); await g.p.waitForTimeout(300);
  if (await g.p.locator('.stage-bg').count()) await g.p.locator('.stage-bg').tap();
  await g.p.waitForTimeout(500); await g.p.locator('.end-turn').tap(); await g.p.waitForTimeout(300);
  if (await g.p.locator('.stage-bg').count()) await g.p.locator('.stage-bg').tap();
  await g.p.waitForSelector('.dm-chip'); await g.p.waitForTimeout(500);
  assert.equal(await g.p.evaluate(() => bhMap.cue('bw-hall')), 'rest', 'the Brew-zur rests this cycle');
  assert.match(await g.p.locator('.dm-prompt').innerText(), /resting/);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('deck review: duplicates stack (with a toggle to show every card); tapping a type on the strip filters, tapping off clears', { skip }, async () => {
  const g = await openGame();
  await g.p.locator('.discard-pile').tap(); await g.p.waitForSelector('.deck-view');
  await g.p.locator('.deck-tab').nth(3).tap();
  const total = Number((await g.p.locator('.deck-tab').nth(3).innerText()).split('\n')[0]);
  await g.p.evaluate(() => localStorage.removeItem('bh-deck-stack'));
  const stackedTiles = await g.p.locator('.deck-tile').count();
  assert.ok(stackedTiles < total, 'copies share one tile');
  assert.ok(await g.p.locator('.deck-under').count() > 0, 'and sit on a visible pile');
  await g.p.locator('.deck-toggle button').nth(1).tap();
  assert.equal(await g.p.locator('.deck-tile').count(), total, 'every card shown');
  assert.equal(await g.p.locator('.deck-under').count(), 0);
  await g.p.locator('.ds-seg.attack').tap();
  const tiles = await g.p.locator('.deck-tile').count();
  assert.ok(tiles > 0 && tiles === await g.p.locator('.deck-tile .hc-badge.t-attack').count(), 'only attacks');
  assert.equal(await g.p.locator('.ds-seg.on').count(), 1, 'the chosen segment shows as selected');
  await g.p.locator('.deck-note').tap();
  assert.equal(await g.p.locator('.deck-tile').count(), total, 'tapping off clears the filter');
  assert.equal(await g.p.locator('.ds-seg.on').count(), 0);
  await g.p.locator('.deck-toggle button').first().tap();
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('a lone action shows solid while dragging; a menu opens where its preview was; the activated creature is marked active', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.drag(g.basic(), await at(g, 'area:hallway'), { release: false });
  assert.match(await g.p.locator('.radial').getAttribute('class'), /certain/, 'single action: not a faded preview');
  await g.touch('touchEnd'); await settle(g);
  await g.drag(g.basic(), await at(g, 'creature:bw-hall'), { release: false });
  assert.match(await g.p.locator('.radial').getAttribute('class'), /preview/, 'several actions: preview');
  const pre = await g.p.locator('.radial .rpill').first().boundingBox();
  await g.touch('touchEnd'); await g.p.waitForTimeout(40);
  const a = await g.p.locator('.radial.solid .rpill').first().boundingBox();
  await g.p.waitForTimeout(300);
  const b = await g.p.locator('.radial.solid .rpill').first().boundingBox();
  const cx = (r) => [r.x + r.width / 2, r.y + r.height / 2];
  for (const r of [a, b]) assert.ok(Math.hypot(cx(r)[0] - cx(pre)[0], cx(r)[1] - cx(pre)[1]) < 12, 'the menu stays where the preview was');
  await g.p.locator('.radial.solid .rpill.rx').tap(); await g.p.waitForTimeout(200);
  await g.p.locator('.end-turn').tap(); await g.p.waitForTimeout(400);
  if (await g.p.locator('.stage-bg').count()) await g.p.locator('.stage-bg').tap();
  await g.p.waitForSelector('.dm-chip'); await settle(g);
  const bw = await at(g, 'creature:bw-hall'); await g.p.touchscreen.tap(bw.x, bw.y); await g.p.waitForTimeout(200);
  assert.equal(await g.p.evaluate(() => bhMap.cue('bw-hall')), 'active');
  assert.match(await g.p.locator('.dm-prompt').innerText(), /Brew-zur is active · 2 actions left/);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('DM: once a creature has used its actions, the dock and the prompt say it is done and the hand is parked', { skip }, async () => {
  const g = await openGame({ flat: false });
  await toDmTurn(g);
  const bw = await at(g, 'creature:bw-hall'); await g.p.touchscreen.tap(bw.x, bw.y); await settle(g);
  assert.equal(await g.p.locator('.dm-spent').count(), 0);
  assert.equal(await g.p.locator('.pips i.on').count(), 2);
  // spend both actions (edit the saved game, then reload it without a seed)
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.dm.playsLeft = 0; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.dm-chip');
  assert.match(await g.p.locator('.dm-spent').innerText(), /used all 2 actions/);
  assert.equal(await g.p.locator('.end-turn.ready').innerText(), 'End activation');
  assert.match(await g.p.locator('.dm-prompt').innerText(), /done/);
  assert.equal(await g.p.locator('.hand-fan.idle').count(), 1, 'the hand is parked');
  await g.p.locator('.end-turn.ready').tap(); await g.p.waitForTimeout(400);
  assert.equal(await g.p.locator('.dm-spent').count(), 0);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('dragging Revive when it cannot be used says why (in a fight, V1 Rules); with no enemy it revives the ally', { skip }, async () => {
  const g = await openGame({ flat: false });
  const edit = async (fn) => { await g.p.evaluate(fn); await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.hcard'); await g.p.waitForTimeout(1200); };
  await edit(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.heroes.thief.downed = true; s.heroes.thief.wounds = 3; s.heroes.troll.hand[0] = { uid: 999, key: 'revive' };
    s.creatures['bw-hall'].area = 'entrance'; s.creatures['bw-hall'].asleep = false; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  const card = () => g.p.locator('.hcard', { hasText: 'Revive' }).first();
  await g.drag(card(), await at(g, 'hero:thief'), { release: false });
  assert.match(await g.p.locator('.drag-why').innerText(), /in a fight/);
  await g.touch('touchEnd'); await g.p.waitForTimeout(300);
  if (await g.p.locator('.radial.solid .rx').count()) await g.p.locator('.radial.solid .rx').tap();
  assert.equal(await g.p.evaluate(() => JSON.parse(localStorage.getItem('bh-proto')).heroes.thief.downed), true);
  await g.p.waitForTimeout(2600);
  await edit(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.creatures['bw-hall'].area = 'hallway'; s.heroes.troll.area = 'entrance'; s.heroes.thief.area = 'entrance'; s.heroes.thief.downed = true; s.heroes.troll.played = 0; s.heroes.troll.hand[0] = { uid: 998, key: 'revive' }; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.drag(card(), await at(g, 'hero:thief'));
  await g.p.waitForTimeout(300);
  assert.equal(await g.p.evaluate(() => JSON.parse(localStorage.getItem('bh-proto')).heroes.thief.downed), false, 'revived');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('the attack sheet checks the rune die against both sides and calls out a triggered special', { skip }, async () => {
  const g = await openGame({ flat: false, seed: 10 });   // seed 10: Terrence's attack rolls ▲, his Bash rune
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  await g.drag(g.basic(), await at(g, 'creature:bw-hall'));
  if (await g.p.locator('.radial.solid .rpill:not(.rx)').count()) await g.p.locator('.radial.solid .rpill:not(.rx)').first().tap();
  await g.p.waitForSelector('.cs-runes');
  assert.match(await g.p.locator('.rc-row.atk.hit .rc-badge').innerText(), /Bash!/);
  assert.equal(await g.p.locator('.rc-row.atk .rc-runes i.m').count(), 1, 'the matching rune lights up');
  assert.match(await g.p.locator('.rc-row.def').innerText(), /no defence special|no match|!/);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('attack cards show their damage for the active rule: dice only by default, "base + dice" under the Oct Health rule', { skip }, async () => {
  const g = await openGame({ seed: 10 });
  const basic = g.p.locator('.hand-fan .hcard', { hasText: 'Basic' }).first();
  assert.deepEqual(await basic.locator('.hc-dmg .hb-val b').allInnerTexts(), ['×4'], "Terrence's Str 4 = one die ×4, no base damage");
  assert.equal(await basic.locator('.hc-dmg em').innerText(), 'Strength');
  assert.doesNotMatch(await basic.locator('.hc-text').innerText(), /base 2/);
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.variants.defense = 'health'; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.hcard');
  const b2 = g.p.locator('.hand-fan .hcard', { hasText: 'Basic' }).first();
  assert.deepEqual(await b2.locator('.hc-dmg .hb-val b').allInnerTexts(), ['2', '×4'], 'base 2 + four dice under Health');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('enemy stats stay hidden until sized up; the DM always sees them', { skip }, async () => {
  const g = await openGame({ flat: false, seed: 10 });
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  const bw = await at(g, 'creature:bw-hall'); await g.p.touchscreen.tap(bw.x, bw.y); await g.p.waitForSelector('.creature-info');
  assert.deepEqual(await g.p.locator('.ci-tiles .stat-tile b').allInnerTexts(), ['?', '?', '?', '?'], 'unknown before size-up');
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.journal = { ...(s.journal || {}), brewzur: true }; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.hcard'); await settle(g);
  const bw2 = await at(g, 'creature:bw-hall'); await g.p.touchscreen.tap(bw2.x, bw2.y); await g.p.waitForSelector('.creature-info');
  assert.deepEqual(await g.p.locator('.ci-tiles .stat-tile b').allInnerTexts(), ['3', '3/3', '1', '2'], 'Str 3, Health 3 (Swagger Dice rebalance), Armour 1, 2 actions');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('DM: tapping a hand card opens a big readable preview', { skip }, async () => {
  const g = await openGame({ flat: false });
  await toDmTurn(g);
  const bw = await at(g, 'creature:bw-hall'); await g.p.touchscreen.tap(bw.x, bw.y); await settle(g);
  const card = g.p.locator('.hand-fan .hcard.dmcard').first(); const name = await card.locator('.hc-name').innerText();
  await card.tap(); await g.p.waitForSelector('.dm-float');
  assert.equal(await g.p.locator('.dm-float .fc-head b').first().innerText(), name);
  assert.ok((await g.p.locator('.dm-float').boundingBox()).width > 280, 'the preview is large');
  await g.p.locator('.dm-float .fc-close').tap(); await g.p.waitForSelector('.dm-float', { state: 'detached' });
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('3D drag: a jittery finger on the edge of the first doorway does not flicker between targets', { skip }, async () => {
  const g = await openGame({ flat: false });
  const door = await at(g, 'area:hallway');
  await g.drag(g.basic(), { x: door.x, y: door.y + 60 }, { release: false });
  // sweep up and down over the doorway; at every height a finger trembling by a few pixels
  // should change the snapped target at most once (it used to flip on nearly every move)
  let worst = 0, where = null;
  for (let dy = -50; dy <= 60; dy += 4) {
    let flips = 0, last = null;
    for (let j = 0; j < 8; j++) {
      await g.touch('touchMove', door.x + ((j % 3) - 1) * 2, door.y + dy + (j % 2 ? 3 : -3));
      const m = await g.p.evaluate(() => bhMap.marked().snap.join(','));
      if (last !== null && m !== last) flips++; last = m;
    }
    if (flips > worst) { worst = flips; where = dy; }
  }
  assert.ok(worst <= 1, `target flips ${worst} times in 8 small moves at ${where}px from the doorway`);
  await g.touch('touchEnd');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('DM: Barge attacks, then the DM taps a glowing room and the Brew-zur moves there', { skip }, async () => {
  const g = await openGame({ flat: false });
  await toDmTurn(g);
  const bw = await at(g, 'creature:bw-hall'); await g.p.touchscreen.tap(bw.x, bw.y); await settle(g);
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.dm.hand = [{ uid: 9001, key: 'slot2' }]; s.variants.special = 'off'; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.dm-chip'); await settle(g);
  await g.drag(g.p.locator('.hand-fan .hcard.dmcard').first(), await at(g, 'hero:troll'));
  if (await g.p.locator('.radial.solid .rpill:not(.rx)').count()) await g.p.locator('.radial.solid .rpill:not(.rx)').first().tap();
  await g.p.waitForSelector('button:has-text("Apply damage")'); await g.p.locator('button', { hasText: 'Apply damage' }).first().tap();
  await g.p.waitForSelector('.then-move');
  assert.match(await g.p.locator('.dm-prompt').innerText(), /moves on/);
  const ent = await at(g, 'area:entrance'); await g.p.touchscreen.tap(ent.x, ent.y + 20); await g.p.waitForTimeout(600);
  await g.p.waitForSelector('.then-move', { state: 'detached' });
  assert.equal(await g.p.evaluate(() => JSON.parse(localStorage.getItem('bh-proto')).creatures['bw-hall'].area), 'entrance');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('the hero picker shows each hero\'s cards, and marks a downed hero', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.activeHero = null; s.heroes.thief.downed = true; s.heroes.thief.hand = s.heroes.thief.hand.slice(0, 2); localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.hero-pick');
  const t = await g.p.locator('.hero-pick .pick-cards').allInnerTexts();
  assert.ok(t.includes('3 cards'), t.join('|'));
  assert.ok(t.includes('Downed · plays 1 of 2'), t.join('|'));
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('a downed hero can still make a Basic attack (V1 Rules)', { skip }, async () => {
  const g = await openGame({ flat: false });
  await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); const t = s.heroes.troll; t.downed = true; t.wounds = 4; t.played = 0; t.hand = [{ uid: 9100, key: 'basic' }]; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.hcard'); await settle(g);
  await g.drag(g.basic(), await at(g, 'creature:bw-hall'));
  if (await g.p.locator('.radial.solid .rpill', { hasText: 'Attack' }).count()) await g.p.locator('.radial.solid .rpill', { hasText: 'Attack' }).tap();
  await g.p.waitForTimeout(500);
  assert.ok(await g.p.locator('button', { hasText: 'Apply damage' }).count(), 'the attack roll opens');
  // any other attack card says why it can't be played
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.pending = null; const t = s.heroes.troll; t.played = 0; t.hand = [{ uid: 9101, key: 'thrash' }]; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.hcard'); await settle(g);
  await g.drag(g.p.locator('.hand-fan .hcard').first(), await at(g, 'creature:bw-hall'), { release: false });
  assert.match(await g.p.locator('.drag-why').innerText(), /downed: only a Basic attack/);
  await g.touch('touchEnd');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

// Frame-by-frame glitch probe (test/glitch-probe.js): plays through the main interactions and fails on
// anything that flashes, re-pops or hops: an animation restarting on something already on screen,
// an element blinking out for a few frames, the enemy card or the map lurching.
test('no graphical hiccups: nothing re-pops, blinks or lurches through a hero turn and a DM turn', { skip }, async () => {
  const fs = await import('node:fs');
  const g = await openGame({ flat: false, seed: 10 });
  await g.p.addScriptTag({ content: fs.readFileSync(path.join(root, 'test/glitch-probe.js'), 'utf8') });
  const mark = (m) => g.p.evaluate((m) => __glitch.mark(m), m);
  await g.p.evaluate(() => __glitch.start());
  await mark('move'); await g.drag(g.basic(), await at(g, 'area:hallway')); await settle(g);
  await mark('enemy info'); const bw = await at(g, 'creature:bw-hall');
  for (let i = 0; i < 2 && !(await g.p.locator('.creature-info').count()); i++) { await g.p.touchscreen.tap(bw.x, bw.y); await g.p.waitForTimeout(500); }
  await g.p.locator('.ci-more').tap(); await g.p.waitForTimeout(400);
  await mark('card preview while info open'); await g.p.locator('.hand-fan .hcard').first().tap(); await g.p.waitForTimeout(500);
  await g.p.locator('.fc-close').tap(); await g.p.waitForTimeout(300);
  await mark('attack'); await g.drag(g.p.locator('.hand-fan .hcard').first(), await at(g, 'creature:bw-hall'));
  if (await g.p.locator('.radial.solid .rpill:not(.rx)').count()) await g.p.locator('.radial.solid .rpill:not(.rx)').first().tap();
  await g.p.waitForTimeout(900);
  if (await g.p.locator('button', { hasText: 'Apply damage' }).count()) await g.p.locator('button', { hasText: 'Apply damage' }).first().tap();
  await g.p.waitForTimeout(1500);
  await mark('dm turn'); await g.p.locator('.end-turn').tap(); await g.p.waitForTimeout(500);
  if (await g.p.locator('.stage-bg').count()) await g.p.locator('.stage-bg').tap();
  await g.p.waitForSelector('.dm-chip'); await settle(g);
  await mark('dm activate'); const bw2 = await at(g, 'creature:bw-hall'); await g.p.touchscreen.tap(bw2.x, bw2.y); await settle(g);
  await mark('dm card preview'); if (await g.p.locator('.hand-fan .hcard.dmcard').count()) await g.p.locator('.hand-fan .hcard.dmcard').first().tap(); await g.p.waitForTimeout(400);
  if (await g.p.locator('.fc-close').count()) await g.p.locator('.fc-close').tap(); await g.p.waitForTimeout(300);
  const issues = await g.p.evaluate(() => __glitch.stop());
  const bad = issues.filter((i) => i.kind !== 'jump' || /ci-head|map-wrap|map-fab/.test(i.key));
  assert.deepEqual(bad.map((i) => `${i.at}: ${i.kind} ${i.key.slice(0, 60)} ${i.anim || i.px || ''}`), []);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('DM turn: a held Dungeon Power is played from the dock; The Black Spot asks for a zone', { skip }, async () => {
  const g = await openGame({ flat: false });
  await toDmTurn(g);
  await g.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bh-proto')); s.dm.powerHand = ['blackSpot']; localStorage.setItem('bh-proto', JSON.stringify(s)); });
  await g.p.goto('about:blank'); await g.p.goto(url.replace(/#.*/, '')); await g.p.waitForSelector('.dm-chip'); await g.p.waitForTimeout(1200);
  await g.p.locator('.dp-card', { hasText: 'The Black Spot' }).tap(); await g.p.waitForTimeout(200);
  assert.match(await g.p.locator('.dp-sheet').innerText(), /until this zone is cleared/);
  await g.p.locator('.dp-sheet .fc-opt', { hasText: 'Green' }).tap(); await g.p.waitForTimeout(300);
  const s = await g.p.evaluate(() => JSON.parse(localStorage.getItem('bh-proto')).dm);
  assert.equal(s.blackSpot, 'green'); assert.deepEqual(s.powerHand, []);
  assert.match(await g.p.locator('.dm-powers').innerText(), /In play: The Black Spot \(Green zone\)/);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('paused investigation on a phone moves through the door and shows the spring warning', { skip }, async () => {
  const g = await openGame({ investigateRange: 'paused' });
  try {
    await g.drag(g.basic(), g.p.locator('.ghost-door').first());
    await g.p.waitForSelector('.find-ok', { timeout: 8000 });
    assert.match(await g.p.locator('.find-body').innerText(), /spring/);
    await g.p.locator('.find-ok').tap();
    assert.equal(await g.area(), 'Hallway');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('Watch This! on a phone shows the shared Sun, loses damage and returns to Terrence', { skip }, async () => {
  const g = await openGame({ classic: false, investigateRange: 'paused' });
  try {
    const s = E.createGame({ seed: 10 });
    s.heroes.troll.area = 'hallway';
    E.startHeroTurn(s, 'troll');
    const c = s.heroes.troll.hand.find(x => x.key === 'basic');
    E.act(s, { type: 'playCard', hero: 'troll', uid: c.uid, params: { mode: 'attack', target: 'bw-hall' } });
    s.pending.roll = [{ skull: 1 }, { skull: 1 }, { skull: 1 }, {}];
    s.pending.skulls = 3;
    s.rng = 4;
    await g.p.evaluate((state) => localStorage.setItem('bh-proto', JSON.stringify(state)), s);
    await g.p.goto('about:blank');
    await g.p.goto(url.replace(/#.*/, '#flat'));
    assert.match(await g.p.locator('.rc-row.atk .rc-runes').innerText(), /☀/);
    const push = g.p.locator('button.swag');
    assert.match(await push.innerText(), /Watch This!/);
    await push.tap();
    assert.match(await g.p.locator('.cs-faceplant').innerText(), /turn continues/);
    await g.p.locator('.attack button.primary').tap();
    const after = await g.p.evaluate(() => JSON.parse(localStorage.getItem('bh-proto')));
    assert.equal(after.activeHero, 'troll');
    assert.equal(after.pending, null);
    assert.equal(after.creatures['bw-hall'].wounds, 0);
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('shared DM on a phone can trim, switch and spend the second action with a different creature', { skip }, async () => {
  const g = await openGame({ classic: false, investigateRange: 'paused' });
  try {
    const s = E.createGame({ seed: 8 });
    for (const c of E.liveCreatures(s)) c.dead = !['bw-rec','wh-rec'].includes(c.id);
    s.zones.yellow.active = true;
    s.dm.hand = Array.from({ length: 5 }, (_,i) => ({ uid: 500+i, key: 'dmDigIn' }));
    E.startHeroTurn(s,'troll');
    E.endHeroTurn(s,'troll');
    const restore = async () => {
      await g.p.evaluate((state) => localStorage.setItem('bh-proto', JSON.stringify(state)), s);
      await g.p.goto('about:blank');
      await g.p.goto(url.replace(/#.*/, '#flat'));
    };
    const read = () => g.p.evaluate(() => JSON.parse(localStorage.getItem('bh-proto')));
    await restore();
    await g.p.locator('.dm-trim button').first().tap({ timeout: 9000 });
    assert.equal((await read()).dm.hand.length, 4);
    await g.p.locator('.dm-pick-c', { hasText: 'Brew-zur' }).tap();
    Object.assign(s, await read());
    assert.equal(s.dm.active, 'bw-rec');
    E.act(s, { type: 'dmPlayCard', uid: 501, params: { digIn: true } });
    await restore();
    assert.equal(await g.p.locator('.end-turn').innerText(), 'Switch');
    await g.p.locator('.end-turn').tap();
    await g.p.locator('.dm-pick-c', { hasText: 'Wolf Hound' }).tap();
    Object.assign(s, await read());
    assert.equal(s.dm.playsLeft, 1);
    assert.equal(s.dm.active, 'wh-rec');
    E.act(s, { type: 'dmPlayCard', uid: 502, params: { digIn: true } });
    await restore();
    await g.p.locator('.end-turn').tap();
    assert.equal((await read()).phase, 'hero');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('3D: a slow frame rate leaves an enemy still under the finger after the camera settles', { skip }, async () => {
  const g = await openGame({ flat: false });
  try {
    // Delay the WebGL loop alone. Card drags still receive ordinary pointer events.
    await g.p.evaluate(() => {
      const request = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => f.name === 'frame' ? setTimeout(() => request(f), 100) : request(f);
    });
    await g.drag(g.basic(), await at(g, 'area:hallway'));
    await settle(g);
    const key = 'creature:bw-hall';
    const start = await at(g, key);
    await g.p.waitForTimeout(800);
    const end = await at(g, key);
    const drift = Math.hypot(start.x - end.x, start.y - end.y);
    assert.ok(drift < 6, `Brew-zur moved ${drift.toFixed(1)}px after settling`);
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});
