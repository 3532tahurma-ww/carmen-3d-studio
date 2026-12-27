// The Carmen look for ready models: the lighting, lines, backdrop and grade of engine/shaders.js, put into three.js materials
// (three.js keeps doing the skinning, textures and transparency).
import * as THREE from 'three';
import { meshes } from './core.js';

const V = (...a) => new THREE.Vector3(...a);
// The same light as in draw() of viewer.js
const U = { uSun: { value: V(0.5, 0.55, 0.72).normalize() }, uSunCol: { value: V(1.36, 1.25, 1.12) }, uSkyCol: { value: V(0.46, 0.49, 0.56) }, uNoise: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uHead: { value: V(0, 1.46, 0) }, uHeadUp: { value: V(0, 1, 0) }, uFogCol: { value: V(1, 1, 1) }, uTopCol: { value: V(1, 1, 1) } };
const PARTS = 'uniform vec3 uSun, uSunCol, uSkyCol, uHead, uHeadUp; uniform sampler2D uNoise; uniform float uKind;';
const GRADE = `uniform vec2 uRes;
vec3 grade(vec3 c) {
  c = mix(c, 0.72 + 0.28 * (1.0 - exp(-(c - 0.72) / 0.28)), step(0.72, c));
  float g = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(g), c, 1.12), 0.0);
  vec2 q = gl_FragCoord.xy / uRes - 0.5; c *= 1.0 - dot(q, q) * 0.32;
  return pow(c, vec3(1.0 / 2.2));
}`;
const KIND = { skin: 0, cloth: 1, hair: 2, gem: 5, leather: 6, eye: 7, shine: 8 };
const LIT = `
  vec3 n = normalize((vec4(normalize(mix(nonPerturbedNormal, normal, 0.4)), 0.0) * viewMatrix).xyz), back = (vec4(vViewPosition, 0.0) * viewMatrix).xyz, v = normalize(back), c = diffuseColor.rgb;
  float high = cameraPosition.y - back.y - uHead.y + 1.46, d = dot(n, uSun);
  bool skin = uKind < 0.5, hair = uKind == 2.0;
  if (hair) d += (texture2D(uNoise, vec2(vRest.x * 1.7, vRest.y * 0.35)).g - 0.5) * 0.25;
  float lit = skin ? smoothstep(-0.02, 0.16, d) : smoothstep(0.02, 0.11, d);
  vec3 tint = skin ? vec3(0.93, 0.66, 0.62) : hair ? vec3(0.72, 0.5, 0.58) : vec3(0.66, 0.64, 0.82);
  vec3 key = uSunCol * 0.53 + uSkyCol * 0.5, dim = (uSunCol * 0.27 + uSkyCol * 0.62) * tint, col = c * mix(dim, key, lit);
  float nh = max(dot(n, normalize(uSun + v)), 0.0);
  if (hair) {
    vec3 up = uHeadUp; float ring = dot(normalize(n - up * dot(n, up) * 0.15), normalize(v + up * 0.55)), jag = texture2D(uNoise, vec2(vRest.x * 3.1, vRest.z * 2.3)).b;
    col += max(c, vec3(0.03)) * key * smoothstep(0.93, 0.965, ring + (jag - 0.5) * 0.06) * (0.35 + 0.5 * lit) * smoothstep(1.2, 1.6, high);
    col *= 0.9 + 0.2 * texture2D(uNoise, vec2(vRest.x * 5.0, vRest.y * 0.12)).b;
  } else if (!skin && uKind < 6.5) {
    float m = dot(n, normalize(v + vec3(0.2, 0.7, 0.1)));
    vec3 metal = c * key * (0.42 + 0.75 * smoothstep(0.55, 0.62, m) + 0.4 * smoothstep(0.86, 0.9, m)) + key * smoothstep(0.975, 0.985, m) * 0.5;
    if (uKind == 6.0) col += key * smoothstep(0.86, 0.95, nh) * 0.07 * lit; else col += c * key * 0.1 * smoothstep(0.4, 0.8, nh) * lit;
    col = mix(col, metal, smoothstep(0.45, 0.75, metalnessFactor));
    if (uKind == 5.0) col = c * (0.75 + 1.6 * pow(max(dot(n, v), 0.0), 2.0)) + smoothstep(0.93, 0.95, dot(n, normalize(v + vec3(0.3, 0.6, 0.0)))) * 0.8;
  }
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += (uSunCol * 0.4 * c + uSkyCol * 0.08) * smoothstep(0.32, 0.5, rim) * (0.3 + 0.7 * smoothstep(-0.4, 0.4, d));
  float alpha = diffuseColor.a;
  if (uKind == 7.0) col = c * key; // eyes are painted, not lit
  if (uKind == 8.0) { alpha = smoothstep(0.986, 0.99, dot(n, normalize(v + vec3(0.16, 0.18, 0.0)))) * 0.9; col = key; } // the light in the eye
  #ifdef OPAQUE
  alpha = 1.0;
  #endif
  gl_FragColor = vec4(col + min(totalEmissiveRadiance, vec3(0.9)), alpha);`;
const LINE = `
  vec3 c = diffuseColor.rgb; float g = dot(c, vec3(0.33));
  c = mix(vec3(g), c, 1.35) * (uKind < 0.5 ? vec3(0.42, 0.2, 0.17) : vec3(0.2, 0.17, 0.22));
  gl_FragColor = vec4(max(c, 0.0) * (uSunCol * 0.5 + uSkyCol), 1.0);`;

