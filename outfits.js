// The wardrobe of the main app (js/data/clothes.js) in 3D, under the same ids: tops, bottoms, dresses, costumes, hats and wings.
import { add, lerp, norm, scale, smooth, sub } from './engine/math.js';
import { MAT, VERTEX, cone, ellipsoid, hex, reach, smin } from './engine/sculpt.js';
import { B, HEAD, W, torso } from './engine/body.js';
import * as wear from './engine/wardrobe.js';
import { rigid, scalp } from './engine/wardrobe.js';
import * as cl from './clothes.js';
import { around, both, legsWeights, pelvis, shade, tint } from './clothes.js';
import { rod } from './hair.js';

const { sin, cos, abs, PI, hypot, max, min } = Math;
const GOLD = hex('#dcae58'), WHITE = hex('#f4f1ee'), INK = hex('#24222a'), SILVER = hex('#cfd3da');
Object.assign(cl.NECK, {
  open: t => 1.372 + 0.066 * smooth(0, 42, t), square: t => 1.352 + 0.072 * smooth(44, 56, t) + 0.012 * smooth(110, 170, t),
  heart: t => 1.342 + 0.012 * smooth(0, 28, t) - 0.045 * smooth(50, 95, t), low: t => 1.3 + 0.03 * smooth(20, 70, t) + 0.03 * smooth(90, 150, t),
});

// ---------- Recipes ----------

