// Soft parts of the body for models from outside, as soft.js gives the Carmen figures: a weight on a spring, held by its bone, shaken by footfalls.
// A Carmen file brings its own soft bones; other rigs may have bones for the bust or the seat; where there are none, new bones take a share of the skin.
import * as THREE from 'three';
import { meshes } from './core.js';
import { defaults } from './tune.js';
import { softParts } from '../soft.js';
import { B, BONES } from '../engine/body.js';

const J = BONES.map(b => b[2]), TAU = Math.PI * 2, smooth = THREE.MathUtils.smoothstep, V = (...a) => new THREE.Vector3(...a);
// Parts of the panel: name, label, the parts of soft.js it holds, names of bones other rigs already have for it
const GROUPS = [
  ['softChest', 'Göğüs', /^softChest/, /breast|boob|bust|oppai|pectoral|nipple|乳|おっぱい/i],
  ['softSeat', 'Kalça', /^soft(Hip|Seat)/, /butt(?!on|er)|glute|booty|(^|[^a-z])ass([^a-z]|$)|尻(?!尾)/i],
  ['softThigh', 'Uyluk', /^softThigh/, null],
  ['softBelly', 'Karın', /^softBelly/, /belly|tummy|腹/i],
];
const SEG = { chest: 'chest', hips: 'hips', spine: 'waist', thighL: 'thighl', thighR: 'thighr' }, SKIP = /^(hair|eye|shine)$/, TRUNK = /^(hips|waist|chest|thigh)/;
const [at, pos, arm, move, off, kick, size] = Array.from({ length: 7 }, () => new THREE.Vector3()), [turn, delta, tilt] = Array.from({ length: 3 }, () => new THREE.Quaternion()), [inside, m4, up] = Array.from({ length: 3 }, () => new THREE.Matrix4());

export class Flesh {
  // swings: bones of hair and cloth (Springs), whose skin is not the body's
  constructor(root, body, puppet, swings, moves) {
    Object.assign(this, { root, body, puppet, parts: [] });
    const spec = root.userData.carmen, list = softParts({ bust: 1, hip: 1, thigh: 1, ...spec }), { k } = puppet, own = new Map(body.driven.map(([o, n]) => [o, n]));
    this.flex = spec?.flex ?? 1;
    this.segOf = b => { if (body.segment.has(b)) return body.segment.get(b); for (let o = b; o; o = o.parent) { if (swings.has(o)) return ''; if (own.has(o)) return own.get(o); } return ''; };
    this.own = own; inside.copy(root.matrixWorld).invert();
    const named = new Map(); root.traverse(o => o.isBone && named.set(o.name, o));
    const holds = o => o.children.some(c => body.segment.has(c) || holds(c)), made = [];
    for (const [group, , carmen, other] of GROUPS) {
      const mine = list.filter(p => carmen.test(p.name)), file = mine.map(p => [p, named.get(p.name.replace(/([LR])$/, '_$1'))]).filter(([, o]) => o);
      if (file.length) { file.forEach(([p, o]) => this.take(group, p, o)); continue; }
      // Bones of another rig: the first one on each side, or one in the middle
      const found = [];
      if (other) root.traverse(o => { if (o.isBone && other.test(o.name) && !body.segment.has(o) && !holds(o) && TRUNK.test(this.segOf(o)) && moves(o)) found.push(o); });
      const side = o => { const x = V().setFromMatrixPosition(body.place.get(o)).x - puppet.P.hips[0]; return Math.abs(x) < 0.015 * k ? '' : x > 0 ? 'L' : 'R'; }, pick = {};
      for (const o of found) { const s = side(o); if (!(s in pick)) pick[s] = o; }
      const sides = ['L', 'R'].filter(s => pick[s]);
      if (sides.length) { for (const s of sides) this.take(group, mine.find(p => p.name.endsWith(s)), pick[s]); continue; }
      if (pick['']) { const p = mine[0]; this.take(group, { ...p, name: group, at: [0, ...p.at.slice(1)] }, pick['']); continue; }
      made.push(...mine.map(p => [group, p]));
    }
    if (made.length) this.make(made);
  }
  // A part of soft.js on a bone; gain: how strongly it gives on this body
  take(group, p, o, gain = 1) {
    const { body, puppet: { k } } = this, rest = body.rest.get(o) || new THREE.Matrix4(), s = { group, p, o, gain, driven: this.own.has(o), limit: p.limit * k, root: V(...p.root).multiplyScalar(-k), pos: V(), quat: new THREE.Quaternion(), scale: V(), un: new THREE.Quaternion(), w: null };
    rest.decompose(s.pos, s.quat, s.scale); body.place.get(o).decompose(pos, s.un, size); s.un.invert();
    this.parts.push(s); return s;
  }

