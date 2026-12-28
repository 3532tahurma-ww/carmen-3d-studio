// Sculpts a character from its spec (see spec.js). Every model is a dressed adult.
import { lerp, smooth } from './engine/math.js';
import { MAT, Sculpt, hex } from './engine/sculpt.js';
import { addHands, addSkin, setBuild, setFace } from './engine/body.js';
import * as wear from './engine/wardrobe.js';
import { Rig } from './engine/wardrobe.js';
import * as hair from './hair.js';
import * as cl from './clothes.js';
import { shade, tint } from './clothes.js';
import * as fit from './outfits.js';
import { soften, softParts } from './soft.js';

const toHex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join(''), sum = c => c[0] + c[1] + c[2];
const mix = (a, b, t) => a.map((v, k) => lerp(v, b[k], t));

// Colours and proportions for the painted face
export function faceLook(s) {
  const H = hex(s.hair), S = hex(s.skin), E = hex(s.eye), pale = sum(H) > 1.9, warm = sum(S) < 2.05, heavy = s.makeup === 'heavy', some = s.makeup !== 'none';
  return {
    skin: s.skin, blush: toHex(mix(S, warm ? [0.72, 0.2, 0.12] : [0.93, 0.36, 0.34], 0.55)), eye: s.eye, eyeLight: toHex(tint(E, 0.58)), eyeDark: toHex(shade(E, 0.38)),
    lash: toHex(pale ? hex('#5a4032') : shade(H, 0.45)), crease: warm ? '#8a4a34aa' : '#b06a5caa', brow: toHex(shade(H, pale ? 0.66 : 0.8)),
    lip: heavy ? '#c22a3a' : some ? (warm ? '#b84a44' : '#d25562') : warm ? '#bb6250' : '#e2837a', mouth: warm ? '#6d2a26' : '#93403f', lipstick: some, shadow: heavy ? '#8c3b4a' : null,
    freckles: s.freckles ? '#b9704c' : null, mole: s.mole ? [0.021, -0.057 + s.mouthY] : null,
    tilt: s.tilt, eyeH: s.eyeH, eyeS: s.eyeS, gap: s.gap, arch: s.arch, browW: s.browW, smile: s.smile, smirk: s.smirk, mouthW: s.mouthW, mouthY: s.mouthY, lips: s.lips,
  };
}
// The run is too wide a stride for these
export const hasSkirt = s => (s.dress === 'none' ? s.bottom === 'etek' || s.bottom === 'kalem' || fit.isSkirt(s.bottom) : s.dress !== 'tulum' && fit.flowing(s.dress));

