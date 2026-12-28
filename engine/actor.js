// Moves a skinned character: blended procedural poses, leg and arm IK, and springy chains.
import { add, clamp, dot, ease, len, lerp, norm, qaxis, qbasis, qconj, qeuler, qfromTo, qmul, qrot, scale, smooth, sub, wrapAngle } from './math.js';
import { ARM_ANGLE, B, BONES, armDir } from './body.js';
import { ACTS, ROUND, SEAT } from './moves.js';
import { defaults } from '../outside/tune.js';
import { partOf } from '../chains.js';

// A pose is a flat set of numbers, so poses blend by plain weighted sums.
// h: hips offset and rotation, s: spine, c: chest, n: head. Arms: f forward, o outwards, t twist, e elbow, w wrist.
// gR: tilt of the weapon in the hand, tw: second hand on the shaft, pull: bowstring, ry: whole turn, lift: off the ground.
// Feet: position relative to the root, p pitch. k: knees apart. i: arm IK amount with its hand target.
const KEYS = ['hx', 'hy', 'hz', 'hp', 'hr', 'hw', 'sp', 'sr', 'sw', 'cp', 'cr', 'cw', 'np', 'nr', 'nw', 'k', 'gR', 'tw', 'pull', 'ry', 'lift'];
for (const s of ['L', 'R']) for (const k of ['f', 'o', 't', 'e', 'w', 'x', 'y', 'z', 'p', 'i', 'hx', 'hy', 'hz']) KEYS.push(k + s);
const REST = { xL: 0.075, xR: -0.075, oL: 0.14, oR: 0.14, eL: 0.2, eR: 0.2 };
const pose = o => KEYS.map(k => o[k] ?? REST[k] ?? 0);
const { sin, cos, PI } = Math, TAU = PI * 2;

