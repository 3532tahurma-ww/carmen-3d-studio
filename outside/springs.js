// Follow-through for hair, tails and loose cloth, after js/app/springs.js of Pacifica Studio: each bone is a damped spring behind the pose.
import * as THREE from 'three';
import { meshes } from './core.js';
import { defaults, MADE } from './tune.js';
import { kindOf } from './cel.js';
import { Flesh } from './flesh.js';

const LOOSE = /hair|(?<!de)tail|cape|cloak|coat|cloth|skirt|dress|jacket|sleeve|ribbon|scarf|veil|hood|braid|strand|bangs|fringe|ahoge|earring|necklace|pendant|tassel|feather|wing|(?<!el)bow(?!l)|strap(?!on)|antenna|^(pony|back\d|front-?1)_|髪|毛|スカート|尻尾|しっぽ|リボン|マント|袖|ネクタイ|もみあげ/i;
const FIXED = /root|base|helm|knot/i, CLOTH = /cloth|skirt|cape|cloak|coat|dress|スカート|マント/i;
// Stiff until switched on in the physics panel
const EXTRA = /stethoscope|goggle|glasses|armband|bracelet|_acc(_|$)|(^|[-_])ear(?=[lr_\d]|$)/i;
// Parts of the body never swing here, whatever else their name says
export const BODY = /^soft(chest|seat|hip|thigh|belly)|breast|boob|bust|oppai|nipple|butt(?!on|er)|glute|booty|(^|[^a-z])ass([^a-z]|$|master)|anus|anal|pussy|labia|vag|clit|penis|peener|shaft|genital|gens|crotch|pubic|pubes|strap_?on|belly|乳|胸|尻(?!尾)/i;
// Names of joints, faces and helpers: not taken for hair or cloth on the strength of the surface they carry
const JOINT = /^mid_?\d|shldr|face|eye|brow|lid|lash|lip|mouth|jaw|chin|cheek|nose|nostril|tongue|teeth|ear|temple|finger|thumb|index|middle|ring|pinky|palm|carpal|tarsal|toe|twist|roll|adjust|(^|[^a-z])ik([^a-z]|$)|ctrl|control|pole|target|helper|shoulder|clavicle|collar|spine|chest|torso|abdomen|neck|head|pelvis|hip|arm|elbow|hand|leg|thigh|knee|shin|calf|foot|neutral/i;
const STEP = 1 / 60, X = new THREE.Vector3(1, 0, 0);
const [origin, rest, target, move, direction, size] = Array.from({ length: 6 }, () => new THREE.Vector3()), [parentTurn, swing, whole] = Array.from({ length: 3 }, () => new THREE.Quaternion()), inside = new THREE.Matrix4();

