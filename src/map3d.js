// ---- 3D map (three.js). Same game data and rules as the flat map; drawn as a little tabletop
// diorama: room floors, low walls with doors, props, and pawns that lift and carry when they move.
// Map coordinates (x right, y down) become world X/Z; Y is up.

const S3 = 0.01;                       // world units per map unit
const C3 = [1105, 880];                // map point at the world origin
const WALL_H = 0.15, WALL_T = 0.05, DOOR_W = 56;
const W3 = (x, y, h = 0) => new THREE.Vector3((x - C3[0]) * S3, h, (y - C3[1]) * S3);
const M3 = { inst: null, ok: null };

function map3dSupported() {
  if (M3.ok != null) return M3.ok;
  try { const c = document.createElement('canvas'); M3.ok = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (_) { M3.ok = false; }
  return M3.ok;
}

function map3dView(st) {
  const m = M3.inst || (M3.inst = createMap3d());
  const vis = visibleFn(st);
  trackReveals(st, vis);
  m.sync(st, vis);
  ui.board = m.board;
  const wrap = mapChrome(st, m.canvas, ' map3d');
  m.attach(wrap);
  return wrap;
}

// ---------------------------------------------------------------- textures
function textTexture(text, { font = '700 64px "Alegreya Sans", sans-serif', color = '#2b2118', pad = 12, bg = null, round = false, w = null, h = 96, stroke = null } = {}) {
  const c = document.createElement('canvas'); const x = c.getContext('2d');
  x.font = font; const tw = Math.ceil(x.measureText(text).width) + pad * 2;
  c.width = w || tw; c.height = h;
  x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (bg) { x.fillStyle = bg; if (round) { x.beginPath(); x.arc(c.width / 2, c.height / 2, Math.min(c.width, c.height) / 2 - 2, 0, Math.PI * 2); x.fill(); } else x.fillRect(0, 0, c.width, c.height); }
  if (stroke) { x.lineJoin = 'round'; x.lineWidth = 10; x.strokeStyle = stroke; x.strokeText(text, c.width / 2, c.height / 2 + 2); }
  x.fillStyle = color; x.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { tex: t, aspect: c.width / c.height };
}
// Health over a pawn: one pip per point of health, lit for what is left
// Unknown Health: only the wounds dealt so far, as dark struck pips
function woundsTexture(n, asleep) {
  const pip = 22, gap = 6, w = Math.max(1, n) * pip + Math.max(0, n - 1) * gap + 16 + (asleep ? 52 : 0) - (n ? 0 : pip), hgt = 40;
  const c = document.createElement('canvas'); c.width = Math.max(w, 60); c.height = hgt; const x = c.getContext('2d');
  x.fillStyle = 'rgba(15,12,10,.78)'; x.beginPath(); x.roundRect(0, 0, c.width, hgt, 12); x.fill();
  for (let i = 0; i < n; i++) {
    const px = 8 + i * (pip + gap);
    x.fillStyle = '#3a2d28'; x.beginPath(); x.roundRect(px, 9, pip, hgt - 18, 5); x.fill();
    x.strokeStyle = '#e0453a'; x.lineWidth = 3; x.beginPath(); x.moveTo(px + 5, 13); x.lineTo(px + pip - 5, hgt - 13); x.moveTo(px + pip - 5, 13); x.lineTo(px + 5, hgt - 13); x.stroke();
  }
  if (asleep) { x.fillStyle = '#cfd8f2'; x.font = '700 26px "Alegreya Sans", sans-serif'; x.textBaseline = 'middle'; x.fillText('Zz', c.width - 46, hgt / 2 + 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: c.width / hgt };
}
function healthTexture(left, cap, asleep) {
  const pip = 22, gap = 6, w = cap * pip + (cap - 1) * gap + 16 + (asleep ? 52 : 0), hgt = 40;
  const c = document.createElement('canvas'); c.width = w; c.height = hgt; const x = c.getContext('2d');
  x.fillStyle = 'rgba(15,12,10,.78)'; x.beginPath(); x.roundRect(0, 0, w, hgt, 12); x.fill();
  for (let i = 0; i < cap; i++) {
    const px = 8 + i * (pip + gap);
    x.fillStyle = i < left ? '#e0453a' : '#3a2d28'; x.beginPath(); x.roundRect(px, 9, pip, hgt - 18, 5); x.fill();
    if (i < left) { x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(px + 3, 11, pip - 6, 4); }
  }
  if (asleep) { x.fillStyle = '#cfd8f2'; x.font = '700 26px "Alegreya Sans", sans-serif'; x.textBaseline = 'middle'; x.fillText('Zz', w - 46, hgt / 2 + 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / hgt };
}
function stripeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.strokeStyle = 'rgba(190,210,235,.55)'; x.lineWidth = 7;
  for (let i = -64; i <= 128; i += 22) { x.beginPath(); x.moveTo(i, 64); x.lineTo(i + 64, 0); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const portraitTex = {};
function portraitTexture(id) {
  if (portraitTex[id]) return portraitTex[id];
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const img = new Image();
  img.onload = () => {
    const x = c.getContext('2d');
    x.beginPath(); x.arc(128, 128, 124, 0, Math.PI * 2); x.fillStyle = HEROES[id].color; x.fill();
    x.save(); x.beginPath(); x.arc(128, 128, 112, 0, Math.PI * 2); x.clip(); x.drawImage(img, 16, 16, 224, 224); x.restore();
    t.needsUpdate = true; if (M3.inst) M3.inst.kick(200);
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(portraitSvg(id, 256).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  return (portraitTex[id] = t);
}

// ---------------------------------------------------------------- geometry helpers
function shapeOf(poly, holes = []) {
  const sh = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2((x - C3[0]) * S3, (y - C3[1]) * S3)));
  for (const hole of holes) sh.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2((x - C3[0]) * S3, (y - C3[1]) * S3))));
  return sh;
}
function floorGeometry(poly, holes) {
  const g = new THREE.ExtrudeGeometry(shapeOf(poly, holes), { depth: 0.04, bevelEnabled: false });
  g.rotateX(Math.PI / 2); // shape XY -> world XZ, extruded downward
  return g;
}
function outlineGeometry(poly) {
  const pts = [...poly, poly[0]].map(([x, y]) => W3(x, y, 0.006));
  return new THREE.BufferGeometry().setFromPoints(pts);
}
const segKey = (a, b) => [a, b].map((q) => q.map((v) => Math.round(v)).join(',')).sort().join('|');
function onSegment(p, a, b, tol = 4) {
  const dx = b[0] - a[0], dy = b[1] - a[1]; const L2 = dx * dx + dy * dy; if (!L2) return null;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
  if (t < 0 || t > 1) return null;
  const px = a[0] + t * dx, py = a[1] + t * dy;
  return Math.hypot(px - p[0], py - p[1]) <= tol ? t : null;
}
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// Wall runs for the visible rooms: every room edge, except inside the open Mead Hall, split at doorways.
function wallRuns(st, vis) {
  const polys = [];
  for (const id of Object.keys(AREAS)) {
    if (!vis(id)) continue;
    if (id === 'eastWing') { polys.push({ id, poly: areaPoly(id) }); polys.push({ id, poly: AREAS.distillery.poly }); } else polys.push({ id, poly: AREAS[id].poly });
  }
  const meadCount = {};
  for (const id of Object.keys(AREAS)) if (AREAS[id].room === 'meadhall') { const p = AREAS[id].poly; p.forEach((q, i) => { const k = segKey(q, p[(i + 1) % p.length]); meadCount[k] = (meadCount[k] || 0) + 1; }); }
  const seen = new Set(); const runs = [];
  const gaps = CONNECTIONS.filter((c) => c.door && doorKnown(st, c)).map((c) => ({ c, at: c.door.at }));
  for (const { id, poly } of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if (a[0] === b[0] && a[1] === b[1]) continue;
      const k = segKey(a, b);
      if (meadCount[k] > 1) continue; // between two parts of the Mead Hall: open floor
      if (seen.has(k)) continue; seen.add(k);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const cuts = [];
      for (const gp of gaps) { const t = onSegment(gp.at, a, b); if (t != null && !cuts.some((c) => c.gp.c.id === gp.c.id)) cuts.push({ t, gp }); }
      cuts.sort((p, q) => p.t - q.t);
      let t0 = 0;
      for (const cut of cuts) {
        const half = DOOR_W / 2 / L;
        if (cut.t - half > t0) runs.push({ a: lerp2(a, b, t0), b: lerp2(a, b, cut.t - half), area: id });
        runs.push({ door: cut.gp.c, at: cut.gp.at, dir: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], area: id });
        t0 = cut.t + half;
      }
      if (t0 < 1) runs.push({ a: lerp2(a, b, t0), b, area: id });
    }
  }
  // a doorway is drawn once even when two rooms' edges both pass through it
  const doors = new Set();
  return runs.filter((r) => !r.door || (doors.has(r.door.id) ? false : (doors.add(r.door.id), true)));
}

