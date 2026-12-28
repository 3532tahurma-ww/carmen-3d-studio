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
const LABELS = [[/^softChest/, 'Göğüs'], [/^softHip/, 'Kalça'], [/^softSeat/, 'Kalça, bacak tarafı'], [/^softThigh/, 'Uyluk'], [/^softBelly/, 'Karın']];
const SEG = { chest: 'chest', hips: 'hips', spine: 'waist', thighL: 'thighl', thighR: 'thighr' }, SKIP = /^(hair|eye|shine)$/, TRUNK = /^(hips|waist|chest|thigh)/;
const [at, pos, arm, move, off, kick, size, seen, scale] = Array.from({ length: 9 }, () => new THREE.Vector3()), [turn, delta, tilt, spin, unspin] = Array.from({ length: 5 }, () => new THREE.Quaternion()), [inside, m4, up] = Array.from({ length: 3 }, () => new THREE.Matrix4());

export class Flesh {
  // swings: bones of hair and cloth (Springs), whose skin is not the body's
  constructor(root, body, puppet, swings, moves) {
    Object.assign(this, { root, body, puppet, parts: [] });
    const spec = root.userData.carmen, list = softParts({ bust: 1, hip: 1, thigh: 1, ...spec }), { k } = puppet, own = new Map(body.driven.map(([o, n]) => [o, n]));
    this.flex = spec?.flex ?? 1;
    this.segOf = b => { if (body.segment.has(b)) return body.segment.get(b); for (let o = b; o; o = o.parent) { if (swings.has(o)) return ''; if (own.has(o)) return own.get(o); } return ''; };
    this.own = own;
    // The surfaces that may carry soft parts, with their weights as the file has them
    const seen = new Set(); this.meshes = meshes(root).filter(m => m.isSkinnedMesh && m.name !== 'line' && !SKIP.test(m.userData.kind) && !seen.has(m.geometry) && seen.add(m.geometry));
    this.raw = new Map(this.meshes.map(({ geometry: g }) => [g, { index: g.attributes.skinIndex, weight: g.attributes.skinWeight }])); this.dirty = new Set();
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
    // Every soft bone in every skeleton from the start: the bone panel takes away what was added after it
    for (const m of this.meshes) for (const s of this.parts) this.slot(m.skeleton, s);
    this.renew();
  }
  // A part of soft.js on a bone; gain: how strongly it gives on this body. def: the area it takes skin from, until the bone panel sets another (custom)
  take(group, p, o, gain = 1, label) {
    const { body, puppet: { k } } = this, rest = body.rest.get(o) || new THREE.Matrix4(), side = p.name.match(/([LR])$/)?.[1];
    const s = { group, p, o, gain, driven: this.own.has(o), limit: p.limit * k, root: V(...p.root).multiplyScalar(-k), pos: V(), quat: new THREE.Quaternion(), scale: V(), un: new THREE.Quaternion(), w: null, seg: this.segOf(o), custom: null };
    s.label = (label || LABELS.find(([r]) => r.test(p.name))?.[1] || GROUPS.find(g => g[0] === group)[1]) + (side ? side === 'L' ? ', sol' : ', sağ' : '');
    s.def = { c: V().setFromMatrixPosition(body.place.get(o)), r: V(...p.r).multiplyScalar(k), share: p.share };
    rest.decompose(s.pos, s.quat, s.scale); body.place.get(o).decompose(pos, s.un, size); s.un.invert();
    this.parts.push(s); return s;
  }
  // The index of a soft bone in a skeleton, added if it is not there
  slot(sk, s) {
    let i = sk.bones.indexOf(s.o); if (i >= 0) return i;
    let lead = -1; for (let o = s.o.parent; o && lead < 0; o = o.parent) lead = sk.bones.indexOf(o); lead = Math.max(0, lead);
    i = sk.bones.length; sk.bones.push(s.o); sk.boneInverses.push(this.body.place.get(s.o).clone().invert().multiply(this.body.place.get(sk.bones[lead])).multiply(sk.boneInverses[lead])); this.dirty.add(sk);
    return i;
  }
  renew() { for (const sk of this.dirty) { sk.boneTexture?.dispose(); sk.boneTexture = null; sk.init(); } this.dirty.clear(); }
  // New areas from the bone panel: { bone name: { c, r, share } } in model space. The skin starts again from the file
  reshape(areas) {
    for (const s of this.parts) s.custom = areas[s.o.name] || null;
    for (const [g, { index, weight }] of this.raw) g.setAttribute('skinIndex', index).setAttribute('skinWeight', weight);
    const own = this.parts.filter(s => s.custom && !s.made);
    // A bone the file had gives its skin back to the bone above it, and then takes it from the new area
    if (own.length) for (const m of this.meshes) {
      const { skeleton: sk, geometry: g } = m, { skinIndex, skinWeight } = g.attributes, back = new Map();
      for (const s of own) { let up = -1; for (let o = s.o.parent; o && up < 0; o = o.parent) up = sk.bones.indexOf(o); if (up >= 0) back.set(sk.bones.indexOf(s.o), up); }
      if (!back.size) continue;
      const index = new Uint16Array(skinIndex.count * 4), weight = new Float32Array(skinIndex.count * 4);
      for (let i = 0; i < skinIndex.count; i++) for (let j = 0; j < 4; j++) { const b = skinIndex.getComponent(i, j); index[i * 4 + j] = back.get(b) ?? b; weight[i * 4 + j] = skinWeight.getComponent(i, j); }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4)).setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    }
    this.soften(this.parts.filter(s => s.made || s.custom));
  }
  // The surface a soft bone carries, in model space, with how much of it: for the bone panel
  area(name) {
    const s = this.parts.find(q => q.o.name === name); if (!s) return null;
    const points = [], weights = [], v = V();
    for (const m of this.meshes) {
      const b = m.skeleton.bones.indexOf(s.o), { skinIndex, skinWeight } = m.geometry.attributes, at = this.still(m); if (b < 0) continue;
      for (let i = 0; i < skinIndex.count; i++) for (let j = 0; j < 4; j++) {
        if (skinIndex.getComponent(i, j) !== b) continue;
        const w = skinWeight.getComponent(i, j); if (w > 0.02) { at(i, v); points.push(v.x, v.y, v.z); weights.push(w); }
        break;
      }
    }
    return { points, weights, ...(s.custom || s.def) };
  }

  // Points of the surface of the trunk and the thighs, in model space
  points() {
    const out = [], v = V();
    for (const m of this.meshes) {
      const { skinIndex, skinWeight, position } = m.geometry.attributes, segs = m.skeleton.bones.map(this.segOf), at = this.still(m);
      for (let i = 0; i < position.count; i += 3) {
        let main = 0; for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, main)) main = j;
        if (!TRUNK.test(segs[skinIndex.getComponent(i, main)])) continue;
        at(i, v); out.push(v.x, v.y, v.z);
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
      news.push(Object.assign(this.take(group, p, o, gain), { seg, made: true, def: { c, r, share: p.share } }));
    }
    this.soften(news);
    this.root.updateMatrixWorld(true);
  }
  // Soft bones added in the bone panel, anywhere on the body: [{ name, c, r (model space), share, mirror }], each one spring of its own.
  // The ones of the last call go first. Returns what went wrong: { name: text }
  adopt(list) {
    const { body, puppet: { P, k } } = this, wrong = {};
    for (const s of this.parts.filter(q => q.user)) { s.o.removeFromParent(); body.rest.delete(s.o); body.place.delete(s.o); }
    this.parts = this.parts.filter(q => !q.user);
    for (const [g, { index, weight }] of this.raw) g.setAttribute('skinIndex', index).setAttribute('skinWeight', weight); // the skin may still point at the bones just taken away
    for (const { name, c, r, share, mirror } of list) {
      const sides = mirror && Math.abs(c.x - P.hips[0]) > 0.01 * k ? [['', c], ['', V(2 * P.hips[0] - c.x, c.y, c.z)]].map(([, q]) => [q.x > P.hips[0] ? 'L' : 'R', q]) : [['', c]];
      const segs = sides.map(([, q]) => this.segAt(q, r));
      if (segs.some(seg => !seg)) { wrong[name] = 'Bu alanda gövde derisi yok. Merkezi deriye yaklaştır ya da yarıçapı artır.'; continue; }
      sides.forEach(([side, q], i) => {
        const seg = segs[i], parent = body.bones[seg], joint = V().setFromMatrixPosition(body.place.get(parent)), lever = q.clone().sub(joint), far = lever.length() || 1;
        lever.multiplyScalar(Math.min(far, 0.08 * k) / far);
        const size = (r.x + r.y + r.z) / 3 / k, p = { name: `user:${name}:${side}`, at: [side === 'R' ? -1 : 1, 0, 0], r: [r.x / k, r.y / k, r.z / k], share, hz: 3.2, damp: 0.2, limit: THREE.MathUtils.clamp(size * 0.15, 0.005, 0.03), root: lever.toArray().map(v => -v / k), step: 1, aside: 0.3, give: 1 };
        const o = new THREE.Bone(); o.name = side ? `${name} ${side === 'L' ? 'sol' : 'sağ'}` : name;
        const local = body.place.get(parent).clone().invert().multiply(new THREE.Matrix4().makeTranslation(q.x, q.y, q.z)); local.decompose(o.position, o.quaternion, o.scale);
        parent.add(o); body.rest.set(o, local); body.place.set(o, body.place.get(parent).clone().multiply(local));
        Object.assign(this.take(name, p, o, 1, name), { seg, made: true, user: name, def: { c: q.clone(), r: r.clone(), share } });
      });
    }
    this.root.updateMatrixWorld(true); return wrong;
  }
  // The segment of the body whose skin lies most in an area, '' where there is none
  segAt(c, r) {
    const sums = {}, v = V();
    for (const m of this.meshes) {
      const { skinIndex, skinWeight } = m.geometry.attributes, segs = m.skeleton.bones.map(this.segOf), at = this.still(m);
      for (let i = 0; i < skinIndex.count; i++) {
        at(i, v); const d = Math.hypot((v.x - c.x) / r.x, (v.y - c.y) / r.y, (v.z - c.z) / r.z); if (d >= 1) continue;
        for (let j = 0; j < 4; j++) { const seg = segs[skinIndex.getComponent(i, j)], w = skinWeight.getComponent(i, j); if (seg && w) sums[seg] = (sums[seg] || 0) + w * (1 - d); }
      }
    }
    return Object.entries(sums).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  }
  // Where a vertex of the surface lies in the pose of the file, in model space, whatever pose she is in now
  still(m) {
    const { skeleton: sk, geometry: g, bindMatrix } = m, { position, skinIndex, skinWeight } = g.attributes, p = V(), sum = V();
    const mats = sk.bones.map((b, i) => (this.body.place.get(b) || new THREE.Matrix4()).clone().multiply(sk.boneInverses[i]).multiply(bindMatrix));
    return (i, v) => { p.fromBufferAttribute(position, i); sum.set(0, 0, 0); for (let j = 0; j < 4; j++) { const w = skinWeight.getComponent(i, j); if (w) sum.addScaledVector(v.copy(p).applyMatrix4(mats[skinIndex.getComponent(i, j)]), w); } return v.copy(sum); };
  }
  // Hands a part of each vertex's weight over from the bones of its segment to the soft bones, as soft.js does
  soften(news) {
    const v = V();
    for (const m of this.meshes) {
      const { skeleton: sk, geometry: g } = m, { skinIndex, skinWeight } = g.attributes, segs = sk.bones.map(this.segOf), n = skinIndex.count, index = new Uint16Array(n * 4), weight = new Float32Array(n * 4), at = this.still(m);
      const zones = news.map(s => ({ s, ...(s.custom || s.def) })), slots = new Map();
      let changed = false;
      for (let i = 0; i < n; i++) {
        const list = []; for (let j = 0; j < 4; j++) { index[i * 4 + j] = skinIndex.getComponent(i, j); weight[i * 4 + j] = skinWeight.getComponent(i, j); list.push([index[i * 4 + j], weight[i * 4 + j]]); }
        at(i, v);
        const near = zones.map(z => [z, Math.hypot((v.x - z.c.x) / z.r.x, (v.y - z.c.y) / z.r.y, (v.z - z.c.z) / z.r.z)]).filter(([, d]) => d < 1).sort((a, b) => a[1] - b[1]);
        if (!near.length) continue;
        let mine = false;
        for (const [{ s, share }, d] of near) {
          let from = 0; for (const [b, w] of list) if (w > 0 && segs[b] === s.seg) from += w;
          if (from <= 0) continue;
          const take = from * share * (1 - smooth(d, 0.15, 1)), keep = 1 - take / from; if (take < 1e-3) continue;
          for (const e of list) if (e[1] > 0 && segs[e[0]] === s.seg) e[1] *= keep;
          if (!slots.has(s)) slots.set(s, this.slot(sk, s));
          list.push([slots.get(s), take]); mine = true;
        }
        if (!mine) continue; changed = true;
        const best = list.sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((q, e) => q + e[1], 0) || 1;
        best.forEach(([b, w], j) => { index[i * 4 + j] = b; weight[i * 4 + j] = w / all; });
      }
      if (changed) g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4)).setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    }
    this.renew();
  }

  chains() { return [...new Set(this.parts.map(s => s.group))].map(name => ({ name, label: GROUPS.find(g => g[0] === name)?.[1] || name, kind: 'Beden' })); }
  nudge(names) { const { k } = this.puppet; for (const s of this.parts) if (s.w && names.has(s.group)) { s.w.v.x += 0.5 * k * Math.sign(s.p.at[0] || 1); s.w.v.y -= 0.3 * k; } }
  // Called after the pose, before the picture. setup: the settings of the physics panel
  update(dt, setup) {
    if (!this.parts.length) return;
    const { puppet } = this, { actor: a, k } = puppet; inside.copy(this.root.matrixWorld).invert();
    // The springs run in the turning room, not in the model, so that turning her round swings them too
    this.root.matrixWorld.decompose(pos, spin, scale); unspin.copy(spin).invert();
    for (const s of this.parts) {
      const { o, p } = s, own = setup[s.group] || defaults;
      if (!s.driven) { o.position.copy(s.pos); o.quaternion.copy(s.quat); }
      if (puppet.hold || !(own.on ?? true)) { s.w = null; continue; }
      o.updateWorldMatrix(true, false); m4.multiplyMatrices(inside, o.matrixWorld).decompose(at, turn, size); delta.multiplyQuaternions(turn, s.un);
      seen.copy(at).applyQuaternion(spin);
      let w = s.w; if (!w || w.x.distanceTo(seen) > 0.5 * k) w = s.w = { x: seen.clone(), v: V(), last: seen.clone() };
      if (a.footfall) {
        kick.set(Math.sign(p.at[0]), 0, 0).applyQuaternion(delta).multiplyScalar(p.aside || 0).add(V(0, -1, 0)).applyQuaternion(spin);
        w.v.addScaledVector(kick, p.step * THREE.MathUtils.lerp(0.13, 0.3, smooth(a.pace, 1.4, 4.5)) * k * (/[LR]$/.test(p.name) && !p.name.endsWith(a.footfall) ? 0.55 : 1));
      }
      if (dt) {
        const n = Math.ceil(dt * 120), h = dt / n, om = TAU * p.hz * own.firm, damp = Math.min(1, p.damp * (1 - own.bounce) / (1 - defaults.bounce)), go = move.subVectors(seen, w.last).divideScalar(dt);
        for (let j = 1; j <= n; j++) {
          pos.copy(w.last).addScaledVector(go, h * j).sub(w.x);
          w.v.addScaledVector(pos, om * om * h).addScaledVector(off.subVectors(go, w.v), 2 * damp * om * h); w.x.addScaledVector(w.v, h);
        }
        w.last.copy(seen);
      }
      off.subVectors(w.x, seen).applyQuaternion(unspin); off.y -= own.weight * s.limit * 0.8; // weight: she sits a little lower
      const l = off.length(); move.copy(off).multiplyScalar(l > 1e-7 ? s.limit * Math.tanh(l / s.limit) / l * Math.min(3, this.flex * p.give * s.gain * own.swing) : 0);
      arm.copy(s.root).applyQuaternion(delta); tilt.setFromUnitVectors(pos.copy(arm).normalize(), arm.add(move).normalize());
      o.parent.updateWorldMatrix(true, false); up.multiplyMatrices(inside, o.parent.matrixWorld).invert();
      m4.compose(at.add(move), turn.premultiply(tilt), size).premultiply(up).decompose(o.position, o.quaternion, size);
    }
  }
}