const wave = (t, f, p = 0) => sin(t * f * TAU + p);
const POSES = {
  idle({ t, still }) {
    const b = wave(t, 0.24), shift = wave(t, 0.055), look = smooth(5, 6, still % 13) * (1 - smooth(9, 10.4, still % 13));
    return {
      hx: 0.028 + shift * 0.01, hy: -0.014 + b * 0.0025, hr: 0.085 + shift * 0.02, hw: 0.1, sr: -0.075 - shift * 0.018, sp: -0.03, cp: 0.01 + b * 0.014, cr: -0.03, cw: -0.06,
      np: 0.03 - b * 0.012, nr: 0.04, nw: -0.04 + look * 0.45,
      fL: 0.02, oL: 0.19 + b * 0.012, eL: 0.4, tL: 0.35, fR: -0.04, oR: 0.17 + b * 0.012, eR: 0.34, tR: 0.3, wL: 0.1, wR: 0.05,
      xL: 0.085, zL: 0.0, xR: -0.095, zR: 0.075, pR: 0, k: 0.06,
    };
  },
  move({ phase, speed }) {
    const r = smooth(2, 4.2, speed), q = smooth(5.2, 7.4, speed);
    const S = lerp(0.68, lerp(0.86, 1.1, q), r), d = lerp(0.58, lerp(0.36, 0.28, q), r), o = {};
    for (const [s, off] of [['L', 0], ['R', 0.5]]) {
      const p = (phase + off) % 1, sgn = s === 'L' ? 1 : -1;
      if (p < d) {
        const u = p / d;
        o['z' + s] = lerp(S * 0.46, -S * 0.54, u); o['y' + s] = 0.05 * smooth(0.72, 1, u) * (1 + r); o['p' + s] = lerp(-0.22, 0, smooth(0, 0.2, u)) + smooth(0.62, 1, u) * 0.75;
      } else {
        const u = (p - d) / (1 - d), arc = sin(PI * u ** 0.8), e = u * u * (3 - 2 * u), m = -S * (1 - d) / d * lerp(1, 0.55, r);
        // Leaves and meets the ground at the speed of the ground
        o['z' + s] = lerp(-S * 0.54, S * 0.46, e) + m * u * (1 - u) * (1 - 2 * u) + r * 0.06 * sin(PI * u);
        o['y' + s] = lerp(0.13, lerp(0.34, 0.46, q), r) * arc + 0.05 * (1 + r) * (1 - smooth(0, 0.3, u)); o['p' + s] = lerp(0.75, -0.22, smooth(0.05, 0.75, u)) + r * 0.45 * sin(PI * clamp(u * 1.4));
      }
      o['x' + s] = sgn * lerp(0.03, 0.04, r); // nearly on one line
      const a = cos((phase + off) * TAU + 0.25); // each arm swings against its own leg
      o['f' + s] = -a * lerp(0.34, lerp(0.62, 0.82, q), r) - r * 0.18; o['e' + s] = lerp(0.42, 1.5, r) - a * lerp(0.12, 0.2, r); o['o' + s] = lerp(0.2, 0.25, r); o['t' + s] = lerp(0.35, 0.5, r); o['w' + s] = 0.05 - 0.16 * cos((phase + off) * TAU - 0.5);
    }
    const w = sin(phase * TAU - 0.2), c = cos(phase * TAU + 0.25), up = cos((phase * 2 - d) * TAU);
    return {
      ...o, hy: lerp(-0.022, -0.062, r) - up * lerp(0.013, 0.032, r), hx: w * lerp(0.042, 0.016, r), hw: c * lerp(0.17, 0.2, r) * -1, hr: w * lerp(0.15, 0.08, r), sr: -w * lerp(0.105, 0.05, r), nr: w * lerp(0.03, 0.01, r),
      hp: lerp(0.02, lerp(0.13, 0.24, q), r), sp: lerp(0, 0.06, r), sw: c * lerp(0.13, 0.16, r), cw: c * lerp(0.14, 0.2, r), cp: lerp(-0.02, 0.03, r), cr: -w * lerp(0.06, 0.035, r),
      np: lerp(-0.01, lerp(-0.16, -0.26, q), r), nw: -c * lerp(0.07, 0.15, r), k: 0.03,
    };
  },
  jump: () => ({ hp: 0.05, sp: -0.05, cp: -0.1, np: -0.12, fL: 0.35, oL: 0.75, eL: 0.55, fR: -0.35, oR: 0.8, eR: 0.5, xL: 0.07, yL: 0.3, zL: 0.12, pL: 0.35, xR: -0.07, yR: 0.1, zR: -0.2, pR: 0.8 }),
  fall: ({ t }) => ({ hp: 0.1, sp: 0.05, cp: -0.05, np: 0.12, fL: 0.25, oL: 1.2 + wave(t, 1.6) * 0.06, eL: 0.5, fR: 0.1, oR: 1.25 - wave(t, 1.6) * 0.06, eR: 0.45, xL: 0.1, yL: 0.2, zL: 0.14, pL: 0.3, xR: -0.1, yR: 0.15, zR: -0.14, pR: 0.55 }),
  land: () => ({ hy: -0.22, hz: -0.05, hp: 0.32, sp: 0.18, cp: 0.12, np: -0.3, fL: -0.25, oL: 0.55, eL: 0.4, fR: -0.25, oR: 0.55, eR: 0.4, xL: 0.11, zL: 0.1, xR: -0.11, zR: -0.08, k: 0.3 }),
  glide: ({ t }) => ({ hp: 0.55 + wave(t, 0.3) * 0.03, sp: -0.12, cp: -0.16, np: -0.3, fL: -0.2, oL: 1.28 + wave(t, 0.4) * 0.05, eL: 0.22, fR: -0.2, oR: 1.28 + wave(t, 0.4) * 0.05, eR: 0.22, tL: -0.4, tR: -0.4, xL: 0.055, yL: 0.16, zL: -0.42 + wave(t, 0.35) * 0.03, pL: 1.25, xR: -0.055, yR: 0.27, zR: -0.33 + wave(t, 0.35, 1) * 0.03, pR: 1.15 }),
  climb({ climb }) {
    const o = { hp: 0.02, cp: -0.06, np: -0.25, hz: 0.02, hy: -0.06, k: 0.55, hr: sin(climb * TAU) * 0.07, cr: -sin(climb * TAU) * 0.08 };
    for (const [s, sgn, off] of [['L', 1, 0], ['R', -1, 0.5]]) {
      const a = sin((climb + off) * TAU), lift = Math.max(0, cos((climb + off) * TAU)), f = sin((climb + off + 0.5) * TAU), step = Math.max(0, cos((climb + off + 0.5) * TAU));
      Object.assign(o, { ['i' + s]: 1, ['hx' + s]: sgn * 0.2, ['hy' + s]: 1.6 + a * 0.17, ['hz' + s]: 0.27 - lift * 0.1, ['x' + s]: sgn * 0.13, ['y' + s]: 0.2 + f * 0.16, ['z' + s]: 0.15 - step * 0.09, ['p' + s]: -0.35, ['w' + s]: 0.3 });
    }
    return o;
  },
  swim({ stroke, speed }) {
    const go = smooth(0.3, 1.4, speed), a = stroke * TAU, o = { hp: go * 1.22, sp: 0, cp: -0.1 * go, np: -0.72 * go, hy: 0.12 * go, k: 0.15 };
    for (const [s, off] of [['L', 0], ['R', PI]]) {
      const reachOut = 0.5 - 0.5 * cos(a), kick = sin(a * 2 + off) * (0.05 + 0.05 * go);
      o['f' + s] = lerp(0.35, lerp(2.7, 0.9, reachOut), go); o['o' + s] = lerp(0.8 + 0.2 * sin(a), lerp(0.1, 1.0, sin(PI * reachOut)), go); o['e' + s] = lerp(0.6, 0.3, go);
      o['z' + s] = lerp(kick * 2, -0.74, go); o['y' + s] = lerp(0.14 + kick, 0.76 + kick, go); o['x' + s] = (s === 'L' ? 1 : -1) * 0.07; o['p' + s] = lerp(0.6, 1.5, go);
    }
    return o;
  },
};

