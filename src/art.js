// Hero portraits: original drawings inspired by the 2014 character cards (Terrence's spiked
// pauldrons and shield rune, Leah's black hood, Warren's hood, forked staff and glowing hand).
// Each is the inner markup of a 100x100 SVG, built to read at token size (46px) and up.

const TROLL = `
<defs>
  <radialGradient id="pt-troll-bg" cx="50%" cy="40%" r="65%"><stop offset="0" stop-color="#d0644a"/><stop offset="1" stop-color="#6e2416"/></radialGradient>
  <linearGradient id="pt-troll-skin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9aa883"/><stop offset="1" stop-color="#5d6b4c"/></linearGradient>
  <linearGradient id="pt-troll-iron" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8c8f96"/><stop offset="1" stop-color="#3b3d42"/></linearGradient>
</defs>
<circle cx="50" cy="50" r="50" fill="url(#pt-troll-bg)"/>
<path d="M4 100 Q8 70 30 66 L70 66 Q92 70 96 100 Z" fill="#4a3a2c"/>
<path d="M2 84 Q4 62 26 60 L36 74 Q20 78 14 96 Z" fill="url(#pt-troll-iron)" stroke="#1d1d20" stroke-width="1.5"/>
<path d="M98 84 Q96 62 74 60 L64 74 Q80 78 86 96 Z" fill="url(#pt-troll-iron)" stroke="#1d1d20" stroke-width="1.5"/>
<path d="M10 64 L6 44 L18 60 Z M24 60 L24 40 L32 60 Z M90 64 L94 44 L82 60 Z M76 60 L76 40 L68 60 Z" fill="#d9d4c7" stroke="#1d1d20" stroke-width="1.2"/>
<circle cx="14" cy="76" r="1.8" fill="#c9c9c9"/><circle cx="22" cy="70" r="1.8" fill="#c9c9c9"/><circle cx="86" cy="76" r="1.8" fill="#c9c9c9"/><circle cx="78" cy="70" r="1.8" fill="#c9c9c9"/>
<path d="M28 44 Q26 20 50 18 Q74 20 72 44 Q76 58 66 68 Q50 78 34 68 Q24 58 28 44 Z" fill="url(#pt-troll-skin)" stroke="#2a2f22" stroke-width="1.8"/>
<path d="M27 40 Q20 34 18 42 Q22 46 28 46 Z M73 40 Q80 34 82 42 Q78 46 72 46 Z" fill="#7f8c6c" stroke="#2a2f22" stroke-width="1.2"/>
<path d="M32 38 Q41 31 48 39 M52 39 Q59 31 68 38" fill="none" stroke="#2a2f22" stroke-width="3.2" stroke-linecap="round"/>
<ellipse cx="40" cy="42" rx="3.4" ry="2.4" fill="#f2c94c"/><ellipse cx="60" cy="42" rx="3.4" ry="2.4" fill="#f2c94c"/>
<circle cx="40.6" cy="42" r="1.1" fill="#1a1a1a"/><circle cx="59.4" cy="42" r="1.1" fill="#1a1a1a"/>
<path d="M45 44 Q50 54 55 44 Q53 52 50 53 Q47 52 45 44 Z" fill="#6f7c5c"/>
<path d="M36 60 Q50 66 64 60" fill="none" stroke="#2a2f22" stroke-width="2.4" stroke-linecap="round"/>
<path d="M38 61 L35 49 L42 60 Z M62 61 L65 49 L58 60 Z" fill="#f4ecd8" stroke="#2a2f22" stroke-width="1"/>
<path d="M40 24 Q50 20 60 24" fill="none" stroke="#5d6b4c" stroke-width="2"/>
<g transform="translate(50 88)"><circle r="9" fill="#6b4a2b" stroke="#2a1d10" stroke-width="1.6"/><path d="M0 -5 L4 3 L-4 3 Z" fill="none" stroke="#e7c66a" stroke-width="1.6"/></g>`;

