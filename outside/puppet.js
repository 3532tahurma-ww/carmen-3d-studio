// Lets a ready model do what the Carmen figures do: engine/actor.js works out the pose, this carries it over to another skeleton.
// Trunk and limbs take over the turns; hands and feet are put in place again by IK, because the proportions differ.
import * as THREE from 'three';
import { add, clamp, dot, len, lerp, mix, norm, qaxis, qbasis, qconj, qfromTo, qmul, qrot, scale, smooth, sub } from '../engine/math.js';
import { Actor, middle } from '../engine/actor.js';
import { B, BONES, armDir } from '../engine/body.js';
import { meshes } from './core.js';
import { Springs } from './springs.js';

const J = BONES.map(b => b[2]), ONE = new THREE.Vector3(1, 1, 1), SIDES = [['l', 'L', 1], ['r', 'R', -1]], TRUNK = [['waist', 'hips', 'spine'], ['chest', 'waist', 'chest'], ['neck', 'chest', 'neck'], ['head', 'neck', 'head']];
const BINS = 48, FRONT = [0, 0, 1], away = (q, from, to) => qmul(qfromTo(norm(from), norm(to)), q);

export class Puppet {
  constructor(root, body) {
    this.body = body; this.actor = new Actor([], BONES.length);
    const P = this.P = Object.fromEntries(Object.entries(body.joint).map(([n, v]) => [n, v.toArray()]));
    const legs = len(sub(J[B.thighL], J[B.shinL])) + len(sub(J[B.shinL], J[B.footL])); this.k = body.leg / legs;
    this.kt = (P.arml[1] - P.thighl[1]) / (J[B.armL][1] - J[B.thighL][1]);
    // Some rigs have the hip and chest bones elsewhere; hands are aimed from the same places on every body
    const level = y => [P.hips[0], P.thighl[1] + (y - J[B.thighL][1]) * this.kt, P.thighl[2]]; this.mark = { hips: level(J[B.hips][1]), chest: level(J[B.chest][1]), head: P.head };
    this.limb = Object.fromEntries(SIDES.map(([n, , s]) => {
      const d = (a, b) => sub(P[b + n], P[a + n]);
      return [n, { arm: d('arm', 'fore'), fore: d('fore', 'hand'), qa: qfromTo(norm(d('arm', 'fore')), armDir(s)), qf: qfromTo(norm(d('fore', 'hand')), armDir(s)), thigh: d('thigh', 'shin'), shin: d('shin', 'foot'), q1: qconj(qbasis(scale(d('thigh', 'shin'), -1), FRONT)), q2: qconj(qbasis(scale(d('shin', 'foot'), -1), FRONT)) }];
    }));
    this.measure(root);
    this.springs = new Springs(root, body, this);
    this.carried = body.driven.map(([o, name]) => [o, name, body.place.get(o)]);
  }

