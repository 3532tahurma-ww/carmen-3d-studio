// Writes a character as .glb: skinned mesh, skeleton, painted face and looping movements.
import { add, clamp, lerp, norm, qconj, qmul, qrot, sub } from './engine/math.js';
import { MAT, VERTEX, hex } from './engine/sculpt.js';
import { B, BONES } from './engine/body.js';
import { Actor } from './engine/actor.js';
import { ROUND } from './engine/moves.js';

const FPS = 30, lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const FINISH = { [MAT.SKIN]: ['Skin', 0.85, 0], [MAT.CLOTH]: ['Cloth', 0.92, 0], [MAT.HAIR]: ['Hair', 0.5, 0], [MAT.METAL]: ['Metal', 0.3, 1], [MAT.FACE]: ['Head', 0.85, 0], [MAT.GEM]: ['Gem', 0.15, 0], [MAT.LEATHER]: ['Leather', 0.42, 0], face: ['Face', 0.85, 0] };
// act: gesture, speed: m/s, round: seconds until it repeats, before: seconds to settle first
const MOVES = {
  Idle: { speed: 0, round: 1 / 0.24, before: 10.6 }, Walk: { speed: 1.35, round: 1.17 / 1.35, before: 4 }, Run: { speed: 4.6, round: 2.4 / 4.6, before: 4 },
  Pose: { speed: 0, round: 5, before: 5 },
  ...Object.fromEntries(['wave', 'sit', 'bend', 'curtsy', 'dance', 'spin', 'think', 'hair'].map(act => [act[0].toUpperCase() + act.slice(1), { act, speed: 0, round: ROUND[act], before: ROUND[act] }])),
};
const sided = name => name.replace(/([LR])$/, '_$1');

function joints(rig) {
  const out = BONES.map(([name, parent]) => ({ name: sided(name), parent: parent ? B[parent] : -1 }));
  for (const c of rig.chains) for (let i = 0; i < c.points.length - 1; i++) out[c.first + i] = { name: `${c.name}_${i + 1}`, parent: i ? c.first + i - 1 : B[c.parent], moves: !i && c.parent === 'hips' };
  rig.soft.forEach((p, k) => { out[rig.first + k] = { name: sided(p.name), parent: B[p.parent], moves: true }; });
  out[0].moves = true;
  return out;
}

function blend(a, b, t) {
  const turn = a.length === 4, s = turn && a.reduce((n, v, i) => n + v * b[i], 0) < 0 ? -1 : 1, o = a.map((v, i) => lerp(v, b[i] * s, t));
  if (!turn) return o;
  const l = Math.hypot(...o); return o.map(v => v / l);
}
// One round of a movement as local joint turns; its end fades into its beginning, so that it repeats without a jolt
function record(rig, spec, J, { act, speed, round, before }) {
  const a = new Actor(rig.chains, rig.count, 1, rig.soft, spec.flex), n = Math.round(round * FPS), dt = round / n / 2, fade = Math.min(10, n - 2), seen = [];
  a.tune = rig.tune || {};
  let t = 0;
  const step = () => { a.update(dt, { x: 0, y: 0, z: 0, yaw: 0, mode: 'ground', speed, vy: 0, act: act ? { name: act, t: t / round % 1 } : null }); t += dt; };
  for (let k = Math.round(before / dt); k > 0; k--) step();
  for (let k = 0; k <= n + fade; k++) {
    step(); step();
    seen.push(J.map(({ parent: p, moves }, i) => (p < 0 ? { r: a.rot[i], t: a.pos[i] } : { r: qmul(qconj(a.rot[p]), a.rot[i]), t: moves ? qrot(qconj(a.rot[p]), sub(a.pos[i], a.pos[p])) : null })));
  }
  const keys = Array.from({ length: n + 1 }, (_, k) => {
    const now = seen[fade + k], u = (k - n + fade) / fade;
    return u <= 0 ? now.map(v => ({ ...v })) : now.map((v, i) => { const o = seen[k - n + fade][i]; return { r: blend(v.r, o.r, u), t: v.t && blend(v.t, o.t, u) }; });
  });
  // Neighbouring keys take the short way round
  for (let k = 1; k <= n; k++) keys[k].forEach((v, i) => { const p = keys[k - 1][i].r; if (p.reduce((s, c, j) => s + c * v.r[j], 0) < 0) v.r = v.r.map(c => -c); });
  return keys;
}