const THIEF = `
<defs>
  <radialGradient id="pt-thief-bg" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#a08f7a"/><stop offset="1" stop-color="#3d342b"/></radialGradient>
  <linearGradient id="pt-thief-hood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a40"/><stop offset="1" stop-color="#121214"/></linearGradient>
  <radialGradient id="pt-thief-face" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#2b2420"/><stop offset="1" stop-color="#0b0a09"/></radialGradient>
</defs>
<circle cx="50" cy="50" r="50" fill="url(#pt-thief-bg)"/>
<path d="M50 8 Q30 12 24 40 Q20 62 8 100 L92 100 Q80 62 76 40 Q70 12 50 8 Z" fill="url(#pt-thief-hood)" stroke="#000" stroke-width="1.5"/>
<path d="M50 8 Q56 2 60 6 Q56 10 52 12 Z" fill="#26262b"/>
<path d="M50 22 Q34 24 33 46 Q34 64 50 70 Q66 64 67 46 Q66 24 50 22 Z" fill="url(#pt-thief-face)"/>
<path d="M35 44 Q50 38 65 44 L65 50 Q50 46 35 50 Z" fill="#1c1c20"/>
<path d="M39 46 Q43 43 47 46 Q43 48 39 46 Z M53 46 Q57 43 61 46 Q57 48 53 46 Z" fill="#e8c66e"/>
<path d="M37 56 Q50 62 63 56 L60 66 Q50 70 40 66 Z" fill="#26262b"/>
<path d="M28 74 Q50 82 72 74" fill="none" stroke="#3e3e46" stroke-width="2"/>
<path d="M44 76 L50 92 L56 76" fill="none" stroke="#2c2c33" stroke-width="2"/>
<g transform="translate(68 84) rotate(-35)"><rect x="-2" y="-22" width="4" height="22" fill="#cfd5dc" stroke="#30343a" stroke-width="0.8"/><path d="M-2 -22 L0 -28 L2 -22 Z" fill="#eef2f6"/><rect x="-7" y="0" width="14" height="3" rx="1" fill="#8a6a3a"/><rect x="-1.8" y="3" width="3.6" height="9" fill="#4a3523"/></g>
<path d="M66 54 L70 50 M72 58 L76 55" stroke="#fff6d8" stroke-width="1" opacity=".7"/>`;

const WIZARD = `
<defs>
  <radialGradient id="pt-wiz-bg" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#3f8fb8"/><stop offset="1" stop-color="#132f45"/></radialGradient>
  <linearGradient id="pt-wiz-robe" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f6f78"/><stop offset="1" stop-color="#14343a"/></linearGradient>
  <radialGradient id="pt-wiz-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#bff6ff"/><stop offset="1" stop-color="#5fd3ff" stop-opacity="0"/></radialGradient>
</defs>
<circle cx="50" cy="50" r="50" fill="url(#pt-wiz-bg)"/>
<g transform="translate(4 12)"><path d="M22 6 L22 100" stroke="#5a3d22" stroke-width="4" stroke-linecap="round"/>
<path d="M22 14 L14 2 M22 14 L30 2 M22 14 L22 0" stroke="#5a3d22" stroke-width="3" stroke-linecap="round"/>
<circle cx="22" cy="6" r="3" fill="#9ef0ff"/></g>
<path d="M50 10 Q32 14 30 42 Q28 62 16 100 L86 100 Q74 62 70 42 Q68 14 50 10 Z" fill="url(#pt-wiz-robe)" stroke="#0b1d22" stroke-width="1.5"/>
<path d="M50 24 Q37 26 36 46 Q38 62 50 66 Q62 62 64 46 Q63 26 50 24 Z" fill="#1d2326"/>
<path d="M39.5 45 L47 43.5 M53 43.5 L60.5 45" stroke="#9ef0ff" stroke-width="2.4" stroke-linecap="round" fill="none"/>
<path d="M42 56 Q50 74 58 56 Q56 70 50 82 Q44 70 42 56 Z" fill="#c9c4b8"/>
<path d="M46 60 L50 74 L54 60" stroke="#9c968a" stroke-width="0.8" fill="none"/>
<path d="M30 62 Q22 70 24 78" stroke="#14343a" stroke-width="7" stroke-linecap="round" fill="none"/>
<circle cx="76" cy="70" r="16" fill="url(#pt-wiz-glow)"/>
<g fill="#e3d6c1" stroke="#6b5c48" stroke-width="0.8"><ellipse cx="76" cy="74" rx="6" ry="7"/><rect x="70.5" y="62" width="2.6" height="9" rx="1.3"/><rect x="73.8" y="59.5" width="2.6" height="11" rx="1.3"/><rect x="77.1" y="60" width="2.6" height="11" rx="1.3"/><rect x="80.4" y="62.5" width="2.4" height="9" rx="1.2"/></g>
<path d="M76 54 L78 46 M86 60 L93 55 M88 72 L96 74 M66 58 L60 52" stroke="#d8fbff" stroke-width="1.6" stroke-linecap="round"/>`;

export const PORTRAITS = { troll: TROLL, thief: THIEF, wizard: WIZARD };
export const PORTRAITS_BRIDGED = 'Hero portraits are new drawings inspired by the character cards (Character Cards.ai, Character Cards_V2.ai) and the hero deck icons.';
// Inner markup clipped to the round frame, for nesting inside another SVG (map tokens).
export function portraitInner(id) {
  return `<clipPath id="pt-clip-${id}"><circle cx="50" cy="50" r="50"/></clipPath><g clip-path="url(#pt-clip-${id})">${PORTRAITS[id]}</g>`;
}
export function portraitSvg(id, size = 64, cls = '') {
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="portrait ${cls}" role="img" aria-label="${id}">${portraitInner(id)}</svg>`;
}