// c: usual colours (dress, second colour, inner, shoes). Skirts: hem = height of the edge, long = falls to the feet, slit = [angle, half opening, share of the length above it]
export const SUITS = {
  yazlik: { n: 'Yazlık elbise', c: ['#f7e3d4', '#d9546e', '#f0eeec', '#d9a066'], neck: 'strap', hem: 0.56, flare: 0.13, pleats: 10, fold: 0.05, print: 'flower', belt: 'c2' },
  gomlekelbise: { n: 'Gömlek elbise', c: ['#9db9d8', '#7a4b2c', '#f0eeec', '#7a4b2c'], neck: 'open', sleeve: 'short', collar: 1, buttons: 1, hem: 0.56, flare: 0.07, pleats: 8, fold: 0.03, belt: 'c2' },
  kilif: { n: 'Kılıf elbise', c: ['#1f3a4d', '#1f3a4d', '#f0eeec', '#24222a'], neck: 'square', sleeve: 'cap', tight: 1, hem: 0.54 },
  kruvaze: { n: 'Kruvaze elbise', c: ['#2e7d5b', '#1f5a41', '#f0eeec', '#24222a'], neck: 'v', sleeve: 'short', cross: 1, hem: 0.55, flare: 0.08, pleats: 9, fold: 0.04, sash: 'c2' },
  ofistakim: { n: 'Etekli takım', c: ['#4a5261', '#4a5261', '#f0eeec', '#24222a'], suit: 1 },
  payetelbise: { n: 'Pul payetli elbise', c: ['#c9a24a', '#c9a24a', '#f0eeec', '#c9a24a'], neck: 'scoop', sleeve: 'cap', hem: 0.64, flare: 0.03, pleats: 0, fold: 0, print: 'sequin', mat: MAT.METAL },
  gece: { n: 'Gece elbisesi', c: ['#5a1038', '#5a1038', '#f0eeec', '#5a1038'], neck: 'heart', straps: 1, long: 1, hem: 0.035, flare: 0.17, pleats: 9, fold: 0.05, belt: 'gold' },
  yirtmacli: { n: 'Yırtmaçlı uzun elbise', c: ['#b3122e', '#8a0d22', '#f0eeec', '#b3122e'], neck: 'v', sleeve: 'cap', long: 1, hem: 0.05, flare: 0.12, pleats: 8, fold: 0.04, slit: [0.6, 0.34, 0.45], sash: 'c2' },
  cinyaka: { n: 'Dik yakalı saten elbise', c: ['#b3122e', '#dcae58', '#f0eeec', '#24222a'], neck: 'high', sleeve: 'cap', frogs: 1, long: 1, hem: 0.16, flare: 0.045, pleats: 0, fold: 0, slit: [1.4, 0.26, 0.5], edge: 'c2', print: 'bloom' },
  flamenko: { n: 'Flamenko elbisesi', c: ['#c62828', '#24222a', '#f0eeec', '#c62828'], neck: 'heart', straps: 1, long: 1, hem: 0.05, flare: 0.2, pleats: 10, fold: 0.05, ruffles: [0.42, 0.62, 0.82], ruffle: 'c1', print: 'dots' },
  gelinlik: { n: 'Gelinlik', c: ['#fbf8f3', '#efe3d2', '#fbf8f3', '#fbf8f3'], neck: 'heart', straps: 1, long: 1, hem: 0.03, flare: 0.36, pleats: 14, fold: 0.045, ruffles: [0.86], ruffle: 'c2', belt: 'silver', hat: 'duvak' },
  trenc: { n: 'Trençkot', c: ['#c8a97e', '#8a6a42', '#f0eeec', '#5b3a28'], coat: 1, neck: 'open', sleeve: 'long', collar: 1, double: 1, hem: 0.5, flare: 0.075, pleats: 0, fold: 0, belt: 'c2' },
  mayo: { n: 'Mayo', k: 2, swim: 1, c: ['#1f3a6d', '#f4f1ee', '#f0eeec', '#1f3a6d'], neck: 'strap', shoe: 'bare' },
  cankurtaran: { n: 'Cankurtaran mayosu', k: 2, swim: 1, c: ['#d32f2f', '#f4f1ee', '#f0eeec', '#d32f2f'], neck: 'strap', shoe: 'bare', badge: 1 },
  bikini: { n: 'Bikini', k: 2, swim: 2, c: ['#c2185b', '#e58cab', '#f0eeec', '#c2185b'], neck: 'strap', shoe: 'bare' },
  cicekbikini: { n: 'Hawaii çiçek bikinisi', k: 2, swim: 2, c: ['#17867e', '#f6b04c', '#f0eeec', '#d9a066'], neck: 'strap', shoe: 'terlik', print: 'hawaii' },
  yildizbikini: { n: 'Yıldızlı bikini', k: 2, swim: 2, c: ['#24365c', '#f4f1ee', '#f0eeec', '#24365c'], neck: 'strap', shoe: 'bare', print: 'stars' },
  pareo: { n: 'Bikini ve pareo', k: 2, swim: 2, wrap: 1, c: ['#e8743b', '#2b8fa3', '#f0eeec', '#d9a066'], neck: 'strap', shoe: 'terlik', hem: 0.5, flare: 0.06, pleats: 9, fold: 0.05, slit: [0.75, 0.55, 0.1], high: 0.985 },
  hemsirekost: { n: 'Hemşire', k: 1, c: ['#ffffff', '#d9546e', '#f0eeec', '#ffffff'], neck: 'v', sleeve: 'short', edge: 'c2', buttons: 1, hem: 0.6, flare: 0.05, pleats: 0, fold: 0, belt: 'c2', hat: 'hemsire', shoe: 'sneakers' },
  doktorkost: { n: 'Doktor önlüğü', k: 1, c: ['#fafafa', '#3c5570', '#8fb3cf', '#24222a'], doctor: 1 },
  poliskost: { n: 'Polis', k: 1, c: ['#24365c', '#24222a', '#f0eeec', '#24222a'], neck: 'open', sleeve: 'short', collar: 1, buttons: 1, badge: 1, tight: 1, hem: 0.58, belt: 'c2', hat: 'polis', shoe: 'boots' },
  kaptankost: { n: 'Kaptan', k: 1, c: ['#ffffff', '#1a2a5a', '#f0eeec', '#ffffff'], neck: 'open', sleeve: 'short', collar: 1, buttons: 1, stripes: 1, hem: 0.58, flare: 0.06, pleats: 16, fold: 0.03, belt: 'c2', edge: 'c2', hat: 'kaptan' },
  hosteskost: { n: 'Hostes', k: 1, c: ['#1a237e', '#c62828', '#f0eeec', '#24222a'], neck: 'v', sleeve: 'short', scarf: 1, tight: 1, hem: 0.54, buttons: 1, hat: 'hostes', tights: true },
  cadikost: { n: 'Cadı', k: 1, c: ['#2b1f36', '#7a3fa0', '#f0eeec', '#24222a'], neck: 'v', sleeve: 'bell', long: 1, hem: 0.12, flare: 0.17, pleats: 9, fold: 0.06, jag: 1, belt: 'c2', hat: 'cadi', shoe: 'boots' },
  kralicekost: { n: 'Kraliçe', k: 1, c: ['#8e1b3a', '#dcae58', '#f3e6cf', '#dcae58'], neck: 'square', sleeve: 'bell', long: 1, hem: 0.03, flare: 0.28, pleats: 10, fold: 0.05, front: 'inner', edge: 'c2', belt: 'gold', hat: 'tac' },
  elfkost: { n: 'Elf prensesi', k: 1, c: ['#5f9a76', '#dcae58', '#f0eeec', '#8a6a42'], neck: 'v', sleeve: 'bell', long: 1, hem: 0.05, flare: 0.14, pleats: 8, fold: 0.06, edge: 'c2', belt: 'gold', hat: 'cicek' },
  melekkost: { n: 'Melek', k: 1, c: ['#ffffff', '#efe3c0', '#f0eeec', '#dcae58'], neck: 'scoop', sleeve: 'cap', long: 1, hem: 0.07, flare: 0.14, pleats: 12, fold: 0.06, belt: 'gold', hat: 'hale', wings: 'melek' },
  perikost: { n: 'Peri', k: 1, c: ['#8fcf9a', '#f2a7c3', '#f0eeec', '#6fae7c'], neck: 'heart', straps: 1, hem: 0.6, flare: 0.17, pleats: 10, fold: 0.08, jag: 1, ruffles: [0.4], ruffle: 'c2', belt: 'c2', hat: 'cicek', wings: 'peri' },
  kimonokost: { n: 'İpek kimono', k: 1, c: ['#ad1457', '#e8c15a', '#f6efe6', '#24222a'], neck: 'v', sleeve: 'wide', cross: 1, obi: 1, long: 1, hem: 0.07, flare: 0.055, pleats: 0, fold: 0, print: 'bloom', lap: 1 },
  hanbokkost: { n: 'Hanbok', k: 1, c: ['#f3c6d3', '#4668b5', '#ffffff', '#ffffff'], hanbok: 1, neck: 'v', sleeve: 'wide', cross: 1, long: 1, hem: 0.04, flare: 0.24, pleats: 20, fold: 0.03 },
  dirndlkost: { n: 'Dirndl', k: 1, c: ['#2e7d32', '#efe6da', '#ffffff', '#24222a'], dirndl: 1, neck: 'low', sleeve: 'puff', hem: 0.45, flare: 0.14, pleats: 18, fold: 0.04, front: 'c2' },
  noelkost: { n: 'Noel', k: 1, c: ['#c62828', '#24222a', '#ffffff', '#24222a'], neck: 'scoop', sleeve: 'long', fur: 1, hem: 0.62, flare: 0.1, pleats: 8, fold: 0.03, belt: 'c2', hat: 'noel', shoe: 'boots', tights: true },
  patenkost: { n: 'Buz pateni', k: 1, c: ['#4fa9dc', '#d7f0ff', '#f0eeec', '#ffffff'], neck: 'high', sleeve: 'long', hem: 0.7, flare: 0.14, pleats: 9, fold: 0.09, print: 'sparkle', edge: 'c2', shoe: 'boots', tights: true },
  yagmurlukkost: { n: 'Sarı yağmurluk', k: 1, c: ['#fbc02d', '#e0a010', '#f0eeec', '#d32f2f'], coat: 1, neck: 'high', sleeve: 'long', hood: 1, buttons: 1, hem: 0.56, flare: 0.1, pleats: 0, fold: 0, mat: MAT.LEATHER, hat: 'yagmur', shoe: 'boots' },
  mezuniyetcuppe: { n: 'Mezuniyet cüppesi', k: 1, c: ['#1d1b26', '#b3122e', '#f0eeec', '#24222a'], coat: 1, neck: 'v', sleeve: 'wide', stole: 1, hem: 0.3, long: 1, flare: 0.13, pleats: 12, fold: 0.04, hat: 'kep' },
};
export const TOPS = [['gomlek', 'Gömlek'], ['cizgili', 'Çizgili gömlek'], ['dugumgomlek', 'Önden düğümlü gömlek'], ['bluz', 'Saten bluz'], ['ipekbluz', 'Fiyonklu ipek bluz'], ['yelek', 'Takım yeleği'], ['crop', 'Crop top']];
export const BOTTOMS = [['kumas', 'Kumaş pantolon'], ['palazzo', 'Bol pantolon'], ['esofman', 'Eşofman altı'], ['sort', 'Kot şort'], ['mini', 'Mini etek'], ['plise', 'Pileli mini etek'], ['midi', 'Midi etek'], ['yirtmac', 'Yırtmaçlı etek'], ['yuksekkalem', 'Yüksek bel kalem etek'], ['derikalem', 'Deri kalem etek']];
export const HATS = [['cadi', 'Cadı şapkası'], ['polis', 'Polis şapkası'], ['kaptan', 'Kaptan şapkası'], ['hostes', 'Hostes kepi'], ['hemsire', 'Hemşire kepi'], ['noel', 'Noel şapkası'], ['yagmur', 'Yağmur şapkası'], ['kep', 'Mezuniyet kepi'], ['tac', 'Taç'], ['cicek', 'Çiçek tacı'], ['hale', 'Hale'], ['duvak', 'Duvak']];
export const WINGS = [['melek', 'Melek kanadı'], ['peri', 'Peri kanadı']];
// What comes along when a one-piece is chosen; a hat or wings of the last one go with it
export function preset(id, spec, was) {
  const o = SUITS[id], old = SUITS[was] || {}, out = o ? { topC: o.c[0], bottomC: o.c[1], innerC: o.c[2], shoeC: o.c[3], shoe: o.shoe || 'heels', tights: !!o.tights } : {};
  for (const k of ['hat', 'wings']) if (o?.[k]) out[k] = o[k]; else if (old[k] && spec[k] === old[k]) out[k] = 'none';
  return out;
}