// geo: { data, index, rig } from person.js, png: the painted face, run: false for skirts
// maker: who she is ({ n, age, role, about, col }); goes into the file with the spec and the physics settings, so that it can be opened here as the same figure
// moves: movements made in the animation editor, [[clip name, label]], written after the ready ones
export function pack({ data, index, rig }, spec, png, name, { run = true, maker = {}, moves = [] } = {}) {
  const parts = [], bufferViews = [], accessors = [], TYPE = { Float32Array: 5126, Uint32Array: 5125, Uint16Array: 5123, Uint8Array: 5121 };
  let size = 0;
  const view = (a, target) => {
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: b.length, ...(target && { target }) }); parts.push([size, b]); size = Math.ceil((size + b.length) / 4) * 4;
    return bufferViews.length - 1;
  };
  const put = (a, type, wide, { target, normalized, bounds } = {}) => {
    const o = { bufferView: view(a, target), componentType: TYPE[a.constructor.name], count: a.length / wide, type, ...(normalized && { normalized }) };
    if (bounds) { o.min = Array(wide).fill(Infinity); o.max = Array(wide).fill(-Infinity); a.forEach((v, i) => { o.min[i % wide] = Math.min(o.min[i % wide], v); o.max[i % wide] = Math.max(o.max[i % wide], v); }); }
    return accessors.push(o) - 1;
  };

  // ---------- Mesh: one part per material ----------
  const n = data.length / VERTEX, P = new Float32Array(n * 3), N = new Float32Array(n * 3), T = new Float32Array(n * 2), C = new Uint16Array(n * 4), JO = new Uint8Array(n * 4), WE = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * VERTEX, p = [data[o], data[o + 1], data[o + 2]], m = norm([data[o + 3], data[o + 4], data[o + 5]]);
    P.set(p, i * 3); N.set(Math.hypot(...m) > 0.5 ? m : [0, 1, 0], i * 3); T.set([p[0] / 0.2 + 0.5, (1.605 - p[1]) / 0.2 + 0.5], i * 2);
    for (let k = 0; k < 3; k++) C[i * 4 + k] = Math.round(lin(clamp(data[o + 8 + k])) * 65535);
    C[i * 4 + 3] = 65535;
    let s = 0; for (let k = 0; k < 4; k++) s += data[o + 16 + k];
    for (let k = 0; k < 4; k++) { const w = data[o + 16 + k] / s; WE[i * 4 + k] = w; JO[i * 4 + k] = w > 0 ? data[o + 12 + k] : 0; }
  }
  const lists = {};
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]], mat = data[t[0] * VERTEX + 11];
    (lists[mat === MAT.FACE && t.every(v => P[v * 3 + 2] > 0) ? 'face' : mat] ||= []).push(...t);
  }
  const V = { target: 34962 }, COLOR_0 = put(C, 'VEC4', 4, { ...V, normalized: true }), TEXCOORD_0 = put(T, 'VEC2', 2, V), materials = [];
  const attributes = { POSITION: put(P, 'VEC3', 3, { ...V, bounds: true }), NORMAL: put(N, 'VEC3', 3, V), JOINTS_0: put(JO, 'VEC4', 4, V), WEIGHTS_0: put(WE, 'VEC4', 4, V) };
  const primitives = Object.entries(lists).map(([k, list]) => {
    const [label, roughnessFactor, metallicFactor] = FINISH[k], face = k === 'face';
    materials.push({ name: label, doubleSided: true, pbrMetallicRoughness: { roughnessFactor, metallicFactor, ...(face && { baseColorTexture: { index: 0 } }) } });
    return { attributes: { ...attributes, ...(face ? { TEXCOORD_0 } : { COLOR_0 }) }, indices: put(new Uint32Array(list), 'SCALAR', 1, { target: 34963 }), material: materials.length - 1 };
  });

  // ---------- Skeleton: node 0 holds the height, then the joints, the mesh comes last ----------
  const J = joints(rig), { rest } = new Actor(rig.chains, rig.count, 1, rig.soft), size3 = [spec.height, spec.height, spec.height];
  const kids = p => { const l = J.flatMap((j, i) => (j.parent === p ? [i + 1] : [])); return l.length ? { children: l } : {}; };
  const nodes = [{ name: 'Armature', scale: size3, ...kids(-1) }, ...J.map((j, i) => ({ name: j.name, translation: j.parent < 0 ? rest[i] : sub(rest[i], rest[j.parent]), ...kids(i) })), { name, mesh: 0, skin: 0 }];
  const inverse = new Float32Array(J.length * 16); rest.forEach((r, i) => inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -r[0], -r[1], -r[2], 1], i * 16));

  // ---------- Movements ----------
  const own = [], taken = new Set(Object.keys(MOVES));
  for (const [act, label] of moves) { if (!ROUND[act]) continue; let l = label, n = 2; while (taken.has(l)) l = `${label} ${n++}`; taken.add(l); own.push([l, { act, speed: 0, round: ROUND[act], before: ROUND[act] }]); }
  const animations = [...Object.entries(MOVES).filter(([k]) => (k !== 'Run' || run) && (k !== 'Pose' || spec.pose !== 'idle')), ...own].map(([label, m]) => {
    const keys = record(rig, spec, J, label === 'Pose' ? { ...m, act: spec.pose } : m), input = put(new Float32Array(keys.map((_, k) => k / (keys.length - 1) * m.round)), 'SCALAR', 1, { bounds: true }), samplers = [], channels = [];
    const track = (node, path, a, type, wide) => { samplers.push({ input, output: put(new Float32Array(a), type, wide), interpolation: 'LINEAR' }); channels.push({ sampler: samplers.length - 1, target: { node, path } }); };
    J.forEach((j, i) => {
      track(i + 1, 'rotation', keys.flatMap(k => k[i].r), 'VEC4', 4);
      if (j.moves) track(i + 1, 'translation', keys.flatMap(k => k[i].t), 'VEC3', 3);
    });
    return { name: label, samplers, channels };
  });

  const skins = [{ joints: J.map((_, i) => i + 1), inverseBindMatrices: put(inverse, 'MAT4', 16), skeleton: 1 }], images = [{ name: 'Face', mimeType: 'image/png', bufferView: view(png) }];
  const bin = new Uint8Array(size); for (const [at, b] of parts) bin.set(b, at);
  const json = {
    asset: { version: '2.0', generator: GENERATOR, extras: { carmen3d: { ...maker, spec, tune: rig.tune || {}, print: print(bin) } } }, scene: 0, scenes: [{ nodes: [0, nodes.length - 1] }], nodes, meshes: [{ name, primitives }], skins,
    materials, textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], images, animations, accessors, bufferViews, buffers: [{ byteLength: size }],
  };
  const text = new TextEncoder().encode(JSON.stringify(json)), room = Math.ceil(text.length / 4) * 4, out = new Uint8Array(28 + room + size), d = new DataView(out.buffer);
  [0x46546c67, 2, out.length, room, 0x4e4f534a].forEach((v, i) => d.setUint32(i * 4, v, true));
  out.fill(32, 20, 20 + room); out.set(text, 20); d.setUint32(20 + room, size, true); d.setUint32(24 + room, 0x004e4942, true);
  out.set(bin, 28 + room);
  return out;
}

