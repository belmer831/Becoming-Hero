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
function textTexture(text, { font = '700 64px "Alegreya Sans", sans-serif', color = '#2b2118', pad = 12, bg = null, round = false, w = null, h = 96 } = {}) {
  const c = document.createElement('canvas'); const x = c.getContext('2d');
  x.font = font; const tw = Math.ceil(x.measureText(text).width) + pad * 2;
  c.width = w || tw; c.height = h;
  x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (bg) { x.fillStyle = bg; if (round) { x.beginPath(); x.arc(c.width / 2, c.height / 2, Math.min(c.width, c.height) / 2 - 2, 0, Math.PI * 2); x.fill(); } else x.fillRect(0, 0, c.width, c.height); }
  x.fillStyle = color; x.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { tex: t, aspect: c.width / c.height };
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
  g.userData = { id: u.id, hero, body, head, face, ring, tap: hero ? { kind: 'hero', id: u.id } : { kind: 'creature', id: u.id }, key: (hero ? 'hero:' : 'creature:') + u.id };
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
      const m = new THREE.Mesh(floorGeometry(poly, holes), new THREE.MeshStandardMaterial({ color: seen ? new THREE.Color(ZONE_COLORS[a.zone]).lerp(new THREE.Color('#7a6a58'), 0.45).lerp(new THREE.Color('#6f6b67'), asleep ? 0.6 : 0).lerp(new THREE.Color('#0c0a08'), unexplored ? 0.72 : 0) : '#0b0a09', roughness: 0.95, emissive: '#000000' }));
      m.receiveShadow = true;
      m.userData = { tap: seen ? { kind: 'area', area: id } : null, key: 'area:' + id, area: id, floor: true };
      board.add(m); if (seen) boardPicks.push(m);
      const line = new THREE.Line(outlineGeometry(poly), new THREE.LineBasicMaterial({ color: '#ffd54a', transparent: true, opacity: 0, depthWrite: false }));
      board.add(line);
      floors[id] = { mesh: m, line, poly, walls: [], seen, unexplored };
      if (seen) {
        const name = a.name.replace('Mead Hall ', '').replace(/[()]/g, '');
        const { tex, aspect } = textTexture(name, { color: unexplored ? 'rgba(205,190,165,.75)' : 'rgba(43,33,24,.85)' });
        const hgt = a.room === 'meadhall' && id !== 'meadCenter' ? 0.15 : 0.2;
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
    for (const id of Object.keys(pawns)) if (!seen.has(id)) { units.remove(pawns[id]); delete pawns[id]; delete glides[id]; }
  }
  function woundTag(p, u) {
    const key = `${u.wounds}|${u.asleep ? 1 : 0}`;
    if (p.userData.woundKey === key) return; p.userData.woundKey = key;
    if (p.userData.wound) { p.remove(p.userData.wound); p.userData.wound.material.map.dispose(); p.userData.wound.material.dispose(); p.userData.wound = null; }
    const txt = u.wounds ? '✖' + u.wounds : (u.asleep ? 'Zz' : '');
    if (!txt) return;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture(txt, { font: '700 70px "Alegreya Sans", sans-serif', color: u.wounds ? '#ff6b5a' : '#cfd8f2', w: 160, h: 96 }).tex }));
    sp.scale.set(0.26, 0.156, 1); sp.position.set(0.18, 0.86, 0); p.add(sp); p.userData.wound = sp;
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
  function frame() {
    if (!canvas.isConnected) { running = false; return; }
    const now = performance.now(); let busy = now < until;
    resize();
    // while a pawn is carried the camera holds still, so the move reads; then it follows
    // while a pawn is carried, frame the trip (halfway between the rooms), then settle on the new room
    const carry = Object.values(glides).find((g) => g.hop);
    if (carry) { const mid = carry.from.clone().lerp(carry.to, 0.5); mid.y = 0; cam.target.lerp(mid, 0.08); busy = true; }
    else { cam.target.lerp(cam.want, 0.1); cam.dist += (cam.wantDist - cam.dist) * 0.1; }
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
  function kick(ms = 0) { until = Math.max(until, performance.now() + ms); if (!running) { running = true; requestAnimationFrame(frame); } }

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
    ownReticle: true,
    mark: (keys, cls, on) => { for (const k of keys) { if (on) marked[cls].add(k); else marked[cls].delete(k); } kick(); },
    unmarkAll: () => { marked['drag-target'].clear(); marked['drag-snap'].clear(); kick(); },
    unitAt: (id) => layoutPos[id] || null,
  };
  // hooks for the browser tests (and for poking at it from the console)
  window.bhMap = {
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
      const key = [Object.keys(AREAS).filter((id) => vis(id)).join(','), JSON.stringify(st.doors), Object.values(st.props).filter((p) => p.destroyed).map((p) => p.id).join(','),
        ui.dmSees, Object.keys(revealedAreas(st)).length, Object.values(st.zones).map((z) => (z.active ? 1 : 0)).join(''), st.flags.hiddenDoorKnown, st.flags.powderKnown, st.flags.springKnown].join('|');
      if (key !== boardKey) { boardKey = key; buildBoard(st, vis); }
      syncUnits(st, vis);
      cameraGoal(st);
      kick(300);
    },
  };
}
