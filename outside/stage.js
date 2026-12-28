// The "Dışarıdan" tab: the person's own GLB files on the same turntable. Loaded only when the tab is opened.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshoptimizer/meshopt_decoder.js';
import { app, meshes } from './core.js';
import { bodyOf } from './rig.js';
import { Puppet } from './puppet.js';
import { Bones } from './bones.js';
import { backdrop, drawn, light, paint, setNoise, setTone } from './cel.js';

const KINDS = { skin: 'ten', hair: 'saç', cloth: 'kumaş', leather: 'deri', gem: 'taş', eye: 'göz', shine: 'göz parıltısı' };
// Colours set in the parts panel: { model id: { part label: '#rrggbb' } }
const PAINT = 'carmen3d:paint', painted = () => { try { return JSON.parse(localStorage.getItem(PAINT) || '{}') || {}; } catch { return {}; } };
const colour = (m, hex) => { for (const o of [m, ...m.children.filter(c => c.name === 'line')]) for (const mat of [o.material].flat()) mat.color?.set(hex); };
function named(root) { const seen = new Map(); return meshes(root).filter(m => m.name !== 'line').map(m => { const base = m.name || m.parent?.name || [m.material].flat()[0]?.name || 'Parça', n = (seen.get(base) || 0) + 1; seen.set(base, n); return [m, n > 1 ? `${base} (${n})` : base]; }); }
const FOV = 38, HEAD = 1.46, lerp = THREE.MathUtils.lerp, spot = new THREE.Vector3(), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

// The stool for sitting, one unit high
function stoolMesh() {
  const g = new THREE.Group(), cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1, 0.14, 40), paint(new THREE.MeshStandardMaterial({ color: 0xeee0db }), 'cloth', 1)), wood = paint(new THREE.MeshStandardMaterial({ color: 0x734d38 }), 'cloth', 1);
  cushion.position.y = 0.93; g.add(cushion);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.9, 12), wood); leg.position.set(x * 0.58, 0.45, z * 0.58); g.add(leg); }
  g.visible = false; return g;
}
function dispose(root) {
  for (const m of meshes(root)) {
    m.geometry.dispose(); m.skeleton?.dispose();
    for (const mat of [m.material].flat()) { for (const v of Object.values(mat)) if (v?.isTexture) { v.dispose(); v.source.data?.close?.(); } mat.dispose(); }
  }
}

// A skeleton that is not understood leaves the model standing still
function poseable(root) { try { const body = bodyOf(root); return body && body.joint.head.y > body.joint.footl.y ? body : null; } catch (e) { console.warn('skeleton', e); return null; } }

// The bones a .vrm names itself, versions 0 and 1
const VRM = { hips: 'hips', waist: 'spine', chest: 'upperChest|chest', neck: 'neck', head: 'head', arm: 'UpperArm', fore: 'LowerArm', hand: 'Hand', thigh: 'UpperLeg', shin: 'LowerLeg', foot: 'Foot' };
async function humanoid({ parser }) {
  const { VRM: v0, VRMC_vrm: v1 } = parser.json.extensions || {}, list = v0?.humanoid?.humanBones, at = list ? Object.fromEntries(list.map(b => [b.bone, b.node])) : Object.fromEntries(Object.entries(v1?.humanoid?.humanBones || {}).map(([k, b]) => [k, b.node])), out = {};
  for (const [part, name] of Object.entries(VRM)) for (const [s, side] of /^[A-Z]/.test(name) ? [['l', 'left'], ['r', 'right']] : [['', '']]) {
    const i = name.split('|').map(n => at[side + n]).find(n => n >= 0); if (i !== undefined) out[part + s] = await parser.getDependency('node', i); else if (part !== 'neck' && part !== 'waist') return null;
  }
  return out;
}

