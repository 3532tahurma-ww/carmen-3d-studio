// Everyday clothes: tops, jackets, trousers, dresses, shoes and small accessories.
import { add, lerp, norm, scale, smooth, sub } from './engine/math.js';
import { MAT, cone, ellipsoid, hex, reach, smax, smin } from './engine/sculpt.js';
import { ARM_ANGLE, B, HEAD, W, arm, armDir, leg, shoulder, torso } from './engine/body.js';
import * as wear from './engine/wardrobe.js';
import { rigid, scalp } from './engine/wardrobe.js';
import { rod } from './hair.js';

const { sin, cos, abs, PI } = Math, val = (o, ...a) => (typeof o === 'function' ? o(...a) : o);
export const shade = (c, k) => c.map(v => Math.min(1, v * k));
export const tint = (c, k) => c.map(v => lerp(v, 1, k));
const deg = a => { const t = abs(((a / (PI * 2) + 0.5) % 1 + 1) % 1 - 0.5) * 360; return t; }; // 0 front, 180 back
const both = f => { for (const s of [1, -1]) f(s); };

const LEFT = leg(1), RIGHT = leg(-1); export const pelvis = p => smin(torso(p), Math.min(LEFT(p), RIGHT(p)), 0.035);
// Radius around the hips and both legs together, as if a band were stretched around them
export function around(a, y, off) {
  const c = [0, Math.max(0.9, y), -0.008], hips = reach(pelvis, c, [sin(a), 0, cos(a)], off, 0.32);
  if (y > 0.97) return hips;
  const s = sin(a) >= 0 ? 1 : -1, L = s > 0 ? LEFT : RIGHT, z = lerp(-0.008, 0.004, smooth(0.9, 0.5, y)), o = [s * lerp(0.076, 0.083, smooth(0.5, 0.9, y)), y, z], R = reach(L, o, [s * abs(sin(a)), 0, cos(a)], off, 0.2);
  return lerp(Math.max(hips * smooth(0.6, 0.9, y), abs(sin(a)) * abs(o[0]) + R), hips, smooth(0.9, 0.97, y));
}
// Cloth at an even distance around the trunk. lo, hi: heights by degrees from the front;
// gap(y): half opening at the front in radians; arc: only this range of angles.
export function shell(m, { lo, hi, off = 0.008, gap, arc, nu = 56, nv = 22, w = W.torso, color, ...rest }) {
  const open = !!(gap || arc);
  m.sheet({
    nu, nv, closed: !open, color, ref: open ? [0, 1.2, arc ? -0.05 : -0.012] : undefined, ...rest,
    w: (p, u, v) => w(p, u, v),
    f: (u, v) => {
      const a0 = arc ? lerp(arc[0], arc[1], u) : u * PI * 2, y = lerp(val(lo, deg(a0)), val(hi, deg(a0)), v), g = gap ? gap(y) : 0, a = gap ? lerp(g, PI * 2 - g, u) : a0;
      const c = [0, y, -0.008], d = [sin(a), 0, cos(a)], r = y < 1.03 ? around(a, y, val(off, u, v, y)) : reach(torso, c, d, val(off, u, v, y), 0.32);
      return [d[0] * r, y, c[2] + d[2] * r];
    },
  });
}

// Bare neck and shoulders in one piece, for sleeveless clothes
export function shoulderSkin(m, skin) {
  const L = arm(1), R = arm(-1), reachOut = (p, s) => { const q = sub(p, shoulder(s)), d = armDir(s); return q[0] * d[0] + q[1] * d[1]; };
  const f = p => { const s = p[0] > 0 ? 1 : -1; return Math.max(smin(torso(p), Math.min(L(p), R(p)), 0.03), 1.16 - p[1] - (abs(p[0]) > 0.13 ? 0.1 : 0), p[1] - 1.45, reachOut(p, s) - 0.1); };
  m.solid(f, [-0.27, 1.05, -0.13], [0.27, 1.47, 0.15], 0.0062, {
    color: skin, mat: MAT.SKIN,
    w: p => { const s = p[0] > 0 ? 1 : -1, k = smooth(-0.05, 0.03, reachOut(p, s)) * smooth(0.03, 0, (s > 0 ? L : R)(p)); return k > 0 ? [B.chest, 1 - k, s > 0 ? B.armL : B.armR, k] : W.torso(p); },
  });
}
export const chestSkin = (m, skin) => shell(m, { lo: 1.2, hi: 1.43, off: 0.0005, color: skin, mat: MAT.SKIN });

