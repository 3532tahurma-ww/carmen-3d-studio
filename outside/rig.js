import * as THREE from 'three';
import { app, meshes, rootOf } from './core.js';

// Turns a motion from js/data/motions.js into an ordinary clip for any humanoid skeleton.
// Many rigs are flat or keep hands and feet under IK controls, so the bone tree is not trusted: the pose is worked out
// on body segments, and every bone the tree would leave behind is carried by the segment it belongs to.

const FPS = 30;
// Bone names per segment, lower case letters and digits only. The first match is the joint, all matches follow it.
const SEGMENTS = {
  hips: ['mixamorighips', 'hipdef', 'spine', 'hips'],
  waist: ['mixamorigspine1', 'spine001', 'spine1def'],
  chest: ['mixamorigspine2', 'spine003', 'spine3def', 'chestupper'],
  neck: ['mixamorigneck', 'spine004', 'neckdef', 'neck2def', 'neckupper'],
  head: ['mixamorighead', 'spine006', 'headdef', 'headdefmstr', 'head', 'headtop'],
};
const LIMBS = {
  arm: ['mixamorig#arm', 'upperarm*', 'shoulderdef*', 'armik1*'],
  fore: ['mixamorig#forearm', 'forearm*', 'elbowdef*', 'armik2*'],
  hand: ['mixamorig#hand', 'hand*', 'handdef*'],
  thigh: ['mixamorig#upleg', 'thigh*', 'thighdef*', 'thighbend*001'],
  shin: ['mixamorig#leg', 'shin*', 'kneedef*'],
  foot: ['mixamorig#foot', 'foot*', 'footdef*'],
};
for (const [limb, names] of Object.entries(LIMBS)) {
  for (const s of ['l', 'r']) SEGMENTS[limb + s] = names.map((n) => n.replace('#', s === 'l' ? 'left' : 'right').replace('*', s));
}
const OPTIONAL = ['waist', 'neck'];
// Other ways of naming a skeleton, tried in turn when the names above do not make a whole body. # = left / right, * = l / r, | = or
const TRUNK = { hips: 'hips', waist: 'spine', chest: 'upperchest|chest', neck: 'neck', head: 'head' };
const ALIKE = [
  { ...TRUNK, waist: 'spine1', chest: 'spine2', arm: '#arm', fore: '#forearm', hand: '#hand', thigh: '#upleg', shin: '#leg', foot: '#foot' }, // Ready Player Me
  { hips: 'jbipchips', waist: 'jbipcspine', chest: 'jbipcupperchest|jbipcchest', neck: 'jbipcneck', head: 'jbipchead', arm: 'jbip*upperarm', fore: 'jbip*lowerarm', hand: 'jbip*hand', thigh: 'jbip*upperleg', shin: 'jbip*lowerleg', foot: 'jbip*foot' }, // VRoid
  { hips: 'pelvis', waist: 'spine01', chest: 'spine03|spine02', neck: 'neck01', head: 'head', arm: 'upperarm*', fore: 'lowerarm*', hand: 'hand*', thigh: 'thigh*', shin: 'calf*', foot: 'foot*' }, // Unreal
  { ...TRUNK, arm: 'arm*', fore: 'fore*', hand: 'hand*', thigh: 'thigh*', shin: 'shin*', foot: 'foot*' }, // glb.js
  { ...TRUNK, arm: '#upperarm|upperarm#|upperarm*', fore: '#lowerarm|lowerarm#|lowerarm*|forearm*', hand: '#hand|hand#|hand*', thigh: '#upperleg|upperleg#|upperleg*|thigh*', shin: '#lowerleg|lowerleg#|lowerleg*|shin*', foot: '#foot|foot#|foot*' },
].map((names) => Object.fromEntries(Object.entries(names).flatMap(([part, n]) => (part in LIMBS
  ? ['l', 'r'].map((s) => [part + s, n.replaceAll('#', s === 'l' ? 'left' : 'right').replaceAll('*', s).split('|')]) : [[part, n.split('|')]]))));
const keyOf = (name) => name.toLowerCase().replace(/^def-/, '').replace(/^mixamorig\d+/, 'mixamorig').replace(/[^a-z0-9]/g, '');