// Act poses are filled up from a relaxed stance
const CLIPS = Object.fromEntries(Object.entries(ACTS).map(([n, keys]) => [n, keys.map(([t, o]) => [t, pose(o)])]));
function clip(name, t) {
  const c = CLIPS[name]; let i = 1;
  while (i < c.length - 1 && t > c[i][0]) i++;
  // Keeps moving through a key where the movement goes on, and rests only where it turns back; the ends join into a loop
  const n = c.length - 1, L = b => { const w = Math.floor(b / n), [s, p] = c[b - w * n]; return [s + w, p, w]; }, [ta, p] = c[i - 1], [tb, q] = c[i], [t0, o, w0] = L(i - 2), [t3, r, w3] = L(i + 1), h = tb - ta, k = clamp((t - ta) / h);
  const slope = (x, y) => (x * y <= 0 ? 0 : Math.sign(x) * Math.min(Math.abs(x + y) / 2, 3 * Math.abs(x), 3 * Math.abs(y)));
  return p.map((v, j) => {
    const whole = c[n][1][j] - c[0][1][j], x = (v - o[j] - w0 * whole) / (ta - t0), y = (q[j] - v) / h, z = (r[j] + w3 * whole - q[j]) / (t3 - tb), a = slope(x, y) * h, b = slope(y, z) * h, k2 = k * k, k3 = k2 * k;
    return v * (2 * k3 - 3 * k2 + 1) + a * (k3 - 2 * k2 + k) + q[j] * (3 * k2 - 2 * k3) + b * (k3 - k2);
  });
}
// Movements made in the animation editor (anim.js): keys as in moves.js, round in seconds. Without keys it is taken away again
export function learn(name, keys, round) {
  if (keys?.length >= 2) { CLIPS[name] = keys.map(([t, o]) => [t, pose(o)]); ROUND[name] = round; } else { delete CLIPS[name]; delete ROUND[name]; }
}
// A movement at a moment, as the editor reads it
export const POSE_KEYS = KEYS;
const named = p => Object.fromEntries(p.map((v, i) => [KEYS[i], v]));
export const sample = (name, t) => named(clip(name, clamp(t)));
export const full = o => named(pose(o));
const AT = Object.fromEntries(KEYS.map((n, i) => [n, i])), HANDS = ['L', 'R'].map(s => [AT['i' + s], [AT['hx' + s], AT['hy' + s], AT['hz' + s]]]);
// Poses blend; a hand that had no target yet takes the target of the other pose at once
function between(p, q, t) {
  const o = p.map((v, i) => lerp(v, q[i], t));
  for (const [i, at] of HANDS) for (const k of at) if (p[i] < 0.01) o[k] = q[k]; else if (q[i] < 0.01) o[k] = p[k];
  return o;
}
// While aiming, the legs keep walking
const UPPER = KEYS.map(k => !/^(h[xyzpr]|k|[xyzp][LR]|lift)$/.test(k));

const J = BONES.map(b => b[2]), PARENT = BONES.map(b => (b[1] ? B[b[1]] : -1));
const LIMB = {};
for (const [n, s] of [['L', 1], ['R', -1]]) {
  const [h, k, a] = [J[B['thigh' + n]], J[B['shin' + n]], J[B['foot' + n]]], [sh, el, wr] = [J[B['arm' + n]], J[B['fore' + n]], J[B['hand' + n]]];
  LIMB[n] = {
    s, hip: h, l1: len(sub(k, h)), l2: len(sub(a, k)), q1: qconj(qbasis(norm(sub(h, k)), [0, 0, 1])), q2: qconj(qbasis(norm(sub(k, a)), [0, 0, 1])),
    a1: len(sub(el, sh)), a2: len(sub(wr, el)), qa: qconj(qbasis(scale(armDir(s), -1), [0, 0, 1])), bend: [cos(ARM_ANGLE), s * sin(ARM_ANGLE), 0],
  };
}
const ANKLE = 0.085;

// Middle joint of a two-part limb reaching from a to c, bending towards `pole`
export function middle(a, c, l1, l2, pole) {
  let d = sub(c, a), L = len(d);
  const max = (l1 + l2) * 0.9985;
  if (L > max) { c = add(a, d, max / L); d = sub(c, a); L = max; }
  const n = scale(d, 1 / (L || 1)), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L || 1), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  return { mid: add(add(a, n, x), norm(sub(pole, scale(n, dot(pole, n)))), h), end: c };
}