// ---------- Tops ----------

export const NECK = {
  crew: () => 1.436, high: () => 1.478,
  scoop: t => 1.355 + 0.062 * smooth(25, 75, t) + 0.036 * smooth(75, 125, t),
  v: t => 1.35 + 0.085 * smooth(0, 62, t),
  strap: t => 1.35 + 0.012 * smooth(10, 45, t) - 0.055 * smooth(45, 90, t) + 0.01 * smooth(120, 170, t),
};
const EDGED = [0, 0.02, 0.045, 0.0451, 0.12, 0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.67, 0.74, 0.8, 0.85, 0.89, 0.92, 0.945, 0.965, 0.9651, 0.985, 1];
export function top(m, { main, trim = main, inner = shade(main, 0.75) }, { neck = 'crew', hem = 0.96, off = 0.009, mat = MAT.CLOTH } = {}) {
  shell(m, { lo: hem, hi: NECK[neck], off: (u, v) => off + 0.004 * smooth(0.12, 0.05, v) * (off > 0.01 ? -1 : 0), vs: EDGED, thick: 0.004, lining: inner, mat, color: (u, v) => (v <= 0.045 || v > 0.965 ? trim : main) });
}
export function sleeves(m, { main, trim = main, inner = shade(main, 0.75) }, { to = 0.45, off = 0.009, loose = 0.004, cuff = 0.93 } = {}) {
  both(s => wear.sleeve(m, s, { main, trim, inner }, { from: -0.045, to, edge: cuff, off: v => off + loose * sin(PI * Math.min(1, v * 1.04)) - (to > 0.3 ? 0.003 * smooth(0.85, 1, v) : 0) }));
}
// Thin straps over the shoulders. a0, a1: angles in the side plane, 0 is straight ahead
export function straps(m, color, { x = 0.074, wide = 0.0075, off = 0.009, a0 = 0.05, a1 = PI - 0.05, y = 1.342, x1 = x, bow = 0, mat = MAT.CLOTH } = {}) {
  both(s => m.sheet({
    nu: 3, nv: 30, thick: 0.003, ref: [s * x, 1.28, -0.01], color, mat, w: W.torso,
    f: (u, v) => { const a = lerp(a0, a1, v), c = [s * (lerp(x, x1, v) + bow * Math.max(0, sin(a)) ** 1.5) + (u - 0.5) * wide * 2, y, -0.01], d = [0, sin(a), cos(a)]; return add(c, d, reach(torso, c, d, off, 0.4)); },
  }));
}

// ---------- Jackets ----------