// Names that fit no list (3ds Max Biped, Source, Daz, MMD, home-made): each limb is looked for by what its name says and by what hangs on what.
const wordsOf = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const NOT_A_LIMB = /twist|roll|\bik\b|ctrl|control|pole|target|helper|finger|thumb|index|middle|ring|pinky|toe|\bend\b|nub|hair|sleeve|skirt|strap|捩|先|親|ik/u;
const SAYS = {
  arm: [/upper ?arm|up arm/, /shldr/, /\barm/, /腕/], fore: [/fore ?arm|lower ?arm|low arm/, /elbow/, /ひじ|肘/], hand: [/hand/, /wrist/, /手首/],
  thigh: [/thigh/, /up(per)? ?leg/, /\bleg/, /足(?!首)/], shin: [/shin|calf/, /lower ?leg|low leg/, /knee/, /\bleg/, /ひざ|膝/], foot: [/foot/, /ankle/, /足首/],
};
const isBelow = (o, top) => { for (let p = o.parent; p; p = p.parent) if (p === top) return true; return false; };
function guess(root) {
  const bones = [];
  root.traverse((o) => { if (o.isBone) { const w = wordsOf(o.name); bones.push({ o, w, side: /\bl(eft)?(?=\d|\b)|左/u.test(w) ? 'l' : /\br(ight)?(?=\d|\b)|右/u.test(w) ? 'r' : '' }); } });
  const all = (tests, ok) => tests.flatMap((t) => bones.filter((b) => t.test(b.w) && !NOT_A_LIMB.test(b.w) && ok(b))).map((b) => b.o), find = (tests, ok) => all(tests, ok)[0];
  // The first bone that has the rest of the limb below it: rigs also hold helpers called thigh or arm
  const limb = ([part, ...more], s, above) => {
    for (const o of all(SAYS[part], (b) => b.side === s && (above ? isBelow(b.o, above) : !/fore|lower|low |elbow|knee|calf|shin/.test(b.w)))) { const below = more.length ? limb(more, s, o) : {}; if (below) return { [part + s]: o, ...below }; }
    return null;
  };
  const out = {};
  for (const s of ['l', 'r']) for (const chain of [['arm', 'fore', 'hand'], ['thigh', 'shin', 'foot']]) {
    const found = limb(chain, s); if (!found) return null; Object.assign(out, found);
  }
  const shared = (a, b) => { let p = a.parent; while (p && !isBelow(b, p)) p = p.parent; return p?.isBone ? p : null; };
  out.head = find([/\bhead(?! ?top)/, /頭/], (b) => !b.side); out.neck = find([/\bneck/, /^首/], (b) => !b.side);
  out.hips = find([/\bhips?\b|pelvis/, /下半身/], (b) => !b.side) || shared(out.thighl, out.thighr); out.chest = shared(out.arml, out.armr);
  if (!out.head || !out.hips || !out.chest || out.chest === out.hips) return null;
  if (!out.neck) delete out.neck;
  // The first bone of the spine, if there is one between hips and chest
  let low = out.chest.parent; while (low && low.isBone && low.parent !== out.hips) low = low.parent; if (low?.isBone && low !== out.hips) out.waist = low; else { low = find([/^上半身$/], (b) => b.o !== out.chest); if (low) out.waist = low; } // MMD: the spine hangs beside the hips
  return out;
}
const localOf = (o) => new THREE.Matrix4().compose(o.position, o.quaternion, o.scale);

// Local matrices as opened, before anything is posed.
const rests = new WeakMap();
function restOf(root) {
  if (!rests.has(root)) {
    const rest = new Map();
    root.traverse((o) => { if (o !== root) rest.set(o, localOf(o)); });
    rests.set(root, rest);
  }
  return rests.get(root);
}
app.on('change', () => app.content.children.forEach(restOf));

export function toRest(objects) {
  for (const o of objects) rests.get(rootOf(o))?.get(o)?.decompose(o.position, o.quaternion, o.scale);
}