export class Actor {
  // soft: springy parts of the body (soft.js), the last joints; flex: how strongly the body gives, 0 is stiff
  constructor(chains, count, size = 1, soft = [], flex = 1) {
    this.soft = soft; this.flex = flex; this.follow = null; this.tune = {}; // tune: settings of the physics panel per part (chains.js)
    this.chains = chains; this.count = count; this.size = size;
    this.pos = Array.from({ length: count }, () => [0, 0, 0]);
    this.rot = Array.from({ length: count }, () => [0, 0, 0, 1]);
    this.rest = [...J];
    for (const c of chains) c.points.slice(0, -1).forEach((p, i) => { this.rest[c.first + i] = p; });
    soft.forEach((p, i) => { this.rest[count - soft.length + i] = p.at; });
    this.palette = new Float32Array(count * 12);
    this.pose = pose({}); this.weights = { idle: 1 };
    this.t = 0; this.phase = 0; this.climb = 0; this.stroke = 0; this.still = 0; this.tilt = 0; this.lean = 0; this.lastYaw = 0;
    this.lift = { L: 0, R: 0, hips: 0 }; this.blink = 2; this.landing = 0; this.sim = null; this.carry = 0;
  }

  // s: { x, y, z, yaw, mode, speed, vy, climbing: [up, side], slope, ground(x, z) }
  update(dt, s) {
    this.t += dt;
    // Starts and stops within a few steps instead of at once
    this.pace = this.sim ? lerp(this.pace, s.speed, ease(5, dt)) : s.speed; if (Math.abs(this.pace - s.speed) < 0.01) this.pace = s.speed;
    s = { ...s, speed: this.pace };
    const stepped = this.phase;
    this.phase = (this.phase + dt * s.speed / lerp(1.17, lerp(2.4, 3.9, smooth(5.2, 7.4, s.speed)), smooth(2, 4.2, s.speed))) % 1;
    // A foot lands at the start (left) and in the middle (right) of each round
    this.footfall = s.mode === 'ground' && s.speed > 0.3 ? (this.phase < stepped ? 'L' : stepped < 0.5 && this.phase >= 0.5 ? 'R' : '') : '';
    const [cu, cs] = s.climbing || [0, 0];
    this.climb = (this.climb + dt * (cu * 0.95 || Math.abs(cs) * 0.9) + 1) % 1;
    this.stroke = (this.stroke + dt * (0.35 + s.speed * 0.22)) % 1;
    this.still = s.mode === 'ground' && s.speed < 0.2 ? this.still + dt : 0;
    this.landing = Math.max(0, this.landing - dt * 3.4);
    if (this.wasAir && s.mode === 'ground') this.landing = clamp(-this.fell / 13, 0.15, 1);
    this.wasAir = s.mode === 'air' || s.mode === 'glide';
    if (this.wasAir) this.fell = s.vy;

    // Blend towards the poses that fit the current motion
    const go = smooth(0.05, 1.1, s.speed), want = { idle: 0, move: 0, jump: 0, fall: 0, glide: 0, climb: 0, swim: 0 };
    if (s.mode === 'ground') { want.idle = 1 - go; want.move = go; } else if (s.mode === 'air') { want.jump = smooth(-2, 2.5, s.vy); want.fall = 1 - want.jump; } else want[s.mode] = 1;
    const k = ease(s.mode === 'ground' ? 5.5 : 11, dt), sum = new Array(KEYS.length).fill(0);
    let total = 0;
    for (const m in want) {
      const w = this.weights[m] = lerp(this.weights[m] || 0, want[m], k);
      if (w < 0.004) continue;
      const p = pose(POSES[m]({ t: this.t, still: this.still, phase: this.phase, speed: s.speed, climb: this.climb, stroke: this.stroke }));
      for (let i = 0; i < p.length; i++) sum[i] += p[i] * w;
      total += w;
    }
    const crouch = this.landing * (s.speed > 2 ? 0.35 : 0.9);
    const land = pose(POSES.land()), P = {};
    KEYS.forEach((n, i) => { P[n] = lerp(sum[i] / total, land[i], crouch); });
    // An attack or gesture on top of that
    const act = s.act;
    if (act) {
      if (this.clip && this.clip.name !== act.name && this.acting) { this.clipFrom = this.clipPose; this.clipFrom[AT.ry] = wrapAngle(this.clipFrom[AT.ry]); this.fresh = 0; }
      this.clip = act; this.clipPose = clip(act.name, clamp(act.t));
      if (this.clipFrom) { this.fresh += dt / 0.8; if (this.fresh >= 1) this.clipFrom = null; else this.clipPose = between(this.clipFrom, this.clipPose, smooth(0, 1, this.fresh)); }
    }
    this.act = clamp((this.act || 0) + (act ? dt : -dt) / 0.7); this.acting = smooth(0, 1, this.act);
    if (this.acting) { const mixed = between(KEYS.map(n => P[n]), this.clipPose, this.acting); KEYS.forEach((n, i) => { if (!this.clip.upper || UPPER[i]) P[n] = mixed[i]; }); }
    if (act?.pitch) { P.cr += act.pitch * 0.7; P.oL += act.pitch * 0.3; } // aiming up or down
    P.ry = this.acting ? wrapAngle(this.clipPose[AT.ry]) * this.acting : 0;
    this.sitting = this.acting && this.clip.name === 'sit' ? this.acting : 0;
    this.grip = P.gR; this.pull = P.pull; this.reach = { L: P.iL, R: P.iR };
    this.sway(dt, s, P);
    this.skeleton(dt, s, P);
    this.give(dt, s.speed);
    this.floor = s.y; this.springs(dt);
    this.fill();

    this.blink -= dt;
    if (this.blink < -0.16) this.blink = 1.6 + Math.random() * 3.6;
    this.face = this.blink > 0 ? 0 : this.blink > -0.04 || this.blink < -0.12 ? 1 : 2;
  }