export function jacket(m, rig, { main, trim = main, inner, mat = MAT.CLOTH }, { hem = 0.9, off = 0.018, neck = 0.72, waist = 0.2, low = 0.32, turn = 1.14, lapel = true, sleeve = 0.452, edge = 0 } = {}) {
  const gap = y => (y > turn ? lerp(waist, neck, smooth(turn, 1.44, y)) : lerp(waist, low, smooth(turn, 0.88, y)));
  const us = edge ? [0, edge, edge + 0.0001, ...Array.from({ length: 47 }, (_, i) => (i + 1.5) / 49).filter(u => u > edge && u < 1 - edge), 1 - edge - 0.0001, 1 - edge, 1] : undefined;
  shell(m, {
    lo: hem, hi: 1.448, off: (u, v, y) => off + 0.012 * smooth(1.02, 0.86, y), gap, us, nu: 60, vs: [0, 0.03, 0.0301, 0.08, 0.15, 0.22, 0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.77, 0.83, 0.88, 0.92, 0.95, 0.975, 1], thick: 0.006, lining: inner, mat,
    color: (u, v) => (v <= 0.03 || (edge && (u <= edge || u >= 1 - edge)) ? trim : main),
    w: (p, u) => (p[1] < 1 && rig.ring ? rig.skirtWeights(lerp(gap(p[1]), PI * 2 - gap(p[1]), u) / (PI * 2), p[1]) : W.torso(p)),
  });
  if (lapel) {
    both(s => m.sheet({ // folded back along the opening
      nu: 6, nv: 18, thick: 0.004, ref: [0, 1.25, -0.05], mat, w: W.torso, color: trim,
      f: (u, v) => {
        const y = lerp(turn - 0.005, 1.436, v), wide = 0.52 * smooth(0, 0.6, v) * (1 - 0.38 * smooth(0.72, 0.78, v)), a = s * (gap(y) - 0.015 + wide * u), c = [0, y - u * 0.02 * v, -0.008], d = [sin(a), 0, cos(a)];
        return add(c, d, reach(torso, c, d, off + 0.005 + 0.005 * u, 0.32));
      },
    }));
    m.sheet({ // collar around the back of the neck
      nu: 30, nv: 7, thick: 0.004, ref: [0, 1.4, -0.012], mat, w: W.torso, color: trim,
      f: (u, v) => { const a = lerp(0.62, PI * 2 - 0.62, u), d = [sin(a), 0, cos(a)], y = lerp(1.47, 1.428, v) + 0.004 * cos(a + PI), c = [0, Math.max(1.44, y), -0.012]; return add([0, y, -0.012], d, reach(torso, c, d, 0, 0.2) + lerp(0.014, 0.034, v)); },
    });
  }
  both(s => wear.sleeve(m, s, { main, trim, inner }, { from: -0.047, to: sleeve, edge: 0.95, off: v => 0.0135 + 0.003 * sin(PI * v) }));
}

// ---------- Skirts ----------

// Falls from the waist, clear of the legs. `tight` follows the thighs instead of the springy bones
export function skirt(m, rig, { main, trim = main, inner = shade(main, 0.6) }, { hem, flare = 0.1, off = 0.012, pleats = 12, fold = 0.05, tight = false, mat = MAT.CLOTH }) {
  m.sheet({
    nu: 96, mat, closed: true, thick: 0.004, lining: inner, vs: [0, 0.06, 0.12, 0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.68, 0.76, 0.84, 0.92, 0.9201, 1], color: (u, v) => (v > 0.92 ? trim : main),
    f: (u, v) => { const a = u * PI * 2, y = lerp(1.025, val(hem, a), v), r = (around(a, y, off + 0.012 * smooth(0, 0.5, v)) + flare * smooth(0.05, 1.3, v)) * (1 + fold * v * cos(a * pleats)); return [sin(a) * r, y, -0.006 + cos(a) * r]; },
    w: (p, u) => {
      if (!tight) return rig.skirtWeights(u, p[1]);
      const h = smooth(0.84, 0.97, p[1]), l = smooth(-0.045, 0.045, p[0]);
      return p[1] > 0.97 ? W.torso(p) : [B.hips, h, B.thighL, (1 - h) * l, B.thighR, (1 - h) * (1 - l)];
    },
  });
}

// ---------- Trousers ----------