const bodies = new WeakMap();
// Bones were added or removed: remember how new ones stand and look at the skeleton again.
export function bonesChanged(root) {
  const rest = restOf(root);
  root.traverse((o) => { if (o !== root && !rest.has(o)) rest.set(o, localOf(o)); });
  bodies.delete(root);
}

export function bodyOf(root) {
  if (!bodies.has(root)) bodies.set(root, findBody(root));
  return bodies.get(root);
}

function findBody(root) {
  const rest = restOf(root); // may run before 'change': adding a model selects it first
  const place = new Map([[root, new THREE.Matrix4()]]); // node -> rest matrix in model space
  const byKey = new Map();
  root.traverse((o) => {
    if (o === root) return;
    if (!rest.has(o)) rest.set(o, localOf(o));
    place.set(o, place.get(o.parent).clone().multiply(rest.get(o)));
    if (o.isBone) byKey.set(keyOf(o.name), [...(byKey.get(keyOf(o.name)) || []), o]);
  });

  const segment = new Map(); // node -> segment name
  const joint = {};
  const bones = {}; // segment name -> the bone to pose it with
  const whole = (set) => Object.entries(set).every(([name, names]) => OPTIONAL.includes(name) || names.some((n) => byKey.has(n)));
  // VRM files say themselves which bone is which (stage.js puts that into userData)
  const table = [SEGMENTS, ...ALIKE].find(whole), told = table ? null : root.userData.humanoid || guess(root);
  if (!table && !told) return null;
  for (const [name, names] of Object.entries(table || told)) {
    const found = table ? names.flatMap((n) => byKey.get(n) || []) : [names];
    for (const bone of found) if (!segment.has(bone)) segment.set(bone, name);
    if (found.length) bones[name] = found[0];
    if (found.length) joint[name] = new THREE.Vector3().setFromMatrixPosition(place.get(found[0]));
  }
  joint.waist ||= joint.hips.clone().lerp(joint.chest, 0.3);
  joint.neck ||= joint.chest.clone().lerp(joint.head, 0.7);

  const beyond = (a, b, k) => joint[b].clone().add(joint[b].clone().sub(joint[a]).multiplyScalar(k));
  const lines = [
    ['hips', joint.hips, joint.waist], ['waist', joint.waist, joint.chest], ['chest', joint.chest, joint.neck],
    ['neck', joint.neck, joint.head], ['head', joint.head, beyond('neck', 'head', 2)],
  ];
  for (const s of ['l', 'r']) {
    const [arm, fore, hand, thigh, shin, foot] = ['arm', 'fore', 'hand', 'thigh', 'shin', 'foot'].map((n) => n + s);
    const toes = joint[foot].clone();
    toes.z += joint[shin].distanceTo(joint[foot]) * 0.4;
    lines.push([arm, joint[arm], joint[fore]], [fore, joint[fore], joint[hand]], [hand, joint[hand], beyond(fore, hand, 0.6)],
      [thigh, joint[thigh], joint[shin]], [shin, joint[shin], joint[foot]], [foot, joint[foot], toes]);
  }
  const nearest = (o) => {
    const p = new THREE.Vector3().setFromMatrixPosition(place.get(o));
    const q = new THREE.Vector3();
    let best = null;
    let least = Infinity;
    for (const [name, a, b] of lines) {
      const d = new THREE.Line3(a, b).closestPointToPoint(p, true, q).distanceTo(p);
      if (d < least) { least = d; best = name; }
    }
    return best;
  };

  // Keep only nodes that do not already move with their parent.
  const driven = [];
  const carriers = new Map();
  const holdsJoint = (o) => o.children.some((c) => segment.has(c) || holdsJoint(c));
  const visit = (o, carrier) => {
    let mine = segment.get(o);
    let loose = false;
    if (!mine && !carrier && (o.isBone || (o.isMesh && !o.isSkinnedMesh))) {
      mine = nearest(o);
      loose = holdsJoint(o); // a control bone above several segments: its other children find their own
    }
    if (mine && mine !== carrier) driven.push([o, mine, loose]);
    carriers.set(o, mine || carrier);
    o.children.forEach((c) => visit(c, loose ? null : mine || carrier));
  };
  root.children.forEach((c) => visit(c, null));

  // How far out the arms must hang so that the hands clear the hips.
  let width = 0;
  const point = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  const toModel = root.matrixWorld.clone().invert();
  for (const mesh of meshes(root)) {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!mesh.isSkinnedMesh) continue;
    for (let i = 0; i < position.count; i += 7) {
      let main = 0;
      for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, main)) main = k;
      if (!/^(hips|thigh)/.test(carriers.get(mesh.skeleton.bones[skinIndex.getComponent(i, main)]))) continue;
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(toModel);
      width = Math.max(width, Math.abs(point.x - joint.hips.x));
    }
  }
  const reach = joint.arml.distanceTo(joint.forel) + joint.forel.distanceTo(joint.handl);
  const gap = width + reach * 0.08 - Math.abs(joint.arml.x - joint.hips.x);
  const clear = Math.asin(THREE.MathUtils.clamp(gap / reach, 0, 0.6));
  return { rest, place, joint, bones, segment, driven, clear, leg: joint.thighl.distanceTo(joint.shinl) + joint.shinl.distanceTo(joint.footl) };
}