  // The upper body, head and arms trail behind when she turns, starts or stops, then swing back
  sway(dt, s, P) {
    if (!this.sim || !this.follow) this.follow = { yaw: s.yaw, spin: 0, last: s.yaw, go: s.speed, push: 0 };
    const f = this.follow; if (!dt || !this.flex) return;
    const n = Math.ceil(dt * 120), h = dt / n, rate = (s.yaw - f.last) / dt, soft = (v, max) => max * Math.tanh(v / max);
    for (let i = 1; i <= n; i++) {
      f.spin += ((lerp(f.last, s.yaw, i / n) - f.yaw) * 170 + (rate - f.spin) * 9) * h; f.yaw += f.spin * h;
      f.push += ((s.speed - f.go) * 120 - f.push * 9) * h; f.go += f.push * h;
    }
    f.last = s.yaw;
    const lag = soft((f.yaw - s.yaw) * 1.6, 0.4) * this.flex, back = soft((s.speed - f.go) * 0.05, 0.12) * this.flex, out = Math.min(0.16, Math.abs(f.spin) * 0.03) * this.flex;
    P.sw += lag * 0.3; P.cw += lag * 0.35; P.nw += lag * 0.3; P.sp -= back * 0.5; P.cp -= back * 0.6; P.np += back * 0.5;
    P.fL -= lag * 0.5; P.fR += lag * 0.5; P.oL += out; P.oR += out;
  }

  // Soft parts of the body: a weight on a spring, held by its bone. Footfalls shake it, mostly on their own side
  give(dt, speed) {
    const { soft, pos, rot } = this, first = this.count - soft.length;
    if (!this.sim || !this.hung) this.hung = [];
    this.moved = {};
    soft.forEach((p, i) => {
      const b = B[p.parent], at = add(pos[b], qrot(rot[b], sub(p.at, J[b])));
      let w = this.hung[i];
      if (!w || len(sub(at, w.last)) > 0.5) w = this.hung[i] = { x: at, v: [0, 0, 0], last: at };
      if (this.footfall) w.v = add(w.v, add([0, -1, 0], qrot(rot[b], [Math.sign(p.at[0]), 0, 0]), p.aside || 0), p.step * lerp(0.13, 0.3, smooth(1.4, 4.5, speed)) * (/[LR]$/.test(p.name) && !p.name.endsWith(this.footfall) ? 0.55 : 1));
      if (dt) {
        const n = Math.ceil(dt * 120), h = dt / n, o = TAU * p.hz, go = scale(sub(at, w.last), 1 / dt);
        for (let j = 1; j <= n; j++) {
          const to = add(w.last, go, h * j);
          w.v = add(add(w.v, sub(to, w.x), o * o * h), sub(go, w.v), 2 * p.damp * o * h); w.x = add(w.x, w.v, h);
        }
        w.last = at;
      }
      const off = sub(w.x, at), l = len(off);
      const move = scale(off, l > 1e-7 ? p.limit * Math.tanh(l / p.limit) / l * Math.min(1.5, this.flex * p.give) : 0), arm = qrot(rot[b], scale(p.root, -1));
      this.moved[p.name] = move; pos[first + i] = add(at, move); rot[first + i] = qmul(qfromTo(norm(arm), norm(add(arm, move))), rot[b]);
    });
  }

