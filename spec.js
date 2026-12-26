// A character as one flat list of choices ("spec"). The studio edits it, person.js sculpts it.
// expand() makes a spec out of a story character's look (traits, colours, outfit).
import { clamp } from './engine/math.js';
import { BOTTOMS, HATS, SUITS, TOPS, WINGS, preset } from './outfits.js';

const range = (min, max, def) => ({ kind: 'range', min, max, def }), pick = (def, options) => ({ kind: 'pick', def, options }), color = (def, swatches) => ({ kind: 'color', def, swatches }), flag = () => ({ kind: 'flag', def: false });
export const SKINS = ['#fbe6dc', '#f6d5c1', '#e0b48c', '#d59c74', '#a86f4c', '#7d4d36'];
export const HAIRS = ['#2b2632', '#5d3b29', '#7d3323', '#a63e28', '#dfb972', '#e3dccf', '#e58cab', '#4668b5', '#7a55ab'];
export const EYES = ['#8a5230', '#c98524', '#8f7a35', '#3f9468', '#3f7fc8', '#7f8c9c', '#7a55ab'];

// Shapes are starting points: choosing one sets the sliders below it
export const SHAPES = {
  Oval: {}, Round: { jaw: 1.14, chin: -0.0085, chinW: 3.3, corner: 0.007, cheek: 1.18 }, Heart: { jaw: 0.9, chin: 0, chinW: 0.7, cheek: 1.12 },
  Square: { jaw: 1.15, chin: -0.002, chinW: 3, corner: 0.016, cheek: 1 }, Diamond: { jaw: 0.88, chin: 0.004, chinW: 1.3, cheek: 1.22 }, Long: { jaw: 0.95, chin: 0.0095, chinW: 2, corner: 0.009, cheek: 0.97, mouthY: -0.0025 },
};
const PLAIN = { jaw: 1, chin: 0, chinW: 1.7, corner: 0.003, cheek: 1, mouthY: 0 };
export const shapeOf = name => ({ ...PLAIN, ...SHAPES[name] });

