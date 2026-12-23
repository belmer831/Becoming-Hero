// Die face sets. A face is { skull: n } or { shield: n } or {} (blank).
export const COMBAT_DICE = {
  oct:   [{ skull: 1 }, { skull: 1 }, { skull: 1 }, {}, {}, {}],
  sep:   [{ skull: 1 }, { skull: 2 }, { skull: 2 }, { shield: 1 }, { shield: 1 }, { shield: 1 }],
  aug:   [{ skull: 1 }, { skull: 2 }, { skull: 3 }, { shield: 1 }, { shield: 1 }, { shield: 1 }],
  aug17: [{ skull: 1 }, { skull: 2 }, { shield: 1 }, { shield: 1 }, { shield: 1 }, { shield: 1 }],
  // Swagger Dice (Dec 20 2026): the Oct die with one blank turned into an Oops. On a straight throw an Oops is a blank.
  swagger: [{ skull: 1 }, { skull: 1 }, { skull: 1 }, {}, {}, { oops: 1 }],
};
export const isBlank = (f) => !f.skull && !f.shield && !f.oops;
export const oopsTotal = (roll) => roll.filter((f) => f.oops).length;

export const SPECIAL_DICE = {
  affinity: ['sun', 'moon', 'moon', 'star', 'star', 'star'],
  runes: ['triangle', 'square', 'star', 'crescent', 'sun', 'blank'],
  intelligence: [1, 2, 3, 4, 'blank', 'blank'],
};
export const SPECIAL_DICE_BRIDGED = {
  runes: 'The notes name five runes (triangle, square, star, crescent, sun) for a six-sided die. The sixth face is a blank, which is invented.',
};

export function faceLabel(f) {
  if (f.skull) return `skull ${f.skull}`;
  if (f.shield) return `shield ${f.shield}`;
  if (f.oops) return 'oops';
  return 'blank';
}

export function rollCombat(rng, n, variant) {
  const faces = COMBAT_DICE[variant];
  const out = [];
  for (let i = 0; i < Math.max(0, n); i++) out.push(faces[rng.int(6)]);
  return out;
}

export const skullTotal = (roll) => roll.reduce((s, f) => s + (f.skull || 0), 0);
export const shieldTotal = (roll) => roll.reduce((s, f) => s + (f.shield || 0), 0);
export const nonSkullCount = (roll) => roll.filter((f) => !f.skull).length;

// Exact distribution of skull totals for n dice (used by the odds panel and tests).
export function skullDistribution(n, variant) {
  const faces = COMBAT_DICE[variant];
  let dist = new Map([[0, 1]]);
  for (let i = 0; i < n; i++) {
    const next = new Map();
    for (const [v, p] of dist) for (const f of faces) {
      const k = v + (f.skull || 0);
      next.set(k, (next.get(k) || 0) + p / 6);
    }
    dist = next;
  }
  return dist;
}
export function probAtLeast(n, variant, k) {
  let p = 0;
  for (const [v, q] of skullDistribution(n, variant)) if (v >= k) p += q;
  return p;
}