  skeleton(dt, s, P) {
    const { pos, rot } = this, turn = dt ? wrapAngle(s.yaw - this.lastYaw) / dt : 0;
    this.lastYaw = s.yaw;
    this.lean = lerp(this.lean, clamp(-turn * 0.045 * Math.min(1, s.speed / 5), -0.26, 0.26), ease(7, dt));
    this.tilt = lerp(this.tilt, s.mode === 'climb' ? s.slope : 0, ease(9, dt));
    const root = [s.x, s.y + P.lift, s.z], qr = qmul(qeuler(0, s.yaw + P.ry, 0), qmul(qaxis([1, 0, 0], this.tilt), qaxis([0, 0, 1], this.lean)));
    const world = p => add(root, qrot(qr, p));

    // Fit both feet to the ground below them
    const planted = this.weights.idle + this.weights.move, feet = {};
    let lowest = 0;
    for (const n of ['L', 'R']) {
      let up = 0;
      if (s.ground && s.mode === 'ground') { const f = world([P['x' + n], 0, P['z' + n]]); up = clamp(s.ground(f[0], f[2]) - s.y, -0.4, 0.4); }
      this.lift[n] = lerp(this.lift[n], up, ease(18, dt));
      lowest = Math.min(lowest, this.lift[n]);
    }
    this.lift.hips = lerp(this.lift.hips, lowest * clamp(planted), ease(12, dt));

    const local = {
      spine: qeuler(P.sp, P.sw, P.sr), chest: qeuler(P.cp, P.cw, P.cr), neck: qeuler(P.np * 0.4, P.nw * 0.4, P.nr * 0.4), head: qeuler(P.np * 0.6, P.nw * 0.6, P.nr * 0.6),
    };
    pos[0] = world(add(J[0], [P.hx, P.hy + this.lift.hips, P.hz])); rot[0] = qmul(qr, qeuler(P.hp, P.hw, P.hr));
    const join = i => { const p = PARENT[i]; pos[i] = add(pos[p], qrot(rot[p], sub(J[i], J[p]))); return rot[p]; };
    for (const n of ['spine', 'chest', 'neck', 'head']) { const i = B[n]; rot[i] = qmul(join(i), local[n]); }

    for (const n of ['L', 'R']) {
      const L = LIMB[n], { s: sg } = L, [th, sn, ft, ar, fo, ha] = ['thigh', 'shin', 'foot', 'arm', 'fore', 'hand'].map(b => B[b + n]);
      join(th);
      const pitch = P['p' + n], target = world([P['x' + n], P['y' + n] + ANKLE + this.lift[n] + Math.max(0, sin(pitch)) * 0.075, P['z' + n]]);
      const pole = qrot(qr, norm([sg * (0.06 + P.k), 0.25 * sin(P.hp), 1])), leg = middle(pos[th], target, L.l1, L.l2, pole);
      // The front of the leg turns with it, so that a raised thigh does not twist around itself
      const up = qrot(qr, [0, 1, 0]), t1 = norm(sub(pos[th], leg.mid)), t2 = norm(sub(leg.mid, leg.end)), f1 = qrot(qfromTo(up, t1), pole), f2 = qrot(qfromTo(t1, t2), f1);
      rot[th] = qmul(qbasis(t1, f1), L.q1);
      rot[sn] = qmul(qbasis(t2, f2), L.q2);
      pos[sn] = leg.mid; pos[ft] = leg.end;
      feet[n] = leg.end;
      rot[ft] = qmul(qr, qmul(qaxis([0, 1, 0], sg * (0.1 + P.k * 0.5)), qaxis([1, 0, 0], pitch)));

      const parent = join(ar), swing = qmul(qaxis([1, 0, 0], -P['f' + n]), qmul(qaxis([0, 0, 1], sg * (P['o' + n] - ARM_ANGLE)), qaxis(armDir(sg), -sg * P['t' + n])));
      rot[ar] = qmul(parent, swing);
      join(fo);
      rot[fo] = qmul(rot[ar], qaxis(L.bend, -P['e' + n]));
      if (P['i' + n] > 0.001) {
        // The wrist glides from where the pose has it to its target, the elbow follows; both bones only swing, so nothing flips over
        const i = P['i' + n], out = [0, 1, 2].map(k => armDir(sg)[k]), wr = add(pos[fo], qrot(rot[fo], out), L.a2), goal = world([P['hx' + n], P['hy' + n], P['hz' + n]]);
        const down = qrot(qr, norm([sg * 0.6, -0.8, -0.25])), bent = norm(sub(pos[fo], pos[ar])), a = middle(pos[ar], wr.map((v, k) => lerp(v, goal[k], i)), L.a1, L.a2, norm(bent.map((v, k) => lerp(v, down[k], i))));
        const swing2 = (q, dir) => qmul(qfromTo(norm(qrot(q, out)), norm(dir)), q);
        rot[ar] = swing2(rot[ar], sub(a.mid, pos[ar]));
        join(fo);
        rot[fo] = swing2(qmul(rot[ar], qaxis(L.bend, -P['e' + n])), sub(a.end, a.mid));
      }
      join(ha);
      rot[ha] = qmul(rot[fo], qaxis(L.bend, -P['w' + n]));
    }
    this.feet = feet;
    if (P.tw > 0.03) { // left hand on the shaft, ahead of the right
      const h = rot[B.handR], a = qrot(h, armDir(-1)), dir = add(scale(qrot(h, [0, 0, 1]), cos(P.gR)), a, sin(P.gR)), at = add(add(pos[B.handR], a, 0.07), dir, 0.42);
      const L = LIMB.L, down = qrot(qr, norm([0.7, -0.7, -0.1])), m = middle(pos[B.armL], at, L.a1, L.a2, down), fwd = scale(down, -1), blend = (p, q) => { const e = dot(p, q) + p[3] * q[3] < 0 ? -1 : 1, o = p.map((v, k) => lerp(v, q[k] * e, P.tw)), l = Math.hypot(...o); return o.map(v => v / l); };
      rot[B.armL] = blend(rot[B.armL], qmul(qbasis(norm(sub(pos[B.armL], m.mid)), fwd), L.qa)); join(B.foreL);
      rot[B.foreL] = blend(rot[B.foreL], qmul(qbasis(norm(sub(m.mid, m.end)), fwd), L.qa)); join(B.handL); rot[B.handL] = rot[B.foreL];
    }
  }