const SKIRTS = { mini: { hem: 0.68, flare: 0.05, off: 0.01, pleats: 0, fold: 0 }, plise: { hem: 0.68, flare: 0.095, off: 0.01, pleats: 22, fold: 0.045 }, midi: { hem: 0.36, flare: 0.13, off: 0.01, pleats: 11, fold: 0.045, long: 1 }, yirtmac: { hem: 0.2, flare: 0.09, off: 0.01, pleats: 8, fold: 0.03, long: 1, slit: [0.6, 0.34, 0.45] } };
const TIGHT = ['yuksekkalem', 'derikalem'];
export const isSkirt = bottom => !!SKIRTS[bottom] || TIGHT.includes(bottom);
export const LONG_SLEEVES = ['gomlek', 'cizgili', 'ipekbluz', 'yelek'];
// Bones for swinging cloth: ten chains around the hips, longer ones for long skirts
export function skirtRig(rig, s) {
  const o = s.dress === 'none' ? SKIRTS[s.bottom] : SUITS[s.dress]; if (!o || o.tight || o.suit || o.swim && !o.wrap) return false;
  if (o.long) rig.skirt(10, [[0.12, 0.98, 0.095], [0.215, 0.545, 0.185], [0.275, 0.09, 0.25]], { stiff: 2.6, drag: 0.34, gravity: 0.8, long: true }); else rig.skirt(10);
  return true;
}

// ---------- Painting ----------

const rand = (k, n) => { const v = sin((k + 1) * n) * 43758.5; return v - Math.floor(v); };
// Sequins: every point of the colour `main` added since `from` gets its own brightness
function sequins(m, from, main) {
  const at = (i, o) => m.v[i * VERTEX + o], base = main.map(v => +v.toFixed(4)).join();
  for (let i = from; i < m.count; i++) if ([8, 9, 10].map(o => +at(i, o).toFixed(4)).join() === base) shade(main, 0.72 + 0.6 * rand(i, 12.98)).forEach((v, k) => { m.v[i * VERTEX + 8 + k] = v; });
}
// Printed motifs: small flat shapes that lie on the dress and move with it. [distance, size, petals, how deep they are cut]
const PRINTS = { flower: [0.078, 0.019, 5, 0.42], bloom: [0.125, 0.031, 5, 0.34], dots: [0.07, 0.011, 0, 0], sparkle: [0.062, 0.0075, 4, 0.72], hawaii: [0.052, 0.016, 5, 0.42], stars: [0.045, 0.0095, 5, 0.6] };
function motifs(m, kind, tone, heart, sk, { hem, neck, off, last = 0.9, inside }) {
  const [step, size, petals, cut] = PRINTS[kind], TOP = 1.025;
  const place = (on, hold, a, y, grow) => { const p = on(a, y), R = max(0.05, hypot(p[0], p[2])); m.sheet({ nu: petals ? petals * 4 : 12, vs: heart ? [0.02, 0.34, 0.3401, 1] : [0.02, 1], closed: true, ref: [0, y, 0], w: hold, color: (u, v) => (heart && v < 0.3401 ? heart : tone), f: (u, v) => { const q = u * PI * 2 + a * 3, r = v * size * grow * (1 - cut * (1 - abs(cos(q * petals / 2)))); return on(a + r * sin(q) / R, y + r * cos(q)); } }); };
  const rows = (lo, hi, on, hold, ok) => { for (let j = Math.ceil(lo / step); j * step < hi; j++) { const y = j * step, R = hypot(on(0, y)[0], on(0, y)[2]) + hypot(on(PI / 2, y)[0], on(PI / 2, y)[2]), n = Math.round(PI * R / step); for (let k = 0; k < n; k++) { const a = (k + (j % 2) / 2) / n * PI * 2 - PI; if (ok(a, y)) place(on, hold(a), a, y, 0.85 + 0.3 * rand(j * 31 + k, 4.7)); } } };
  if (inside) { const on = (a, y) => (y < 1.03 ? [sin(a) * around(a, y, off + 0.0016), y, -0.008 + cos(a) * around(a, y, off + 0.0016)] : trunk(a, y, off + 0.0016)); return rows(0.84, 1.4, on, () => held, (a, y) => inside(on(a, y)) < -size * 0.9); }
  rows(1.09, 1.45, (a, y) => trunk(a, y, off + 0.0018), () => W.torso, (a, y) => y < cl.NECK[neck](abs(a) * 180 / PI) - size - 0.012);
  rows(hem + (TOP - hem) * (1 - last) + size, 1.0, (a, y) => sk.point(a, (TOP - y) / (TOP - hem), 0.0022), a => sk.hold(a), () => true);
}

// ---------- Cloth ----------

// A skirt that falls from the waist. Gives back its shape, so ruffles, aprons and trims can lie on it
export function fall(m, rig, { main, trim = main, inner = shade(main, 0.6) }, { hem, high = 1.025, flare = 0.1, off = 0.012, pleats = 12, fold = 0.05, slit, edge = 0.94, jag = 0, long, fine, mat = MAT.CLOTH }) {
  const [at, half, above] = slit || [0, 0, 0], TOP = high, low = a => hem + (jag ? 0.045 * abs(sin(a * 4.5)) : 0);
  const R = (a, y, v) => (around(a, max(y, 0.74), off + 0.012 * smooth(0, 0.5, v)) + flare * (long ? v ** 1.15 : smooth(0.05, 1.3, v))) * (1 + fold * v * cos(a * pleats));
  const point = (a, v, out = 0) => { const y = lerp(TOP, low(a), v), r = R(a, y, v) + out; return [sin(a) * r, y, -0.006 + cos(a) * r]; };
  const open = v => (slit ? half * smooth(above, 1, v) : 0), angle = (u, v) => at + open(v) + u * (PI * 2 - 2 * open(v)), hold = a => p => rig.skirtWeights(a / (PI * 2) + 1, p[1]);
  const n = fine ? 40 : long ? 22 : 13, vs = Array.from({ length: n + 1 }, (_, i) => i / n).filter(v => abs(v - edge) > 0.012).concat(edge, edge + 0.0001).sort((a, b) => a - b);
  m.sheet({ nu: fine ? 150 : 96, vs, closed: !slit, ref: slit && [0, 0.6, 0], thick: 0.004, lining: inner, mat, color: (u, v) => (v > edge ? trim : main), f: (u, v) => point(angle(u, v), v), w: (p, u, v) => hold(angle(u, v))(p) });
  return {
    point, hold,
    ruffle(color, v0, v1, { wave = 24, deep = 0.012, out = 0.034 } = {}) { m.sheet({ nu: 144, vs: [0, 0.2, 0.45, 0.7, 0.9, 1], closed: true, thick: 0.004, lining: shade(color, 0.7), color: (u, v) => (v > 0.9 ? shade(color, 0.72) : color), f: (u, v) => { const a = u * PI * 2; return point(a, lerp(v0, v1, v), 0.005 + v * (out + deep * cos(a * wave))); }, w: (p, u) => hold(u * PI * 2)(p) }); },
    panel(color, a0, a1, v0, v1, o = 0.007, rim = color) { m.sheet({ nu: 14, nv: 18, ref: [0, 0.6, -0.1], thick: 0.003, color: (u, v) => (v > 0.95 || u < 0.06 || u > 0.94 ? rim : color), f: (u, v) => point(lerp(a0, a1, u), lerp(v0, v1, v), o), w: (p, u) => hold(lerp(a0, a1, u))(p) }); },
    band(color, v0, v1, o = 0.013) { m.sheet({ nu: 72, vs: [0, 0.25, 0.5, 0.75, 1], closed: true, thick: 0.004, color, f: (u, v) => point(u * PI * 2, lerp(v0, v1, v), o * sin(PI * lerp(0.12, 0.88, v))), w: (p, u) => hold(u * PI * 2)(p) }); },
  };
}
const trunk = (a, y, off) => { const c = [0, y, -0.008], d = [sin(a), 0, cos(a)]; return add(c, d, reach(torso, c, d, off, 0.32)); };
// A strip of cloth on the trunk along points [angle, height]
function strip(m, color, path, wide, off, mat = MAT.CLOTH) {
  const n = path.length - 1, at = v => { const x = min(n - 1e-6, v * n), i = Math.floor(x), t = x - i; return [lerp(path[i][0], path[i + 1][0], t), lerp(path[i][1], path[i + 1][1], t)]; };
  m.sheet({ nu: 3, nv: 26, ref: [0, 1.2, -0.03], thick: 0.0035, color, mat, w: W.torso, f: (u, v) => { const [a, y] = at(v), [b, z] = at(min(1, v + 0.02)), [c, x] = at(max(0, v - 0.02)), da = (b - c) * 0.12, dy = z - x, l = hypot(da, dy) || 1, q = (u - 0.5) * wide; return trunk(a - dy / l * q / 0.12, y + da / l * q, off); } });
}
// Collars crossing over the chest, her left on top
function crossed(m, color, { off = 0.015, wide = 0.026, low = 1.07 } = {}) { for (const [s, o] of [[-1, 0], [1, 0.0035]]) strip(m, color, [[s * 1.5, 1.452], [s * 0.78, 1.42], [s * 0.34, 1.34], [-s * 0.12, 1.2], [-s * 0.6, low]], wide, off + o); }
function sleeved(m, kind, c, { mat = MAT.CLOTH, off = 0.0105 } = {}) {
  if (kind === 'cap') cl.sleeves(m, c, { to: 0.075, off, loose: 0.003 });
  if (kind === 'short') cl.sleeves(m, c, { to: 0.155, off, loose: 0.005, cuff: 0.9 });
  if (kind === 'long') both(s => wear.sleeve(m, s, c, { from: -0.045, to: 0.462, edge: 0.93, off: v => off + 0.004 * sin(PI * v) }));
  if (kind === 'puff') both(s => { wear.puff(m, s, { main: c.main, inner: c.inner }, { size: 0.026, to: 0.13 }); wear.armband(m, s, { main: c.trim, trim: c.trim }, 0.122, 0.138); });
  if (kind === 'bell') both(s => wear.sleeve(m, s, c, { from: -0.045, to: 0.44, edge: 0.95, off: v => off + 0.05 * v ** 2.6 }));
  if (kind === 'wide') both(s => wear.sleeve(m, s, c, { from: -0.045, to: 0.42, edge: 0.95, off: v => off + 0.052 * smooth(0.1, 0.95, v) }));
}
const longArm = kind => ['long', 'bell', 'wide'].includes(kind);
export const suitSleeve = id => { const o = SUITS[id]; return !o ? null : o.suit || o.doctor || o.sleeve === 'long' ? 0.42 : o.sleeve === 'bell' || o.sleeve === 'wide' ? 0.3 : 0.07; };
export const covered = id => { const o = SUITS[id]; return !!o && (!!o.suit || !!o.doctor || longArm(o.sleeve)); };
export const bareShoulders = s => (s.dress === 'none' ? s.top === 'crop' : ['strap', 'heart'].includes(SUITS[s.dress]?.neck));