const suits = (k, group) => Object.entries(SUITS).filter(([, o]) => (o.k || 0) === k).map(([id, o]) => [id, o.n, group]);
// tab -> [field, label, type]; a third entry in an option starts a group
export const FIELDS = {
  Yüz: [
    ['shape', 'Yüz şekli', pick('Oval', [['Oval', 'Oval'], ['Round', 'Yuvarlak'], ['Heart', 'Kalp'], ['Square', 'Kare'], ['Diamond', 'Elmas'], ['Long', 'Uzun']])],
    ['jaw', 'Çene genişliği', range(0.84, 1.2, 1)], ['corner', 'Çene köşesi', range(0, 0.02, 0.003)], ['chin', 'Çene uzunluğu', range(-0.01, 0.011, 0)], ['chinW', 'Çene ucu', range(0.5, 3.8, 1.7)], ['cheek', 'Elmacık', range(0.85, 1.3, 1)], ['nose', 'Burun', range(0.6, 1.5, 1)],
    ['skin', 'Ten', color('#f6d5c1', SKINS)], ['eye', 'Göz rengi', color('#8a5230', EYES)],
    ['eyeS', 'Göz boyu', range(0.86, 1.12, 1)], ['eyeH', 'Göz açıklığı', range(0.8, 1.1, 0.96)], ['tilt', 'Göz eğimi', range(-0.12, 0.13, 0.02)], ['gap', 'Göz aralığı', range(-0.0025, 0.0035, 0)],
    ['arch', 'Kaş kavsi', range(-0.003, 0.0035, 0)], ['browW', 'Kaş kalınlığı', range(-0.001, 0.0018, 0.0002)],
    ['mouthW', 'Ağız genişliği', range(0.8, 1.3, 1)], ['lips', 'Dudak dolgunluğu', range(0.7, 1.5, 1)], ['mouthY', 'Ağız yeri', range(-0.005, 0.004, 0)], ['smile', 'Gülümseme', range(-0.3, 1.8, 0.6)], ['smirk', 'Yarım gülüş', flag()],
    ['makeup', 'Makyaj', pick('light', [['none', 'Yok'], ['light', 'Hafif'], ['heavy', 'Belirgin']])], ['freckles', 'Çil', flag()], ['mole', 'Ben', flag()],
  ],
  Vücut: [
    ['bust', 'Göğüs', range(0.8, 1.28, 1)], ['bustY', 'Göğüs yüksekliği', range(-0.02, 0.016, 0)], ['waist', 'Bel', range(0.88, 1.16, 1)], ['hip', 'Kalça', range(0.85, 1.26, 1)], ['thigh', 'Bacak', range(0.86, 1.2, 1)], ['height', 'Boy', range(0.92, 1.08, 1)], ['flex', 'Beden fiziği (genel)', range(0, 1.5, 1)], ['flexBust', 'Göğüs esnemesi', range(0, 1.5, 1)], ['flexHip', 'Kalça esnemesi', range(0, 1.5, 1)], ['flexThigh', 'Bacak esnemesi', range(0, 1.5, 1)], ['flexBelly', 'Karın esnemesi', range(0, 1.5, 1)],
    ['pose', 'Duruş', pick('hip', [['idle', 'Rahat'], ['hip', 'Sağ el belde'], ['hipLeft', 'Sol el belde'], ['clasp', 'Eller önde']])],
  ],
  Saç: [
    ['style', 'Model', pick('loose', [['loose', 'Açık'], ['curly', 'Kıvırcık'], ['half', 'Yarım toplu'], ['pony', 'At kuyruğu'], ['bun', 'Topuz'], ['messy', 'Dağınık topuz'], ['pixie', 'Kısa']])],
    ['front', 'Kâkül', pick('swept', [['swept', 'Yana dökük'], ['straight', 'Düz'], ['curtain', 'Perde'], ['side', 'Yandan'], ['sleek', 'Taranmış']])],
    ['hair', 'Renk', color('#5d3b29', HAIRS)], ['len', 'Uzunluk', range(-0.16, 0.16, 0)], ['curl', 'Dalga', range(0.2, 2.8, 1)], ['streaks', 'Renkli tutam', flag()], ['streakC', 'Tutam rengi', color('#7f98bd', HAIRS)],
  ],
  Kıyafet: [
    ['dress', 'Tek parça', pick('none', [['none', 'Yok'], ['minielbise', 'Askılı elbise'], ['triko', 'Triko elbise'], ['tulum', 'Tulum'], ...suits(0), ...suits(2, 'Plaj'), ...suits(1, 'Kostüm')])],
    ['top', 'Üst', pick('tisort', [['tisort', 'Tişört'], ['askili', 'Askılı bluz'], ['kazak', 'Kazak'], ['hirka', 'Hırka'], ['blazer', 'Blazer'], ['dericeket', 'Deri ceket'], ...TOPS])],
    ['bottom', 'Alt', pick('kot', [['kot', 'Kot pantolon'], ['tayt', 'Tayt'], ['deri', 'Deri pantolon'], ['etek', 'Pileli etek'], ['kalem', 'Kalem etek'], ['salopet', 'Salopet'], ...BOTTOMS])],
    ['shoe', 'Ayakkabı', pick('sneakers', [['sneakers', 'Spor'], ['heels', 'Topuklu'], ['boots', 'Bot'], ['terlik', 'Parmak arası terlik'], ['bare', 'Çıplak ayak']])],
    ['topC', 'Üst / elbise rengi', color('#c2185b')], ['bottomC', 'Alt / ikinci renk', color('#4f70a0')], ['innerC', 'İç bluz rengi', color('#f0eeec')], ['shoeC', 'Ayakkabı rengi', color('#24222a')], ['tights', 'Külotlu çorap', flag()],
  ],
  Aksesuar: [
    ['hat', 'Şapka', pick('none', [['none', 'Yok'], ...HATS])], ['wings', 'Kanat', pick('none', [['none', 'Yok'], ...WINGS])],
    ['glasses', 'Gözlük', flag()], ['hoops', 'Halka küpe', flag()], ['studs', 'Küçük küpe', flag()], ['necklace', 'Kolye', flag()], ['choker', 'Tasma kolye', flag()], ['bracelet', 'Bilezik', flag()], ['clip', 'Mavi toka', flag()], ['pins', 'Altın tokalar', flag()],
    ['ribbon', 'Kurdele (yarım toplu saç)', flag()], ['beret', 'Bere', flag()], ['camera', 'Fotoğraf makinesi', flag()], ['tools', 'Alet kemeri', flag()], ['paint', 'Boya lekeleri (salopet)', flag()],
  ],
};
const ALL = Object.values(FIELDS).flat();
export const defaults = () => Object.fromEntries(ALL.map(([k, , f]) => [k, f.def]));
// Keeps only known fields with sane values; used for stored and imported characters
export function clean(raw) {
  const out = {};
  for (const [k, , f] of ALL) {
    const v = raw?.[k];
    out[k] = f.kind === 'range' ? (Number.isFinite(v) ? clamp(v, f.min, f.max) : f.def) : f.kind === 'flag' ? v === true : f.kind === 'color' ? (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : f.def) : f.options.some(([o]) => o === v) ? v : f.def;
  }
  return out;
}
export function random() {
  const out = {}, of = a => a[Math.floor(Math.random() * a.length)], CLOTH = ['#c2185b', '#1565c0', '#37474f', '#d32f2f', '#6a1b9a', '#2e7d5b', '#c98a2b', '#efe6da', '#24222a', '#7a4b2c', '#e58cab', '#5b77a6'];
  for (const [k, , f] of ALL) out[k] = f.kind === 'range' ? f.def + ((Math.random() + Math.random()) / 2 - 0.5) * (f.max - f.min) * 0.8 : f.kind === 'pick' ? of(f.options)[0] : f.kind === 'flag' ? Math.random() < 0.16 : of(f.swatches || CLOTH);
  if (Math.random() < 0.65) { out.dress = 'none'; out.hair = of(HAIRS.slice(0, 6)); }
  Object.assign(out, shapeOf(out.shape), { hat: 'none', wings: 'none' }, preset(out.dress, {}, ''), { smile: Math.max(0.1, out.smile), camera: false, tools: false, flex: 1, flexBust: 1, flexHip: 1, flexThigh: 1, flexBelly: 1 });
  return clean(out);
}