  // Hair and cloth: each joint keeps some momentum, wants its rest direction, and stays outside the body
  springs(dt) {
    const { chains, pos, rot, rest } = this, root = pos[0];
    const jump = this.sim && len(sub(root, this.lastRoot)) > 3;
    this.lastRoot = root;
    if (!this.sim || jump) {
      this.sim = chains.map(c => c.points.slice(1).map(p => { const w = add(pos[B[c.parent]], qrot(rot[B[c.parent]], sub(p, J[B[c.parent]]))); return { now: w, was: w }; }));
    }
    const at = (b, p) => add(pos[B[b]], qrot(rot[B[b]], sub(p, J[B[b]])));
    const legs = ['L', 'R'].flatMap(n => [[pos[B['thigh' + n]], pos[B['shin' + n]], 0.1, 0.074], [pos[B['shin' + n]], pos[B['foot' + n]], 0.074, 0.055]]);
    // Between two raised thighs cloth stays stretched
    const web = (a, b) => scale(add(pos[B[a]], pos[B[b]]), 0.5), lap = [web('thighL', 'thighR'), web('shinL', 'shinR'), 0.09, 0.066];
    const trunk = [[at('chest', [0, 1.36, -0.015]), at('spine', [0, 1.12, -0.005]), 0.108, 0.1], [at('spine', [0, 1.1, -0.005]), at('hips', [0, 0.93, -0.03]), 0.1, 0.135], [at('chest', [0.13, 1.375, -0.01]), at('chest', [-0.13, 1.375, -0.01]), 0.072, 0.072]];
    const seat = this.sitting > 0.5 && add(root, qrot(qaxis([0, 1, 0], this.lastYaw), sub(SEAT, [0, root[1], -0.13])));
    // How far each thigh is raised; skirts are lifted with it instead of being pierced
    const back = qconj(rot[0]), raised = ['L', 'R'].map(n => { const i = B['thigh' + n], d = qrot(back, norm(sub(pos[B['shin' + n]], pos[i]))); return Math.max(0, Math.atan2(d[2], -d[1])); });
    if (Math.min(...raised) > 0.6) legs.push(lap);
    this.carry = Math.min(this.carry + dt, 0.05);
    const h = 1 / 90, floor = this.floor + 0.05;
    let steps = 0;
    while (this.carry >= h) { this.carry -= h; steps++; }
    const { softHipL: ml, softHipR: mr } = this.moved;
    chains.forEach((c, ci) => {
      // More swing than built in: held less, and allowed to bend further
      const own = this.tune[partOf(c.name)] || defaults, swing = own.on === false ? 0 : own.swing, more = Math.max(1, swing), stiff = c.stiff * own.firm / more, damp = Math.max(0.3, 1 - c.drag * 0.45 * (1 - own.bounce) / (1 - defaults.bounce)), limit = c.limit && Math.min(1.2, c.limit * more);
      const pi = B[c.parent], cloth = !c.hair && c.parent === 'hips', hits = c.hair ? trunk : legs, p0 = c.points[0], share = smooth(-0.05, 0.05, p0[0]);
      // Seated, the front lies along the thighs, the sides hang down and the back is tucked under her
      const under = cloth && (seat || c.long) ? this.sitting * smooth(0.03, -0.05, p0[2]) : 0, lift = cloth ? lerp(raised[1], raised[0], share) * smooth(-0.06 + 0.04 * this.sitting, c.long ? 0.03 + 0.055 * (1 - this.sitting) : 0.085, p0[2]) : 0, turns = c.long ? [lift * 0.96 + under * 1.4, lift * 0.06] : [lift * lerp(0.68, 0.92, smooth(1.35, 1.8, lift)) + under * 0.35, lift * 0.88 + under * 1.7], pad = c.hair ? 0.016 : 0.012 + (0.024 + 0.022 * smooth(1.2, 1.7, Math.max(...raised)) * (1 - this.sitting)) * smooth(0.3, 1, Math.max(...raised));
      let prev = pi;
      c.points.slice(0, -1).forEach((p, i) => {
        const b = c.first + i, P = this.sim[ci][i]; let from = add(pos[prev], qrot(rot[prev], sub(p, rest[prev]))); const dirRest = sub(c.points[i + 1], p), L = len(dirRest), want = qrot(rot[prev], scale(dirRest, 1 / L));
        // A skirt is carried by the seat below it
        if (!i && ml && c.parent === 'hips') { const l = smooth(-0.05, 0.05, p[0]), k = smooth(0.03, -0.07, p[2]) * 0.8; from = add(add(from, ml, l * k), mr, (1 - l) * k); }
        const aim = cloth ? qrot(rot[0], qrot(qaxis([1, 0, 0], -turns[Math.min(i, 1)]), norm([dirRest[0] * (1 - 0.7 * Math.min(1, lift + under)), dirRest[1], dirRest[2]]))) : want;
        pos[b] = from;
        for (let k = 0; k < steps; k++) {
          const breeze = (sin(this.t * 1.7 + ci * 0.8 + i * 0.6) * 0.35 + 0.25) * own.wind, v = sub(P.now, P.was), pull = stiff * h * 0.55 * L * 5;
          let n = add(add(P.now, v, damp), aim, pull);
          n = add(n, [breeze * 0.35, -c.gravity * 1.6, breeze * -0.25], h * h * 5); n = add(n, [0, -1, 0], pull * own.weight);
          n = add(from, norm(sub(n, from)), L);
          for (let round = under > 0.3 ? 0 : cloth ? 2 : 1; round; round--) for (const [a, e, ra, re] of hits) {
            const ab = sub(e, a), t = clamp(dot(sub(n, a), ab) / dot(ab, ab)), q = add(a, ab, t), o = sub(n, q), r = lerp(ra, re, t) + pad, l = len(o);
            if (l < r) n = add(q, o, r / (l || 1));
          }
          // The back of a long skirt is swept under her as she sits down
          if (c.long && under > 0.02) { const k = smooth(0, 0.8, under), t = add(from, aim, L); n = n.map((v, q) => lerp(v, t[q], k)); }
          if (seat && !c.hair && n[1] < SEAT[1] + 0.012 && Math.hypot(n[0] - seat[0], n[2] - seat[2]) < 0.21) n = [n[0], SEAT[1] + 0.012, n[2]];
          if (c.long && n[1] < floor) n = [n[0], floor, n[2]];
          n = add(from, norm(sub(n, from)), L);
          if (limit) { // broad hair bends only so far at each joint, or it would swing like a board
            const d = norm(sub(n, from)), k = dot(d, want);
            if (k < cos(limit)) n = add(from, add(scale(want, cos(limit)), norm(sub(d, scale(want, k))), sin(limit)), L);
          }
          P.was = P.now; P.now = n;
        }
        let d = norm(sub(P.now, from)); if (swing < 1) d = norm(add(scale(aim, 1 - swing), d, swing));
        rot[b] = qmul(qfromTo(want, d), rot[prev]);
        prev = b;
      });
    });
  }