const PARENT = { waist: 'hips', chest: 'waist', neck: 'chest', head: 'neck' };
for (const s of ['l', 'r']) {
  Object.assign(PARENT, { [`arm${s}`]: 'chest', [`fore${s}`]: `arm${s}`, [`hand${s}`]: `fore${s}`, [`thigh${s}`]: 'hips', [`shin${s}`]: `thigh${s}`, [`foot${s}`]: `shin${s}` });
}
const isUnder = (o, top) => { for (let p = o; p; p = p.parent) if (p === top) return true; return false; };

// Nodes that belong further down the limb of a body bone but do not hang on it, parents first.
export function followers(bone) {
  const body = bodyOf(rootOf(bone));
  const top = body?.segment.get(bone);
  if (!top) return [];
  const below = (name) => { for (let n = name; n; n = PARENT[n]) if (n === top) return true; return false; };
  return body.driven.filter(([o, name, loose]) => !loose && below(name) && !isUnder(o, bone) && !isUnder(bone, o)).map(([o]) => o);
}

const turnBy = (v = [0, 0, 0]) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...v));
const FORWARD = new THREE.Vector3(0, 0, 1);

// Where every segment goes: { turn, from (rest joint), to (new joint) }.
function solve({ joint, leg, clear }, pose) {
  const out = {};
  const put = (name, parent, turn, to) => {
    const p = out[parent];
    out[name] = { turn, from: joint[name], to: to || joint[name].clone().sub(p.from).applyQuaternion(p.turn).add(p.to) };
  };
  put('hips', null, turnBy(pose.hipRot), new THREE.Vector3(...(pose.hip || [0, 0, 0])).multiplyScalar(leg).add(joint.hips));
  for (const [name, parent] of [['waist', 'hips'], ['chest', 'waist'], ['neck', 'chest'], ['head', 'neck']]) {
    put(name, parent, out[parent].turn.clone().multiply(turnBy(pose[name])));
  }
  // Turns a limb by the smallest angle, starting from how its parent already turned it, so it does not twist.
  const aim = (name, end, parent, direction) => {
    const now = joint[end].clone().sub(joint[name]).normalize().applyQuaternion(out[parent].turn);
    put(name, parent, new THREE.Quaternion().setFromUnitVectors(now, direction).multiply(out[parent].turn));
  };
  for (const s of ['l', 'r']) {
    const [arm, fore, hand, thigh, shin, foot] = ['arm', 'fore', 'hand', 'thigh', 'shin', 'foot'].map((n) => n + s);
    const side = Math.sign(joint[arm].x - joint.chest.x) || 1;
    const hang = ([out0, f], o = Math.max(out0, clear)) => new THREE.Vector3(side * Math.sin(o) * Math.cos(f), -Math.cos(o) * Math.cos(f), Math.sin(f)).applyQuaternion(out.chest.turn);
    aim(arm, fore, 'chest', hang(pose.arms[s]));
    aim(fore, hand, arm, hang(pose.fores[s]));
    put(hand, fore, out[fore].turn);

    // Two-bone IK: the feet stay where the motion puts them whatever the hips do.
    const [x, y, z, pitch] = pose.feet?.[s] || [0, 0, 0, 0];
    const hip = joint[thigh].clone().sub(joint.hips).applyQuaternion(out.hips.turn).add(out.hips.to);
    const line = new THREE.Vector3(x, y, z).multiplyScalar(leg).add(joint[foot]).sub(hip);
    const [a, b] = [joint[thigh].distanceTo(joint[shin]), joint[shin].distanceTo(joint[foot])];
    const reach = THREE.MathUtils.clamp(line.length(), Math.abs(a - b) * 1.01, (a + b) * 0.9995);
    line.normalize();
    const along = (a * a - b * b + reach * reach) / (2 * reach);
    const bend = FORWARD.clone().addScaledVector(line, -FORWARD.dot(line)).normalize();
    const knee = line.clone().multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
    aim(thigh, shin, 'hips', knee.clone().normalize());
    aim(shin, foot, thigh, line.clone().multiplyScalar(reach).sub(knee).normalize());
    put(foot, shin, turnBy([pitch, 0, 0]));
  }
  return out;
}