export class OutsideStage {
  // noise: the 256 x 256 texture of the Carmen renderer
  constructor(canvas, noise) {
    this.canvas = canvas; setNoise(noise, 256);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60);
    this.scene = new THREE.Scene(); this.sky = backdrop();
    this.stool = stoolMesh(); this.spot = new THREE.Group(); this.spot.add(this.stool);
    this.scene.add(this.sky, app.content, this.spot);
    this.id = ''; this.asked = '';
  }
  // Only one model is kept in memory. False: another one was asked for meanwhile
  async show(id, file) {
    this.asked = id; if (this.id === id) return true;
    const gltf = await loader.parseAsync(await file.arrayBuffer(), ''), { scene } = gltf, told = await humanoid(gltf);
    if (this.asked !== id) { dispose(scene); return false; }
    if (!meshes(scene).length) throw new Error('no mesh');
    this.clear(); app.content.scale.setScalar(1); app.content.rotation.y = 0;
    const stand = turn => { app.content.clear(); scene.rotation.y += turn; const g = new THREE.Group(); g.userData.humanoid = told; g.userData.carmen = gltf.parser.json.asset?.extras?.carmen3d?.spec; g.add(scene); app.content.add(g); app.content.updateMatrixWorld(true); return g; };
    this.root = stand(0); let body = poseable(this.root);
    // Her left hand on our left: she was made facing the other way
    if (body && body.joint.thighl.x < body.joint.thighr.x) { this.root = stand(Math.PI); body = poseable(this.root); }
    const { root } = this; for (const m of meshes(root)) m.frustumCulled = false;
    const box = new THREE.Box3().setFromObject(root), span = box.getSize(new THREE.Vector3()), mid = body ? body.joint.hips : box.getCenter(new THREE.Vector3());
    const size = body ? HEAD / (body.joint.head.y - box.min.y) : 1.65 / Math.max(span.x, span.y, span.z); if (!(size > 0 && Number.isFinite(size))) throw new Error('empty model');
    app.content.scale.setScalar(size); root.position.set(-mid.x, -box.min.y, -mid.z);
    this.puppet = null; if (body) try { this.puppet = new Puppet(root, body); } catch (e) { console.warn('skeleton', e); body = null; }
    this.body = body; this.top = span.y * size; this.size = size; this.id = id; this.head = undefined; this.stool.visible = false; drawn(root, size);
    const mine = painted()[id] || {}; for (const [m, label] of named(root)) { m.userData.label = label; m.userData.colour = '#' + [m.material].flat()[0].color.getHexString(); if (mine[label]) colour(m, mine[label]); }
    if (this.puppet) this.puppet.springs.editor = this.editor = new Bones(this);
    return true;
  }
  // The meshes of the model for the parts panel, each shown or hidden with its outline
  get parts() {
    const root = this.root, id = this.id, all = root ? named(root) : [], find = uid => all.find(([m]) => m.uuid === uid);
    return {
      list: () => (this.root === root ? all.map(([m, label]) => ({ id: m.uuid, label, kind: KINDS[m.userData.kind], on: m.visible, color: '#' + [m.material].flat()[0].color.getHexString(), painted: !!painted()[id]?.[label] })) : []),
      set: (uid, on) => { const f = find(uid); if (f) f[0].visible = on; },
      // hex null: back to the colour of the file
      paint: (uid, hex) => {
        const f = find(uid); if (!f) return; const [m, label] = f, saved = painted(), mine = saved[id] ||= {};
        colour(m, hex || m.userData.colour); if (hex) mine[label] = hex; else delete mine[label]; if (!Object.keys(mine).length) delete saved[id];
        try { localStorage.setItem(PAINT, JSON.stringify(saved)); } catch { /* kept for this visit */ }
      },
    };
  }
  tone(col) { setTone(col); }
  clear() { if (!this.root) return; this.editor?.dispose(); this.editor = null; app.content.clear(); dispose(this.root); this.root = this.puppet = this.body = null; this.id = ''; this.stool.visible = false; this.renderer.clear(); }
  step(dt, yaw, motion) {
    app.content.rotation.y = this.spot.rotation.y = yaw; app.content.updateMatrixWorld(true);
    const p = this.puppet; if (!p) return;
    p.update(dt, yaw, motion);
    const up = Math.min(1, p.sitting / 0.6); this.stool.visible = up > 0.01;
    if (this.stool.visible) { const [x, y, z] = p.seat, { position: o } = this.root, r = Math.max(0.185, p.thigh * 1.9 * this.size); this.stool.scale.set(r * up, (y + o.y) * this.size * up, r * up); this.stool.position.set((x + o.x) * this.size, 0, (z + o.z) * this.size - r * 0.15); }
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas; if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  // view: the yaw, zoom (0 = whole body, 1 = face) and rise that both styles share
  // motion: { speed, act } from the viewer, the same for both styles
  draw(dt, view, motion) {
    if (!this.id) return;
    if (this.head === undefined) for (let k = 0; k < 40; k++) this.step(1 / 60, view.yaw, motion);
    this.step(dt, view.yaw, motion);
    // The face view follows the head bone, slowly, so that it does not shake while she walks
    if (this.body) { app.content.updateMatrixWorld(true); const h = spot.setFromMatrixPosition(this.body.bones.head.matrixWorld).y; this.head = lerp(this.head ?? h, h, 1 - Math.exp(-3 * dt)); }
    const z = view.zoom * view.zoom * (3 - 2 * view.zoom), { aspect } = this.camera, y = lerp(this.top * 0.48, (this.head ?? HEAD) + 0.05, z) + view.rise * (1 - z * 0.7);
    this.camera.position.set(0, y + lerp(0.12, 0.02, z), lerp(Math.max(this.top * 1.97, 1.65 / aspect), Math.max(0.95, 0.6 / aspect), z)); this.camera.lookAt(0, y, 0);
    this.renderer.getDrawingBufferSize(light.uRes.value); this.sky.aim(this.camera);
    if (this.body) { light.uHead.value.setFromMatrixPosition(this.body.bones.head.matrixWorld); light.uHeadUp.value.set(0, 1, 0).applyQuaternion(new THREE.Quaternion(...this.puppet.S.head.turn)).applyAxisAngle(THREE.Object3D.DEFAULT_UP, view.yaw); }
    if (this.editor?.shown) { app.content.updateMatrixWorld(true); this.editor.frame(); }
    this.renderer.render(this.scene, this.camera);
  }
}
