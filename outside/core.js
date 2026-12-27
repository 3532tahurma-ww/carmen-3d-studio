// What rig.js (from Pacifica Studio, with more skeleton names) needs from that app: the group that holds the model.
import * as THREE from 'three';

export const app = { content: new THREE.Group(), on() {} };
export function meshes(root = app.content) { const out = []; root.traverse(o => { if (o.isMesh) out.push(o); }); return out; }
export function rootOf(object) { let o = object; while (o.parent && o.parent !== app.content) o = o.parent; return o; }