// Shirt front: strip with buttons, and a turned collar
function placket(m, color, dots, { lo = 0.96, hi = 1.372, off = 0.014 } = {}) {
  cl.shell(m, { arc: [-0.1, 0.1], lo, hi, off, nu: 4, nv: 20, thick: 0.002, color });
  for (let y = hi - 0.02; y > max(lo, 0.99); y -= 0.062) wear.gem(m, trunk(0, y, off + 0.003), [0.0055, 0.0055, 0.003], dots, W.torso, MAT.CLOTH);
}
const collar = (m, c, gap = 0.36) => { wear.collar(m, { main: c, trim: shade(c, 0.93), inner: shade(c, 0.8) }, { gap, top: 1.456, flare: 0.02 }); both(s => m.sheet({ nu: 6, nv: 6, ref: [0, 1.4, -0.05], thick: 0.003, w: W.torso, color: c, f: (u, v) => trunk(s * lerp(0.2, 0.95, u), lerp(1.438, 1.398 - 0.022 * (1 - u), v), 0.017 + 0.004 * v) })); };
function knot(m, color, p, size, w = W.torso, tails = 0.07) {
  wear.gem(m, p, [0.011 * size, 0.011 * size, 0.008], shade(color, 0.85), w, MAT.CLOTH);
  both(s => { m.lock([p, add(p, [s * 0.022 * size, 0.012 * size, 0.004]), add(p, [s * 0.05 * size, 0.004 * size, 0]), add(p, [s * 0.038 * size, -0.012 * size, 0.002]), p], { width: 0.012 * size, thick: 0.4, root: color, tip: color, w, away: q => sub(q, [0, 0, 0.1]), n: 16, mat: MAT.CLOTH, sharp: 8 }); if (tails) m.lock([p, add(p, [s * 0.012, -tails * 0.5, 0.003]), add(p, [s * 0.022, -tails, 0.002])], { width: 0.009 * size, thick: 0.35, root: color, tip: color, w, away: q => sub(q, [0, 0, 0.1]), n: 8, mat: MAT.CLOTH, sharp: 9 }); });
}
const box = (p, c, h, r) => { const q = [0, 1, 2].map(k => abs(p[k] - c[k]) - h[k] + r); return hypot(...q.map(v => max(v, 0))) + min(max(...q), 0) - r; };
// Close shorts under short skirts, a slip under long ones: she stays dressed however she sits
const under = (m, color, { hem, long, slit }) => { if (long || hem > 0.6) cl.trousers(m, color, { top: 0.99, off: 0.0035, hem: long ? (slit ? 0.66 : 0.52) : 0.765 }); };

// ---------- Swimwear ----------

const held = p => (p[1] > 0.97 ? W.torso(p) : legsWeights(p));
// Bare trunk and hips; the legs are wrapped separately
export const body = (m, skin, low = 0.74) => m.solid(p => max(pelvis(p), low + (low < 0.8 ? 0.082 * smooth(0.055, 0.028, abs(p[0])) : 0) - p[1], p[1] - 1.185), [-0.24, low - 0.012, -0.18], [0.24, 1.197, 0.17], 0.0072, { color: skin, mat: MAT.SKIN, w: held });
const degrees = p => abs(Math.atan2(p[0], p[2] + 0.008)) * 180 / PI;
// Leg openings: moderate at the front, full cover at the back
const opening = p => { const x = max(0, abs(p[0]) - 0.026); return lerp(0.812 + x * 0.5, 0.812 + x * 0.92, smooth(-0.03, 0.03, p[2])); };
function swim(m, rig, o, { c1, c2 }) {
  const off = 0.005, trim = shade(c1, 0.8), line = o.badge ? c2 : trim;
  const cups = p => { const t = degrees(p); return max(1.212 - p[1], p[1] - 1.24 - 0.107 * smooth(92, 48, t) + 0.028 * smooth(22, 0, t)); }, briefs = p => max(opening(p) - p[1], p[1] - 0.98);
  const whole = p => max(opening(p) - p[1], p[1] - cl.NECK.strap(degrees(p))), parts = o.swim === 1 ? [[whole, 0.8, 1.38]] : [[cups, 1.2, 1.36], [briefs, 0.8, 0.99]];
  for (const [cut, lo, hi] of parts) {
    m.solid(p => max((lo > 1 ? torso(p) : pelvis(p)) - off, cut(p)), [-0.24, lo, -0.18], [0.24, hi, 0.17], 0.0058, { color: p => (cut(p) > -0.0075 ? line : c1), mat: MAT.CLOTH, w: held });
    if (o.print) motifs(m, o.print, c2, o.print === 'hawaii' ? WHITE : null, null, { off, inside: cut });
  }
  cl.straps(m, line, { off: 0.0055, x: 0.074, x1: 0.06, y: 1.335, a0: -0.02, a1: PI + (o.swim === 1 ? 0.12 : 0.95), wide: 0.0065 });
  if (o.badge) wear.gem(m, trunk(0.45, 1.3, 0.007), [0.014, 0.014, 0.003], c2, W.torso, MAT.CLOTH);
  if (o.wrap) { fall(m, rig, { main: c2, trim: shade(c2, 0.82) }, { ...o, off: 0.011 }); const p = trunk(0.75, 0.975, 0.02); knot(m, c2, p, 1.5, () => [B.hips, 1], 0.1); }
}
export const isSwim = id => !!SUITS[id]?.swim, flowing = id => !SUITS[id]?.swim || !!SUITS[id].wrap;