  fill() {
    const { palette: m, pos, rot, rest } = this;
    for (let i = 0; i < this.count; i++) {
      const [x, y, z, w] = rot[i], r = rest[i], t = sub(pos[i], qrot(rot[i], r)), o = i * 12;
      m[o] = 1 - 2 * (y * y + z * z); m[o + 1] = 2 * (x * y - z * w); m[o + 2] = 2 * (x * z + y * w); m[o + 3] = t[0];
      m[o + 4] = 2 * (x * y + z * w); m[o + 5] = 1 - 2 * (x * x + z * z); m[o + 6] = 2 * (y * z - x * w); m[o + 7] = t[1];
      m[o + 8] = 2 * (x * z - y * w); m[o + 9] = 2 * (y * z + x * w); m[o + 10] = 1 - 2 * (x * x + y * y); m[o + 11] = t[2];
      if (this.size !== 1) for (let k = o; k < o + 12; k++) m[k] *= this.size;
    }
  }

  bone(name, p) { const i = B[name]; return add(this.pos[i], qrot(this.rot[i], sub(p, J[i]))); }
  axes(name) { const q = this.rot[B[name]]; return [qrot(q, [1, 0, 0]), qrot(q, [0, 1, 0]), qrot(q, [0, 0, 1])]; }
}
