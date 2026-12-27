// Shows the skeleton of a model from outside, moves bones that swing, and adds new ones to hair, cloth and accessories.
// Points are in cm on the turntable: x to her left, y up from the floor, z to the front, in the pose the model was made in.
import * as THREE from 'three';
import { meshes } from './core.js';
import { BODY } from './springs.js';
import { defaults } from './tune.js';

const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), SOFT = /^(hair|cloth|leather|gem)$/;
const COLOURS = { body: 0xb9b2c4, locked: 0x77707f, on: 0xff6fae, free: 0x58c4ff, chosen: 0xffe14d };
const smooth = THREE.MathUtils.smoothstep, at = m => new THREE.Vector3().setFromMatrixPosition(m);

export class Bones {
  constructor(stage) {
    const { puppet, body, root } = stage; Object.assign(this, { stage, puppet, body, root, springs: puppet.springs });
    this.places = new Map(); // bone -> where it stood in the file
    this.raw = new Map(); this.tops = new Map(); this.touched = new Set(); this.chosen = ''; this.sketch = null; this.shown = false;
    this.skins = meshes(root).filter(m => m.isSkinnedMesh && m.name !== 'line');
    this.skeletons = new Map(this.skins.map(m => [m.skeleton, { count: m.skeleton.bones.length, inverses: m.skeleton.boneInverses.slice() }]));
    this.own = new Map(body.driven.map(([o, n]) => [o, n])); this.known = []; root.traverse(o => { if (o.isBone && !BODY.test(o.name) && (body.segment.has(o) || this.springs.moves(o))) this.known.push(o); });
    const layer = (Type, Mat, props) => { const o = new Type(new THREE.BufferGeometry(), new Mat({ vertexColors: true, depthTest: false, depthWrite: false, transparent: true, ...props })); o.frustumCulled = false; o.renderOrder = 10; return o; };
    this.lines = layer(THREE.LineSegments, THREE.LineBasicMaterial, { opacity: 0.8 }); this.dots = layer(THREE.Points, THREE.PointsMaterial, { size: 8, sizeAttenuation: false });
    this.group = new THREE.Group(); this.group.add(this.lines, this.dots); this.group.visible = false; stage.scene.add(this.group);
  }
  dispose() { this.show(false); this.stage.scene.remove(this.group); for (const o of [this.lines, this.dots]) { o.geometry.dispose(); o.material.dispose(); } }
  // While the bones are shown she stands as she was made, so that the numbers fit what is seen
  show(on) { this.shown = this.group.visible = this.puppet.hold = on; }
  get unit() { return this.stage.size * 100; }
  cm(v) { const { position: o } = this.root; return [v.x + o.x, v.y + o.y, v.z + o.z].map(n => Math.round(n * this.unit * 10) / 10); }
  model(p) { return new THREE.Vector3(...p).divideScalar(this.unit).sub(this.root.position); }
  typeOf(o) { return this.springs.sorts.has(o) ? 'on' : this.springs.free.has(o) ? 'free' : this.body.segment.has(o) ? 'body' : 'locked'; }
  list() { return [...this.known, ...[...this.tops.values()].map(t => t[0])].map(o => ({ name: o.name, type: this.typeOf(o), own: this.tops.has(o.name) })); }
  find(name) { return this.tops.get(name)?.[0] || this.known.find(o => o.name === name); }
  place(name) { const o = this.find(name); return o && this.cm(at(this.body.place.get(o))); }
  movable(o) { return !!o && !this.tops.has(o.name) && (this.springs.found.has(o) || this.springs.free.has(o)); }