// ---------- One piece ----------

export function suit(m, rig, s, { c1, c2, inside }) {
  const o = SUITS[s.dress], from = m.count, of = k => ({ c1, c2, gold: GOLD, silver: SILVER, inner: inside })[k], edge = o.edge ? of(o.edge) : shade(c1, 0.86), mat = o.mat || MAT.CLOTH, main = { main: c1, trim: edge, inner: shade(c1, 0.7) };
  if (o.swim) { swim(m, rig, o, { c1, c2 }); return; }
  if (o.suit) { // blazer and pencil skirt
    cl.top(m, { main: inside, trim: shade(inside, 0.9) }, { neck: 'v', hem: 1.0, off: 0.0075 });
    cl.jacket(m, rig, { main: c1, trim: shade(c1, 0.85), inner: shade(c1, 0.6) }, { hem: 0.93, waist: 0.05, low: 0.2, neck: 0.62, turn: 1.13 });
    cl.skirt(m, rig, { main: c2 }, { hem: 0.54, flare: 0.004, off: 0.008, fold: 0, tight: true });
    wear.gem(m, wear.chest(0, 1.112, 0.027), [0.0075, 0.0075, 0.004], GOLD, W.torso, MAT.METAL); return;
  }
  if (o.doctor) { // open coat over a blouse and trousers
    cl.trousers(m, c2, { top: 1.0, off: 0.006, hem: 0.1, loose: y => 0.008 * smooth(0.7, 0.3, y) });
    cl.top(m, { main: inside, trim: shade(inside, 0.88) }, { neck: 'v', hem: 0.97, off: 0.0095 });
    cl.jacket(m, rig, { main: c1, trim: shade(c1, 0.92), inner: shade(c1, 0.78) }, { hem: 0.58, waist: 0.3, low: 0.5, neck: 0.66, turn: 1.17, off: 0.022 });
    both(k => strip(m, INK, [[k * 0.95, 1.45], [k * 0.7, 1.4], [k * 0.4, 1.3], [k * 0.2, 1.2]], 0.007, 0.03, MAT.LEATHER)); wear.gem(m, trunk(0.2, 1.19, 0.03), [0.014, 0.014, 0.006], SILVER, W.torso, MAT.METAL); return;
  }
  if (o.hanbok) { cl.top(m, { main: c2 }, { neck: 'heart', hem: 0.985, off: 0.012 }); cl.top(m, main, { neck: 'v', hem: 1.17, off: 0.016 }); }
  else if (o.dirndl) { cl.top(m, { main: inside, trim: shade(inside, 0.9) }, { neck: 'scoop', hem: 1.1, off: 0.006 }); cl.top(m, { main: c1, trim: shade(c1, 0.75) }, { neck: 'low', hem: 0.985, off: 0.0115 }); cl.straps(m, shade(c1, 0.75), { off: 0.0115, x: 0.082, wide: 0.012, y: 1.3 }); }
  else cl.top(m, main, { neck: o.neck, hem: 0.985, off: o.coat ? 0.015 : 0.0105, mat });
  sleeved(m, o.sleeve, o.dirndl ? { main: inside, trim: shade(inside, 0.9), inner: shade(inside, 0.8) } : main, { mat, off: o.coat ? 0.0145 : 0.0105 });
  if (o.straps) cl.straps(m, edge, { off: 0.0095, x: 0.078, y: 1.332 });

  const lower = o.hanbok ? c2 : c1; let sk = null;
  if (o.tight) cl.skirt(m, rig, { main: c1, trim: edge }, { hem: o.hem, flare: 0.004, off: 0.0095, fold: 0, tight: true });
  else {
    sk = fall(m, rig, { main: lower, trim: o.edge ? edge : o.jag ? c2 : shade(lower, 0.86) }, { ...o, edge: undefined, off: o.coat ? 0.018 : 0.0125, mat, fine: o.print === 'sequin' });
    for (const v of o.ruffles || []) sk.ruffle(of(o.ruffle), v, min(1.02, v + 0.19));
    if (o.front) sk.panel(of(o.front), -0.52, 0.52, 0.03, o.dirndl ? 0.9 : 0.985, 0.008, o.dirndl ? shade(c2, 0.9) : c2);
    if (o.lap) sk.panel(c1, -0.35, 1.1, 0, 0.99, 0.006, shade(c1, 0.8));
    if (o.coat && !o.stole) sk.panel(shade(c1, 0.95), -0.02, 0.5, 0, 0.995, 0.005, shade(c1, 0.82));
    if (o.stole) both(k => { sk.panel(c2, k * 0.2, k * 0.55, 0, 0.3, 0.01, GOLD); });
  }
  under(m, shade(lower, 0.86), o);
  if (o.print === 'sequin') sequins(m, from, c1); else if (o.print) motifs(m, o.print, o.print === 'dots' ? tint(c1, 0.9) : c2, ['flower', 'bloom'].includes(o.print) ? (o.print === 'flower' ? GOLD : tint(c2, 0.6)) : null, sk, { hem: o.hem, neck: o.neck, off: 0.0105, last: o.ruffles ? o.ruffles[0] - 0.02 : 0.9 });

  // ---------- Details ----------
  const top = o.coat ? 0.0185 : 0.0145;
  if (o.cross) crossed(m, o.sash ? c2 : inside, { off: o.hanbok ? 0.0205 : 0.0155, wide: o.sash ? 0.016 : 0.028, low: o.hanbok ? 1.19 : 1.07 });
  if (o.hanbok) knot(m, c2, trunk(0.12, 1.235, 0.03), 1.1, W.torso, 0.24);
  if (o.collar) collar(m, o.coat ? shade(c1, 0.94) : c1);
  if (o.buttons) placket(m, o.coat ? shade(c1, 0.9) : shade(c1, 0.95), o.badge || o.stripes ? GOLD : o.edge ? edge : INK, { off: top, hi: cl.NECK[o.neck](0) - 0.004, lo: 1.06 });
  if (o.double) for (const a of [-0.42, 0.42]) for (const y of [1.1, 1.17, 1.24]) wear.gem(m, trunk(a, y, top + 0.002), [0.0085, 0.0085, 0.004], c2, W.torso, MAT.LEATHER);
  if (o.frogs) { strip(m, c2, [[0.02, 1.436], [0.22, 1.405], [0.62, 1.38], [1.15, 1.35]], 0.006, 0.0135); for (const [a, y] of [[0.05, 1.432], [0.34, 1.397], [0.72, 1.374]]) wear.gem(m, trunk(a, y, 0.015), [0.013, 0.005, 0.004], c2, W.torso, MAT.METAL); }
  if (o.badge) wear.gem(m, trunk(0.62, 1.335, 0.014), [0.012, 0.015, 0.005], GOLD, W.torso, MAT.METAL);
  if (o.stripes) both(k => { for (const t of [0.1, 0.118]) wear.armband(m, k, { main: GOLD, trim: GOLD }, t, t + 0.007); });
  if (o.scarf) { wear.collar(m, { main: c2, trim: c2, inner: c2 }, { gap: 0.1, top: 1.462, flare: 0.008 }); knot(m, c2, trunk(0.5, 1.425, 0.026), 0.9, W.torso, 0.06); }
  if (o.fur) { sk.band(inside, 0.9, 1.02, 0.026); both(k => wear.armband(m, k, { main: inside, trim: inside }, 0.425, 0.465)); cl.shell(m, { lo: t => cl.NECK.scoop(t) - 0.014, hi: t => cl.NECK.scoop(t) + 0.012, off: (u, v) => 0.012 + 0.012 * sin(PI * v), nv: 5, thick: 0.004, color: inside }); }
  if (o.hood) m.sheet({ nu: 26, nv: 10, ref: [0, 1.4, 0], thick: 0.004, mat, color: main.trim, w: W.torso, f: (u, v) => { const a = lerp(1.15, PI * 2 - 1.15, u), k = sin(PI * u); return add([0, lerp(1.468, 1.41 - 0.07 * k, v), -0.012], [sin(a), 0, cos(a)], 0.075 + 0.05 * sin(PI * min(1, v * 0.8 + 0.1)) + 0.03 * k * v); } });
  if (o.stole) both(k => strip(m, c2, [[k * 2.2, 1.452], [k * 1.1, 1.445], [k * 0.62, 1.36], [k * 0.38, 1.2], [k * 0.38, 1.0]], 0.045, 0.0215));
  if (o.sash) { wear.belt(m, { main: c2, trim: shade(c2, 0.9) }, { y: 1.05, tall: 0.04, off: 0.02, buckle: false }); knot(m, c2, trunk(0.95, 1.05, 0.032), 1.1, W.torso, 0.13); }
  if (o.obi) { wear.belt(m, { main: c2, trim: shade(c2, 0.8) }, { y: 1.1, tall: 0.115, off: 0.024, buckle: false }); wear.belt(m, { main: c1, trim: c1 }, { y: 1.1, tall: 0.014, off: 0.031, buckle: false }); const p = trunk(PI, 1.13, 0.045), pad = [0.09, 0.075, 0.04]; m.solid(q => box(q, p, [0.07, 0.052, 0.018], 0.014), sub(p, pad), add(p, pad), 0.008, { color: shade(c2, 0.94), mat: MAT.CLOTH, w: () => [B.spine, 0.6, B.chest, 0.4] }); }
  if (o.belt) { const col = of(o.belt), metal = ['gold', 'silver'].includes(o.belt); wear.belt(m, { main: col, trim: metal ? shade(col, 0.85) : shade(col, 0.8) }, { y: 1.045, tall: metal ? 0.018 : 0.03, off: o.coat ? 0.0275 : 0.0225, buckle: false }); if (!metal) wear.gem(m, trunk(0, 1.045, o.coat ? 0.034 : 0.029), [0.017, 0.017, 0.005], o.double ? shade(c2, 0.7) : GOLD, W.torso, MAT.METAL); }
}