// ---------- Story characters ----------

const SKIN = { Pale: 0, Fair: 1, Light: 1, Olive: 2, Tan: 3, Brown: 4, Dark: 5 }, EYE = { Brown: 0, Honey: 1, Hazel: 2, Green: 3, Blue: 4, Gray: 5 }, HAIR = { Black: 0, Brown: 1, Auburn: 2, Red: 3, Blonde: 4, Platinum: 5, Pink: 6, Blue: 7, Purple: 8 };
// Things the traits do not say; from the characters' own texts
const EXTRA = {
  marte: { front: 'side', pose: 'hip', smile: 1.1, innerC: '#e9f1f0', shoeC: '#e9e2e0', jaw: 1.03, cheek: 1.08, eyeS: 0.97 },
  salma: { front: 'side', pose: 'clasp', smile: 0.2, eyeS: 0.95, nose: 1.15 },
  elisa: { front: 'curtain', pose: 'clasp', smile: 0.35, shoeC: '#dfe8f2', eyeS: 1.05 },
  leire: { front: 'side', pose: 'hip', smile: 1.5, mouthW: 1.12 },
  may: { front: 'curtain', pose: 'idle', smile: 0.4, paint: true, bottomC: '#5b77a6', topC: '#ce93d8', shoeC: '#6b4a8c', jaw: 0.95, chin: -0.004, chinW: 1.35, gap: 0.0016, eyeS: 1.03 },
  clara: { front: 'side', pose: 'hip', smile: 0.5, smirk: true, camera: true, top: 'dericeket', topC: '#24222a', innerC: '#b9bec6', bottomC: '#455a64', eyeS: 0.93 },
  viola: { pose: 'clasp', smile: 0.9, beret: true, shoeC: '#4b2a2a' },
  liberta: { front: 'curtain', pose: 'hip', smile: 0.8, tools: true, shoeC: '#7a4b2c', eyeS: 0.93, nose: 1.2 },
  alisa: { front: 'swept', pose: 'hipLeft', smile: 0.9, smirk: true, top: 'dericeket', topC: '#24222a', innerC: '#6d1027', jaw: 0.96, chin: 0.004, chinW: 0.95, cheek: 1.1, eyeS: 0.97 },
};
export function expand(id, look) {
  const t = {}, has = n => look.traits.includes(n), o = look.outfit, [c1, c2] = look.colors, x = EXTRA[id] || {};
  for (const s of look.traits) { const i = s.indexOf(': '); if (i > 0) t[s.slice(0, i)] = s.slice(i + 2); }
  const body = { Hourglass: { hip: 1.03, waist: 0.95, thigh: 1.03 }, Petite: { hip: 0.96, waist: 0.96, thigh: 0.95 }, Athletic: { hip: 0.98, waist: 1.02, thigh: 1.03 }, Toned: { hip: 0.99, waist: 0.98 } }[t['Body Type']] || {}, w = { Thin: 0.97, Curvy: 1.03 }[t.Weight] || 1;
  const shape = SHAPES[t['Face Shape']] ? t['Face Shape'] : 'Oval', f = shapeOf(shape);
  if (t.Cheekbones === 'High') f.cheek += 0.06;
  if (t.Chin === 'Pointed') { f.chinW -= 0.7; f.chin += 0.004; }
  const bottom = o.alt || 'kot', denim = '#4f70a0';
  return clean({
    ...defaults(), shape, ...f, nose: { Button: 0.8, Small: 0.75 }[t.Nose] || 1, skin: SKINS[SKIN[t['Skin Tone']] ?? 1], eye: EYES[EYE[t['Eye Color']] ?? 0],
    tilt: { Upturned: 0.1, Almond: 0.04, Downturned: -0.09 }[t['Eye Shape']] || 0, eyeH: { Round: 1.06, Hooded: 0.86, Almond: 0.93, Upturned: 0.93 }[t['Eye Shape']] || 0.97, arch: { Arched: 0.0024, Straight: -0.0022 }[t.Brows] || 0, browW: { Thick: 0.0014, Thin: -0.0008 }[t.Brows] || 0.0002,
    lips: { Thin: 0.78, Full: 1.25, Plump: 1.42 }[t['Lip Shape']] || 1, mouthW: { Wide: 1.2, Thin: 0.95 }[t['Lip Shape']] || 1, makeup: has('Heavy Makeup') ? 'heavy' : has('Light Makeup') ? 'light' : 'none', freckles: has('Freckles'), mole: has('Beauty Mark'),
    bust: { 70: 0.9, 75: 0.94, 80: 0.99, 85: 1.06, 90: 1.12, 95: 1.17 }[t['Boob Size']] || 1, waist: (body.waist || 1) * w, hip: (body.hip || 1) * ({ S: 0.96, M: 1, 'M/L': 1.02, L: 1.04, XL: 1.08 }[t['Butt Size']] || 1), thigh: (body.thigh || 1) * w, height: { Short: 0.945, Tall: 1.045 }[t.Height] || 1,
    style: t['Hair Length'] === 'Pixie' ? 'pixie' : t.Hairstyle === 'Loose' && t['Hair Texture'] === 'Curly' ? 'curly' : { Bun: 'bun', 'Messy Bun': 'messy', Ponytail: 'pony', 'Half-up': 'half' }[t.Hairstyle] || 'loose', front: 'curtain', hair: HAIRS[HAIR[t['Hair Color']] ?? 1], curl: { Straight: 0.5, Wavy: 1.9, Curly: 2.4 }[t['Hair Texture']] || 1, streaks: has('Hair Dye: Streaks'),
    dress: o.elbise || 'none', top: o.ust || 'tisort', bottom, shoe: o.shoe, topC: c1, bottomC: { kot: denim, deri: '#24222a' }[o.elbise ? '' : bottom] || c2, innerC: '#f0eeec', shoeC: o.shoe === 'heels' && o.elbise ? c1 : '#24222a', tights: o.alt === 'kalem' || o.elbise === 'triko',
    glasses: has('Glasses'), hoops: has('Hoop Earrings'), studs: has('Earrings'), necklace: has('Necklace'), choker: !!o.tasma, bracelet: has('Bracelet'), clip: has('Hair Clip'), pins: has('Hairpins'), ribbon: has('Hair Ribbon'), ...x,
  });
}