// Speed, size of the movement around its average pose (power) and arms held further out (radians).
function tuned(motion, { speed = 1, power = 1, arms = 0 } = {}) {
  const duration = motion.duration / speed;
  if (power === 1 && !arms) return { duration, pose: motion.pose };
  const combine = (list, fn) => (typeof list[0] === 'number' ? fn(list)
    : Array.isArray(list[0]) ? list[0].map((_, i) => combine(list.map((x) => x[i]), fn))
      : Object.fromEntries(Object.keys(list[0]).map((k) => [k, combine(list.map((x) => x[k]), fn)])));
  const average = combine(Array.from({ length: 48 }, (_, i) => motion.pose(i / 48)), (list) => list.reduce((a, b) => a + b, 0) / list.length);
  const out = ([o, f]) => [o + arms * Math.max(0, 1 - o / 2), f];
  return {
    duration,
    pose: (p) => {
      const pose = combine([average, motion.pose(p)], ([a, b]) => a + (b - a) * power);
      return { ...pose, arms: { l: out(pose.arms.l), r: out(pose.arms.r) }, fores: { l: out(pose.fores.l), r: out(pose.fores.r) } };
    },
  };
}

export function bakeMotion(root, motion, tune) {
  const body = bodyOf(root);
  if (!body) return null;
  const { duration, pose } = tuned(motion, tune);
  const count = Math.round(duration * FPS);
  const times = Array.from({ length: count + 1 }, (_, i) => (i / count) * duration);
  const values = body.driven.map(() => ({ position: [], quaternion: [] }));
  const one = new THREE.Vector3(1, 1, 1);
  const [p, q, s, last] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Quaternion()];
  for (let i = 0; i <= count; i++) {
    const moves = {};
    for (const [name, { turn, from, to }] of Object.entries(solve(body, pose(i / count)))) {
      moves[name] = new THREE.Matrix4().compose(to.clone().sub(from.clone().applyQuaternion(turn)), turn, one);
    }
    const now = new Map([[root, new THREE.Matrix4()]]);
    for (const [o, name] of body.driven) now.set(o, moves[name].clone().multiply(body.place.get(o)));
    const placeNow = (o) => {
      if (!now.has(o)) now.set(o, placeNow(o.parent).clone().multiply(body.rest.get(o)));
      return now.get(o);
    };
    body.driven.forEach(([o], n) => {
      placeNow(o.parent).clone().invert().multiply(now.get(o)).decompose(p, q, s);
      const list = values[n].quaternion;
      if (i && last.fromArray(list, list.length - 4).dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      values[n].position.push(...p.toArray());
      list.push(...q.toArray());
    });
  }
  return new THREE.AnimationClip(motion.name, duration, body.driven.flatMap(([o], n) => [
    new THREE.VectorKeyframeTrack(`${o.uuid}.position`, times, values[n].position),
    new THREE.QuaternionKeyframeTrack(`${o.uuid}.quaternion`, times, values[n].quaternion),
  ]));
}