// ---------- Tops and bottoms ----------

export function top(m, s, { c1, inside, tucked, tuck }) {
  const t = s.top, id = LONG_SLEEVES.includes(t) || t === 'dugumgomlek', hem = tucked ? tuck : 0.94, off = tucked ? 0.0075 : 0.015, from = m.count;
  if (t === 'crop') { cl.top(m, { main: c1, trim: shade(c1, 0.85) }, { neck: 'strap', hem: tucked ? tuck : 1.065, off: tucked ? 0.0065 : 0.0085 }); cl.straps(m, shade(c1, 0.85), { off: 0.0075, x: 0.078, wide: 0.011 }); }
  if (t === 'bluz') { cl.top(m, { main: c1, trim: shade(c1, 0.9) }, { neck: 'v', hem, off }); cl.sleeves(m, { main: c1, trim: shade(c1, 0.9) }, { to: 0.2, off: 0.0115, loose: 0.012, cuff: 0.9 }); }
  if (!id) return;
  const shirt = t === 'yelek' ? inside : c1, knotted = t === 'dugumgomlek', c = { main: shirt, trim: shade(shirt, 0.92), inner: shade(shirt, 0.8) }, bow = t === 'ipekbluz';
  if (t === 'cizgili') { const deep = hex(s.bottomC), k = 84; cl.shell(m, { lo: hem, hi: cl.NECK.open, off, us: Array.from({ length: k * 2 }, (_, i) => (i >> 1) / k + (i % 2 ? 1 / k - 0.0001 : 0)), nv: 20, thick: 0.004, lining: c.inner, color: u => (Math.floor(u * k + 0.001) % 3 ? shirt : mixed(shirt, deep)) }); }
  else cl.top(m, c, { neck: bow ? 'crew' : 'open', hem: knotted ? (tucked ? 1.03 : 1.075) : t === 'yelek' ? 0.985 : hem, off: t === 'yelek' ? 0.0065 : off });
  if (knotted) { sleeved(m, 'short', c); knot(m, shirt, trunk(0, tucked ? 1.05 : 1.095, off + 0.012), 1.5, W.torso, 0.075); } else sleeved(m, 'long', c, { off: 0.0115 });
  if (t === 'cizgili') both(k => { for (let i = 0; i < 9; i++) { const y = 0.05 + i * 0.045; wear.armband(m, k, { main: mixed(shirt, hex(s.bottomC)), trim: mixed(shirt, hex(s.bottomC)) }, y, y + 0.006); } });
  if (bow) { wear.collar(m, { main: shirt, trim: shirt, inner: c.inner }, { gap: 0.12, top: 1.462, flare: 0.006 }); knot(m, shade(shirt, 0.96), trunk(0, 1.415, 0.026), 1.7, W.torso, 0.15); } else collar(m, shirt);
  if (!bow) placket(m, shade(shirt, 0.95), t === 'yelek' ? INK : shade(shirt, 0.6), { off: (t === 'yelek' ? 0.0065 : off) + 0.0035, lo: knotted ? 1.14 : max(hem, 0.985) });
  if (t === 'yelek') {
    cl.shell(m, { lo: a => (tucked ? 0.99 : 0.955) - 0.022 * smooth(40, 0, a), hi: a => 1.2 + 0.235 * smooth(4, 60, a) - 0.15 * smooth(50, 88, a) * smooth(128, 104, a), off: 0.0185, nu: 72, vs: [0, 0.03, 0.0301, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.97, 0.9701, 1], thick: 0.004, lining: shade(c1, 0.7), color: (u, v) => (v <= 0.03 || v > 0.97 ? shade(c1, 0.8) : c1) });
    for (const y of [1.0, 1.055, 1.11, 1.165]) wear.gem(m, trunk(0, y, 0.0205), [0.0065, 0.0065, 0.004], GOLD, W.torso, MAT.METAL);
  }
}
const mixed = (a, b) => a.map((v, k) => lerp(v, b[k], 0.62));