export const legsWeights = p => {
  const y = p[1];
  if (y > 0.97) return W.torso(p);
  const hip = smooth(0.84, 0.97, y), l = smooth(-0.035, 0.035, p[0]), shin = 1 - smooth(0.43, 0.54, y), foot = 1 - smooth(0.06, 0.13, y), n = p[0] > 0 ? 'L' : 'R';
  return y > 0.54 ? [B.hips, hip, B.thighL, (1 - hip) * l, B.thighR, (1 - hip) * (1 - l)] : [B[`thigh${n}`], 1 - shin, B[`shin${n}`], shin * (1 - foot), B[`foot${n}`], shin * foot];
};
// loose(y): extra room around the leg
export function trousers(m, color, { top: high = 1.02, hem = 0.1, off = 0.005, loose = () => 0, mat = MAT.CLOTH, waist } = {}) {
  const L = leg(1), R = leg(-1), f = p => Math.max(smin(p[1] > 0.8 ? torso(p) : 1, Math.min(L(p), R(p)) - loose(p[1]), 0.035) - off, p[1] - high, hem - p[1]);
  m.solid(f, [-0.23, hem - 0.012, -0.17], [0.23, high + 0.012, 0.16], 0.0072, { color, mat, w: legsWeights });
  if (waist) wear.belt(m, waist, { y: high - 0.014, tall: 0.034, off: off + 0.006, buckle: waist.buckle !== false });
}
export const bareLegs = (m, skin) => both(s => legWrap(m, s, skin, 0.0005, MAT.SKIN));
export const stockings = (m, color) => both(s => legWrap(m, s, color, 0.002, MAT.CLOTH));
const HIP = s => [s * 0.085, 0.93, 0], ANKLE = s => [s * 0.073, 0.085, -0.018];
const legWrap = (m, s, color, off, mat) => m.wrap(leg(s), HIP(s), ANKLE(s), { off, nu: 26, nv: 40, color, mat, w: W.leg(s), max: 0.16 });

// ---------- Shoes ----------