  undo() {
    const { body, springs } = this;
    for (const [name, chain] of this.tops) { chain[0].removeFromParent(); springs.free.delete(chain[0]); springs.custom.delete(name); for (const o of chain) { springs.used.delete(o); body.rest.delete(o); body.place.delete(o); } }
    this.tops.clear();
    for (const [g, { index, weight }] of this.raw) g.setAttribute('skinIndex', index).setAttribute('skinWeight', weight);
    this.raw.clear();
    for (const [s, { count, inverses }] of this.skeletons) { const more = s.bones.length !== count; s.bones.length = count; s.boneInverses = inverses.slice(); if (more) this.renew(s); }
    for (const [o, m] of this.places) body.place.get(o).copy(m);
    this.settle(this.places.keys()); this.places.clear();
  }
  renew(s) { s.boneTexture?.dispose(); s.boneTexture = null; s.init(); }
  // New local matrices for these bones and for what hangs from them, which stays where it is
  settle(bones) {
    const all = new Set(); for (const o of bones) { all.add(o); o.children.forEach(c => c.isBone && all.add(c)); }
    for (const o of all) { const m = this.body.place.get(o.parent).clone().invert().multiply(this.body.place.get(o)); this.body.rest.set(o, m); m.decompose(o.position, o.quaternion, o.scale); }
  }
  // moved: { name: point }, made: [{ name, from, to, radius, parts, kind }]. Returns what went wrong: { name: text }
  apply({ moved, made }) {
    const wrong = {}, { place } = this.body; this.undo();
    for (const [name, p] of Object.entries(moved)) {
      const o = this.known.find(b => b.name === name); if (!this.movable(o)) continue;
      const old = place.get(o).clone(); this.places.set(o, old); place.get(o).setPosition(this.model(p));
      for (const s of this.skeletons.keys()) { const i = s.bones.indexOf(o); if (i >= 0) s.boneInverses[i] = place.get(o).clone().invert().multiply(old).multiply(s.boneInverses[i]); } // the surface does not move with it
    }
    this.settle(this.places.keys());
    for (const d of made) { const text = this.add(d); if (text) wrong[d.name] = text; }
    this.springs.build(); return wrong;
  }

