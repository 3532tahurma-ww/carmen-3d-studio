// Hairstyles built from the wardrobe's locks: loose, curly, bun, ponytail, half-up and pixie.
import { add, clamp, lerp, norm, scale, smooth, sub } from './engine/math.js';
import { MAT, ellipsoid } from './engine/sculpt.js';
import { B } from './engine/body.js';
import * as wear from './engine/wardrobe.js';
import { CROWN, rigid, scalp } from './engine/wardrobe.js';

const { sin, cos, PI } = Math;
const rnd = i => { const x = sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
const side = p => [0, Math.min(p[1], CROWN[1]), 0];

// Point on a smooth path, t = 0..1
function along(path, t) {
  const x = clamp(t) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(x)), q = x - i, P = k => path[clamp(k, 0, path.length - 1)], [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
  return [0, 1, 2].map(k => 0.5 * (2 * b[k] + (c[k] - a[k]) * q + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * q * q + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * q ** 3));
}
// Winds a path into a corkscrew once it has left the crown
function curled(path, amp, turns, phase, from = 0.22) {
  return Array.from({ length: 27 }, (_, i) => {
    const t = i / 26, p = along(path, t), k = amp * smooth(from, from + 0.3, t), a = phase + t * PI * 2 * turns;
    return add(p, [cos(a) * k, 0, sin(a) * k]);
  });
}
// A thin round rod along a path
export const rod = (m, path, r, color, w = rigid, mat = MAT.METAL, away = side, n = 20) => m.lock(path, { width: r, thick: 1, root: color, tip: color, away, n, w, mat, blunt: 1, sharp: 60 });

export const FRINGES = {
  swept: [16, [[52, 40, 66, -8, 0.019, 0.016], [38, 38, 50, 1, 0.018, 0.02], [26, 40, 31, 9, 0.014, 0.022], [2, 42, -8, 7, 0.016, 0.022], [-10, 40, -22, 4, 0.019, 0.024], [-26, 40, -38, 2, 0.02, 0.022], [-42, 40, -53, -3, 0.02, 0.019], [-56, 40, -69, -12, 0.019, 0.015], [-18, 44, -13, 9, 0.011, 0.027]]],
  straight: [0, [-58, -45, -33, -21, -10, 1, 12, 23, 35, 47, 60].map((a, i) => [a, 40, a * 1.1, Math.abs(a) > 50 ? -10 : 8 + (i % 2) * 3 - Math.abs(a) * 0.08, 0.0165, 0.018 + (i % 2) * 0.006])],
  curtain: [0, [1, -1].flatMap(s => [[s * 9, 44, s * 33, 17, 0.015, 0.024], [s * 18, 43, s * 47, 6, 0.018, 0.025], [s * 30, 41, s * 58, -6, 0.019, 0.022], [s * 44, 40, s * 68, -18, 0.019, 0.018], [s * 58, 40, s * 76, -26, 0.018, 0.014]])],
  side: [26, [[36, 41, 54, 4, 0.016, 0.017], [48, 40, 68, -10, 0.017, 0.015], [14, 43, -4, 15, 0.018, 0.024], [0, 43, -24, 8, 0.021, 0.027], [-16, 43, -42, 0, 0.021, 0.026], [-32, 42, -56, -10, 0.02, 0.022], [-48, 40, -68, -16, 0.018, 0.016]]],
  sleek: [22, [[40, 42, 62, 16, 0.017, 0.012], [54, 40, 74, 4, 0.017, 0.012], [8, 44, -22, 25, 0.02, 0.015], [-10, 44, -44, 18, 0.02, 0.016], [-28, 43, -60, 8, 0.02, 0.014], [-46, 41, -72, -2, 0.018, 0.012]]],
};
const fringe = (m, H, name) => wear.fringe(m, H, ...FRINGES[name]);

export function loose(m, rig, H, { curl = 1, low = 1.05, front = 'swept' }) {
  wear.cap(m, H); wear.volume(m, rig, H, low + 0.15);
  wear.longHair(m, rig, H, [[11, 176, low, 0.01, 0.028], [14, 206, low + 0.07, 0.017, 0.025]], { curl, wide: 1 + curl * 0.02 });
  fringe(m, H, front); wear.faceLocks(m, rig, H);
}

export function curly(m, rig, H, { low = 1.12, front = 'side' }) {
  wear.cap(m, H); wear.volume(m, rig, H, low + 0.14);
  let i = 0;
  for (const [count, spread, o, wide] of [[13, 178, 0.012, 1.1], [17, 200, 0.024, 1.26]]) for (let k = 0; k < count; k++, i++) {
    const q = k / (count - 1) * 2 - 1, az = 180 + q * spread / 2, r = rnd(i + 3), a = q * spread / 360 * PI, x = sin(a) * wide, z = -cos(a) * wide, end = low + 0.15 * r + Math.abs(q) * 0.07;
    const path = [scalp(az, 66, 0.012), scalp(az, 34, o), scalp(az, 0, o + 0.008), [x * 0.12, 1.5, z * 0.112 - 0.02], [x * 0.134, 1.4, z * 0.112 - 0.034], [x * 0.138, lerp(1.4, end, 0.55), z * 0.1 - 0.054], [x * 0.12, end, z * 0.085 - 0.066]];
    m.lock(curled(path, 0.0165 + 0.005 * r, 4 + r * 1.2, i * 2.1), { width: 0.0215, thick: 0.6, root: r > 0.6 ? H.light : H.hair, tip: H.tip, away: p => [0, Math.min(p[1], CROWN[1]), Math.min(0, p[2] + 0.1)], n: 52, w: rig.backWeights(), sharp: 5 });
  }
  fringe(m, H, front);
  for (const s of [1, -1]) for (const [az, x, z, end, col] of [[64, 0.1, 0.066, 1.27, H.hair], [80, 0.116, 0.04, 1.3, H.light], [92, 0.124, 0.012, 1.26, H.hair]]) {
    const path = [scalp(s * (az - 20), 60, 0.012), scalp(s * az, 32, 0.018), scalp(s * (az + 2), 2, 0.018), [s * x * 0.98, 1.51, z], [s * x * 1.04, 1.42, z + 0.02], [s * x, lerp(1.42, end, 0.6), z + 0.044], [s * x * 0.98, end, z + 0.052]];
    m.lock(curled(path, 0.0145, 4, az * s, 0.36), { width: 0.0175, thick: 0.62, root: col, tip: H.tip, away: side, n: 48, w: rig.frontWeights(s), sharp: 5 });
  }
}

// Everything combed back towards a knot
function combed(m, H, knot, loosen = 0) {
  wear.cap(m, H);
  const dir = p => norm(sub(p, CROWN)), d1 = dir(knot);
  for (let k = 0; k < 28; k++) {
    const az = 40 + k * 280 / 27, a = Math.abs(az > 180 ? az - 360 : az), low = a < 62 ? 30 : lerp(26, -38, smooth(62, 130, a)), from = scalp(az, low, 0.007), d0 = dir(from), lift = loosen * rnd(k) * 0.01;
    const mid = t => { const d = norm(add(d0.map(v => v * (1 - t)), d1, t)); return scalp(Math.atan2(d[0], d[2]) * 180 / PI, Math.asin(d[1]) * 180 / PI, 0.0145 + 0.007 * t + lift); };
    m.lock([from, mid(0.3), mid(0.62), mid(0.88), knot], { width: 0.024, thick: 0.34, root: k % 3 ? H.hair : H.light, tip: H.hair, away: () => CROWN, n: 16, w: rigid, sharp: 7, blunt: 0.5 });
  }
}
const wisps = (m, H, low, wild) => { for (const s of [1, -1]) {
  m.lock([scalp(s * 44, 48, 0.013), scalp(s * 66, 26, 0.017), scalp(s * 74, -4, 0.014), [s * (0.09 + wild * 0.008), lerp(1.57, low, 0.55), 0.054], [s * 0.082, low, 0.07 + wild * 0.006]], { width: 0.0125, thick: 0.46, root: H.hair, tip: H.tip, away: side, n: 20, w: rigid, sharp: 2.6 });
  m.lock([scalp(s * 74, 34, 0.012), scalp(s * 88, 10, 0.015), [s * (0.097 + wild * 0.006), 1.555, 0.022], [s * 0.093, low + 0.03, 0.034]], { width: 0.0085, thick: 0.5, root: H.light, tip: H.tip, away: side, n: 14, w: rigid, sharp: 2.6 });
} };

export function bun(m, H, { messy = false, el = 34, front = 'sleek', size = 0.043 }) {
  const knot = scalp(180, el, 0.016), out = norm(sub(knot, CROWN)), c = add(knot, out, size * 0.72), e = [1, 0, 0], f = norm([0, out[2], -out[1]]);
  combed(m, H, knot, messy ? 1 : 0);
  const at = (a, r, h) => add(add(add(c, e, cos(a) * r), f, sin(a) * r), out, h);
  m.solid(p => ellipsoid(p, c, [size * 0.86, size * 0.86, size * 0.8]), sub(c, Array(3).fill(size + 0.012)), add(c, Array(3).fill(size + 0.012)), 0.008, { color: H.deep, mat: MAT.HAIR, w: rigid });
  // Strands wound from the rim to the middle
  const n = messy ? 13 : 9;
  for (let k = 0; k < n; k++) {
    const a0 = k / n * PI * 2, wild = messy ? (rnd(k) - 0.5) * 0.02 : 0;
    const path = Array.from({ length: 9 }, (_, i) => { const t = i / 8, b = t * PI * 0.5; return at(a0 + t * 2.7, size * cos(b * 0.94) * 1.04 + wild * sin(t * PI), -size * 0.35 + sin(b) * size * 1.12 + wild * sin(t * PI)); });
    m.lock(path, { width: messy ? 0.0165 : 0.0175, thick: 0.5, root: k % 2 ? H.hair : H.light, tip: H.hair, away: () => c, n: 26, w: rigid, sharp: 5 });
  }
  if (messy) for (let k = 0; k < 5; k++) { const a = -0.5 + k * 1.15 + rnd(k), l = 0.02 + rnd(k + 9) * 0.014; m.lock([at(a, size * 0.7, 0.01), at(a + 0.2, size * 1.15, 0.022), at(a + 0.5, size + l, 0.012 + rnd(k + 4) * 0.02)], { width: 0.0105, thick: 0.45, root: H.hair, tip: H.tip, away: () => c, n: 12, w: rigid, sharp: 2.4 }); }
  fringe(m, H, front);
  wisps(m, H, messy ? 1.485 : 1.525, messy ? 1 : 0);
  return { c, out, at };
}

const PONY = scalp(180, 34, 0.024);
export const ponyRig = rig => rig.chain('pony', 'head', [add(PONY, [0, 0.01, -0.022]), add(PONY, [0, -0.07, -0.068]), add(PONY, [0, -0.18, -0.075]), add(PONY, [0, -0.3, -0.06])], { stiff: 1.2, drag: 0.16, gravity: 1.0, hair: true });
export function ponytail(m, rig, H, band, { front = 'curtain' }) {
  combed(m, H, PONY);
  const K = PONY, w = p => { const h = smooth(K[1] - 0.045, K[1] + 0.012, p[1]) * smooth(K[2] - 0.07, K[2] - 0.02, p[2]); return h > 0.99 ? [B.head, 1] : [B.head, h, ...rig.along('pony', p[1], 1 - h)]; };
  for (let k = 0; k < 20; k++) {
    const a = k * 2.4, r = Math.sqrt((k + 0.5) / 20), x = sin(a) * r, z = cos(a) * r, end = -0.27 - 0.07 * rnd(k), wave = sin(k * 1.7) * 0.007, P = (px, py, pz) => add(K, [px, py, pz]);
    m.lock([P(x * 0.012, z * 0.01, 0), P(x * 0.03, 0.014 + z * 0.012, -0.03 + z * 0.01), P(x * 0.046, -0.04, -0.062 + z * 0.026), P(x * 0.052 + wave, -0.13, -0.076 + z * 0.034), P(x * 0.044 - wave, -0.21, -0.072 + z * 0.03), P(x * 0.02, end, -0.058 + z * 0.014)],
      { width: 0.02, thick: 0.5, root: k % 4 ? H.hair : H.light, tip: H.tip, away: p => [0, p[1], K[2] - 0.05], n: 22, w, sharp: 3 });
  }
  m.sheet({ nu: 18, closed: true, thick: 0.004, w: rigid, vs: [0, 0.5, 1], color: band, f: (u, v) => { const a = u * PI * 2; return add(K, [sin(a) * 0.022, 0.006 + cos(a) * 0.02 + v * 0.01, -0.008 - v * 0.018 + cos(a) * 0.01]); } });
  fringe(m, H, front); wear.sideLocks(m, H, 1.495, 0.0125);
}

export function halfUp(m, rig, H, { ribbon, curl = 1.7, el = 22, low = 1.06, front = 'curtain' }) {
  loose(m, rig, H, { curl, low, front });
  const knot = scalp(180, el, 0.034);
  for (const s of [1, -1]) for (let k = 0; k < 4; k++) m.lock([scalp(s * 52, 46 - k * 7, 0.016), scalp(s * 88, 36 - k * 6, 0.026), scalp(s * 130, 30 - k * 4, 0.032), knot], { width: 0.0155, thick: 0.42, root: k % 2 ? H.light : H.hair, tip: H.hair, away: () => CROWN, n: 18, w: rigid, sharp: 7 });
  if (ribbon) { wear.bow(m, rig, knot, ribbon, { size: 1.05, tails: 0.2 }); wear.gem(m, knot, [0.012, 0.014, 0.012], ribbon.main, rigid, MAT.CLOTH); }
}

export function pixie(m, H, { front = 'side' } = {}) {
  wear.cap(m, H);
  wear.shortHair(m, H, { spread: 188, low: 1.592, flick: -0.02, count: 15, width: 0.023, ragged: 0.03 });
  // Tousled top layer, combed forward and to one side
  for (let k = 0; k < 12; k++) { const az = 70 - k * 27, r = rnd(k); m.lock([scalp(az + 30, 84, 0.016), scalp(az + 12, 66, 0.028 + r * 0.006), scalp(az - 6, 44, 0.027 + r * 0.005), scalp(az - 18, 26 - r * 8, 0.02)], { width: 0.022, thick: 0.44, root: k % 3 ? H.hair : H.light, tip: H.tip, away: () => CROWN, n: 16, w: rigid, sharp: 2.6 }); }
  fringe(m, H, front); wear.sideLocks(m, H, 1.584, 0.0115);
}