// The files only have material names to tell the parts apart
const INNER = /gum|teeth|tongue|mouth/i, HAIRS = /lash|brow/i;
export function kindOf(mat, mesh) {
  const n = mat.name, eyes = mesh.parent.children.some(o => /eyeshine/i.test(o.material?.name));
  if (/eyeshine|tearline/i.test(n)) return 'shine';
  if (HAIRS.test(n)) return 'cloth';
  if (/eye|iris/i.test(n) && !/snake/i.test(n) || eyes && /^material/i.test(n)) return 'eye';
  if (/hair/i.test(n) && !/band|tie/i.test(n)) return 'hair';
  if (/jade|ruby|bead/i.test(n)) return 'gem';
  if (/headband|headphone/i.test(n)) return 'cloth';
  if (/leather|boot|shoe|rubber|plastic/i.test(n)) return 'leather';
  if (INNER.test(n) || /skin|bod(y|_)|torso|(^|_)head|^face|checker|^fur|^nose|^ears/i.test(n)) return 'skin';
  return 'cloth';
}
function paint(old, kind, size, line) {
  const mat = new THREE.MeshStandardMaterial();
  if (old.isMeshStandardMaterial) mat.copy(old); else { THREE.Material.prototype.copy.call(mat, old); mat.color.copy(old.color || mat.color); mat.map = old.map || null; } // unlit files
  const own = { uKind: { value: KIND[kind] }, uSize: { value: size } };
  if (kind === 'shine') { mat.transparent = true; mat.alphaTest = 0; mat.depthWrite = false; }
  if (line) { mat.side = THREE.BackSide; mat.normalMap = null; mat.polygonOffset = true; mat.polygonOffsetFactor = 1.5; mat.polygonOffsetUnits = 6; }
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, own);
    const put = (at, code) => { if (!s.fragmentShader.includes(at)) throw new Error(`three.js: ${at}`); s.fragmentShader = s.fragmentShader.replace(at, () => code); };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSize; varying vec3 vRest;').replace('#include <project_vertex>', () => `#include <project_vertex>
  #ifdef USE_SKINNING
  vRest = (bindMatrix * vec4(position, 1.0)).xyz * uSize;
  #else
  vRest = position * uSize;
  #endif
  ${line ? 'mvPosition.xyz -= normalize(transformedNormal) * min(0.0004 + length(mvPosition.xyz) * 0.0006, 0.0065) * 0.9; gl_Position = projectionMatrix * mvPosition;' : ''}`);
    put('#include <common>', `#include <common>\nvarying vec3 vRest;\n${PARTS}\n${GRADE}`); put('#include <opaque_fragment>', line ? LINE : LIT); put('#include <tonemapping_fragment>', ''); put('#include <colorspace_fragment>', 'gl_FragColor.rgb = grade(gl_FragColor.rgb);');
  };
  mat.customProgramCacheKey = () => (line ? 'cel-line' : 'cel');
  return mat;
}

// Gives a model the look. After everything that measures the model: the lines are meshes of their own
export function drawn(root, size = 1) {
  const list = meshes(root).map(m => [m, m.material, kindOf(m.material, m)]);
  for (const [m, old, kind] of list) {
    m.material = paint(old, kind, size);
    if (m.geometry.attributes.normal && !m.isInstancedMesh && !old.transparent && !old.alphaTest && kind !== 'eye' && kind !== 'shine' && !INNER.test(old.name) && !HAIRS.test(old.name)) {
      const line = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, paint(old, kind, size, true)) : new THREE.Mesh(m.geometry, paint(old, kind, size, true));
      line.name = 'line'; line.frustumCulled = false;
      if (m.isSkinnedMesh) { line.bindMode = m.bindMode; line.bind(m.skeleton, m.bindMatrix); }
      if (m.morphTargetInfluences) line.morphTargetInfluences = m.morphTargetInfluences;
      m.add(line);
    }
    old.dispose();
  }
}

// The backdrop with the floor shadow
export function backdrop() {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), own = { uRight: { value: V() }, uUp: { value: V() }, uFwd: { value: V() } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, ...own }, depthTest: false, depthWrite: false,
    vertexShader: 'uniform vec3 uRight, uUp, uFwd; varying vec3 vD; void main() { vD = uFwd + uRight * position.x + uUp * position.y; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform vec3 uFogCol, uTopCol; varying vec3 vD;\n${GRADE}
void main() {
  vec3 d = normalize(vD), c = mix(uFogCol, uTopCol, smoothstep(0.0, 0.62, length(vec2(d.x * 0.8, d.y - 0.02))));
  if (d.y < -0.001) { vec3 p = cameraPosition - d * (cameraPosition.y / d.y); float l = length(p.xz * vec2(1.0, 1.25)); c *= 1.0 - 0.5 * exp(-l * l * 14.0) - 0.16 * exp(-l * l * 2.2); }
  gl_FragColor = vec4(grade(c), 1.0);
}` }));
  mesh.frustumCulled = false; mesh.renderOrder = -1;
  mesh.aim = camera => { const t = Math.tan(camera.fov * Math.PI / 360); camera.updateMatrixWorld(); camera.matrixWorld.extractBasis(own.uRight.value, own.uUp.value, own.uFwd.value); own.uRight.value.multiplyScalar(t * camera.aspect); own.uUp.value.multiplyScalar(t); own.uFwd.value.negate(); };
  return mesh;
}
export function setNoise(data, size) { const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; U.uNoise.value = t; }
// col: linear colour of the character, as in draw() of viewer.js
export function setTone(col) { U.uFogCol.value.set(...col.map(v => 0.5 + v * 0.42)); U.uTopCol.value.set(...col.map(v => 0.13 + v * 0.36)); }
export { U as light, paint };