// ---------------------------------------------------------------- pieces
const MAT = {};
function mat(color, extra = {}) {
  const k = color + JSON.stringify(extra);
  return MAT[k] || (MAT[k] = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.05, ...extra }));
}
const isShared = (m) => Object.values(MAT).includes(m);
let PAWN_GEO = null;
function pawnGeometry() {
  if (PAWN_GEO) return PAWN_GEO;
  const prof = [[0, 0], [0.17, 0], [0.17, 0.035], [0.14, 0.05], [0.095, 0.08], [0.07, 0.2], [0.06, 0.29], [0.1, 0.31], [0.1, 0.33], [0.05, 0.35], [0, 0.35]].map(([r, y]) => new THREE.Vector2(r, y));
  PAWN_GEO = { body: new THREE.LatheGeometry(prof, 28), head: new THREE.SphereGeometry(0.085, 24, 16) };
  return PAWN_GEO;
}
function ringMesh(r0, r1) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 40), new THREE.MeshBasicMaterial({ color: '#ffd54a', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; ring.visible = false;
  return ring;
}
function makePawn(u) {
  const hero = !u.type; const g = new THREE.Group();
  const geo = pawnGeometry();
  const body = new THREE.Mesh(geo.body, new THREE.MeshStandardMaterial({ color: hero ? HEROES[u.id].color : '#2c2a2a', roughness: 0.45, metalness: 0.1 }));
  body.castShadow = true;
  const head = new THREE.Mesh(geo.head, body.material); head.position.y = 0.42; head.castShadow = true;
  // the face: a medallion that always turns to the camera
  const faceTex = hero ? portraitTexture(u.id) : textTexture(CREATURES[u.type].abbr, { font: '700 72px "Alegreya Sans", sans-serif', color: '#fff', bg: '#151313', round: true, w: 128, h: 128 }).tex;
  const face = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTex, transparent: true }));
  face.scale.set(0.26, 0.26, 1); face.position.y = 0.66;
  const ring = ringMesh(0.2, 0.25);
  g.add(body, head, face, ring);
  // DM turn cue under a creature: a turning dashed gold ring = can activate; the same ring, cold and still, with an hourglass = resting
  let cue = null;
  if (!hero) {
    cue = new THREE.Group(); cue.position.y = 0.014; cue.visible = false;
    const cm = new THREE.MeshBasicMaterial({ color: '#ffd54a', transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
    const arcs = new THREE.Group(); arcs.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 6; i++) arcs.add(new THREE.Mesh(new THREE.RingGeometry(0.255, 0.31, 10, 1, (i * Math.PI) / 3, Math.PI / 4.2), cm));
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture('⏳', { font: '700 84px sans-serif', color: '#dbe6f2', bg: '#2b3440', round: true, w: 128, h: 128 }).tex, transparent: true }));
    badge.scale.set(0.15, 0.15, 1); badge.position.set(0.2, 0.2, 0); badge.visible = false;
    cue.add(arcs, badge); cue.userData = { arcs, badge, mat: cm };
    g.add(cue);
  }
  g.userData = { id: u.id, hero, body, head, face, ring, cue, tap: hero ? { kind: 'hero', id: u.id } : { kind: 'creature', id: u.id }, key: (hero ? 'hero:' : 'creature:') + u.id };
  body.userData = { tapOwner: g }; head.userData = { tapOwner: g };
  return g;
}
function propMesh(p, powderKnown) {
  const g = new THREE.Group(); const wood = mat('#8a5a2b'), dark = mat('#3b2614'), iron = mat('#2b2b2b', { metalness: 0.6, roughness: 0.4 });
  const add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  if (p.kind === 'keg' || p.kind === 'greatKeg') {
    const r = p.kind === 'greatKeg' ? 0.16 : 0.1; const hgt = p.kind === 'greatKeg' ? 0.3 : 0.22;
    const powder = p.powder && powderKnown;
    add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, hgt, 20), powder ? mat('#2a2522') : wood), 0, hgt / 2, 0);
    for (const y of [0.22, 0.78]) add(new THREE.Mesh(new THREE.CylinderGeometry(r + 0.008, r + 0.008, 0.02, 20), powder ? mat('#c0392b') : iron), 0, hgt * y, 0);
  } else if (p.kind === 'table') {
    add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.28), wood), 0, 0.16, 0);
    for (const [x, z] of [[-0.22, -0.11], [0.22, -0.11], [-0.22, 0.11], [0.22, 0.11]]) add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.03), dark), x, 0.075, z);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.07, 12), mat('#c9a35a')), 0.1, 0.21, 0.04);
  } else if (p.kind === 'chest') {
    add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.18), mat('#7a4a1c')), 0, 0.07, 0);
    const lid = add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 16, 1, false, 0, Math.PI), mat('#8a5a2b')), 0, 0.14, 0); lid.rotation.z = Math.PI / 2;
    add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.02), mat('#e0b040', { metalness: 0.8, roughness: 0.3 })), 0, 0.12, 0.095);
  } else if (p.kind === 'bed') {
    add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.24), wood), 0, 0.05, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.22), mat('#cdbb9a')), 0, 0.12, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.18), mat('#f1e6cf')), -0.15, 0.16, 0);
  } else if (p.kind === 'shelf') {
    add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.08), dark), 0, 0.18, 0);
    const cols = ['#8a2c1e', '#2f5f8f', '#2f6b3a', '#b98a3c'];
    [0.09, 0.2, 0.31].forEach((y, r) => { for (let i = 0; i < 6; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.06), mat(cols[(i + r) % 4])), -0.19 + i * 0.075, y, 0.015); });
  } else add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), wood), 0, 0.1, 0);
  const ring = ringMesh(0.26, 0.31); g.add(ring);
  g.userData = { tap: { kind: 'prop', id: p.id, area: p.area }, key: 'prop:' + p.id, ring };
  g.traverse((n) => { if (n.isMesh && n !== ring) n.userData = { tapOwner: g }; });
  return g;
}