  // How far the trunk reaches sideways and forwards at every height, and how thick the thighs are, so that hands stay outside
  measure(root) {
    const { P } = this, own = new Map(this.body.driven.map(([o, n]) => [o, n])), carrier = o => { for (; o; o = o.parent) if (own.has(o)) return own.get(o); return ''; }, p = new THREE.Vector3(), into = root.matrixWorld.clone().invert(), thick = [];
    this.low = P.thighl[1] - 0.12 * this.k; this.high = P.neck[1]; this.wide = new Float32Array(BINS); this.deep = new Float32Array(BINS);
    for (const m of meshes(root)) {
      if (!m.isSkinnedMesh) continue;
      const { position, skinIndex, skinWeight } = m.geometry.attributes, names = m.skeleton.bones.map(b => (Springs.loose(b) ? '' : carrier(b)));
      for (let i = 0; i < position.count; i += 5) {
        let main = 0; for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, main)) main = k;
        const n = names[skinIndex.getComponent(i, main)]; if (!/^(hips|waist|chest|thigh)/.test(n)) continue;
        m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld).applyMatrix4(into);
        const x = Math.abs(p.x - P.hips[0]), z = p.z - P.hips[2], b = Math.floor((p.y - this.low) / (this.high - this.low) * BINS);
        if (n.startsWith('thigh')) { const a = P[n], d = sub(P[n.replace('thigh', 'shin')], a), v = sub([p.x, p.y, p.z], a), t = dot(v, d) / dot(d, d); if (t > 0.15 && t < 0.6) thick.push(len(sub(v, scale(d, t)))); }
        if (b < 0 || b >= BINS || (n === 'chest' && x > Math.abs(P.arml[0] - P.hips[0]) * 1.15)) continue; // wings and shoulder pieces
        this.wide[b] = Math.max(this.wide[b], x); this.deep[b] = Math.max(this.deep[b], z);
      }
    }
    thick.sort((a, b) => a - b); this.thigh = thick[Math.floor(thick.length * 0.8)] || 0.08 * this.k;
  }
  girth(list, y) { const u = clamp((y - this.low) / (this.high - this.low)) * (BINS - 1), i = Math.floor(u), at = j => list[clamp(j, 0, BINS - 1)]; return lerp(Math.max(at(i - 1), at(i)), Math.max(at(i + 1), at(i)), u - i); }

  // The body as it was modelled, in the form that solve() returns
  get still() { return Object.fromEntries(Object.entries(this.P).map(([n, p]) => [n, { turn: [0, 0, 0, 1], from: p, to: p }])); }
  // Moves a wrist, or the tip of a lock or a hem, out of the trunk and the thighs
  outside(p, S, legs = true, pad = 0.035 * this.k) {
    const { turn, to, from } = S[p[1] > S.waist.to[1] ? 'chest' : 'hips'], r = add(from, qrot(qconj(turn), sub(p, to)));
    if (r[1] >= this.low && r[1] <= this.high) {
      const x = r[0] - this.P.hips[0], z = r[2] - this.P.hips[2], a = this.girth(this.wide, r[1]) + pad, b = (z > 0 ? this.girth(this.deep, r[1]) : a * 0.8) + pad, d = Math.hypot(x / a, z / b);
      if (d < 1 && d > 1e-4) p = add(to, qrot(turn, sub([this.P.hips[0] + x / d, r[1], this.P.hips[2] + z / d], from)));
    }
    if (legs) for (const [n] of SIDES) {
      const a = S['thigh' + n].to, d = sub(S['shin' + n].to, a), t = clamp(dot(sub(p, a), d) / dot(d, d)), q = add(a, d, t), o = sub(p, q), l = len(o), r = this.thigh * lerp(1, 0.6, t) + pad;
      if (l < r && l > 1e-5) p = add(q, o, r / l);
    }
    return p;
  }

  // Where every segment goes: { turn, from (rest joint), to (new joint) }, in the space of the model
  solve(yaw) {
    const { actor: a, P, k, kt } = this, un = qaxis([0, 1, 0], -yaw), rot = n => qmul(un, a.rot[B[n]]), pos = n => qrot(un, a.pos[B[n]]), S = {};
    const put = (name, turn, to) => { S[name] = { turn, from: P[name], to }; }, from = (parent, name) => add(S[parent].to, qrot(S[parent].turn, sub(P[name], P[parent])));
    put('hips', rot('hips'), add(P.hips, sub(pos('hips'), J[0]), k));
    for (const [n, parent, b] of TRUNK) put(n, rot(b), from(parent, n));

    const sit = a.sitting;
    for (const [n, N, s] of SIDES) {
      const L = this.limb[n], hip = from('hips', 'thigh' + n), step = scale(sub(pos('foot' + N), J[B['foot' + N]]), k);
      if (step[0] * (P['foot' + n][0] - P.hips[0]) < 0) step[0] *= 0.45; // fuller legs do not cross as far
      // Seated: knees together, side by side
      const foot = add(P['foot' + n], step); foot[0] = lerp(foot[0], P.hips[0] + s * this.thigh * 0.6, sit);
      const pole = norm(mix(qrot(rot('thigh' + N), FRONT), qrot(S.hips.turn, norm([-s * 0.12, 0.7, 0.7])), sit)), leg = middle(hip, foot, len(L.thigh), len(L.shin), pole);
      put('thigh' + n, qmul(qbasis(sub(hip, leg.mid), pole), L.q1), hip);
      put('shin' + n, qmul(qbasis(sub(leg.mid, leg.end), qrot(rot('shin' + N), FRONT)), L.q2), leg.mid);
      put('foot' + n, rot('foot' + N), leg.end);
    }
    for (const [n, N, s] of SIDES) {
      const L = this.limb[n], sh = from('chest', 'arm' + n), qa = qmul(rot('arm' + N), L.qa), qf = qmul(rot('fore' + N), L.qf), el = add(sh, qrot(qa, L.arm)); let wr = add(el, qrot(qf, L.fore));
      const i = a.reach[N];
      if (i > 0.001) {
        // The target is kept relative to the part of the body it is next to
        const w = pos('hand' + N), at = (name, b, by) => add(S[name].to, qrot(S[name].turn, add(sub(this.mark[name], P[name]), qrot(qconj(rot(b)), sub(w, pos(b))), by))), y = w[1] - pos('hips')[1];
        const face = smooth(0.33, 0.45, y), chin = w[2] > pos('head')[2] + 0.12 ? face * 0.075 * k : 0;
        let goal = add(mix(mix(at('hips', 'hips', kt), at('chest', 'chest', kt), smooth(0.05, 0.25, y)), at('head', 'head', kt), face), [0, -chin, chin * 0.4]); // a hand at the chin stays below it
        // A hand on the hip lies on her own hip, however wide
        if (Math.abs(w[0] - pos('hips')[0]) > 0.14 && Math.abs(y) < 0.15 && !sit) { const h = this.mark.hips[1] + 0.05 * kt; goal = add(S.hips.to, qrot(S.hips.turn, sub([P.hips[0] + s * (this.girth(this.wide, h) + 0.02 * k), h, P.hips[2] + 0.03 * k], P.hips))); }
        if (sit > 0) { const a0 = S['thigh' + n].to, d = sub(S['shin' + n].to, a0); goal = mix(goal, add(add(a0, d, 0.65), [0, this.thigh * 0.75 + 0.03 * k, 0]), sit); }
        wr = mix(wr, goal, i);
      }
      // Not only the wrist: the middle of the forearm and the elbow stay outside as well
      let pole = norm(sub(el, sh)), end = this.outside(wr, S), arm = middle(sh, end, len(L.arm), len(L.fore), pole);
      for (let r = 0; r < 3; r++) {
        const half = mix(arm.mid, arm.end, 0.6), push = sub(this.outside(half, S, false), half), bow = sub(this.outside(arm.mid, S, false), arm.mid); if (len(push) + len(bow) < 1e-4) break;
        end = add(end, push, 0.8); pole = norm(add(pole, bow, 4 / k)); arm = middle(sh, end, len(L.arm), len(L.fore), pole);
      }
      const A = away(qa, sub(el, sh), sub(arm.mid, sh)), F = away(qf, qrot(qf, L.fore), sub(arm.end, arm.mid));
      put('arm' + n, A, sh); put('fore' + n, F, arm.mid); put('hand' + n, qmul(qmul(F, qconj(qf)), qmul(rot('hand' + N), L.qf)), arm.end);
    }
    return S;
  }

  // motion: { speed, act } as for the Carmen figures
  update(dt, yaw, motion) {
    this.actor.update(dt, { x: 0, y: 0, z: 0, yaw, mode: 'ground', vy: 0, ...motion });
    const S = this.S = this.hold ? this.still : this.solve(yaw), { rest } = this.body, now = this.now ||= new Map(), moves = {}; now.clear();
    for (const [n, { turn, from, to }] of Object.entries(S)) moves[n] = new THREE.Matrix4().compose(new THREE.Vector3(...sub(to, qrot(turn, from))), new THREE.Quaternion(...turn), ONE);
    for (const [o, n, place] of this.carried) now.set(o, moves[n].clone().multiply(place));
    const placed = o => { if (!now.has(o)) now.set(o, rest.has(o) ? placed(o.parent).clone().multiply(rest.get(o)) : new THREE.Matrix4()); return now.get(o); }, size = new THREE.Vector3();
    for (const [o] of this.carried) placed(o.parent).clone().invert().multiply(now.get(o)).decompose(o.position, o.quaternion, size);
    // How far the thighs are raised: cloth in front lies on them
    const back = qconj(S.hips.turn), up = SIDES.map(([n]) => { const d = qrot(back, norm(sub(S['shin' + n].to, S['thigh' + n].to))); return Math.max(0, Math.atan2(d[2], -d[1])); });
    this.springs.update(dt, Math.min(...up) * 0.75 + Math.max(...up) * 0.25);
  }
  get sitting() { return this.hold ? 0 : this.actor.sitting; }
  // The top of the stool, below the thighs of the seated figure
  get seat() { const { thighl: l, thighr: r } = this.S; return [(l.to[0] + r.to[0]) / 2, Math.min(l.to[1], r.to[1]) - this.thigh * 0.95, l.to[2]]; }
}
