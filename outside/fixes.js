// Mends faults of a model from outside by hand, in an area of the surface: skin weights that tear (smooth), skin that follows the wrong bone (bind),
// shapes that stick out or sink (move, push). Every fix starts again from the file, so they can be changed and taken back at any time.
// Areas are in model space here; the bone panel speaks cm.
import * as THREE from 'three';
import { meshes } from './core.js';

const smooth = THREE.MathUtils.smoothstep, v = new THREE.Vector3(), w3 = new THREE.Matrix3(), m4 = new THREE.Matrix4();
// How much of a fix a point at this distance gets: d is 0 in the middle, 1 on the edge of the area
const fall = d => (d >= 1 ? 0 : 1 - smooth(d, 0.5, 1));

export class Fixes {
  // flesh: whose untouched weights are the start for the soft parts
  constructor(root, body, flesh) {
    Object.assign(this, { root, body, flesh });
    const seen = new Set(); this.meshes = meshes(root).filter(m => m.isSkinnedMesh && m.name !== 'line' && !seen.has(m.geometry) && seen.add(m.geometry));
    // The file as it came: positions, normals, weights (before the soft parts took their share)
    this.first = new Map(this.meshes.map(({ geometry: g }) => {
      const { position, normal, skinIndex, skinWeight } = g.attributes, raw = flesh?.raw.get(g);
      return [g, { position: position.array.slice(), normal: normal?.array.slice(), index: (raw?.index || skinIndex).array.slice(), weight: (raw?.weight || skinWeight).array.slice() }];
    }));
    this.touched = false;
  }
  // Rest-pose matrices of a mesh: bind space -> model space, one per bone
  mats(m) { const { skeleton: sk, bindMatrix } = m; return sk.bones.map((b, i) => (this.body.place.get(b) || b.matrixWorld).clone().multiply(sk.boneInverses[i]).multiply(bindMatrix)); }
  // Where a vertex lies in the rest pose, in model space, from given arrays
  where(mats, pos, idx, wt, i, out) {
    out.set(0, 0, 0); let all = 0;
    for (let j = 0; j < 4; j++) { const w = wt[i * 4 + j]; if (!w || !mats[idx[i * 4 + j]]) continue; out.addScaledVector(v.fromArray(pos, i * 3).applyMatrix4(mats[idx[i * 4 + j]]), w); all += w; }
    return all ? out.divideScalar(all) : out.fromArray(pos, i * 3);
  }
  // The points a fix reaches, for the bone panel: { points (model space), weights }
  zone(fix) {
    const points = [], weights = [], p = new THREE.Vector3();
    for (const m of this.meshes) {
      if (fix.part && m.userData.label !== fix.part) continue;
      const { position, skinIndex, skinWeight } = m.geometry.attributes, mats = this.mats(m);
      for (let i = 0; i < position.count; i++) { const d = this.dist(fix, this.where(mats, position.array, skinIndex.array, skinWeight.array, i, p)); if (d < 1) { points.push(p.x, p.y, p.z); weights.push(fall(d) * fix.power); } }
    }
    return { points, weights };
  }
  dist({ c, r }, p) { return Math.hypot((p.x - c.x) / r.x, (p.y - c.y) / r.y, (p.z - c.z) / r.z); }

  // fixes: [{ tool: smooth | bind | move | push, c, r (Vector3), power 0-1, part (label or ''), bone (name), by (Vector3, model units), on }]
  apply(fixes) {
    const list = fixes.filter(f => f.on !== false);
    if (!list.length && !this.touched) return;
    this.touched = list.length > 0;
    for (const m of this.meshes) {
      const g = m.geometry, f0 = this.first.get(g), pos = f0.position.slice(), nor = f0.normal?.slice(), idx = f0.index.slice(), wt = f0.weight.slice(), n = pos.length / 3, mats = this.mats(m), sk = m.skeleton;
      const mine = list.filter(f => !f.part || m.userData.label === f.part);
      if (mine.length) {
        const at = new Float32Array(n * 3), p = new THREE.Vector3(); for (let i = 0; i < n; i++) { this.where(mats, pos, idx, wt, i, p); at[i * 3] = p.x; at[i * 3 + 1] = p.y; at[i * 3 + 2] = p.z; }
        for (const f of mine) this[f.tool]?.(f, { m, g, sk, pos, nor, idx, wt, n, at, mats });
      }
      const { position, normal } = g.attributes;
      position.array.set(pos); position.needsUpdate = true; if (normal && nor) { normal.array.set(nor); normal.needsUpdate = true; }
      g.computeBoundingSphere();
      const index = new THREE.BufferAttribute(Uint16Array.from(idx), 4), weight = new THREE.BufferAttribute(Float32Array.from(wt), 4);
      g.setAttribute('skinIndex', index).setAttribute('skinWeight', weight);
      if (this.flesh?.raw.has(g)) this.flesh.raw.set(g, { index, weight });
    }
  }
  // The points of an area with how much they get: [[i, amount]]
  reach(f, { at, n }) { const out = [], p = new THREE.Vector3(); for (let i = 0; i < n; i++) { const a = fall(this.dist(f, p.fromArray(at, i * 3))) * f.power; if (a > 1e-3) out.push([i, a]); } return out; }
  // Writes the four strongest of a vertex's weights back, summing to one
  put(idx, wt, i, map) {
    const best = [...map].filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((s, e) => s + e[1], 0) || 1;
    for (let j = 0; j < 4; j++) { idx[i * 4 + j] = best[j]?.[0] ?? 0; wt[i * 4 + j] = best[j] ? best[j][1] / all : 0; }
  }
  weights(idx, wt, i) { const map = new Map(); for (let j = 0; j < 4; j++) { const w = wt[i * 4 + j]; if (w > 0) map.set(idx[i * 4 + j], (map.get(idx[i * 4 + j]) || 0) + w); } return map; }