  // Points of the surface of the trunk and the thighs, in model space
  points() {
    const out = [], v = V(), done = new Set();
    for (const m of meshes(this.root)) {
      if (!m.isSkinnedMesh || SKIP.test(m.userData.kind) || done.has(m.geometry)) continue; done.add(m.geometry);
      const { skinIndex, skinWeight, position } = m.geometry.attributes, segs = m.skeleton.bones.map(this.segOf);
      for (let i = 0; i < position.count; i += 3) {
        let main = 0; for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, main)) main = j;
        if (!TRUNK.test(segs[skinIndex.getComponent(i, main)])) continue;
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).applyMatrix4(inside); out.push(v.x, v.y, v.z);
      }
    }
    return out;
  }
  // New bones where soft.js would put them on a body of these proportions, on the surface the file has
  make(made) {
    const { body, puppet: { P, k, kt } } = this, pts = this.points();
    // Both sides alike, so that the two halves of a pair stand level
    const surface = (x, y, dir) => { let best = null; const side = Math.abs(x - P.hips[0]); for (let i = 0; i < pts.length; i += 3) if (Math.abs(Math.abs(pts[i] - P.hips[0]) - side) < 0.03 * k && Math.abs(pts[i + 1] - y) < 0.02 * k) { const z = pts[i + 2] * dir; if (best === null || z > best) best = z; } return best === null ? null : best * dir; };
    const news = [];
    for (const [group, p] of made) {
      const n = p.at[0] > 0 ? 'l' : 'r', trunk = p.parent === 'chest' || p.parent === 'spine', r = V(...p.r).multiplyScalar(k); let gain = 1;
      const c = trunk ? V(P.hips[0] + p.at[0] * k, P.thighl[1] + (p.at[1] - J[B.thighL][1]) * kt, P.thighl[2] + (p.at[2] - J[B.thighL][2]) * k) : V(...P['thigh' + n]).add(V(...p.at).sub(V(...J[B['thigh' + n.toUpperCase()]])).multiplyScalar(k));
      if (p.parent === 'chest') { // the bust is where the chest stands out furthest, and gives as much as it stands out
        let most = -Infinity, y0 = c.y; for (let y = y0 - 0.07 * k; y <= y0 + 0.07 * k; y += 0.01 * k) { const f = surface(c.x, y, 1); if (f !== null && f > most) { most = f; c.y = y; } }
        let under = Infinity; for (let y = c.y - 0.14 * k; y <= c.y - 0.07 * k; y += 0.01 * k) { const f = surface(c.x, y, 1); if (f !== null) under = Math.min(under, f); }
        if (Number.isFinite(most) && Number.isFinite(under)) gain = THREE.MathUtils.clamp((most - under) / (0.035 * k), 0.25, 1.3);
      }
      if (p.parent !== 'thighL' && p.parent !== 'thighR' || /^softSeat/.test(p.name)) { const f = surface(c.x, c.y, trunk ? 1 : -1); if (f !== null) c.z = f - (trunk ? 0.5 : -0.5) * r.z; }
      const seg = body.bones[SEG[p.parent]] ? SEG[p.parent] : 'hips', parent = body.bones[seg], o = new THREE.Bone(); o.name = p.name.replace(/([LR])$/, '_$1');
      const local = body.place.get(parent).clone().invert().multiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)); local.decompose(o.position, o.quaternion, o.scale);
      parent.add(o); body.rest.set(o, local); body.place.set(o, body.place.get(parent).clone().multiply(local));
      news.push(Object.assign(this.take(group, p, o, gain), { seg, c, r, hits: 0 }));
    }
    this.soften(news);
    for (const s of news) if (!s.hits) { s.o.removeFromParent(); body.rest.delete(s.o); body.place.delete(s.o); this.parts.splice(this.parts.indexOf(s), 1); }
    this.root.updateMatrixWorld(true);
  }
  // Hands a part of each vertex's weight over from the bones of its segment to the new bones, as soft.js does
  soften(news) {
    const { body } = this, v = V(), done = new Set(), slots = new Map();
    for (const m of meshes(this.root)) {
      if (!m.isSkinnedMesh || SKIP.test(m.userData.kind) || done.has(m.geometry)) continue; done.add(m.geometry);
      const { skeleton: sk, geometry: g } = m, { skinIndex, skinWeight } = g.attributes, segs = sk.bones.map(this.segOf), n = skinIndex.count, index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
      let own = slots.get(sk); if (!own) slots.set(sk, own = new Map());
      const slot = s => {
        if (!own.has(s)) { const lead = Math.max(0, sk.bones.indexOf(s.o.parent)); own.set(s, sk.bones.length); sk.bones.push(s.o); sk.boneInverses.push(body.place.get(s.o).clone().invert().multiply(body.place.get(sk.bones[lead])).multiply(sk.boneInverses[lead])); }
        return own.get(s);
      };
      let changed = false;
      for (let i = 0; i < n; i++) {
        const list = []; for (let j = 0; j < 4; j++) { index[i * 4 + j] = skinIndex.getComponent(i, j); weight[i * 4 + j] = skinWeight.getComponent(i, j); list.push([index[i * 4 + j], weight[i * 4 + j]]); }
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).applyMatrix4(inside);
        const near = news.map(s => [s, Math.hypot((v.x - s.c.x) / s.r.x, (v.y - s.c.y) / s.r.y, (v.z - s.c.z) / s.r.z)]).filter(([, d]) => d < 1).sort((a, b) => a[1] - b[1]);
        if (!near.length) continue;
        let mine = false;
        for (const [s, d] of near) {
          let from = 0; for (const [b, w] of list) if (w > 0 && segs[b] === s.seg) from += w;
          if (from <= 0) continue;
          const take = from * s.p.share * (1 - smooth(d, 0.15, 1)), keep = 1 - take / from; if (take < 1e-3) continue;
          for (const e of list) if (e[1] > 0 && segs[e[0]] === s.seg) e[1] *= keep;
          list.push([slot(s), take]); s.hits++; mine = true;
        }
        if (!mine) continue; changed = true;
        const best = list.sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((q, e) => q + e[1], 0) || 1;
        best.forEach(([b, w], j) => { index[i * 4 + j] = b; weight[i * 4 + j] = w / all; });
      }
      if (changed) g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4)).setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    }
    for (const [sk, own] of slots) if (own.size) { sk.boneTexture?.dispose(); sk.boneTexture = null; sk.init(); }
  }

  chains() { return [...new Set(this.parts.map(s => s.group))].map(name => ({ name, label: GROUPS.find(g => g[0] === name)[1], kind: 'Beden' })); }
  nudge(names) { const { k } = this.puppet; for (const s of this.parts) if (s.w && names.has(s.group)) { s.w.v.x += 0.5 * k * Math.sign(s.p.at[0] || 1); s.w.v.y -= 0.3 * k; } }
  // Called after the pose, before the picture. setup: the settings of the physics panel
  update(dt, setup) {
    if (!this.parts.length) return;
    const { puppet } = this, { actor: a, k } = puppet; inside.copy(this.root.matrixWorld).invert();
    for (const s of this.parts) {
      const { o, p } = s, own = setup[s.group] || defaults;
      if (!s.driven) { o.position.copy(s.pos); o.quaternion.copy(s.quat); }
      if (puppet.hold || !(own.on ?? true)) { s.w = null; continue; }
      o.updateWorldMatrix(true, false); m4.multiplyMatrices(inside, o.matrixWorld).decompose(at, turn, size); delta.multiplyQuaternions(turn, s.un);
      let w = s.w; if (!w || w.x.distanceTo(at) > 0.5 * k) w = s.w = { x: at.clone(), v: V(), last: at.clone() };
      if (a.footfall) {
        kick.set(Math.sign(p.at[0]), 0, 0).applyQuaternion(delta).multiplyScalar(p.aside || 0).add(V(0, -1, 0));
        w.v.addScaledVector(kick, p.step * THREE.MathUtils.lerp(0.13, 0.3, smooth(a.pace, 1.4, 4.5)) * k * (/[LR]$/.test(p.name) && !p.name.endsWith(a.footfall) ? 0.55 : 1));
      }
      if (dt) {
        const n = Math.ceil(dt * 120), h = dt / n, om = TAU * p.hz * own.firm, damp = Math.min(1, p.damp * (1 - own.bounce) / (1 - defaults.bounce)), go = move.subVectors(at, w.last).divideScalar(dt);
        for (let j = 1; j <= n; j++) {
          pos.copy(w.last).addScaledVector(go, h * j).sub(w.x);
          w.v.addScaledVector(pos, om * om * h).addScaledVector(off.subVectors(go, w.v), 2 * damp * om * h); w.x.addScaledVector(w.v, h);
        }
        w.last.copy(at);
      }
      off.subVectors(w.x, at); off.y -= own.weight * s.limit * 0.8; // weight: she sits a little lower
      const l = off.length(); move.copy(off).multiplyScalar(l > 1e-7 ? s.limit * Math.tanh(l / s.limit) / l * Math.min(3, this.flex * p.give * s.gain * own.swing) : 0);
      arm.copy(s.root).applyQuaternion(delta); tilt.setFromUnitVectors(pos.copy(arm).normalize(), arm.add(move).normalize());
      o.parent.updateWorldMatrix(true, false); up.multiplyMatrices(inside, o.parent.matrixWorld).invert();
      m4.compose(at.add(move), turn.premultiply(tilt), size).premultiply(up).decompose(o.position, o.quaternion, size);
    }
  }
}