export class Springs {
  static loose = o => !!o?.isBone && LOOSE.test(o.name) && !FIXED.test(o.name) && !BODY.test(o.name);
  // What each bone is: loose, extra (stiff at first), hair (told by the surface it carries; with cloth that would also catch parts of the body under it). Not in the map: it does not swing
  static sort(root, body, load) {
    const sorts = new Map(), holds = o => body.segment.has(o) || o.children.some(holds), free = o => o.isBone && !FIXED.test(o.name) && !BODY.test(o.name) && !JOINT.test(o.name) && !holds(o);
    const sum = (o, out = { hair: 0, all: 0 }) => { const l = load.get(o); if (l) for (const k in out) out[k] += l[k]; o.children.forEach(c => sum(c, out)); return out; };
    root.traverse(o => {
      if (!o.isBone) return;
      const up = sorts.get(o.parent);
      if (Springs.loose(o)) sorts.set(o, 'loose'); else if (EXTRA.test(o.name) && !FIXED.test(o.name) && !BODY.test(o.name)) sorts.set(o, 'extra');
      else if (free(o)) {
        if (up && !/wing/i.test(o.parent.name)) sorts.set(o, up); // the rest of a chain whose first bone is known
        else if (!up && o.children.filter(c => c.isBone).length < 2) { const { hair, all } = sum(o); if (all && hair > all * 0.7) sorts.set(o, 'hair'); } // a bone that several locks hang from carries the whole hairdo: it stays
      }
    });
    return sorts;
  }
  constructor(root, body, puppet) {
    this.puppet = puppet;
    this.setup = {}; // name of a chain -> its settings
    this.root = root; this.time = 0; this.owed = 0; this.list = [];
    // Many rigs carry bones of outfits that are not there
    const used = new Set(), load = new Map();
    for (const m of meshes(root)) {
      for (let o = m.parent; o && o !== root; o = o.parent) used.add(o);
      if (!m.isSkinnedMesh) continue;
      const { skinIndex, skinWeight } = m.geometry.attributes, kind = m.userData.kind = kindOf(m.material, m);
      for (let i = 0; i < skinIndex.count; i++) for (let k = 0; k < 4; k++) {
        const w = skinWeight.getComponent(i, k); if (w <= 0.01) continue;
        const b = m.skeleton.bones[skinIndex.getComponent(i, k)]; let l = load.get(b); if (!l) { load.set(b, l = { hair: 0, skin: 0, all: 0 }); used.add(b); } l.all += w; if (kind === 'hair' || kind === 'skin') l[kind] += w;
      }
    }
    const onArm = o => { for (; o && o !== root; o = o.parent) if (/^(arm|fore|hand)/.test(body.segment.get(o))) return true; return false; };
    const sorts = Springs.sort(root, body, load), still = puppet.still;
    const moves = o => { let yes = used.has(o); o.children.forEach(c => { yes = moves(c) || yes; }); return yes; }, driven = new Set(body.driven.map(([o]) => o));
    Object.assign(this, { body, onArm, used, custom: new Set(), found: sorts, still, moves, driven }); this.free = this.addable(load); this.build();
    this.flesh = new Flesh(root, body, puppet, sorts, moves);
  }
  // Bones that the person may add by hand: bone -> the segment it hangs from. Never the body: not by name, not by the skin they carry,
  // and on the trunk and thighs only what stands clear of them or hangs down like a skirt
  addable(load) {
    const { body, puppet, still } = this, { segment, joint, place } = body, own = new Map(body.driven.map(([o, n]) => [o, n])), out = new Map(), at = o => new THREE.Vector3().setFromMatrixPosition(place.get(o));
    const all = (o, l = []) => { l.push(o); o.children.forEach(c => c.isBone && all(c, l)); return l; }, low = joint.thighl.y - 0.35 * joint.thighl.distanceTo(joint.shinl);
    this.root.traverse(o => {
      if (!o.isBone || this.found.has(o) || !this.moves(o)) return;
      const under = all(o); if (under.some(b => segment.has(b) || BODY.test(b.name) || JOINT.test(b.name))) return;
      let skin = 0, sum = 0; for (const b of under) { const l = load.get(b); if (l) { skin += l.skin; sum += l.all; } } if (!sum || skin > sum * 0.02) return;
      let p = o; while (p && !own.has(p)) p = p.parent; const on = own.get(p) || 'hips';
      if (/^(hips|waist|chest|thigh)/.test(on) && !under.some(b => { const q = at(b).toArray(); return puppet.outside(q, still, true, puppet.k * 0.008) === q || !/^thigh/.test(on) && q[1] < low; })) return;
      out.set(o, on);
    });
    return out;
  }
  // The chains, with the ones added by hand (setup[name].made = Kumaş, Saç, Aksesuar)
  build() {
    const { root, body, puppet, onArm, still, moves, driven } = this, sorts = this.sorts = new Map(this.found);
    for (const s of this.list) if (s.still) s.bone.quaternion.copy(s.still);
    this.list = [];
    for (const o of this.free.keys()) { const { made } = this.setup[o.name] || {}; if (made) o.traverse(b => { if (b.isBone && !this.found.has(b)) sorts.set(b, `${made}:${o.name}`); }); }
    root.traverse(bone => {
      const sort = sorts.get(bone), made = sort?.split(':')[0], extra = sort === 'extra', loose = o => sorts.get(o) === sort;
      if (!sort || !moves(bone)) return;
      const next = bone.children.find(c => loose(c) && c.position.lengthSq() > 1e-10), end = next || bone.children.find(c => c.isBone && c.position.lengthSq() > 1e-10);
      // A last bone has no end point: bones made in Blender run along their own Y
      const axis = end ? end.position.clone() : new THREE.Vector3(0, (loose(bone.parent) && bone.position.length()) || 0.1, 0);
      let depth = 0, count = 1; for (let o = bone.parent; loose(o); o = o.parent) depth++;
      for (let o = next; o; o = o.children.find(loose)) count++;
      // The whole chain shares about 30 degrees, or long hair would swing through the body
      const place = body.place.get(bone), at = new THREE.Vector3().setFromMatrixPosition(place), turn = new THREE.Quaternion(); body.rest.get(bone).decompose(origin, turn, size);
      const cloth = (made === 'Kumaş' || CLOTH.test(bone.name)) && at.y < body.joint.chest.y;
      // What was modelled clear of the body stays clear of it, and may swing further for that
      const tip = axis.clone().applyMatrix4(place).toArray(), clear = !extra && !onArm(bone) && puppet.outside(tip, still, true, puppet.k * 0.008) === tip, far = clear ? 1.5 : 1;
      let top = bone; while (loose(top.parent)) top = top.parent; const start = new THREE.Vector3().setFromMatrixPosition(body.place.get(top)), front = cloth && start.z > body.joint.hips.z, past = front && depth > 0 && start.distanceTo(at) > body.joint.thighl.distanceTo(body.joint.shinl) * 0.9;
      // A long ponytail that was modelled standing straight out falls over the back
      const dir = axis.clone().transformDirection(place), sags = !extra && !cloth && depth > 0 && depth + count > 8 && dir.z < -0.9, fall = Math.min(1.45, depth * 0.4);
      this.list.push({ bone, chain: top.name, extra, clear, kind: sort === 'hair' ? 'Saç' : MADE.includes(made) ? made : undefined, axis, depth, cloth, still: driven.has(bone) ? null : turn, past, hang: sags ? new THREE.Vector3(0, -Math.sin(fall), -Math.cos(fall)) : cloth && (!depth || past) && dir, front, base: new THREE.Quaternion(), limit: sags ? 0.1 + depth * 0.02 : Math.min(0.14 + depth * 0.03, 0.55 / (depth + count)) * far, stiffness: 0.09 / (1 + depth * 0.5), push: new THREE.Vector3(), out: axis.clone().applyMatrix4(place).sub(body.joint.chest).setY(0).normalize(), tip: null, last: new THREE.Vector3() });
    });
  }
  chains() { return [...new Map(this.list.map(s => [s.chain, { name: s.chain, extra: s.extra, kind: s.kind }])).values(), ...this.flesh.chains()]; }
  tune(name) { return this.setup[name] || { on: !this.list.find(s => s.chain === name)?.extra, ...defaults }; }
  // Adds a bone with all that hangs from it, or takes it away again (no kind)
  make(name, kind) {
    const top = [...this.free.keys()].find(o => o.name === name); if (!top) return;
    top.traverse(b => { if (this.setup[b.name]?.made && !this.custom.has(b.name)) delete this.setup[b.name]; });
    if (kind) this.setup[name] = { on: true, ...defaults, made: kind };
    this.build();
  }
  // A push to the side, to show which part it is and how it swings
  nudge(names) { const set = new Set(names); this.flesh.nudge(set); for (const s of this.list) if (s.tip && set.has(s.chain)) s.last.x -= 0.25 * s.tip.distanceTo(origin.setFromMatrixPosition(s.bone.matrixWorld)); }
  // raised: angle of the thighs, for cloth that hangs in front of them
  update(dt, raised) {
    this.flesh.update(dt, this.setup);
    if (!this.list.length) return;
    this.owed += dt; this.time += dt; const steps = Math.floor(this.owed / STEP); this.owed -= steps * STEP;
    this.root.getWorldQuaternion(whole); inside.copy(this.root.matrixWorld).invert(); const { S } = this.puppet, pad = this.puppet.k * 0.008;
    for (const s of this.list) {
      const { bone } = s, own = this.setup[s.chain] || defaults, stiffness = s.stiffness * own.firm, limit = Math.min(s.limit * own.swing, Math.max(s.limit, 1));
      if (!(own.on ?? !s.extra)) { if (s.still) bone.quaternion.copy(s.still); s.tip = null; continue; }
      s.base.copy(s.still || bone.quaternion); bone.quaternion.copy(s.base); bone.updateWorldMatrix(true, false);
      bone.parent.matrixWorld.decompose(origin, parentTurn, size); origin.setFromMatrixPosition(bone.matrixWorld);
      if (s.hang && (!s.past || raised > 0.3)) { // cloth hangs straight down whatever the hips do, and lies on raised thighs as far as the knee
        rest.copy(s.axis).applyMatrix4(bone.matrixWorld).sub(origin).normalize(); direction.copy(s.hang);
        if (s.front && !s.past) direction.applyAxisAngle(X, -raised);
        swing.setFromUnitVectors(rest, direction.applyQuaternion(whole)); if (s.past) swing.slerp(new THREE.Quaternion(), 1 - THREE.MathUtils.smoothstep(raised, 0.3, 1));
        bone.quaternion.copy(parentTurn).multiply(s.base).premultiply(swing).premultiply(parentTurn.clone().invert()); s.base.copy(bone.quaternion); bone.updateWorldMatrix(false, false);
      }
      target.copy(s.axis).applyMatrix4(bone.matrixWorld); rest.subVectors(target, origin);
      const length = rest.length(); if (length < 1e-8) continue;
      rest.divideScalar(length);
      if (!s.tip || s.tip.distanceTo(target) > length * 3) { s.tip = target.clone(); s.last.copy(target); }
      for (let i = 0; i < steps; i++) {
        move.subVectors(s.tip, s.last).multiplyScalar(own.bounce); s.last.copy(s.tip);
        s.tip.add(move).addScaledVector(direction.subVectors(target, s.tip), stiffness);
        const gust = 0.12 * own.wind * length * stiffness * (0.25 + 0.35 * Math.sin(this.time * 1.7 + s.depth * 0.6)); s.tip.x += gust; s.tip.z -= gust * 0.7; // the light breeze of the Carmen figures
        s.tip.y -= own.weight * length * stiffness;
        s.tip.sub(origin).setLength(length).add(origin);
      }
      // Not into the body
      direction.subVectors(s.tip, origin); move.copy(s.out).applyQuaternion(whole);
      const inward = direction.dot(move) - rest.dot(move) * length;
      if (inward < 0) { direction.addScaledVector(move, -inward).setLength(length); s.tip.addVectors(origin, direction); }
      direction.normalize(); swing.setFromUnitVectors(rest, direction);
      const angle = rest.angleTo(direction);
      if (angle > limit) { swing.slerp(new THREE.Quaternion(), 1 - limit / angle); s.tip.copy(rest).applyQuaternion(swing).multiplyScalar(length).add(origin); }
      if (s.clear) { // the trunk and the thighs push it away, as they do with the hair and skirts of the Carmen figures
        const p = move.copy(s.tip).applyMatrix4(inside).toArray(), q = this.puppet.outside(p, S, true, pad);
        s.push.lerp(direction.fromArray(q).sub(move), 1 - 0.75 ** steps); // softly, or it would jump when a thigh comes near
        if (s.push.lengthSq() > 1e-10) { direction.copy(move).add(s.push).applyMatrix4(this.root.matrixWorld).sub(origin).normalize(); swing.setFromUnitVectors(rest, direction); }
      }
      bone.quaternion.copy(parentTurn).multiply(s.base).premultiply(swing).premultiply(parentTurn.invert());
    }
  }
}