export function build(s) {
  const m = new Sculpt(), rig = new Rig(), skin = hex(s.skin), c1 = hex(s.topC), c2 = hex(s.bottomC), inside = hex(s.innerC), shoe = hex(s.shoeC);
  const GOLD = hex('#dcae58'), SILVER = hex('#cfd3da'), CREAM = hex('#efe6da'), WHITE = hex('#f0eeec'), INK = hex('#24222a'), HOSE = hex('#3d343c');
  const dress = s.dress === 'none' ? null : s.dress, top = dress ? null : s.top, bottom = dress ? null : s.bottom, leather = top === 'dericeket', over = top === 'blazer' || leather;
  setBuild(s); setFace(s);
  // The parts of the panel: what each section below added, as a range of the index
  const parts = []; let done = 0; const cut = name => { if (m.i.length > done) parts.push({ name, first: done, count: m.i.length - done }); done = m.i.length; };

  // ---------- Joints for hair and cloth ----------
  if (['curly', 'half', 'loose'].includes(s.style)) { rig.backHair(); rig.frontHair(); }
  if (s.style === 'pony') hair.ponyRig(rig);
  if (!fit.skirtRig(rig, s) && (['minielbise', 'triko'].includes(dress) || bottom === 'etek' || top === 'hirka')) rig.skirt(10);

  // ---------- Hair ----------
  const base = hex(s.hair), dye = hex(s.streakC), H = { hair: base, deep: shade(base, 0.7), light: s.streaks ? dye : tint(shade(base, 1.12), 0.05), tip: s.streaks ? tint(dye, 0.35) : tint(shade(base, 1.25), 0.12) }, front = s.front, covered = s.beret || s.hat !== 'none' && s.hat !== 'hale';
  let bun = null;
  if (s.style === 'pixie') hair.pixie(m, H, { front });
  else if (s.style === 'curly') hair.curly(m, rig, H, { front, low: 1.12 - s.len * 0.8 });
  else if (s.style === 'bun') bun = hair.bun(m, H, { front, el: covered ? 4 : 26 });
  else if (s.style === 'messy') bun = hair.bun(m, H, { messy: true, front, el: covered ? 4 : 48, size: 0.05 });
  else if (s.style === 'pony') hair.ponytail(m, rig, H, c1, { front });
  else if (s.style === 'half') hair.halfUp(m, rig, H, { front, el: covered ? 6 : 22, ribbon: s.ribbon ? { main: c1, trim: GOLD } : null, curl: s.curl, low: 1.06 - s.len * 0.8 });
  else hair.loose(m, rig, H, { curl: s.curl, front, low: 1.05 - s.len * 0.8 });
  cut('Saç');

  // ---------- Skin ----------
  const longSleeves = over || top === 'hirka' || top === 'kazak' || dress === 'triko' || fit.covered(dress) || !dress && fit.LONG_SLEEVES.includes(top);
  addSkin(m, { skin, sleeve: fit.suitSleeve(dress) ?? (longSleeves ? 0.42 : 0.07) }); addHands(m, skin, MAT.SKIN);
  if (dress === 'minielbise' || top === 'askili' || fit.bareShoulders(s)) cl.shoulderSkin(m, skin); else cl.chestSkin(m, skin);
  if (fit.isSwim(dress)) fit.body(m, skin); else if (top === 'crop' || top === 'dugumgomlek') fit.body(m, skin, 0.95); // bare waist
  cut('Ten ve yüz');

  // ---------- One piece ----------
  if (dress === 'minielbise') {
    cl.top(m, { main: c1, trim: shade(c1, 0.8) }, { neck: 'strap', hem: 0.985, off: 0.0085 });
    cl.straps(m, shade(c1, 0.8), { off: 0.008 });
    cl.skirt(m, rig, { main: c1, trim: c2 }, { hem: a => 0.63 + 0.01 * Math.cos(a * 6), flare: 0.1, off: 0.011, pleats: 12, fold: 0.06 });
    wear.belt(m, { main: shade(c1, 0.7), trim: GOLD }, { y: 1.045, tall: 0.022, off: 0.021, buckle: false });
  } else if (dress === 'triko') { // knitted dress with a high neck
    const rib = shade(c1, 0.82);
    cl.top(m, { main: c1, trim: rib }, { neck: 'high', hem: 0.985, off: 0.011 }); cl.sleeves(m, { main: c1, trim: rib }, { to: 0.462, off: 0.0085, loose: 0.004, cuff: 0.88 });
    cl.skirt(m, rig, { main: c1, trim: rib }, { hem: 0.6, flare: 0.07, off: 0.013, pleats: 24, fold: 0.016 });
    wear.belt(m, { main: hex('#3a2028'), trim: GOLD }, { y: 1.045, tall: 0.026, off: 0.023 });
  } else if (dress === 'tulum') { // jumpsuit over a T-shirt
    cl.top(m, { main: inside }, { neck: 'crew', hem: 1.12, off: 0.005 }); cl.sleeves(m, { main: c1, trim: c2, inner: c2 }, { to: 0.16, off: 0.0135, loose: 0.004, cuff: 0.8 });
    cl.trousers(m, c1, { top: 1.03, off: 0.008, hem: 0.11, loose: y => 0.012 * smooth(0.8, 0.45, y) });
    cl.top(m, { main: c1, trim: shade(c1, 0.8) }, { neck: 'v', hem: 0.985, off: 0.011 });
    cl.both(k => wear.legband(m, k, c2, 0.15, 0.108, 0.023, MAT.CLOTH));
    wear.buttons(m, GOLD, 4, 1.08, 0.05);
  } else if (dress) fit.suit(m, rig, s, { c1, c2, inside });
  cut('Elbise');

  // ---------- Bottoms ----------
  const belted = !['kazak', 'tisort', 'gomlek', 'cizgili', 'bluz', 'ipekbluz', 'yelek'].includes(top);
  if (bottom) fit.bottom(m, rig, s, { c2, belted });
  if (bottom === 'tayt') cl.trousers(m, c2, { top: 1.02, off: 0.004, hem: 0.1 });
  if (bottom === 'kot') {
    cl.trousers(m, c2, { top: 1.0, off: 0.007, hem: 0.105, loose: y => (s.shoe === 'boots' ? -0.003 * smooth(0.45, 0.35, y) : 0.006 * smooth(0.45, 0.2, y)), waist: belted ? { main: hex('#5b3a28'), trim: SILVER } : undefined });
    if (s.shoe !== 'boots') cl.both(k => wear.legband(m, k, tint(c2, 0.35), 0.142, 0.104, 0.0165, MAT.CLOTH));
  }
  if (bottom === 'deri') cl.trousers(m, c2, { top: 1.0, off: 0.005, hem: 0.1, mat: MAT.LEATHER, waist: belted ? { main: shade(c2, 0.8), trim: GOLD } : undefined });
  if (bottom === 'kalem') cl.skirt(m, rig, { main: c2 }, { hem: 0.55, flare: 0.004, off: 0.008, fold: 0, tight: true });
  if (bottom === 'etek') cl.skirt(m, rig, { main: c2, trim: shade(c2, 0.8) }, { hem: 0.62, flare: 0.085, off: 0.009, pleats: 22, fold: 0.04 });
  if (bottom === 'salopet') { // dungarees with a bib
    const deep = shade(c2, 0.8), dots = ['#c94f7c', '#e3b23c', '#4aa58c', '#ce93d8', '#f0eeec'].map(hex);
    const blot = p => { for (let k = 0; k < 26; k++) { const r = n => { const v = Math.sin((k + 1) * n) * 43758.5; return v - Math.floor(v); }, q = [(r(12.9) - 0.5) * 0.34, 0.2 + r(78.2) * 0.72, r(37.7) > 0.25 ? 0.09 : -0.1]; if (Math.hypot(p[0] - q[0], p[1] - q[1], (p[2] - q[2]) * 0.4) < 0.011 + r(5.3) * 0.014) return dots[k % 5]; } return c2; };
    cl.trousers(m, s.paint ? blot : c2, { top: 1.055, off: 0.009, hem: 0.12, loose: y => 0.008 * smooth(0.85, 0.5, y) });
    cl.shell(m, { arc: [Math.PI - 0.62, Math.PI + 0.62], lo: 1.03, hi: 1.15, off: 0.0155, vs: [0, 0.4, 0.86, 0.8601, 1], nu: 14, thick: 0.004, color: (u, v) => (v > 0.86 ? deep : c2) });
    cl.shell(m, { arc: [-0.62, 0.62], lo: 1.03, hi: 1.302, off: 0.0155, us: [0, 0.05, 0.0501, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9499, 0.95, 1], vs: [0, 0.2, 0.4, 0.6, 0.8, 0.92, 0.9201, 1], thick: 0.004, lining: deep, color: (u, v) => (v > 0.92 || u < 0.0501 || u >= 0.9499 ? deep : c2) });
    cl.shell(m, { arc: [-0.3, 0.3], lo: 1.12, hi: 1.205, off: 0.02, nu: 8, vs: [0, 0.3, 0.6, 0.85, 0.8501, 1], thick: 0.003, color: (u, v) => (v > 0.85 ? deep : tint(c2, 0.08)) });
    cl.straps(m, deep, { x: 0.064, x1: 0.045, bow: 0.035, wide: 0.0125, off: 0.0165, y: 1.292, a0: 0, a1: Math.PI + 1.0 });
    cl.both(k => { wear.legband(m, k, tint(c2, 0.35), 0.17, 0.118, 0.024, MAT.CLOTH); wear.gem(m, wear.chest(k * 0.064, 1.286, 0.023), [0.0075, 0.0075, 0.0035], GOLD, () => [2, 1], MAT.METAL); });
  }

  cut('Alt giysi');

  // ---------- Tops; under a bib or a high skirt they are tucked in ----------
  const tucked = ['salopet', 'etek', 'kalem', 'kumas', 'palazzo'].includes(bottom) || fit.isSkirt(bottom), tuck = bottom === 'salopet' ? 1.03 : 1.0, rib = shade(c1, 0.82);
  if (top === 'tisort') { cl.top(m, { main: c1, trim: shade(c1, 0.88) }, { neck: 'crew', hem: tucked ? tuck : 0.955, off: tucked ? 0.007 : 0.0135 }); cl.sleeves(m, { main: c1, trim: shade(c1, 0.88) }, { to: 0.15, off: 0.0115, loose: 0.004, cuff: 0.9 }); }
  if (top === 'askili') { cl.top(m, { main: c1, trim: shade(c1, 0.85) }, { neck: 'strap', hem: bottom === 'salopet' ? 1.03 : 0.99, off: 0.006 }); cl.straps(m, shade(c1, 0.85), { off: 0.006, x: 0.078 }); }
  if (top === 'kazak') { cl.top(m, { main: c1, trim: rib }, { neck: 'crew', hem: tucked ? tuck : 0.962, off: tucked ? 0.0075 : 0.0175 }); cl.sleeves(m, { main: c1, trim: rib }, { to: 0.466, off: 0.0115, loose: 0.007, cuff: 0.88 }); wear.collar(m, { main: inside, trim: inside, inner: inside }, { gap: 0.32, top: 1.462, flare: 0.016 }); }
  if (top === 'hirka') {
    cl.top(m, { main: inside, trim: shade(inside, 0.8) }, { neck: 'v', hem: tucked ? tuck : 0.93, off: tucked ? 0.007 : 0.0095 });
    cl.jacket(m, rig, { main: c1, trim: shade(c1, 0.8), inner: shade(c1, 0.62) }, { hem: 0.78, lapel: false, neck: 0.62, waist: 0.42, low: 0.52, edge: 0.03, off: 0.021 });
  }
  if (over) {
    cl.top(m, { main: inside, trim: shade(inside, 0.9) }, { neck: s.camera ? 'crew' : 'v', hem: tucked ? tuck : 0.975, off: 0.0085 });
    cl.jacket(m, rig, { main: c1, trim: leather ? tint(shade(c1, 1.15), 0.04) : rib, inner: shade(c1, 0.6), mat: leather ? MAT.LEATHER : MAT.CLOTH }, leather ? { hem: 0.945, waist: 0.36, low: 0.42, neck: 0.78, turn: 1.18 } : { hem: 0.9, waist: 0.05, low: 0.26, neck: 0.66, turn: 1.13 });
    if (!leather) wear.gem(m, wear.chest(0.0, 1.112, 0.027), [0.0075, 0.0075, 0.004], GOLD, () => [1, 0.5, 2, 0.5], MAT.METAL);
  }

  if (top) fit.top(m, s, { c1, inside, tucked, tuck });
  cut('Üst giysi');

  // ---------- Legs and shoes ----------
  const skirted = hasSkirt(s), hose = skirted && s.tights;
  if (dress === 'doktorkost'); else if (skirted || bottom === 'sort' || fit.isSwim(dress)) { if (hose) cl.stockings(m, HOSE); else cl.bareLegs(m, skin); }
  if (s.shoe === 'sneakers') cl.sneakers(m, { main: shoe, sole: WHITE, accent: c1 });
  if (s.shoe === 'bare') cl.bareFeet(m, hose ? HOSE : skin);
  if (s.shoe === 'terlik') cl.flipFlops(m, shoe, hose ? HOSE : skin);
  if (s.shoe === 'heels') cl.heels(m, { main: shoe, skin: hose ? HOSE : skin });
  if (s.shoe === 'boots') cl.both(k => {
    const loose = dress === 'tulum' || dress === 'doktorkost' || ['salopet', 'tayt', 'deri', 'kumas', 'palazzo', 'esofman'].includes(bottom);
    if (loose) wear.shoe(m, k, { main: shoe, sole: shade(shoe, 0.5) }); else wear.boot(m, k, { main: shoe, trim: shade(shoe, 1.5), cuff: shoe, sole: shade(shoe, 0.5) }, { top: skirted ? 0.4 : bottom === 'sort' ? 0.2 : 0.25, dip: 0.01, strap: !skirted });
  });

  cut('Bacaklar ve ayakkabı');

  // ---------- Accessories ----------
  if (s.glasses) cl.glasses(m, hex('#3a2c34'), s.gap);
  if (s.hoops) cl.hoops(m, GOLD, 0.016); else if (s.studs) cl.studs(m, GOLD);
  if (s.choker) cl.choker(m, INK);
  if (s.necklace) cl.necklace(m, GOLD, over ? hex('#a3203c') : hex('#e7c26c'), dress === 'triko' || top === 'kazak' || top === 'tisort' ? { low: 1.33, off: 0.022 } : fit.SUITS[dress] || ['gomlek', 'cizgili', 'bluz', 'dugumgomlek', 'yelek', 'ipekbluz'].includes(top) ? { off: 0.019 } : dress === 'tulum' ? { off: 0.013 } : {});
  if (s.bracelet && !longSleeves) { cl.cuff(m, -1, GOLD, 0.432, 0.438); cl.cuff(m, -1, GOLD, 0.446, 0.452); }
  if (s.clip) cl.hairpins(m, hex('#7fb4f0'), 1, 0.02);
  if (s.pins) cl.hairpins(m, GOLD);
  if (s.hat !== 'none') fit.hat(m, s.hat, { c1, c2 });
  if (s.wings !== 'none') fit.wings(m, s.wings);
  if (s.beret && s.hat === 'none') cl.beret(m, hex('#6d1230'));
  if (s.camera) cl.camera(m, { main: INK, trim: SILVER });
  if (s.tools) { cl.toolBelt(m, { main: hex('#8a5a34'), trim: hex('#6b4326'), metal: GOLD }, s.hip); if (bun) cl.pencil(m, bun); }

  cut('Aksesuarlar');
  const made = m.finish(), soft = softParts(s);
  soften(made.data, soft, rig.count);
  return { ...made, parts, rig: { chains: rig.chains, first: rig.count, count: rig.count + soft.length, soft } };
}