const footW = s => W.bone(s > 0 ? 'footL' : 'footR');
export function sneakers(m, { main, sole, accent }) {
  both(s => {
    const x = s * 0.073, w = footW(s), f = p => Math.max(smin(smin(cone(p, [x, 0.056, -0.034], [x + s * 0.004, 0.042, 0.082], 0.039, 0.031), cone(p, [x + s * 0.004, 0.04, 0.08], [x, 0.036, 0.112], 0.032, 0.026), 0.03), cone(p, [x, 0.105, -0.02], [x, 0.05, -0.02], 0.038, 0.038), 0.03), 0.018 - p[1], p[1] - 0.112);
    m.solid(f, [x - 0.06, 0.01, -0.09], [x + 0.06, 0.125, 0.155], 0.0055, { color: p => (p[2] > 0.085 ? sole : p[2] < -0.05 && p[1] > 0.07 ? accent : main), mat: MAT.CLOTH, w });
    m.solid(p => { const q = f([p[0], Math.max(0.034, p[1]), p[2]]) - 0.005; return Math.max(q, p[1] - 0.029, 0.0005 - p[1]); }, [x - 0.06, -0.008, -0.09], [x + 0.06, 0.038, 0.155], 0.0055, { color: sole, mat: MAT.CLOTH, w });
    for (let k = 0; k < 4; k++) { const z = 0.018 + k * 0.016, y = 0.094 - k * 0.0085; rod(m, [[x - 0.018, y - 0.006, z], [x, y + 0.002, z + 0.002], [x + 0.018, y - 0.006, z]], 0.0026, sole, w, MAT.CLOTH, () => [x, 0.03, z], 6); }
  });
}
export function bareFeet(m, skin) {
  both(s => {
    const x = s * 0.073, toes = [0, 1, 2, 3, 4].map(k => { const a = x + s * (-0.024 + 0.0128 * k), r = 0.0115 - (k ? 0.0022 + k * 0.0004 : 0); return [[a, 0.017, 0.082 - k * 0.003], [a + s * 0.001, r + 0.001, 0.114 - k ** 1.35 * 0.0048], r]; });
    const f = p => {
      let d = smin(cone(p, [x, 0.1, -0.02], [x, 0.05, -0.022], 0.032, 0.031), ellipsoid(p, [x, 0.03, -0.038], [0.03, 0.031, 0.036]), 0.02);
      d = smin(d, cone(p, [x, 0.058, -0.008], [x + s * 0.002, 0.026, 0.068], 0.032, 0.02), 0.03); d = smin(d, ellipsoid(p, [x + s * 0.002, 0.02, 0.066], [0.038, 0.019, 0.034]), 0.02);
      for (const [a, b, r] of toes) d = Math.min(d, smin(d, cone(p, a, b, r, r), 0.006));
      return Math.max(d, 0.001 - p[1]);
    };
    m.solid(f, [x - 0.055, -0.006, -0.085], [x + 0.055, 0.125, 0.14], 0.0042, { color: skin, mat: MAT.SKIN, w: footW(s) });
  });
}
export function flipFlops(m, color, skin) {
  bareFeet(m, skin);
  both(s => {
    const x = s * 0.073, w = footW(s), sole = p => Math.max(smin(ellipsoid([p[0], 0, p[2]], [x + s * 0.002, 0, 0.066], [0.046, 1, 0.066]), ellipsoid([p[0], 0, p[2]], [x, 0, -0.03], [0.036, 1, 0.055]), 0.04), abs(p[1] - 0.004) - 0.0055);
    m.solid(sole, [x - 0.06, -0.008, -0.1], [x + 0.06, 0.018, 0.145], 0.0045, { color: shade(color, 0.8), mat: MAT.CLOTH, w });
    for (const k of [-1, 1]) rod(m, [[x - s * 0.017, 0.022, 0.094], [x - s * 0.012 + k * 0.014, 0.043, 0.07], [x + k * 0.031, 0.036, 0.036], [x + k * 0.034, 0.008, 0.012]], 0.0042, color, w, MAT.CLOTH, () => [x, 0.01, 0.04], 16);
  });
}
export function heels(m, { main, skin }) {
  both(s => {
    const x = s * 0.073, w = footW(s), f = p => Math.max(smin(smin(cone(p, [x, 0.074, -0.028], [x + s * 0.003, 0.03, 0.07], 0.032, 0.022), cone(p, [x + s * 0.003, 0.03, 0.068], [x, 0.018, 0.122], 0.022, 0.011), 0.02), cone(p, [x, 0.105, -0.018], [x, 0.07, -0.022], 0.031, 0.031), 0.025), 0.006 - p[1]);
    const lo = [x - 0.055, -0.005, -0.09], hi = [x + 0.055, 0.14, 0.15];
    m.solid(f, lo, hi, 0.0052, { color: skin, mat: MAT.SKIN, w });
    m.solid(p => Math.max(smax(f(p) - 0.0035, -ellipsoid(p, [x, 0.108, 0.02], [0.05, 0.056, 0.062]), 0.004), 0.001 - p[1], p[1] - 0.095), lo, hi, 0.0046, { color: main, mat: MAT.LEATHER, w });
    m.solid(p => Math.max(cone(p, [x, 0.062, -0.05], [x, 0.004, -0.046], 0.016, 0.0058), 0.0005 - p[1]), [x - 0.026, -0.006, -0.075], [x + 0.026, 0.085, -0.024], 0.004, { color: main, mat: MAT.LEATHER, w });
  });
}

// ---------- Accessories ----------

