// Frame-by-frame glitch probe, injected into the page by the e2e tests.
// Every animation frame it fingerprints the visible UI and flags:
//  - restart: an element that was already on screen has its CSS animation start over (a re-pop / flash)
//  - blink:   a visible element vanishes for a frame or a few, then comes back the same
//  - jump:    a still element (no transition, not being dragged) leaps more than 40px in one frame
window.__glitch = (() => {
  const W = { on: false, frame: 0, issues: [], prev: new Map(), gone: new Map(), mark: '' };
  const skip = (el) => el.closest('.drag-layer, .drag-wrap, .card-ghost, .fly, .toast, canvas');
  function keyOf(el, counts) {
    const cls = (el.getAttribute('class') || '').replace(/\b(armed|dragging|picked|on|lit|ready|certain|preview|solid|stay)\b/g, '').replace(/\s+/g, ' ').trim();
    const txt = (el.childElementCount ? '' : (el.textContent || '')).trim().slice(0, 24);
    const base = `${el.tagName}.${cls}|${txt}|${el.parentElement ? el.parentElement.getAttribute('class') || el.parentElement.tagName : ''}`;
    const n = (counts.get(base) || 0) + 1; counts.set(base, n);
    return base + '#' + n;
  }
  function snap() {
    const cur = new Map(); const counts = new Map();
    // anything inside an element that is animating (a slide, a fade) is moving on purpose
    const moving = new Set(document.getAnimations().map((a) => a.effect && a.effect.target).filter(Boolean));
    const inMotion = (el) => { for (let e = el; e; e = e.parentElement) if (moving.has(e)) return true; return false; };
    for (const el of document.querySelectorAll('#app *, body > .drag-wrap *')) {
      if (skip(el)) continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.opacity === '0' || cs.display === 'none') continue;
      const anims = el.getAnimations({ subtree: false }).filter((a) => a.animationName).map((a) => ({ n: a.animationName, t: a.currentTime || 0 }));
      cur.set(keyOf(el, counts), { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, anims, tr: cs.transitionDuration !== '0s' || inMotion(el), el });
    }
    return cur;
  }
  function tick() {
    if (!W.on) return;
    W.frame++;
    const cur = snap();
    for (const [k, c] of cur) {
      const p = W.prev.get(k);
      if (p) {
        for (const a of c.anims) {
          const pa = p.anims.find((x) => x.n === a.n);
          if (pa && a.t + 80 < pa.t) W.issues.push({ kind: 'restart', key: k, anim: a.n, frame: W.frame, at: W.mark });
          if (!pa && p.anims.length === 0 && W.frame > 2 && !/pulse|Pulse|glow|Glow|spin|turn|tick|ghost|blink|look/.test(a.n)) W.issues.push({ kind: 'restart', key: k, anim: a.n, frame: W.frame, at: W.mark, fresh: true });
        }
        const d = Math.hypot(c.x - p.x, c.y - p.y);
        if (d > 40 && !c.tr && !c.anims.length && !c.el.closest('.dragging, .hand-fan, .radial')) W.issues.push({ kind: 'jump', key: k, px: Math.round(d), frame: W.frame, at: W.mark });
      } else if (W.gone.has(k)) {
        const g = W.gone.get(k);
        if (W.frame - g.frame <= 4) W.issues.push({ kind: 'blink', key: k, frames: W.frame - g.frame, frame: W.frame, at: W.mark });
      }
    }
    for (const [k, p] of W.prev) if (!cur.has(k)) W.gone.set(k, { frame: W.frame });
    for (const [k, g] of W.gone) if (W.frame - g.frame > 4) W.gone.delete(k);
    W.prev = cur;
    requestAnimationFrame(tick);
  }
  return {
    start() { W.on = true; W.issues = []; W.prev = snap(); requestAnimationFrame(tick); },
    stop() { W.on = false; return W.issues.map(({ el, ...x }) => x); },
    mark(m) { W.mark = m; },
    issues: () => W.issues,
  };
})();