// ---------------------------------------------------------------- the map object
function createMap3d() {
  const canvas = document.createElement('canvas'); canvas.className = 'map map3d-canvas';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0e0c0a');
  const persp = new THREE.PerspectiveCamera(38, 1, 0.05, 100);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60); ortho.up.set(0, 0, -1); // straight down, north at the top
  let camera = persp; let camMode = 'close';
  scene.add(new THREE.HemisphereLight('#fff4dc', '#2a2018', 1.25));
  const sun = new THREE.DirectionalLight('#ffe9c4', 1.5); sun.position.set(-3, 8, 5); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 30 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#1d1610', roughness: 1 }));
  table.rotation.x = -Math.PI / 2; table.position.y = -0.045; table.receiveShadow = true; scene.add(table);

  const board = new THREE.Group(); scene.add(board);
  const units = new THREE.Group(); scene.add(units);
  const floors = {}; let boardPicks = []; const pawns = {}; const glides = {};
  let boardKey = ''; let st0 = null; let layoutPos = {};
  const cam = { target: new THREE.Vector3(), dist: 8, want: new THREE.Vector3(), wantDist: 8, init: false };
  const marked = { 'drag-target': new Set(), 'drag-snap': new Set() };
  let running = false; let until = 0; let wrapEl = null;
  const tagsEl = document.createElement('div'); tagsEl.className = 'room-tags';

  const tapMark = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.34, 48), new THREE.MeshBasicMaterial({ color: '#ffd54a', transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
  tapMark.rotation.x = -Math.PI / 2; tapMark.visible = false; scene.add(tapMark);
  // the drag reticle sits on whatever the card snaps to, turning slowly (it does not follow the finger)
  const snapRet = new THREE.Group(); snapRet.visible = false; scene.add(snapRet);
  { const m = new THREE.MeshBasicMaterial({ color: '#ffd54a', transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, depthTest: false });
    for (let i = 0; i < 4; i++) {
      const arc = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 24, 1, i * Math.PI / 2 + 0.22, Math.PI / 2 - 0.44), m); arc.rotation.x = -Math.PI / 2; snapRet.add(arc);
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.09), m); tick.rotation.x = -Math.PI / 2;
      const a = i * Math.PI / 2; tick.position.set(Math.cos(a) * 1.02, 0, -Math.sin(a) * 1.02); tick.rotation.z = a; snapRet.add(tick);
    }
    snapRet.renderOrder = 10; snapRet.traverse((o) => { o.renderOrder = 10; }); }
  const snapSize = (key) => (key.startsWith('area:') && !board.children.some((o) => o.userData.ghost && o.userData.key === key) ? 0.5 : 0.3);
  function snapAnchor(key) {
    const [kind, id] = key.split(':');
    const gh = board.children.find((o) => o.userData.ghost && o.userData.key === key); if (gh) return gh.userData.at;
    if (kind === 'area') return tapPoint(st0, { kind: 'area', area: id });
    return anchorOf(key);
  }

  function clearBoard() {
    for (const o of [...board.children]) {
      board.remove(o);
      o.traverse((n) => { if (n.geometry) n.geometry.dispose(); if (n.material && !isShared(n.material)) { if (n.material.map) n.material.map.dispose(); n.material.dispose(); } });
    }
    for (const k of Object.keys(floors)) delete floors[k];
    tagsEl.textContent = '';
    boardPicks = [];
  }
  function buildBoard(st, vis) {
    clearBoard();
    const found = revealedAreas(st);
    for (const [id, a] of Object.entries(AREAS)) {
      const seen = vis(id);
      const unexplored = seen && ui.dmSees && !found[id]; // shown to the DM, not yet found by the heroes: in shadow
      const asleep = seen && ui.dmSees && !st.zones[a.zone].active; // its zone has not woken: greyed
      if (id === 'distillery') { if (!seen && !vis('eastWing')) continue; } else if (!seen) continue;
      const poly = id === 'eastWing' ? areaPoly(id) : a.poly;
      const holes = id === 'eastWing' ? [AREAS.distillery.poly] : [];
      const m = new THREE.Mesh(floorGeometry(poly, holes), new THREE.MeshStandardMaterial({ color: seen ? new THREE.Color(ZONE_COLORS[a.zone]).lerp(new THREE.Color('#7a6a58'), 0.45).lerp(new THREE.Color('#4c5560'), asleep ? 0.72 : 0).lerp(new THREE.Color('#0c0a08'), unexplored ? 0.72 : 0) : '#0b0a09', roughness: 0.95, emissive: '#000000' }));
      m.receiveShadow = true;
      m.userData = { tap: seen ? { kind: 'area', area: id } : null, key: 'area:' + id, area: id, floor: true };
      board.add(m); if (seen) boardPicks.push(m);
      if (asleep) { // a sleeping zone: cold, hatched floor
        const ov = new THREE.Mesh(floorGeometry(poly, holes), new THREE.MeshBasicMaterial({ map: stripeTexture(), transparent: true, opacity: 0.55, depthWrite: false }));
        ov.position.y = 0.004; ov.renderOrder = 1; board.add(ov);
      }
      const line = new THREE.Line(outlineGeometry(poly), new THREE.LineBasicMaterial({ color: '#ffd54a', transparent: true, opacity: 0, depthWrite: false }));
      board.add(line);
      floors[id] = { mesh: m, line, poly, walls: [], seen, unexplored, asleep };
      if (seen) {
        const name = a.name.replace('Mead Hall ', '').replace(/[()]/g, '');
        const { tex, aspect } = textTexture(name, { color: unexplored ? 'rgba(205,190,165,.75)' : 'rgba(43,33,24,.85)' });
        const hgt = (a.room === 'meadhall' && id !== 'meadCenter' ? 0.15 : 0.2) * 1.2;
        const lab = new THREE.Mesh(new THREE.PlaneGeometry(hgt * aspect, hgt), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
        lab.rotation.x = -Math.PI / 2;
        const [lx, ly] = id === 'eastWing' ? [1690, 1080] : centroid(a.poly);
        lab.position.copy(W3(lx, id === 'eastWing' ? ly : ly - (a.room === 'meadhall' && id !== 'meadCenter' ? 30 : 56), 0.004));
        board.add(lab); floors[id].label = lab;
        const tag = document.createElement('span'); tag.className = 'room-tag' + (unexplored ? ' unexplored' : ''); tag.textContent = a.name.replace('Mead Hall (', '').replace(')', '');
        floors[id].tag = tag; floors[id].tagAt = id === 'eastWing' ? [1690, 1080] : centroid(a.poly);
      }
    }
    for (const r of wallRuns(st, vis)) {
      if (r.door) { board.add(doorMesh(st, r)); continue; }
      const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) * S3; if (L < 0.01) continue;
      const w = new THREE.Mesh(new THREE.BoxGeometry(L + WALL_T, WALL_H, WALL_T), mat('#5a4636'));
      w.position.copy(W3((r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2, WALL_H / 2));
      w.rotation.y = -Math.atan2(r.b[1] - r.a[1], r.b[0] - r.a[0]);
      w.castShadow = true; w.receiveShadow = true;
      board.add(w); if (floors[r.area]) floors[r.area].walls.push(w);
    }
    for (const gd of ghostDoors(st)) {
      const [x, y] = gd.c.door.at;
      const g = new THREE.Group(); g.position.copy(W3(x, y, 0));
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 10, 40), new THREE.MeshBasicMaterial({ color: '#e0b040', transparent: true, opacity: 0.85 }));
      halo.rotation.x = -Math.PI / 2; halo.position.y = 0.03; g.add(halo);
      const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture('?', { font: '700 90px "Alegreya Sans", sans-serif', color: '#fff', bg: '#555', round: true, w: 128, h: 128 }).tex }));
      q.scale.set(0.2, 0.2, 1); q.position.y = 0.27; g.add(q);
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.45, 12), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = 0.2; g.add(hit);
      g.userData = { tap: { kind: 'area', area: gd.to, door: gd.c.id }, key: 'area:' + gd.to, ghost: true, halo, at: [x, y] };
      hit.userData = { tapOwner: g };
      board.add(g); boardPicks.push(hit);
    }
    const powderKnown = ui.dmSees || st.flags.powderKnown;
    for (const p of Object.values(st.props)) {
      if (p.destroyed || !vis(p.area)) continue;
      const g = propMesh(p, powderKnown); const [x, y] = propPos(p);
      g.position.copy(W3(x, y, 0)); g.userData.at = [x, y];
      board.add(g); g.traverse((n) => { if (n.isMesh && n.userData.tapOwner) boardPicks.push(n); });
    }
  }
  function doorMesh(st, r) {
    const c = r.door; const ds = st.doors[c.id]; const [x, y] = r.at;
    const g = new THREE.Group(); g.position.copy(W3(x, y, 0)); g.rotation.y = -Math.atan2(r.dir[1], r.dir[0]);
    const color = ds.hidden ? '#6f8f4f' : ds.locked ? '#9b2c22' : '#7a5232';
    const dw = DOOR_W * S3;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(dw * 0.95, WALL_H * 0.95, WALL_T * 0.7), mat(color)); slab.castShadow = true;
    if (ds.open) { const hinge = new THREE.Group(); hinge.position.set(-dw / 2, 0, 0); slab.position.set(dw * 0.475, WALL_H * 0.475, 0); hinge.add(slab); hinge.rotation.y = -1.3; g.add(hinge); }
    else { slab.position.y = WALL_H * 0.475; g.add(slab); }
    if (ds.locked) { const lock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, WALL_T), mat('#e0b040', { metalness: 0.8, roughness: 0.3 })); lock.position.set(0, WALL_H * 0.5, 0); g.add(lock); }
    if (ds.springArmed && (ui.dmSees || st.flags.springKnown)) { const w = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture('⚠', { font: '700 90px sans-serif', color: '#ffcc00', w: 128, h: 128 }).tex })); w.scale.set(0.2, 0.2, 1); w.position.y = 0.32; g.add(w); }
    const hit = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.3, 0.2), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 0.12; g.add(hit);
    const ring = ringMesh(0.2, 0.25); g.add(ring);
    g.userData = { tap: { kind: 'door', door: c.id }, key: 'door:' + c.id, ring, at: [x, y] };
    hit.userData = { tapOwner: g }; boardPicks.push(hit);
    return g;
  }

  function syncUnits(st, vis) {
    const now = performance.now(); const seen = new Set(); layoutPos = {};
    for (const { u, x, y } of tokenLayout(st, vis)) {
      seen.add(u.id); layoutPos[u.id] = [x, y];
      let p = pawns[u.id];
      if (!p) { p = pawns[u.id] = makePawn(u); units.add(p); p.position.copy(W3(x, y)); p.userData.at = [x, y]; }
      if (p.userData.dying) { // brought back (undo): stand it up again
        p.userData.dying = null; p.rotation.x = 0; p.position.y = 0;
        for (const m of [p.userData.body.material, p.userData.face.material]) { m.opacity = 1; m.transparent = m === p.userData.face.material; }
        if (p.userData.wound) p.userData.wound.visible = true;
      }
      const prev = p.userData.at;
      if (prev[0] !== x || prev[1] !== y) {
        const cur = p.position.clone(); cur.y = 0;
        const to = W3(x, y); const far = cur.distanceTo(to) / S3;
        glides[u.id] = { from: cur, to, t0: now, dur: glideMs(far), hop: far > 60 };
        p.userData.at = [x, y];
      }
      const hero = !u.type;
      // the DM's view: creatures whose zone is not active yet are greyed (they cannot act)
      const dormant = !hero && ui.dmSees && !st.zones[AREAS[u.area].zone].active;
      p.userData.body.material.color.set(hero ? HEROES[u.id].color : (u.asleep ? '#5b5858' : dormant ? '#6d6862' : '#2c2a2a'));
      p.userData.face.material.opacity = dormant ? 0.55 : 1; p.userData.dormant = dormant;
      p.userData.restZ = hero && u.downed ? Math.PI / 2.4 : 0; if (!glides[u.id]) p.rotation.z = p.userData.restZ;
      if (hero) p.userData.face.material.opacity = u.downed ? 0.6 : 1;
      const active = hero && st.activeHero === u.id; const picked = ui.sel.target === u.id || ui.inspect === u.id;
      p.userData.baseRing = active || picked; p.userData.baseColor = picked ? '#ffff66' : '#ffffff';
      woundTag(p, u);
    }
    for (const id of Object.keys(pawns)) {
      if (seen.has(id) || pawns[id].userData.dying) continue;
      // a creature that just fell topples and fades instead of vanishing
      if (st.creatures[id] && st.creatures[id].dead && !pawns[id].userData.dying) { pawns[id].userData.dying = performance.now(); kick(1000); continue; }
      units.remove(pawns[id]); delete pawns[id]; delete glides[id];
    }
  }

  // ---- attack effects: a lunge or a shot, a hit flash with the damage floating up, things breaking apart
  const fxGroup = new THREE.Group(); scene.add(fxGroup); const fx = [];
  const prev = { wounds: null, props: null, doors: null, pendingKey: '', pendingTargets: null };
  function addFx(obj, dur, update, delay = 0) { obj.visible = !delay; fxGroup.add(obj); fx.push({ obj, t0: performance.now() + delay, dur, update }); kick(dur + delay + 60); }
  function floatText(text, color, at, delay = 0) {
    const { tex, aspect } = textTexture(text, { font: '800 80px "Alegreya Sans", sans-serif', color, stroke: 'rgba(10,8,6,.9)', h: 110 });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })); sp.renderOrder = 12;
    const hh = 0.2; sp.scale.set(hh * aspect, hh, 1); sp.position.copy(at);
    addFx(sp, 1300, (t) => { sp.position.y = at.y + 0.45 * Math.sqrt(t); sp.material.opacity = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3; const k = t < 0.12 ? 0.6 + 3.4 * t : 1; sp.scale.set(hh * aspect * k, hh * k, 1); }, delay);
    fx[fx.length - 1].dispose = () => { tex.dispose(); sp.material.dispose(); };
  }
  function debris(xy, colors, n = 12, delay = 0) {
    const base = W3(xy[0], xy[1], 0.12);
    for (let i = 0; i < n; i++) {
      const sz = 0.025 + Math.random() * 0.04;
      const m = new THREE.Mesh(new THREE.BoxGeometry(sz, sz * (0.5 + Math.random()), sz * 1.6), mat(colors[i % colors.length]));
      const a = Math.random() * Math.PI * 2, sp = 0.5 + Math.random() * 0.9;
      const v = new THREE.Vector3(Math.cos(a) * sp, 1.4 + Math.random() * 1.2, Math.sin(a) * sp); const spin = new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9);
      m.position.copy(base); m.castShadow = true;
      addFx(m, 1100, (t) => {
        const tt = t * 1.1; m.position.set(base.x + v.x * tt * 0.5, Math.max(0.012, base.y + v.y * tt - 4.2 * tt * tt), base.z + v.z * tt * 0.5);
        m.rotation.set(spin.x * tt, spin.y * tt, spin.z * tt); if (t > 0.75) m.scale.setScalar(1 - (t - 0.75) / 0.25);
      }, delay);
      fx[fx.length - 1].dispose = () => m.geometry.dispose();
    }
    // a puff of dust
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshBasicMaterial({ color: '#cbb89a', transparent: true, opacity: 0.5, depthWrite: false }));
    puff.position.copy(base);
    addFx(puff, 700, (t) => { puff.scale.setScalar(0.4 + 1.6 * t); puff.material.opacity = 0.5 * (1 - t); }, delay);
    fx[fx.length - 1].dispose = () => { puff.geometry.dispose(); puff.material.dispose(); };
  }
  const PROP_COLORS = { keg: ['#8a5a2b', '#5c3a1b', '#2b2b2b'], greatKeg: ['#8a5a2b', '#5c3a1b', '#2b2b2b'], table: ['#8a5a2b', '#6b4422'], chest: ['#6b4422', '#c9a227'], bed: ['#8a5a2b', '#d8cbb0'], bookshelf: ['#6b4422', '#b5651d', '#3f6b8a', '#7a2e2e'] };
  function unitXY(kind, id) { const u = kind === 'hero' ? st0.heroes[id] : st0.creatures[id]; return u && (layoutPos[id] || tapPoint(st0, { kind: 'area', area: u.area })); }
  function strike(actorId, to, ranged) {
    const p = pawns[actorId]; if (!p || !to) return 0;
    const from = p.userData.at; const dir = W3(to[0], to[1]).sub(W3(from[0], from[1])); dir.y = 0;
    if (dir.length() < 1e-3) dir.set(0, 0, -1);
    if (!ranged) { p.userData.lunge = { t0: performance.now(), dir: dir.clone().normalize().multiplyScalar(Math.min(0.28, dir.length() * 0.6)) }; kick(600); return 260; }
    // a shot flies from the attacker to the target
    const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffe08a' }));
    const a = W3(from[0], from[1], 0.5), b = W3(to[0], to[1], 0.4);
    addFx(bolt, 380, (t) => { bolt.position.lerpVectors(a, b, t); bolt.position.y += Math.sin(t * Math.PI) * 0.25; });
    fx[fx.length - 1].dispose = () => { bolt.geometry.dispose(); bolt.material.dispose(); };
    p.userData.lunge = { t0: performance.now(), dir: dir.clone().normalize().multiplyScalar(0.06) };
    return 380;
  }
  function hit(id, dmg, delay = 0) {
    const p = pawns[id]; if (!p) return;
    const at = p.position.clone(); at.y = 1.0;
    floatText(dmg > 0 ? `−${dmg}` : 'Blocked', dmg > 0 ? '#ff5a4a' : '#cfd8f2', at, delay);
    p.userData.hitAt = performance.now() + delay; kick(900 + delay);
  }
  function detectEvents(st) {
    const wounds = {}; for (const u of [...Object.values(st.heroes), ...Object.values(st.creatures)]) wounds[u.id] = u.wounds;
    const props = Object.fromEntries(Object.values(st.props).map((p) => [p.id, !!p.destroyed]));
    const doors = Object.fromEntries(Object.entries(st.doors).map(([id, d]) => [id, d.damage || 0]));
    const P = st.pending; const pkey = P ? JSON.stringify([P.attacker, P.roll, P.opts && P.opts.cardName]) : '';
    if (prev.wounds && !ui.fxQuiet) {
      const actor = ui.fxActor; ui.fxActor = null;
      // a new attack roll: the attacker strikes at its first target
      if (pkey && pkey !== prev.pendingKey && P.attacker && P.attacker.id && P.targets.length) {
        const t0 = P.targets[0]; const to = unitXY(t0.kind, t0.id);
        const att = P.attacker.kind === 'hero' ? st.heroes[P.attacker.id] : st.creatures[P.attacker.id];
        const tu = t0.kind === 'hero' ? st.heroes[t0.id] : st.creatures[t0.id];
        strike(P.attacker.id, to, att && tu && att.area !== tu.area);
        // specials triggered by the rune die get called out over each side's head
        if (P.atkSpecial) { const a = unitXY(P.attacker.kind, P.attacker.id); if (a) floatText(`★ ${P.atkSpecial.name}!`, '#ffd54a', W3(a[0], a[1], 0.95)); }
        for (const t of P.targets) if (t.defSpecial) { const b = unitXY(t.kind, t.id); if (b) floatText(`★ ${t.defSpecial.name}!`, '#8fd3ff', W3(b[0], b[1], 0.95), 250); }
      }
      // furniture smashed, doors battered
      for (const [id, gone] of Object.entries(props)) if (gone && prev.props[id] === false) {
        const pr = st.props[id]; const xy = propPos(pr);
        const lag = actor ? strike(actor, xy, false) : 0;
        debris(xy, PROP_COLORS[pr.kind] || ['#8a5a2b'], pr.kind === 'table' || pr.kind === 'bed' ? 16 : 12, lag);
      }
      for (const [id, dmg] of Object.entries(doors)) if (dmg > (prev.doors[id] || 0)) {
        const at = CONNECTIONS.find((c) => c.id === id).door.at; const lag = actor ? strike(actor, at, false) : 0;
        debris(at, st.doors[id].open ? ['#6b4422', '#5a4636', '#2b2b2b'] : ['#6b4422'], st.doors[id].open ? 14 : 5, lag);
        floatText(`−${dmg - (prev.doors[id] || 0)}`, '#ffb347', W3(at[0], at[1], 0.5), lag);
      }
      // damage lands: float the number over each hurt unit; a target that took none blocked it
      for (const [id, w] of Object.entries(wounds)) if (w > (prev.wounds[id] ?? w)) hit(id, w - prev.wounds[id]);
      if (prev.pendingKey && !pkey && prev.pendingTargets) for (const t of prev.pendingTargets) if ((wounds[t.id] ?? 0) <= (prev.wounds[t.id] ?? 0) && pawns[t.id]) hit(t.id, 0);
    }
    prev.wounds = wounds; prev.props = props; prev.doors = doors; prev.pendingKey = pkey; prev.pendingTargets = P ? P.targets : null;
  }
  function woundTag(p, u) {
    // enemies always show their health; heroes only once hurt (their hearts are in the hero chip)
    const cap = E.woundCap(st0, u); const left = Math.max(0, cap - u.wounds); const hero = !u.type;
    // an enemy's full Health stays hidden until it is sized up or one of its kind is knocked out: show only the wounds dealt
    const capKnown = hero || ui.dmSees || E.knows(st0, u.type, 'health');
    const key = `${left}|${cap}|${u.asleep ? 1 : 0}|${capKnown ? 1 : 0}`;
    if (p.userData.woundKey === key) return; p.userData.woundKey = key;
    if (p.userData.wound) { p.remove(p.userData.wound); p.userData.wound.material.map.dispose(); p.userData.wound.material.dispose(); p.userData.wound = null; }
    if (hero && !u.wounds) return;
    if (!capKnown && !u.wounds && !u.asleep) { p.userData.health = { left: null, cap: null }; return; }
    const { tex, aspect } = capKnown ? healthTexture(left, cap, !!u.asleep) : woundsTexture(u.wounds, !!u.asleep);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    const hh = 0.105; sp.scale.set(hh * aspect, hh, 1); sp.position.set(0, 0.9, 0); sp.renderOrder = 5;
    p.add(sp); p.userData.wound = sp; p.userData.health = capKnown ? { left, cap } : { left: null, cap: null, dealt: u.wounds };
  }

  const pickList = () => boardPicks.concat(Object.values(pawns).flatMap((p) => [p.userData.body, p.userData.head]));

  // Close-up: a fixed zoom (labels stay readable) centred on the active hero's room; pan to look around.
  // Whole level: an orthographic camera looking straight down that fits every known room.
  const CLOSE_VIEW_W = 4.4;
  const LEVEL_ZOOM = 1.25 * 1.25; // two clicks of the + button // world units across the narrow side of the screen (about 440 map px)
  function cameraGoal(st) {
    const level = ui.view.mode === 'level';
    if ((level ? 'level' : 'close') !== camMode) { camMode = level ? 'level' : 'close'; camera = level ? ortho : persp; cam.init = false; }
    const [x0, y0, x1, y1] = baseBox(st);
    // top-down: centred on the focus room (pan to see more), not fitted to every room
    const fc = level ? (focusArea(st) === 'eastWing' ? [1490, 900] : centroid(AREAS[focusArea(st)].poly)) : null;
    const cx = (level ? fc[0] : (x0 + x1) / 2) + ui.view.dx, cy = (level ? fc[1] : (y0 + y1) / 2) + ui.view.dy;
    const aspect = persp.aspect || 1;
    if (level) {
      // a fixed zoom: the whole Cellars' fit, two zoom clicks closer
      const w = (FULL_BOX[2] - FULL_BOX[0]) * S3, hgt = (FULL_BOX[3] - FULL_BOX[1]) * S3;
      // a tall phone screen turns the wide Cellars a quarter turn: east at the top, the Entrance at the bottom
      const turn = aspect < 1; ortho.up.set(turn ? 1 : 0, 0, turn ? 0 : -1);
      const [across, along] = turn ? [hgt, w] : [w, hgt];
      cam.wantDist = (Math.max(along / 2, across / 2 / aspect) * 1.06) / LEVEL_ZOOM / ui.view.scale; // half the visible height
    } else {
      const t = Math.tan((persp.fov * Math.PI) / 360);
      const halfH = Math.max(CLOSE_VIEW_W / Math.min(aspect, 1), CLOSE_VIEW_W * 0.8) / 2;
      cam.wantDist = halfH / t / ui.view.scale;
    }
    cam.want.copy(W3(cx, cy));
    if (!cam.init) { cam.target.copy(cam.want); cam.dist = cam.wantDist; cam.init = true; }
  }
  const PITCH = 0.98, YAW = 0.16; // looking down about 56 degrees, turned a little
  function placeCamera() {
    if (camera === ortho) {
      const a = persp.aspect || 1; const hh = cam.dist;
      Object.assign(ortho, { left: -hh * a, right: hh * a, top: hh, bottom: -hh }); ortho.updateProjectionMatrix();
      ortho.position.set(cam.target.x, 20, cam.target.z); ortho.lookAt(cam.target.x, 0, cam.target.z); ortho.updateMatrixWorld();
      return;
    }
    const off = new THREE.Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH)).multiplyScalar(cam.dist);
    camera.position.copy(cam.target).add(off); camera.lookAt(cam.target); camera.updateMatrixWorld();
  }
  function resize() {
    if (!wrapEl || !canvas.isConnected) return;
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const cur = renderer.getSize(new THREE.Vector2());
    if (cur.x !== w || cur.y !== h) { renderer.setSize(w, h, false); persp.aspect = w / h; persp.updateProjectionMatrix(); if (st0) { cam.init = false; cameraGoal(st0); } }
  }
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const smooth = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
  const revealing = (id) => ui.revealAt[id] != null && performance.now() - ui.revealAt[id] < REVEAL_MS;
  let previousFrame = 0;
  function frame() {
    if (!canvas.isConnected) { running = false; return; }
    const now = performance.now(); let busy = now < until;
    resize();
    // Match the original 60 Hz ease in real time. A frame can straddle the
    // landing, so spend only the part before landing tracking the midpoint.
    const elapsed = Math.max(0, now - previousFrame);
    previousFrame = now;
    const carry = Object.values(glides).find((g) => g.hop);
    let followMs = elapsed;
    if (carry) {
      followMs = Math.min(elapsed, Math.max(0, now - (carry.t0 + carry.dur)));
      const mid = carry.from.clone().lerp(carry.to, 0.5);
      mid.y = 0;
      cam.target.lerp(mid, 1 - Math.pow(0.92, (elapsed - followMs) * 60 / 1000));
      busy = true;
    }
    const follow = 1 - Math.pow(0.9, followMs * 60 / 1000);
    cam.target.lerp(cam.want, follow);
    cam.dist += (cam.wantDist - cam.dist) * follow;
    if (cam.target.distanceTo(cam.want) > 0.002 || Math.abs(cam.dist - cam.wantDist) > 0.002) busy = true;
    placeCamera();
    for (const [id, g] of Object.entries(glides)) {
      const p = pawns[id]; if (!p) { delete glides[id]; continue; }
      const t = Math.min(1, (now - g.t0) / g.dur);
      const carry = g.hop ? Math.min(1, Math.max(0, (t - 0.16) / 0.7)) : t;
      p.position.lerpVectors(g.from, g.to, ease(carry));
      // picked up, carried over, set down: rise, travel high, settle with a small bump
      p.position.y = g.hop ? 0.55 * smooth(0, 0.18, t) * (1 - smooth(0.8, 0.97, t)) : 0;
      p.rotation.x = g.hop ? Math.sin(carry * Math.PI) * 0.18 : 0;
      p.rotation.z = (p.userData.restZ || 0) + (g.hop ? Math.sin(carry * Math.PI * 2) * 0.06 : 0);
      if (t >= 1) { p.position.copy(g.to); p.rotation.x = 0; p.rotation.z = p.userData.restZ || 0; delete glides[id]; } else busy = true;
    }
    for (const p of Object.values(pawns)) {
      const u = p.userData;
      if (u.lunge) {
        const t = (now - u.lunge.t0) / 420;
        if (t >= 1) { u.lunge = null; if (!glides[u.id]) p.position.copy(W3(u.at[0], u.at[1])); }
        else { busy = true; const k = t < 0.35 ? t / 0.35 : 1 - (t - 0.35) / 0.65; const base = glides[u.id] ? p.position.clone() : W3(u.at[0], u.at[1]); p.position.copy(base).addScaledVector(u.lunge.dir, k * k); p.position.y = 0.06 * Math.sin(Math.min(1, t / 0.35) * Math.PI); }
      }
      if (u.hitAt != null) {
        const t = (now - u.hitAt) / 600;
        if (t >= 1) { u.hitAt = null; u.body.material.emissive.set('#000000'); p.rotation.z = u.restZ || 0; }
        else if (t >= 0) { busy = true; u.body.material.emissive.setRGB(0.9 * (1 - t), 0.08 * (1 - t), 0.04 * (1 - t)); p.rotation.z = (u.restZ || 0) + Math.sin(t * 38) * 0.14 * (1 - t); }
        else busy = true;
      }
      if (u.dying) {
        const t = (now - u.dying) / 950; busy = true;
        if (t >= 1) { units.remove(p); delete pawns[u.id]; continue; }
        const e = ease(Math.min(1, t / 0.55));
        p.rotation.x = e * Math.PI / 2.1; p.position.y = -0.02 - 0.1 * Math.max(0, (t - 0.55) / 0.45);
        for (const m of [u.body.material, u.face.material]) { m.transparent = true; m.opacity = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45; }
        if (u.wound) u.wound.visible = false;
      }
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; const t = (now - f.t0) / f.dur;
      if (t < 0) { busy = true; continue; }
      f.obj.visible = true;
      if (t >= 1) { fxGroup.remove(f.obj); if (f.dispose) f.dispose(); fx.splice(i, 1); continue; }
      f.update(t); busy = true;
    }
    const tgt = marked['drag-target'], snap = marked['drag-snap']; const card = ui.cardTargets || new Set();
    const pulse = 0.5 + 0.5 * Math.sin(now / 220);
    if (tgt.size || snap.size || card.size) busy = true;
    for (const [id, f] of Object.entries(floors)) {
      const t0 = ui.revealAt[id]; const t = t0 == null ? 1 : Math.min(1, (now - t0) / REVEAL_MS);
      const k = 'area:' + id;
      if (t < 1) {
        busy = true;
        const n = f.poly.length + 1; const trace = Math.min(1, t / 0.45); const fade = Math.min(1, Math.max(0, (t - 0.35) / 0.6));
        f.line.material.color.set('#ffd54a'); f.line.material.opacity = 1 - fade * 0.9; f.line.geometry.setDrawRange(0, Math.max(2, Math.ceil(n * trace)));
        f.mesh.material.transparent = true; f.mesh.material.opacity = fade;
        for (const w of f.walls) { w.scale.y = Math.max(0.02, smooth(0.1, 0.6, t)); w.position.y = (WALL_H * w.scale.y) / 2; }
        if (f.label) f.label.material.opacity = smooth(0.55, 1, t);
      } else {
        if (f.mesh.material.transparent) { f.mesh.material.transparent = false; f.mesh.material.opacity = 1; for (const w of f.walls) { w.scale.y = 1; w.position.y = WALL_H / 2; } if (f.label) f.label.material.opacity = 1; }
        const sel = ui.sel.mapArea === id;
        const lit = snap.has(k) ? 1 : tgt.has(k) || card.has(k) ? 0.4 + 0.4 * pulse : sel ? 0.9 : 0;
        f.line.geometry.setDrawRange(0, Infinity); f.line.material.opacity = lit; f.line.material.color.set(sel && !tgt.has(k) && !snap.has(k) ? '#ffffff' : '#ffd54a');
      }
      const e = snap.has(k) ? 0.35 : tgt.has(k) || card.has(k) ? 0.08 + 0.08 * pulse : 0;
      f.mesh.material.emissive.set(e ? '#ffcc55' : '#000000'); f.mesh.material.emissiveIntensity = e;
    }
    for (const o of board.children) {
      const d = o.userData; if (!d || !d.key) continue;
      if (d.ghost) { d.halo.visible = !snap.has(d.key); d.halo.material.color.set(snap.has(d.key) ? '#fff2a8' : '#e0b040'); d.halo.scale.setScalar(snap.has(d.key) ? 1.3 : tgt.has(d.key) || card.has(d.key) ? 1 + 0.15 * pulse : 1); continue; }
      if (d.ring) { const on = snap.has(d.key) || tgt.has(d.key) || card.has(d.key); d.ring.visible = on; if (on) d.ring.material.opacity = snap.has(d.key) ? 1 : 0.5 + 0.4 * pulse; }
    }
    for (const p of Object.values(pawns)) {
      const k = p.userData.key; const on = !snap.has(k) && (tgt.has(k) || card.has(k));
      p.userData.ring.visible = on || (p.userData.baseRing && !snap.has(k));
      p.userData.ring.material.color.set(on ? '#ffd54a' : p.userData.baseColor || '#ffffff');
      p.userData.ring.material.opacity = on ? (snap.has(k) ? 1 : 0.5 + 0.4 * pulse) : 0.9;
      const cue = p.userData.cue;
      if (cue) {
        const dc = ui.dmCue; const id = p.userData.id;
        const mode = dc && dc.active === id ? 'active' : dc && dc.ready.has(id) ? 'ready' : dc && dc.resting.has(id) ? 'rest' : null;
        if (mode === 'active' && cue.userData.mode !== 'active') cue.userData.since = now;
        cue.visible = !!mode; cue.userData.mode = mode;
        if (mode) {
          p.userData.ring.visible = false;
          cue.userData.badge.visible = mode === 'rest';
          cue.userData.mat.color.set(mode === 'ready' ? '#ffd54a' : mode === 'active' ? '#fff2a8' : '#8fa3b8');
          cue.userData.mat.opacity = mode === 'ready' ? 0.65 + 0.35 * pulse : mode === 'active' ? 1 : 0.7;
          if (mode === 'ready') { cue.userData.arcs.rotation.z = now / 900; const sc = 1 + 0.06 * pulse; cue.scale.set(sc, 1, sc); }
          else if (mode === 'active') {
            // activation: the ring bursts out wide, then settles into a bright, faster-turning ring that stays while it acts
            const t = Math.min(1, (now - (cue.userData.since || now)) / 600);
            const sc = 1.25 + 1.4 * (1 - t) * (1 - t) + 0.05 * pulse;
            cue.userData.arcs.rotation.z = now / 450; cue.scale.set(sc, 1, sc);
          } else cue.scale.set(1, 1, 1);
        }
      }
    }
    // whole level: painted floor names give way to fixed-size labels on top
    const flat = camera === ortho; tagsEl.style.display = flat ? '' : 'none';
    for (const f of Object.values(floors)) {
      if (f.label) f.label.visible = !flat;
      if (!f.tag) continue;
      if (flat) { if (!f.tag.isConnected) tagsEl.append(f.tag); const v = W3(f.tagAt[0], f.tagAt[1], 0).project(camera); f.tag.style.transform = `translate(${((v.x + 1) / 2) * canvas.clientWidth}px, ${((1 - v.y) / 2) * canvas.clientHeight}px) translate(-50%, -50%)`; }
    }
    const sk = [...snap][0]; const sa = sk && snapAnchor(sk);
    snapRet.visible = !!sa;
    if (sa) { snapRet.position.copy(W3(sa[0], sa[1], 0.03)); snapRet.scale.setScalar(snapSize(sk) * (1 + 0.04 * Math.sin(now / 160))); snapRet.rotation.y = now / 700; busy = true; }
    tapMark.visible = !!ui.radial;
    if (ui.radial) { tapMark.position.copy(W3(ui.radial.at[0], ui.radial.at[1], 0.015)); tapMark.scale.setScalar(1 + 0.08 * pulse); busy = true; }
    renderer.render(scene, camera);
    if (busy) requestAnimationFrame(frame); else running = false;
  }
  function kick(ms = 0) { until = Math.max(until, performance.now() + ms); if (!running) { previousFrame = performance.now(); running = true; requestAnimationFrame(frame); } }

  // ---- input: tap to select or inspect, drag to pan, pinch or wheel to zoom
  const ray = new THREE.Raycaster();
  const ndc = (cx, cy) => { const r = canvas.getBoundingClientRect(); return new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); };
  function pick(cx, cy, onlyFloors = false) {
    placeCamera(); ray.setFromCamera(ndc(cx, cy), camera);
    const list = onlyFloors ? boardPicks.filter((m) => m.userData.floor) : pickList();
    for (const hit of ray.intersectObjects(list, false)) {
      const d = hit.object.userData.tapOwner ? hit.object.userData.tapOwner.userData : hit.object.userData;
      if (d && d.tap) return d;
    }
    return null;
  }
  function ground(cx, cy) { ray.setFromCamera(ndc(cx, cy), camera); const p = new THREE.Vector3(); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? p : null; }
  const pointers = new Map(); let panStart = null; let pinch = null; let moved = false;
  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, [e.clientX, e.clientY]); moved = false;
    if (pointers.size === 1) { placeCamera(); panStart = { x: e.clientX, y: e.clientY, g: ground(e.clientX, e.clientY) }; }
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, s: ui.view.scale }; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; ui.view.scale = Math.min(4, Math.max(0.5, (pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1])) / pinch.d)); moved = true; cameraGoal(st0); kick(); return; }
    if (!panStart) return;
    if (!moved && Math.hypot(e.clientX - panStart.x, e.clientY - panStart.y) < 7) return;
    moved = true;
    // keep the floor point under the finger: shift the camera by the ground delta
    cam.target.copy(cam.want); cam.dist = cam.wantDist; placeCamera();
    const gNow = ground(e.clientX, e.clientY);
    if (panStart.g && gNow) {
      ui.view.dx += (panStart.g.x - gNow.x) / S3; ui.view.dy += (panStart.g.z - gNow.z) / S3;
      cameraGoal(st0); cam.target.copy(cam.want);
    }
    kick();
  });
  const end = (e) => {
    const was = pointers.has(e.pointerId); pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!was || pointers.size) return;
    const isTap = !moved && e.type === 'pointerup'; panStart = null;
    if (!isTap) return;
    const d = pick(e.clientX, e.clientY);
    if (!d) { mapTap({ kind: 'none' }); return; }
    const t = d.tap;
    if (t.kind === 'area') { pickArea(t.area, t.door); return; }
    if (t.kind === 'door') {
      const st = s(); const c = CONNECTIONS.find((x) => x.id === t.door); const here = st.activeHero ? st.heroes[st.activeHero].area : null;
      ui.sel.door = c.id; const other = here === c.a ? c.b : here === c.b ? c.a : null;
      if (other) pickArea(other, c.id); else mapTap({ kind: 'door', door: c.id });
      return;
    }
    if (t.kind === 'prop') { ui.sel.prop = t.id; mapTap({ kind: 'prop', id: t.id, area: t.area }); return; }
    const u = s().creatures[t.id] || s().heroes[t.id];
    ui.sel.target = t.id; if (t.kind === 'hero') ui.sel.ally = t.id;
    mapTap({ kind: t.kind, id: t.id, area: u && u.area });
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); ui.view.scale = Math.min(4, Math.max(0.5, ui.view.scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1))); cameraGoal(st0); kick(); }, { passive: false });

  // ---- the board interface used by card dragging, action menus and the enemy card
  const project = (x, y, h = 0) => {
    placeCamera(); const v = W3(x, y, h).project(camera); const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  };
  const anchorOf = (key) => {
    const [kind, id] = key.split(':');
    if (kind === 'hero' || kind === 'creature') return layoutPos[id] || null;
    if (kind === 'prop') return st0 && st0.props[id] && !st0.props[id].destroyed ? propPos(st0.props[id]) : null;
    if (kind === 'door') { const c = CONNECTIONS.find((x) => x.id === id); return c && c.door ? c.door.at : null; }
    return null;
  };
  const ghostOf = (key) => board.children.find((o) => o.userData.ghost && o.userData.key === key);
  const boardApi = {
    live: () => canvas.isConnected,
    candidates: (keys) => {
      const out = [];
      for (const key of keys) {
        const [kind, id] = key.split(':');
        if (kind === 'area') {
          if (floors[id] && floors[id].seen) out.push({ key, kind: 'area' });
          const gh = ghostOf(key); if (gh) out.push({ key, kind: 'point', x: gh.userData.at[0], y: gh.userData.at[1] });
        } else { const a = anchorOf(key); if (a) out.push({ key, kind: 'point', x: a[0], y: a[1] }); }
      }
      return out;
    },
    screen: (x, y) => project(x, y),
    areaAt: (cx, cy) => { const d = pick(cx, cy, true); return d ? d.key : null; },
    // the pawn, prop or door drawn under the finger (not floors)
    objectAt: (cx, cy) => { const d = pick(cx, cy); return d && !d.floor ? d.key : null; },
    ownReticle: true,
    mark: (keys, cls, on) => { for (const k of keys) { if (on) marked[cls].add(k); else marked[cls].delete(k); } kick(); },
    unmarkAll: () => { marked['drag-target'].clear(); marked['drag-snap'].clear(); kick(); },
    unitAt: (id) => layoutPos[id] || null,
  };
  // hooks for the browser tests (and for poking at it from the console)
  window.bhMap = {
    cue: (id) => { const p = pawns[id]; return p && p.userData.cue && p.userData.cue.visible ? p.userData.cue.userData.mode : null; },
    mode: '3d',
    screenOf: (key) => {
      const [kind, id] = key.split(':');
      if (kind === 'area') {
        const gh = ghostOf(key); if (gh) return project(gh.userData.at[0], gh.userData.at[1], 0.1);
        if (floors[id] && floors[id].seen) { const [x, y] = id === 'eastWing' ? [1490, 900] : centroid(AREAS[id].poly); return project(x, y); }
        return null;
      }
      const a = anchorOf(key); if (!a) return null;
      return project(a[0], a[1], kind === 'hero' || kind === 'creature' ? 0.25 : 0.08);
    },
    areaCentre: (id) => { const [x, y] = tapPoint(s(), { kind: 'area', area: id }); return project(x, y); },
    ghosts: () => board.children.filter((o) => o.userData.ghost).map((o) => o.userData.key),
    floors: () => Object.keys(floors).filter((id) => floors[id].seen),
    unexplored: () => Object.keys(floors).filter((id) => floors[id].unexplored),
    sleeping: () => Object.keys(floors).filter((id) => floors[id].asleep),
    dormant: () => Object.keys(pawns).filter((id) => pawns[id].userData.dormant),
    revealing: () => Object.keys(floors).filter((id) => revealing(id)),
    floorOpacity: (id) => (floors[id] ? (floors[id].mesh.material.transparent ? floors[id].mesh.material.opacity : 1) : null),
    moving: (id) => !!glides[id],
    lift: (id) => (pawns[id] ? pawns[id].position.y : null),
    snapReticle: () => { const sk = [...marked['drag-snap']][0]; const a = sk && snapAnchor(sk); return a ? project(a[0], a[1], 0.03) : null; },
    marked: () => ({ target: [...marked['drag-target']], snap: [...marked['drag-snap']] }),
    pawns: () => Object.keys(pawns),
    creatures: () => Object.values(st0.creatures || {}).filter((c) => pawns[c.id]).map((c) => ({ id: c.id, type: c.type, area: c.area })),
    props: () => board.children.filter((o) => o.userData.key && o.userData.key.startsWith('prop:')).map((o) => o.userData.key),
    camera: () => (camera === ortho ? 'ortho' : 'persp'),
    pawnPos: () => Object.fromEntries(Object.entries(pawns).map(([id, p]) => [id, [p.position.x, p.position.y, p.position.z, p.visible ? 1 : 0]])),
    camPos: () => { const c = camera.position; return [c.x, c.y, c.z, camera === ortho ? camera.zoom : camera.fov]; },
    health: (id) => (pawns[id] && pawns[id].userData.health ? { ...pawns[id].userData.health, shown: !!pawns[id].userData.wound } : null),
    fx: () => fx.length,
    hitting: (id) => !!(pawns[id] && pawns[id].userData.hitAt != null),
    lunging: (id) => !!(pawns[id] && pawns[id].userData.lunge),
    dying: (id) => !!(pawns[id] && pawns[id].userData.dying),
    dist: () => cam.wantDist,
    tags: () => (camera === ortho ? [...tagsEl.children].map((t) => ({ text: t.textContent, size: parseFloat(getComputedStyle(t).fontSize) })) : []),
    labelsVisible: () => Object.values(floors).some((f) => f.label && f.label.visible),
    walls: () => board.children.filter((o) => o.isMesh && o.geometry && o.geometry.type === 'BoxGeometry').length,
    doors: () => board.children.filter((o) => o.userData.key && o.userData.key.startsWith('door:')).map((o) => o.userData.key),
  };

  return {
    canvas,
    board: boardApi,
    kick,
    attach(wrap) { wrapEl = wrap; wrap.append(tagsEl); requestAnimationFrame(() => { resize(); kick(400); }); },
    sync(st, vis) {
      st0 = st;
      const wasPawns = { ...pawns };
      const key = [Object.keys(AREAS).filter((id) => vis(id)).join(','), JSON.stringify(st.doors), Object.values(st.props).filter((p) => p.destroyed).map((p) => p.id).join(','),
        ui.dmSees, Object.keys(revealedAreas(st)).length, Object.values(st.zones).map((z) => (z.active ? 1 : 0)).join(''), st.flags.hiddenDoorKnown, st.flags.powderKnown, st.flags.springKnown].join('|');
      if (key !== boardKey) { boardKey = key; buildBoard(st, vis); }
      syncUnits(st, vis);
      detectEvents(st); void wasPawns;
      cameraGoal(st);
      kick(300);
    },
  };
}