const at = (a, y, off) => { const c = [0, y, -0.012], d = [sin(a), 0, cos(a)]; return add(c, d, reach(torso, c, d, off, 0.32)); };
const ring = (c, rx, ry, e = [1, 0, 0], f = [0, 1, 0], bend = () => 0) => Array.from({ length: 17 }, (_, i) => { const a = i / 16 * PI * 2, p = add(add(c, e, cos(a) * rx), f, sin(a) * ry); return [p[0], p[1], p[2] + bend(p)]; });
export function glasses(m, color, gap = 0) {
  const y = HEAD[1] - 0.0095, z = p => 0.1035 - 5.5 * p[0] * p[0];
  both(s => {
    const c = [s * (0.0345 + gap), y, 0];
    rod(m, ring(c, 0.0262, 0.0215, undefined, undefined, z), 0.0014, color, rigid, MAT.METAL, () => c, 40);
    const o = [s * (0.06 + gap), y + 0.006, 0]; o[2] = z(o);
    rod(m, [o, [s * 0.078, y + 0.007, 0.055], [s * 0.088, y + 0.004, 0.02], [s * 0.09, y - 0.002, -0.008]], 0.0014, color, rigid, MAT.METAL, () => HEAD);
  });
  rod(m, [[-0.0085, y + 0.002, 0.1035], [0, y + 0.005, 0.105], [0.0085, y + 0.002, 0.1035]], 0.0014, color, rigid, MAT.METAL, () => HEAD, 6);
}
export const studs = (m, color) => both(s => wear.gem(m, [s * 0.0885, HEAD[1] - 0.034, -0.002], [0.0042, 0.0042, 0.0042], color, rigid, MAT.METAL));
export const hoops = (m, color, r = 0.0155) => both(s => { const c = [s * 0.0895, HEAD[1] - 0.034 - r, -0.002]; rod(m, ring(c, r, r, [s * 0.25, 0, 0.97]), 0.0015, color, rigid, MAT.METAL, () => c, 32); });
export const choker = (m, color) => shell(m, { lo: 1.468, hi: 1.482, off: 0.0025, nv: 2, thick: 0.002, color, mat: MAT.LEATHER });
export function necklace(m, color, stone, { low = 1.365, off = 0.004 } = {}) {
  const y = a => lerp(low, 1.452, smooth(0, 1.35, abs(a)) ** 0.8);
  rod(m, Array.from({ length: 21 }, (_, i) => { const a = lerp(-2.4, 2.4, i / 20); return at(a, y(a), off); }), 0.0013, color, W.torso, MAT.METAL, () => [0, 1.4, -0.012], 60);
  wear.gem(m, at(0, low - 0.006, off + 0.002), [0.0062, 0.0085, 0.0042], stone, W.torso);
}
export const cuff = (m, s, color, from = 0.446, to = 0.458, mat = MAT.METAL) => { const a0 = shoulder(s), d = armDir(s); m.wrap(arm(s), add(a0, d, from), add(a0, d, to), { off: 0.004, thick: 0.003, vs: [0, 0.5, 1], color, mat, w: W.arm(s), max: 0.08 }); };
export function watch(m, strap, face) {
  cuff(m, 1, strap, 0.442, 0.46, MAT.LEATHER);
  const p = add(add(shoulder(1), armDir(1), 0.451), [Math.cos(ARM_ANGLE), Math.sin(ARM_ANGLE), 0], 0.028);
  wear.gem(m, p, [0.007, 0.011, 0.012], face, W.arm(1), MAT.METAL);
}
export function beret(m, main) {
  const c = [0.012, 1.708, -0.026], n = norm([0.24, 1, -0.2]), e = norm(sub([1, 0, 0], scale(n, n[0]))), g = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
  const f = p => { const q = sub(p, c), l = [q[0] * e[0] + q[1] * e[1] + q[2] * e[2], q[0] * n[0] + q[1] * n[1] + q[2] * n[2], q[0] * g[0] + q[1] * g[1] + q[2] * g[2]]; return Math.min(smin(ellipsoid(l, [0.008, 0.006, 0], [0.127, 0.042, 0.127]), ellipsoid(l, [0, -0.022, 0], [0.108, 0.03, 0.113]), 0.02), cone(l, [0, 0.036, 0], [0.004, 0.054, 0], 0.004, 0.003)); };
  m.solid(f, [-0.15, 1.64, -0.18], [0.17, 1.82, 0.13], 0.0065, { color: main, mat: MAT.CLOTH, w: rigid });
}
const box = (p, c, h, r) => { const q = [0, 1, 2].map(k => abs(p[k] - c[k]) - h[k] + r); return Math.hypot(...q.map(v => Math.max(v, 0))) + Math.min(Math.max(...q), 0) - r; };
export function camera(m, { main, trim }, off = 0.03) {
  const y = 1.13, z = reach(torso, [0, y, 0], [0, 0, 1], 0, 0.2) + off + 0.02, c = [0, y, z], w = () => [B.spine, 0.5, B.chest, 0.5], pad = [0.065, 0.055, 0.05];
  m.solid(p => Math.min(box(p, c, [0.05, 0.03, 0.019], 0.006), box(p, [0, y + 0.034, z], [0.018, 0.01, 0.014], 0.004)), sub(c, pad), add(c, pad), 0.0045, { color: p => (p[1] > y + 0.014 ? trim : main), mat: MAT.LEATHER, w });
  m.solid(p => { const q = Math.hypot(p[0], p[1] - y); return Math.max(q - 0.023, abs(p[2] - z - 0.03) - 0.016, 0.017 - q + (p[2] > z + 0.04 ? 0 : -1)); }, [-0.03, y - 0.03, z + 0.008], [0.03, y + 0.03, z + 0.054], 0.0036, { color: main, mat: MAT.METAL, w });
  wear.gem(m, [0, y, z + 0.036], [0.0165, 0.0165, 0.006], hex('#5d86b8'), w);
  both(s => rod(m, [[s * 0.05, y + 0.018, z], at(s * 0.52, 1.22, off), at(s * 0.68, 1.32, off), at(s * 0.98, 1.41, off - 0.002), at(s * 1.7, 1.462, 0.022), at(s * 2.5, 1.468, 0.024), at(s * PI, 1.468, 0.024)], 0.0036, main, W.torso, MAT.LEATHER, () => [0, 1.25, -0.02], 40));
}
export function toolBelt(m, { main, trim, metal }, hip = 1) {
  const g = (hip - 1.03) * 0.15;
  wear.belt(m, { main, trim: metal }, { y: 0.99, tall: 0.042, off: 0.021 });
  const w = () => [B.hips, 1];
  for (const [x, z, h] of [[-0.168 - g, 0.03, 0.05], [0.172 + g, 0.012, 0.042]]) {
    const c = [x, 0.94, z], pad = [0.036, h + 0.02, 0.052];
    m.solid(p => Math.max(box(p, c, [0.02, h, 0.038], 0.01), -box(p, add(c, [0, h, 0]), [0.013, 0.02, 0.03], 0.004)), sub(c, pad), add(c, pad), 0.0055, { color: main, mat: MAT.LEATHER, w });
    m.solid(p => box(p, add(c, [Math.sign(x) * 0.02, h - 0.022, 0]), [0.004, 0.012, 0.034], 0.003), add(c, [Math.sign(x) * 0.02 - 0.012, h - 0.044, -0.045]), add(c, [Math.sign(x) * 0.02 + 0.012, h, 0.045]), 0.004, { color: trim, mat: MAT.LEATHER, w });
  }
  rod(m, [[-0.168 - g, 0.95, 0.045], [-0.17 - g, 1.0, 0.047], [-0.173 - g, 1.052, 0.05]], 0.0058, hex('#c9a227'), w, MAT.CLOTH, () => [0, 1, 0], 6);
  rod(m, [[-0.166 - g, 0.95, 0.018], [-0.169 - g, 0.99, 0.018], [-0.172 - g, 1.03, 0.017]], 0.0075, hex('#b34a35'), w, MAT.CLOTH, () => [0, 1, 0], 6);
}
export function pencil(m, bun) {
  const a = bun.at(2.5, 0.078, 0.012), b = bun.at(2.5 + PI, 0.085, 0.012), mid = t => add(a, sub(b, a), t);
  rod(m, [a, mid(0.45), mid(0.9)], 0.0042, hex('#e0a92e'), rigid, MAT.CLOTH, () => bun.c, 8);
  rod(m, [mid(0.9), mid(0.95), b], 0.0038, hex('#e9cda4'), rigid, MAT.CLOTH, () => bun.c, 4);
}
export function hairpins(m, color, s = -1, out = 0.027) { for (const [az, el] of [[50, 27], [54, 21]]) rod(m, [scalp(s * az, el + 4, out), scalp(s * (az + 8), el, out + 0.002), scalp(s * (az + 17), el - 4, out)], 0.0028, color, rigid, MAT.METAL, () => HEAD, 8); }
export { both };