  // How far a point of the surface may follow a new bone. Never skin or what a bone of the body moves;
  // on the trunk and thighs only what stands clear of them or hangs down like a skirt
  allowed(p, on) {
    if (!/^(hips|waist|chest|thigh)/.test(on)) return 1;
    const { puppet, body: { joint } } = this, q = p.toArray(), leg = joint.thighl.distanceTo(joint.shinl), clear = [0.004, 0.01, 0.02, 0.035].filter(k => puppet.outside(q, this.springs.still, true, puppet.k * k) === q).length / 4;
    return Math.max(clear, on.startsWith('thigh') ? 0 : 1 - smooth(p.y, joint.thighl.y - 0.5 * leg, joint.thighl.y - 0.35 * leg));
  }
  add({ name, from, to, radius, parts, kind }) {
    const { body, springs } = this, a = this.model(from), d = this.model(to).sub(a), dd = d.lengthSq(), R = radius / this.unit, hits = [], sums = new Map();
    if (Math.sqrt(dd) * this.unit < 1) return 'Başlangıç ile uç arasında en az 1 cm olmalı.';
    const carrier = o => { for (; o; o = o.parent) if (this.own.has(o)) return this.own.get(o); return 'hips'; }, p = new THREE.Vector3(), v = new THREE.Vector3(), sum = new THREE.Vector3(), done = new Set(); let asked = 0, given = 0;
    for (const m of this.skins) {
      if (!SOFT.test(m.userData.kind) || done.has(m.geometry)) continue; done.add(m.geometry);
      const { position, skinIndex, skinWeight } = m.geometry.attributes, { bones, boneInverses } = m.skeleton, move = bones.map((b, i) => (body.place.get(b) || new THREE.Matrix4()).clone().multiply(boneInverses[i]).multiply(m.bindMatrix)), on = bones.map(carrier), never = bones.map(b => BODY.test(b.name)), found = [], mine = new Map();
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i); sum.set(0, 0, 0); let main = 0, most = 0, body_ = false;
        for (let k = 0; k < 4; k++) { const w = skinWeight.getComponent(i, k), b = skinIndex.getComponent(i, k); if (!w) continue; sum.addScaledVector(p.copy(v).applyMatrix4(move[b]), w); if (w > most) { most = w; main = b; } if (w > 0.05 && never[b]) body_ = true; }
        p.copy(sum).sub(a); const t = p.dot(d) / dd; if (t <= 0) continue;
        const far = p.addScaledVector(d, -Math.min(t, 1)).length(); if (far >= R) continue;
        const near = 1 - smooth(far, R * 0.6, R), w = body_ ? 0 : near * this.allowed(sum, on[main]); asked += near; given += w; if (w < 0.01) continue;
        found.push([i, w, Math.min(t, 0.9999) * parts]); mine.set(bones[main], (mine.get(bones[main]) || 0) + w);
      }
      if (found.length) { hits.push([m, found, mine]); for (const [b, w] of mine) sums.set(b, (sums.get(b) || 0) + w); }
    }
    if (hits.reduce((n, [, f]) => n + f.length, 0) < 3) return 'Bu aralıkta bağlanabilecek saç, kumaş ya da aksesuar yüzeyi yok. Noktaları yüzeye yaklaştır ya da kalınlığı artır.';
    if (given < asked * 0.5) return 'Burası çoğunlukla gövdenin üstü. Kemik yalnızca gövdeden ayrı duran saç, kumaş ya da aksesuara eklenebilir.';
    const most = m => [...m].sort((x, y) => y[1] - x[1])[0][0], mineToo = new Set([...this.tops.values()].flat());
    let parent = most(sums); while (mineToo.has(parent)) parent = parent.parent;
    // The chain, each bone along its own Y, with an end point that carries nothing
    const turn = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()), chain = [];
    for (let i = 0; i <= parts; i++) { const o = new THREE.Bone(); o.name = i ? `${name} · ${i + 1}` : name; (chain[i - 1] || parent).add(o); chain.push(o); body.place.set(o, new THREE.Matrix4().compose(a.clone().addScaledVector(d, i / parts), turn, ONE)); if (i < parts) springs.used.add(o); }
    this.settle(chain); this.tops.set(name, chain); springs.free.set(chain[0], carrier(parent)); springs.custom.add(name);
    springs.setup[name] = { on: true, ...defaults, ...springs.setup[name], made: kind };
    const first = new Map();
    for (const [m, found, mine] of hits) {
      const { geometry: g, skeleton: s } = m;
      if (!first.has(s)) {
        const lead = s.bones.indexOf(most(mine)), skin = body.place.get(s.bones[lead]).clone().multiply(s.boneInverses[lead]); first.set(s, s.bones.length);
        for (const o of chain.slice(0, parts)) { s.bones.push(o); s.boneInverses.push(body.place.get(o).clone().invert().multiply(skin)); }
        this.renew(s);
      }
      const { skinIndex, skinWeight } = g.attributes, n = skinIndex.count, index = new Uint16Array(n * 4), weight = new Float32Array(n * 4), base = first.get(s);
      if (!this.raw.has(g)) this.raw.set(g, { index: skinIndex, weight: skinWeight });
      for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { index[i * 4 + k] = skinIndex.getComponent(i, k); weight[i * 4 + k] = skinWeight.getComponent(i, k); }
      for (const [i, w, u] of found) {
        const l = Math.floor(u), own = Math.min(1, (u - l) * 2), parts_ = [[base + l, w * own]]; let keep = 1 - w;
        if (l) parts_.push([base + l - 1, w * (1 - own)]); else keep += w * (1 - own);
        for (let k = 0; k < 4; k++) parts_.push([index[i * 4 + k], weight[i * 4 + k] * keep]);
        const best = parts_.sort((x, y) => y[1] - x[1]).slice(0, 4), all = best.reduce((q, x) => q + x[1], 0);
        best.forEach(([b, x], k) => { index[i * 4 + k] = b; weight[i * 4 + k] = x / all; });
      }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4)).setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    }
    return '';
  }

  // The bone under the finger. x, y: pixels in the canvas
  pick(x, y) {
    const { clientWidth: w, clientHeight: h } = this.stage.canvas, q = new THREE.Vector3(); let best = '', least = 18;
    const test = (o, name) => { q.setFromMatrixPosition(o.matrixWorld).project(this.stage.camera); const d = Math.hypot((q.x + 1) / 2 * w - x, (1 - q.y) / 2 * h - y); if (d < least) { least = d; best = name; } };
    for (const o of this.known) test(o, o.name); for (const [name, c] of this.tops) c.forEach(o => test(o, name));
    return best;
  }
  // Called for every picture
  frame() {
    if (!this.shown) return;
    const line = [], lineCol = [], dot = [], dotCol = [], col = new THREE.Color(), p = new THREE.Vector3(), put = (list, cols, v, c) => { list.push(v.x, v.y, v.z); col.set(c); cols.push(col.r, col.g, col.b); }, mine = new Map([...this.tops].flatMap(([n, c]) => c.map(o => [o, n]))), all = [...this.known, ...mine.keys()], seen = new Set(all);
    for (const o of all) {
      const c = (mine.get(o) || o.name) === this.chosen ? COLOURS.chosen : COLOURS[mine.has(o) ? 'on' : this.typeOf(o)]; p.setFromMatrixPosition(o.matrixWorld); put(dot, dotCol, p, c);
      if (seen.has(o.parent)) { put(line, lineCol, p, c); put(line, lineCol, p.setFromMatrixPosition(o.parent.matrixWorld), c); }
    }
    if (this.sketch) { const ends = [this.sketch.from, this.sketch.to].map(q => this.model(q).applyMatrix4(this.root.matrixWorld)); for (const q of ends) { put(dot, dotCol, q, COLOURS.chosen); put(line, lineCol, q, COLOURS.chosen); } }
    for (const [o, v, c] of [[this.lines, line, lineCol], [this.dots, dot, dotCol]]) { o.geometry.dispose(); o.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)).setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); }
  }
}