export function bottom(m, rig, s, { c2, belted }) {
  const b = s.bottom, o = SKIRTS[b], belt = belted ? { main: hex('#3b2a26'), trim: GOLD } : undefined;
  if (b === 'kumas') { cl.trousers(m, c2, { top: 1.03, off: 0.0065, hem: 0.09, loose: y => 0.009 * smooth(0.75, 0.3, y), waist: belt }); }
  if (b === 'palazzo') cl.trousers(m, c2, { top: 1.035, off: 0.007, hem: 0.07, loose: y => 0.03 * smooth(0.85, 0.1, y), waist: belt });
  if (b === 'esofman') { cl.trousers(m, c2, { top: 1.0, off: 0.008, hem: 0.115, loose: y => 0.018 * smooth(0.88, 0.6, y) * smooth(0.12, 0.24, y) }); both(k => wear.legband(m, k, shade(c2, 0.8), 0.15, 0.112, 0.013, MAT.CLOTH)); wear.belt(m, { main: shade(c2, 0.85), trim: shade(c2, 0.85) }, { y: 0.986, tall: 0.036, off: 0.0135, buckle: false }); }
  if (b === 'sort') { cl.trousers(m, c2, { top: 1.0, off: 0.0085, hem: 0.7, loose: y => 0.004 * smooth(0.82, 0.7, y), waist: belt }); both(k => wear.legband(m, k, tint(c2, 0.35), 0.722, 0.694, 0.0165, MAT.CLOTH)); }
  if (o) { fall(m, rig, { main: c2, trim: shade(c2, 0.84) }, o); under(m, shade(c2, 0.84), o); }
  if (TIGHT.includes(b)) { cl.skirt(m, rig, { main: c2, mat: b === 'derikalem' ? MAT.LEATHER : MAT.CLOTH }, { hem: b === 'derikalem' ? 0.56 : 0.53, flare: 0.004, off: 0.0085, fold: 0, tight: true, mat: b === 'derikalem' ? MAT.LEATHER : MAT.CLOTH }); if (b === 'yuksekkalem') wear.belt(m, { main: shade(c2, 0.86), trim: shade(c2, 0.78) }, { y: 1.055, tall: 0.09, off: 0.018, buckle: false }); }
}

// ---------- Hats ----------

// Sits on the crown, leaning by `lean` (sideways, back). `f` and `color` work in the hat's own space: y up, z to the front
function worn(m, f, color, { lean = [0, -0.1], lift = 0, r = 0.17, down = 0.06, up = 0.14, cell = 0.0062, mat = MAT.CLOTH } = {}) {
  const c = [0, 1.7 + lift, -0.017], n = norm([lean[0], 1, lean[1]]), e = norm(sub([1, 0, 0], scale(n, n[0]))), g = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
  const to = p => { const q = sub(p, c); return [e, n, g].map(a => q[0] * a[0] + q[1] * a[1] + q[2] * a[2]); };
  m.solid(p => f(to(p)), [c[0] - r, c[1] - down - r * 0.2, c[2] - r], [c[0] + r, c[1] + up, c[2] + r], cell, { color: typeof color === 'function' ? p => color(to(p)) : color, mat, w: rigid });
  return (x, y, z) => add(add(add(c, e, x), n, y), g, z);
}
const drum = (p, y0, y1, r, soft = 0.008) => { const q = hypot(p[0], p[2] / 1.09), a = q - r + soft, b = abs(p[1] - (y0 + y1) / 2) - (y1 - y0) / 2 + soft; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - soft; };
const bud = (m, p, out, color, size) => { for (let k = 0; k < 5; k++) { const a = k / 5 * PI * 2, e = norm([out[2], 0, -out[0]]), up = norm([-out[0] * out[1], 1 - out[1] * out[1], -out[2] * out[1]]); wear.gem(m, add(add(p, e, cos(a) * size), up, sin(a) * size), [size * 0.72, size * 0.72, size * 0.72], color, rigid, MAT.CLOTH, size * 0.42); } wear.gem(m, add(p, out, size * 0.45), [size * 0.5, size * 0.5, size * 0.5], GOLD, rigid, MAT.CLOTH, size * 0.36); };
export function hat(m, kind, { c1, c2 }) {
  if (kind === 'cadi') worn(m, p => { const y = p[1], bend = 0.05 * smooth(0.08, 0.27, y); return min(smin(drum([p[0], y - 0.02 * sin(Math.atan2(p[0], p[2]) * 2) * hypot(p[0], p[2]) / 0.2, p[2]], -0.012, -0.002, 0.205, 0.004), cone([p[0] - bend * 1.2, y, p[2] / 1.06 + bend], [0, 0, 0], [0, 0.27, 0], 0.108, 0.006), 0.03)); }, p => (p[1] > 0.012 && p[1] < 0.045 && hypot(p[0], p[2]) < 0.14 ? c2 : shade(c1, 0.9)), { r: 0.25, up: 0.33, down: 0.03, cell: 0.007 });
  if (kind === 'polis' || kind === 'kaptan') {
    const base = kind === 'kaptan' ? WHITE : c1, at = worn(m, p => min(drum(p, -0.03, 0.022, 0.112), smin(drum(p, 0.018, 0.026, 0.115), ellipsoid(p, [0, 0.04, 0.005], [0.142, 0.026, 0.15]), 0.02)), p => (p[1] < 0.018 ? (kind === 'kaptan' ? hex('#1a2a5a') : INK) : base), { up: 0.09, down: 0.03 });
    worn(m, p => max(ellipsoid(p, [0, -0.034 - (p[2] - 0.1) * 0.35, 0.1], [0.098, 0.007, 0.086]), 0.1 - p[2]), INK, { r: 0.2, up: 0.02, down: 0.09, cell: 0.005, mat: MAT.LEATHER });
    wear.gem(m, at(0, 0.0, 0.124), [0.016, 0.018, 0.006], GOLD, rigid, MAT.METAL);
  }
  if (kind === 'hostes') worn(m, p => smin(drum(p, -0.005, 0.04, 0.082), ellipsoid(p, [0, 0.036, 0], [0.078, 0.014, 0.084]), 0.01), p => (p[1] < 0.01 ? c2 : c1), { lean: [0.3, -0.05], lift: 0.018, r: 0.12, up: 0.08, down: 0.02, cell: 0.005 });
  if (kind === 'hemsire') m.sheet({ nu: 26, vs: [0, 0.2, 0.4, 0.55, 0.5501, 0.72, 0.7201, 0.86, 1], ref: HEAD, thick: 0.004, w: rigid, color: (u, v) => (v > 0.55 && v < 0.7201 ? c2 : WHITE), f: (u, v) => { const a = lerp(-62, 62, u), k = 1 - (a / 62) ** 2; return add(scalp(a, 50 + 14 * k, 0.022), norm([0, 1, -0.12]), v * (0.012 + 0.044 * k)); } });
  if (kind === 'noel') {
    const red = hex('#c62828'), path = [[0, 0.02, 0, 0.104], [0.01, 0.09, -0.02, 0.078], [0.06, 0.145, -0.05, 0.05], [0.125, 0.125, -0.07, 0.03], [0.165, 0.06, -0.075, 0.014]];
    const at = worn(m, p => { let d = 1; for (let i = 0; i < 4; i++) { const a = path[i], b = path[i + 1]; d = smin(d, cone(p, a, b, a[3], b[3]), 0.03); } return max(d, -0.02 - p[1]); }, red, { r: 0.21, up: 0.23, down: 0.03, cell: 0.0072 });
    worn(m, p => hypot(hypot(p[0], p[2] / 1.08) - 0.108, (p[1] + 0.012) * 0.85) - 0.02, WHITE, { r: 0.16, up: 0.04, down: 0.05 }); wear.gem(m, at(0.172, 0.04, -0.076), [0.024, 0.024, 0.024], WHITE, rigid, MAT.CLOTH, 0.007);
  }
  if (kind === 'yagmur') worn(m, p => max(min(max(cone(p, [0, 0.0, 0], [0, 0.03, 0], 0.112, 0.086)), drum([p[0], p[1] + 0.045 + (hypot(p[0], p[2]) - 0.11) * 0.45, p[2] * (p[2] < 0 ? 0.84 : 1)], 0.006, 0.026, 0.165, 0.008)), -0.075 - p[1]), p => (hypot(p[0], p[2]) > 0.125 ? shade(c1, 0.92) : c1), { r: 0.24, up: 0.14, down: 0.08, cell: 0.0062, mat: MAT.CLOTH });
  if (kind === 'kep') {
    const at = worn(m, p => min(drum(p, -0.035, 0.038, 0.11), box([(p[0] + p[2]) * 0.7071, p[1], (p[0] - p[2]) * 0.7071], [0, 0.045, 0], [0.122, 0.005, 0.122], 0.003)), c1, { r: 0.2, up: 0.08, down: 0.04 }), w = rigid;
    wear.gem(m, at(0, 0.052, 0), [0.009, 0.005, 0.009], GOLD, w, MAT.CLOTH); rod(m, [at(0, 0.054, 0), at(0.07, 0.054, 0.03), at(0.128, 0.05, 0.05), at(0.133, 0.02, 0.052), at(0.133, -0.03, 0.052)], 0.0026, GOLD, w, MAT.CLOTH, () => HEAD, 24); rod(m, [at(0.133, -0.03, 0.052), at(0.133, -0.05, 0.052), at(0.133, -0.075, 0.052)], 0.0068, GOLD, w, MAT.CLOTH, () => HEAD, 6);
  }
  if (kind === 'tac') {
    const n = 9, tip = u => abs(cos(u * PI * n)) ** 1.6, spot = (u, v) => { const a = u * PI * 2, y = v * (0.022 + 0.034 * tip(u) * (0.7 + 0.3 * cos(a))); return [sin(a) * (0.088 + y * 0.22), 1.701 + y - 0.012 * (1 - cos(a)) * 0.5, -0.02 + cos(a) * (0.1 + y * 0.22)]; };
    m.sheet({ nu: 144, nv: 6, closed: true, thick: 0.004, color: GOLD, mat: MAT.METAL, w: rigid, f: spot });
    for (let k = 0; k < n; k++) { const u = k / n; wear.gem(m, add(spot(u, 1), [0, 0.004, 0]), [0.006, 0.006, 0.006], k % 2 ? hex('#e8f0ff') : hex('#c2185b'), rigid); }
  }
  if (kind === 'cicek') { const tones = ['#f2a7c3', '#fff3e6', '#e3b23c', '#ce93d8'].map(hex); for (let k = 0; k < 14; k++) { const az = k / 14 * 360, el = 40 - 12 * smooth(60, 180, abs(((az + 180) % 360) - 180)), p = scalp(az, el, 0.026); bud(m, p, norm(sub(p, wear.CROWN)), tones[k % 4], 0.0095); const q = scalp(az + 12.8, el, 0.022); wear.gem(m, q, [0.011, 0.006, 0.011], hex('#4f9a5c'), rigid, MAT.CLOTH); } }
  if (kind === 'hale') m.solid(p => hypot(hypot(p[0], p[2] + 0.02) - 0.088, p[1] - 1.812) - 0.0068, [-0.105, 1.798, -0.125], [0.105, 1.826, 0.085], 0.0046, { color: hex('#ffd97a'), mat: MAT.GEM, w: rigid });
  if (kind === 'duvak') {
    const hold = p => { const h = smooth(1.36, 1.56, p[1]); return [B.head, h, B.chest, (1 - h) * smooth(1.0, 1.25, p[1]), B.hips, (1 - h) * (1 - smooth(1.0, 1.25, p[1]))]; };
    m.sheet({ nu: 60, nv: 26, ref: [0, 1.3, 0.1], thick: 0.003, color: (u, v) => (v > 0.95 || u < 0.02 || u > 0.98 ? hex('#e6d8c4') : hex('#fbf8f3')), w: hold, f: (u, v) => { const q = u * 2 - 1, start = scalp(180 + q * 95, 52, 0.032), k = smooth(0, 0.3, v), y = lerp(start[1], 0.86, v), r = lerp(0.135, 0.235, v) * (1 + 0.035 * cos(q * 34) * v), a = PI + q * 1.35; return [lerp(start[0], sin(a) * r, k), y, lerp(start[2], -0.035 + cos(a) * r, k)]; } });
    for (let k = -3; k <= 3; k++) { const p = scalp(180 + k * 28, 53, 0.036); wear.gem(m, p, [0.008, 0.008, 0.008], WHITE, rigid); }
  }
}