  // Each weight becomes the mean of its neighbours', over and over: torn or spiky places run smooth
  smooth(f, s) {
    const { pos, idx, wt, g } = s, hit = this.reach(f, s); if (!hit.length) return;
    // Points at one place are one point (seams split them)
    const key = i => `${Math.round(pos[i * 3] * 1e5)},${Math.round(pos[i * 3 + 1] * 1e5)},${Math.round(pos[i * 3 + 2] * 1e5)}`, group = new Map(), of = new Int32Array(s.n).fill(-1);
    for (let i = 0; i < s.n; i++) { const k = key(i); if (!group.has(k)) group.set(k, group.size); of[i] = group.get(k); }
    const near = new Map(), inside = new Set(hit.map(([i]) => of[i])), tri = g.index ? g.index.array : null, count = tri ? tri.length : s.n;
    for (let t = 0; t < count; t += 3) {
      const a = of[tri ? tri[t] : t], b = of[tri ? tri[t + 1] : t + 1], c = of[tri ? tri[t + 2] : t + 2];
      for (const [x, y] of [[a, b], [b, c], [c, a]]) { if (inside.has(x)) (near.get(x) || near.set(x, new Set()).get(x)).add(y); if (inside.has(y)) (near.get(y) || near.set(y, new Set()).get(y)).add(x); }
    }
    const first = new Map(); for (let i = 0; i < s.n; i++) if (!first.has(of[i])) first.set(of[i], i);
    const amount = new Map(hit.map(([i, a]) => [of[i], a])), now = new Map([...near.keys(), ...[...near.values()].flatMap(x => [...x])].map(k => [k, this.weights(idx, wt, first.get(k))]));
    for (let round = 0, rounds = Math.round(3 + 9 * f.power); round < rounds; round++) {
      const next = new Map();
      for (const [k, list] of near) {
        const mean = new Map(now.get(k)); for (const o of list) for (const [b, w] of now.get(o)) mean.set(b, (mean.get(b) || 0) + w);
        const a = Math.min(1, (amount.get(k) || 0) / f.power), mix = new Map(); for (const b of new Set([...now.get(k).keys(), ...mean.keys()])) mix.set(b, (now.get(k).get(b) || 0) * (1 - a) + (mean.get(b) || 0) / (list.size + 1) * a);
        next.set(k, mix);
      }
      for (const [k, map] of next) now.set(k, map);
    }
    for (let i = 0; i < s.n; i++) if (near.has(of[i])) this.put(idx, wt, i, now.get(of[i]));
  }
  // The area follows one bone (added to the skin if it was not in it)
  bind(f, s) {
    const { sk, idx, wt } = s, bone = this.body.bones[f.bone] || sk.bones.find(b => b.name === f.bone); if (!bone) return;
    let b = sk.bones.indexOf(bone);
    if (b < 0) { b = sk.bones.length; sk.bones.push(bone); sk.boneInverses.push(this.body.place.get(bone).clone().invert().multiply(this.body.place.get(sk.bones[0]) || sk.bones[0].matrixWorld).multiply(sk.boneInverses[0])); sk.boneTexture?.dispose(); sk.boneTexture = null; sk.init(); s.mats.push(null); }
    for (const [i, a] of this.reach(f, s)) { const map = this.weights(idx, wt, i); for (const [k, w] of map) map.set(k, w * (1 - a)); map.set(b, (map.get(b) || 0) + a); this.put(idx, wt, i, map); }
  }
  // The shape moves by `by` in the rest pose
  move(f, s) { for (const [i, a] of this.reach(f, s)) this.shift(s, i, v.copy(f.by).multiplyScalar(a)); }
  // The surface goes in (by.x < 0) or out along its own normal
  push(f, s) {
    if (!s.nor) return;
    const n = new THREE.Vector3();
    for (const [i, a] of this.reach(f, s)) { this.local(s, i); n.fromArray(s.nor, i * 3).applyMatrix3(w3.getNormalMatrix(m4)).normalize(); this.shift(s, i, n.multiplyScalar(f.by.x * a)); }
  }
  // The rest-pose matrix of one vertex, weights mixed (into m4)
  local({ mats, idx, wt }, i) {
    m4.makeScale(0, 0, 0); const e = m4.elements; let all = 0;
    for (let j = 0; j < 4; j++) { const w = wt[i * 4 + j], M = mats[idx[i * 4 + j]]; if (!w || !M) continue; for (let k = 0; k < 16; k++) e[k] += M.elements[k] * w; all += w; }
    if (!all) m4.identity(); else for (let k = 0; k < 16; k++) e[k] /= all;
    return m4;
  }
  // Moves a vertex by d, given in model space
  shift(s, i, d) {
    this.local(s, i); w3.setFromMatrix4(m4).invert(); const l = d.clone().applyMatrix3(w3);
    s.pos[i * 3] += l.x; s.pos[i * 3 + 1] += l.y; s.pos[i * 3 + 2] += l.z;
  }
}