// Tells whether the geometry in a file is still the one that was written
const GENERATOR = 'Carmen 3D Studio';
function print(bin) { const w = new Uint32Array(bin.buffer, bin.byteOffset, bin.byteLength >> 2); let h = 0x811c9dc5; for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w[i], 0x01000193); return `${bin.byteLength}-${(h >>> 0).toString(16)}`; }
// What pack() wrote about the figure: { n, …, spec, tune }. null: a file from elsewhere, or changed since; { old: true }: ours, from before this was written
export async function recipe(file) {
  try {
    const head = new DataView(await file.slice(0, 20).arrayBuffer()), room = head.getUint32(12, true), { asset } = JSON.parse(await file.slice(20, 20 + room).text());
    if (asset?.generator !== GENERATOR) return null;
    const made = asset.extras?.carmen3d; if (!made?.spec) return { old: true };
    return print(new Uint8Array(await file.slice(28 + room).arrayBuffer())) === made.print ? made : null;
  } catch { return null; }
}

// The first painted expression laid over the skin colour, as the shader does it
export async function facePng(faces, size, skin) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), S = hex(skin).map(v => v ** 2.2);
  for (let i = 0; i < size * size * 4; i += 4) {
    const a = faces[i + 3] / 255;
    for (let k = 0; k < 3; k++) img.data[i + k] = 255 * (S[k] * (1 - a) + clamp(faces[i + k] / 255 / Math.max(a, 0.001)) ** 2.2 * a) ** (1 / 2.2);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer());
}