// ---------- Wings ----------

export function wings(m, kind) {
  const w = W.bone('chest');
  both(s => {
    if (kind === 'melek') {
      const at = t => [s * lerp(0.045, 0.36, t), 1.3 + 0.2 * sin(t * 1.9), -0.125 - 0.05 * sin(t * PI)];
      for (const [n, long, back, width] of [[11, 0.44, 0, 0.024], [9, 0.27, 0.008, 0.022], [7, 0.13, 0.016, 0.02]]) for (let k = 0; k < n; k++) { const t = k / (n - 1), p = add(at(t), [0, 0, -back]), a = lerp(0.12, 1.05, t), l = long * (0.62 + 0.38 * t), d = [s * sin(a), -cos(a), -0.06]; m.lock([p, add(p, d, l * 0.35), add(p, d, l * 0.7), add(add(p, d, l), [s * 0.012, 0.006, 0])], { width, thick: 0.2, root: shade(WHITE, 0.94), tip: WHITE, w, away: q => add(q, [0, 0, 0.1]), n: 9, mat: MAT.CLOTH, sharp: 4 }); }
      rod(m, [0, 0.25, 0.5, 0.75, 1].map(t => add(at(t), [0, 0.004, -0.004])), 0.013, WHITE, w, MAT.CLOTH, () => [0, 1.3, 0], 16);
    } else for (const [tilt, long, wide, tone] of [[0.75, 0.4, 0.15, '#cfeee6'], [2.05, 0.27, 0.11, '#f6d3e4']]) {
      const c = hex(tone), d = [s * sin(tilt), cos(tilt), -0.22], e = [s * cos(tilt), -sin(tilt), 0], o = [s * 0.03, 1.27, -0.12];
      m.sheet({ nu: 14, nv: 22, ref: [0, 1.27, 0.4], thick: 0.003, w, color: (u, v) => { const x = abs(u - 0.5) * 2; return x > 0.9 || v > 0.95 ? shade(c, 0.72) : abs((x * 3 + v * 1.4) % 1 - 0.5) < 0.09 ? shade(c, 0.85) : c.map((q, i) => lerp(q, 1, 0.45 * v * (1 - x) + (i === 2 ? 0.1 : 0))); }, f: (u, v) => add(add(o, d, v * long), e, (u - 0.5) * 2 * wide * sin(PI * min(1, v * 0.94 + 0.02)) ** 0.7 * (0.5 + 0.5 * v)) });
    }
  });
}
