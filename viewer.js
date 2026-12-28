// The 3D character room: sculpts the story characters on demand and shows them on a turntable.
import { clamp, ease, lerp, lookAt, mul, norm, perspective, rng, smooth } from './engine/math.js';
import { Renderer } from './engine/gl.js';
import { Actor } from './engine/actor.js';
import { FACE, faceTextures } from './engine/face.js';
import { MAT, Sculpt, hex, cone, smax } from './engine/sculpt.js';
import { ROUND, SEAT } from './engine/moves.js';
import { faceLook, hasSkirt } from './person.js';
import { expand } from './spec.js';
import { CAST } from './cast.js';
import { Studio, keep, load, tidy } from './studio.js';
import { facePng, pack, recipe } from './glb.js';
import { Anim } from './anim.js';
import { Hub } from './hub.js';
import * as own from './outside/store.js';
import { Physics, clean } from './outside/physics.js';
import { Chains } from './chains.js';

const $ = s => document.querySelector(s), DRAFT = 'draft';
const STORY = CAST.map(({ look, ...c }) => ({ ...c, spec: expand(c.id, look) }));
let mine = load(), draft = null, studio = null;
const people = () => [...STORY, ...mine], person = id => (id === DRAFT ? draft : people().find(p => p.id === id) || guestOf(id)?.figure), tone = p => p.col || p.spec.topC;
const FOV = 38 * Math.PI / 180, LAYOUT = [3, 3, 2, 4, 4, 4], lin = c => c.map(v => v ** 2.2);
const ACTIONS = [['own', 'Duruş'], ['idle', 'Rahat'], ['walk', 'Yürü'], ['run', 'Koş'], ['sit', 'Otur'], ['bend', 'Eğil'], ['dance', 'Dans et'], ['spin', 'Piruet'], ['curtsy', 'Reverans'], ['hair', 'Saçını düzelt'], ['think', 'Düşün'], ['wave', 'El salla']];
const view = { yaw: 0.35, spin: 0, zoom: 0, want: 0, rise: 0 }, figures = {};
let r, shown = '', action = 'own', time = 0, last = 0, clock = 0, auto = false;
// The tabs: carmen = sculpted here, outside = GLB files of the person (`guests`). `guest` is the outside counterpart of `shown`
const GUEST_COL = '#8a6fb0';
// A guest that was exported from here has a `figure` and is drawn like the Carmen ones; `resume`: whom the Carmen tab goes back to
let style = 'carmen', guests = [], guest = '', resume = '', stage = null, physics = null, anim = null, hub = null;

function noiseTexture(size = 256) {
  const out = new Uint8Array(size * size * 4).fill(255), R = rng(5);
  for (let ch = 0; ch < 3; ch++) {
    const grids = [4, 8, 16, 32, 64].map(n => ({ n, g: Float32Array.from({ length: n * n }, R) })).slice(ch), v = new Float32Array(size * size);
    let lo = 9, hi = -9;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let s = 0, a = 0.5;
      for (const { n, g } of grids) { const u = x / size * n, w = y / size * n, i = Math.floor(u), j = Math.floor(w), p = smooth(0, 1, u - i), q = smooth(0, 1, w - j), at = (k, l) => g[(k % n) + (l % n) * n]; s += a * lerp(lerp(at(i, j), at(i + 1, j), p), lerp(at(i, j + 1), at(i + 1, j + 1), p), q); a *= 0.5; }
      v[y * size + x] = s; lo = Math.min(lo, s); hi = Math.max(hi, s);
    }
    v.forEach((s, i) => { out[i * 4 + ch] = (s - lo) / (hi - lo) * 255; });
  }
  return out;
}

// ---------- Sculpting in the background ----------

const jobs = {}, queue = [];
let serial = 0;
const team = Array.from({ length: Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 1)) }, () => {
  const w = new Worker(new URL('./builder.js', import.meta.url), { type: 'module' });
  w.onmessage = ({ data: d }) => { w.busy = false; next(); const p = jobs[d.job]; delete jobs[d.job]; if (d.error) p.fail(new Error(d.error)); else p.done(d); };
  w.onerror = e => { w.busy = false; for (const p of Object.values(jobs)) p.fail(new Error(e.message || 'worker')); };
  return w;
});
function next() { for (const w of team) if (!w.busy && queue.length) { const j = queue.shift(); w.busy = true; w.postMessage({ job: j.job, spec: j.spec }); } }
function order(id, spec, first) {
  const j = { job: ++serial, id, spec: structuredClone(spec) };
  queue[first ? 'unshift' : 'push'](j); j.promise = new Promise((done, fail) => { jobs[j.job] = { done, fail }; }); next();
  return j;
}
function sculpt(id, spec, first) {
  const j = order(id, spec, first);
  return j.promise.then(d => {
    const old = figures[id], g = { mesh: r.mesh({ data: d.data, layout: LAYOUT, index: d.index }), face: r.faces(faceTextures(faceLook(j.spec))), actor: new Actor(d.rig.chains, d.rig.count, j.spec.height, d.rig.soft, j.spec.flex), size: j.spec.height, act: j.spec.pose, skirt: hasSkirt(j.spec), parts: d.parts || [], hidden: old?.hidden || new Set() };
    g.actor.tune = physics.setupOf(physKey(id));
    if (old) r.drop(old.mesh, old.face);
    return figures[id] = g;
  });
}
// The physics settings of a Carmen figure; a draft swings like the one it is made from
const physKey = id => `carmen:${id === DRAFT && draft ? draft.from : id}`;
const making = {};
function make(id, first) {
  if (making[id]) { const i = queue.findIndex(j => j.id === id); if (first && i > 0) queue.unshift(...queue.splice(i, 1)); return making[id]; }
  return making[id] = sculpt(id, person(id).spec, first).then(g => { document.querySelector(`[data-id="${id}"]`)?.classList.add('ready'); return g; });
}
function forget(id) { delete making[id]; if (figures[id]) { r.drop(figures[id].mesh, figures[id].face); delete figures[id]; } }

// The draft is sculpted again after every change; changes made meanwhile are taken together
let working = false, again = false;
async function redraw() {
  if (working) { again = true; return; }
  working = true; $('#busy').hidden = false;
  try { do { again = false; const g = await sculpt(DRAFT, draft.spec, true); if (shown === DRAFT) dressed(g); } while (again && draft); } catch (e) { console.error(e); }
  working = false; $('#busy').hidden = true;
  if (!draft) forget(DRAFT);
}

// ---------- Drawing ----------

// The stool for sitting: a round cushion on four legs, turned and scaled with her
let stool = null;
function stoolMesh() {
  const m = new Sculpt(), top = SEAT[1], one = () => [0, 1], pad = p => { const r = Math.hypot(p[0], p[2]) - 0.185, y = Math.abs(p[1] - top + 0.035) - 0.02; return Math.hypot(Math.max(r + 0.015, 0), Math.max(y, 0)) + Math.min(Math.max(r + 0.015, y), 0) - 0.015; };
  const legs = p => { const q = [Math.abs(p[0]), p[1], Math.abs(p[2])]; return smax(cone(q, [0.1, top - 0.05, 0.1], [0.135, 0.01, 0.135], 0.013, 0.009), -p[1], 0.004); };
  m.solid(pad, [-0.21, top - 0.09, -0.21], [0.21, top + 0.02, 0.21], 0.008, { color: [0.93, 0.88, 0.86], mat: MAT.CLOTH, w: one }); m.solid(legs, [-0.16, -0.01, -0.16], [0.16, top - 0.03, 0.16], 0.007, { color: [0.45, 0.3, 0.22], mat: MAT.CLOTH, w: one });
  const { data, index } = m.finish(); return r.mesh({ data, layout: LAYOUT, index });
}
function stoolBones(k, S) { const c = Math.cos(view.yaw) * S * k, s = Math.sin(view.yaw) * S * k, z = SEAT[2] * S; return new Float32Array([c, 0, s, Math.sin(view.yaw) * z, 0, S * k, 0, 0, -s, 0, c, Math.cos(view.yaw) * z]); }

function resize() { const k = Math.min(2, devicePixelRatio || 1), c = r.canvas; r.resize(Math.max(1, Math.round(c.clientWidth * k)), Math.max(1, Math.round(c.clientHeight * k)), 4, 16); stage?.resize(); }
// What the chosen button means: a pace, or a gesture at its present moment
function motion(dt, own) {
  const name = action === 'own' ? own : action; clock += dt;
  const shown = anim?.preview(dt); if (shown) return { speed: 0, act: shown }; // the animation editor plays what it makes
  return { speed: { walk: 1.35, run: 4.6 }[name] || 0, act: ROUND[name] ? { name, t: clock / ROUND[name] % 1 } : null };
}
function step(g, dt) {
  g.actor.update(dt, { x: 0, y: 0, z: 0, yaw: view.yaw, mode: 'ground', vy: 0, ...motion(dt, g.act) });
}
function draw(g) {
  const { canvas } = r, aspect = canvas.width / canvas.height, z = smooth(0, 1, view.zoom), S = g.size, col = lin(hex(tone(person(shown))));
  const at = [0, lerp(0.79, 1.545, z) * S + view.rise * (1 - z * 0.7), 0], d = lerp(Math.max(3.25, 1.65 / aspect), Math.max(0.86, 0.6 / aspect), z), eye = [0, at[1] + lerp(0.12, 0.02, z), d];
  const V = lookAt(eye, at), t = Math.tan(FOV / 2), f = norm([0, at[1] - eye[1], -d]);
  Object.assign(r.frame, {
    uSun: norm([0.5, 0.55, 0.72]), uSunCol: [1.36, 1.25, 1.12], uSkyCol: [0.46, 0.49, 0.56], uGndCol: [0.3, 0.29, 0.3], uFogCol: col.map(v => 0.5 + v * 0.42), uTopCol: col.map(v => 0.13 + v * 0.36),
    uNight: 0, uFar: 1e5, uTime: time, uStudio: 1, uEye: eye, uView: mul(perspective(FOV, aspect, 0.05, 40), V), uRight: [t * aspect, 0, 0], uUp: [0, -f[2] * t, f[1] * t], uFwd: f,
  });
  const sits = g.actor.sitting; if (sits) stool ||= stoolMesh();
  const body = variant => { r.use('actor', variant); if (sits) { r.set({ uBones: stoolBones(smooth(0, 0.6, sits), S), uFace: g.face, uExpr: 0, uCam: eye, uLine: 0.9, uHeadUp: [0, 1, 0], uGlow: [0, 0, 0, 0], uGone: 0 }); r.draw(stool); } r.set({ uBones: g.actor.palette, uFace: g.face, uExpr: g.actor.face, uCam: eye, uLine: 0.9, uHeadUp: g.actor.axes('head')[1], uGlow: [0, 0, 0, 0], uGone: 0 }); if (!g.hidden.size) r.draw(g.mesh); else for (const p of g.parts) if (!g.hidden.has(p.name)) r.draw(g.mesh, p.first, p.count); };
  r.begin(); r.cull('back'); body(''); r.cull('front'); r.recede(true); body('LINE'); r.recede(false); r.cull(null); r.sky(); r.finish(1);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now; time += dt;
  view.zoom = lerp(view.zoom, view.want, ease(8, dt));
  if (auto) view.yaw += dt * 0.6; else { view.yaw += view.spin * dt; view.spin *= 1 - ease(4, dt); }
  if (style === 'outside' && !guestOf(guest)?.figure) { stage?.draw(dt, view, motion(dt, 'hip')); return; }
  const g = figures[shown];
  if (g && person(shown)) { step(g, dt); draw(g); }
}

// ---------- Page ----------

function settle(g) { g.actor.sim = null; for (let k = 0; k < 90; k++) step(g, 1 / 60); }
function dressed(g) { $('[data-act=run]').hidden = g.skirt; if (g.skirt && action === 'run') chooseAction('walk'); settle(g); }
async function show(id) {
  shown = id; if (style !== 'carmen') return;
  document.querySelectorAll('[data-id]').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
  history.replaceState(null, '', `#${id}`);
  await sculpted(id, () => shown === id && style === 'carmen');
}
// The sections of a Carmen figure for the parts panel; a new sculpt of her keeps what was hidden
const carmenParts = id => ({
  list: () => { const g = figures[id]; return (g?.parts || []).map(p => ({ id: p.name, label: p.name, on: !g.hidden.has(p.name) })); },
  set: (name, on) => { const g = figures[id]; if (g) { if (on) g.hidden.delete(name); else g.hidden.add(name); } },
});
// Puts a sculpted figure on the turntable, in either tab. here: is she still the one asked for
async function sculpted(id, here) {
  const c = person(id), wait = $('#wait');
  $('#name').textContent = c.n; $('#role').textContent = [c.age, c.role].filter(Boolean).join(' · '); $('#about').textContent = c.about;
  wait.hidden = !!figures[id]; wait.textContent = `${c.n} yontuluyor…`; physics.attach(physKey(id), null);
  try { const g = await make(id, true); if (!here()) return; wait.hidden = true; dressed(g); physics.attach(physKey(id), new Chains(g.actor)); physics.parts.attach(carmenParts(id)); } catch (e) { console.error(e); if (here()) { wait.hidden = false; wait.textContent = 'Model üretilemedi. Ayrıntı konsolda.'; } }
}
// ---------- Models from outside ----------

const guestOf = id => guests.find(p => p.id === id), ready = own.all().then(l => { guests = [...l, ...guests]; }).catch(e => console.warn('models', e));
async function meet(id) {
  await ready; if (style !== 'outside') return;
  const p = guestOf(id) || guests[0], wait = $('#wait'); guest = id = p?.id || ''; list();
  const here = () => style === 'outside' && guest === id;
  if (p && p.figure === undefined) await know(p); if (!here()) return;
  const same = !!p?.figure; $('#stage').hidden = !same; $('#stage2').hidden = same; $('#open').hidden = $('#tools .glb').hidden = !same; resize();
  if (same) {
    if (person(shown) && !guestOf(shown)) resume = shown;
    shown = id; $('#drop').hidden = $('#acts').hidden = false; history.replaceState(null, '', `#disaridan/${id}`);
    await sculpted(id, here); return;
  }
  $('[data-act=run]').hidden = false;
  $('#name').textContent = p?.n || 'Dışarıdan'; $('#role').textContent = p?.old ? 'Eski dışa aktarım: aynı görünmesi için GLB\'yi Carmen\'den yeniden indirip yükle.' : p ? 'Dışarıdan yüklendi' : ''; $('#about').textContent = ''; $('#drop').hidden = !p; $('#acts').hidden = !p;
  history.replaceState(null, '', p ? `#disaridan/${id}` : '#disaridan');
  if (!p) { stage?.clear(); physics.attach('', undefined); wait.hidden = false; wait.textContent = 'Henüz model yok. Aşağıdan bir .glb, .vrm, .blend ya da .7z yükle ya da dosyayı buraya sürükle.'; return; }
  wait.hidden = stage?.id === id; wait.textContent = `${p.n} yükleniyor…`; if (stage?.id !== id) physics.attach(id, null);
  try {
    const { OutsideStage } = await import('./outside/stage.js');
    if (!stage) { stage = new OutsideStage($('#stage2'), noiseTexture()); stage.tone(lin(hex(GUEST_COL))); stage.resize(); }
    if (!await stage.show(id, p.file) || !here()) return;
    const { puppet } = stage; wait.hidden = true; $('#acts').hidden = !puppet; if (!puppet) $('#role').textContent = 'İskeleti tanınmadı: hareket ve fizik çalışmaz.';
    if (physics.springs !== puppet?.springs || physics.id !== id) physics.attach(id, puppet?.springs);
    physics.parts.attach(stage.parts);
  } catch (e) {
    console.error(e); if (!here()) return;
    stage?.clear(); physics.attach(id, undefined); $('#acts').hidden = true; wait.hidden = false;
    wait.textContent = /draco|ktx2|basis/i.test(e.message) ? `${p.n} açılamadı: dosya Draco ya da KTX2 ile sıkıştırılmış. Sıkıştırmadan yeniden dışa aktar.` : `${p.n} açılamadı. Dosya bozuk olabilir; ayrıntı konsolda.`;
  }
}
// Files written by glb.js carry the figure itself, so she is the same here in every respect
async function know(p) {
  const m = await recipe(p.file); p.old = !!m?.old; p.figure = null; if (!m?.spec) return;
  const { n, age, role, spec } = tidy(m); if (!physics.all[`carmen:${p.id}`]) physics.all[`carmen:${p.id}`] = clean(m.tune);
  p.figure = { id: p.id, n, age, role, about: String(m.about || '').slice(0, 2000), spec, ...(/^#[0-9a-f]{6}$/i.test(m.col) && { col: m.col }) };
}
async function welcome(files) {
  await ready; const wrong = [], wait = $('#wait'), was = [wait.hidden, wait.textContent]; let last = '';
  // A .7z archive gives the GLB and VRM files inside it
  const opened = [], pictures = [], PICTURE = /\.(png|jpe?g|tga|tiff?|exr|hdr|bmp|webp)$/i, path = (f, p) => Object.assign(f, { path: p });
  for (const f of files) {
    if (PICTURE.test(f.name)) { pictures.push(f); continue; } // textures for a .blend chosen with it
    if (await own.isGlb(f)) { opened.push(f); continue; }
    const z = await import('./outside/sevenzip.js'); if (!z.is7z(new Uint8Array(await f.slice(0, 6).arrayBuffer()))) { opened.push(f); continue; }
    wait.hidden = false; wait.textContent = `${f.name} açılıyor…`; await new Promise(r => setTimeout(r, 30));
    try {
      const { models, textures, names } = await z.unpack(f); opened.push(...models.map(m => path(new File([m.data], m.name), m.path)));
      pictures.push(...textures.map(t => path(new File([t.data], t.path.split(/[\\/]/).pop()), t.path)));
      if (!models.length) wrong.push(`${f.name}: arşivde GLB, VRM ya da BLEND yok${names.length ? ` (içindekiler: ${names.slice(0, 6).join(', ')}${names.length > 6 ? '…' : ''})` : ''}.`);
    } catch (e) { console.error(e); wrong.push(`${f.name}: ${e.message}`); }
    [wait.hidden, wait.textContent] = was;
  }
  // A .blend file is turned into GLB by Blender on this computer (server.js)
  // The pictures go with it, so that Blender finds textures that are not packed into the file
  const models = [], LEFT = { missing: 'bulunamayan dokular', udim: 'dışa aktarılamayan UDIM dokular' }; let blends = 0;
  for (const f of opened) {
    const head = new TextDecoder().decode(await f.slice(0, 7).arrayBuffer());
    if (head !== 'BLENDER' && !/\.blend$/i.test(f.name)) { models.push(f); continue; }
    wait.hidden = false; wait.textContent = `${f.name} Blender ile çevriliyor…`; blends++;
    try {
      const all = [f, ...pictures], text = new TextEncoder().encode(JSON.stringify({ blend: f.path || f.name, files: all.map(x => ({ path: x.path || x.name, size: x.size })) })), n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, text.length, true);
      const r = await fetch('./blend', { method: 'POST', headers: { 'Content-Type': 'application/x-3dstudio-pack' }, body: new Blob([n, text, ...all]) });
      if (r.ok) {
        models.push(new File([await r.blob()], f.name.replace(/\.blend$/i, '') + '.glb'));
        let rep = {}; try { rep = JSON.parse(decodeURIComponent(r.headers.get('X-3DStudio-Report') || '%7B%7D')); } catch { /* none */ }
        const left = Object.entries(LEFT).filter(([k]) => rep[k]?.length).map(([k, t]) => `${t}: ${rep[k].slice(0, 8).join(', ')}${rep[k].length > 8 ? ` ve ${rep[k].length - 8} tane daha` : ''}`);
        if (rep.bare) left.push('dokular dışa aktarılamadı, model dokusuz');
        if (left.length) wrong.push(`${f.name} açıldı; ${left.join('; ')} yerine düz beyaz kondu. O parçaları Fizik → Parçalar'dan renklendirebilirsin. Asıl dokular için onları .blend ile aynı 7z'ye koy ya da birlikte seç.`);
      } else wrong.push(`${f.name}: ${r.status === 404 ? 'sunucu .blend çevirmeyi henüz bilmiyor; 3D Studio penceresini kapatıp yeniden aç.' : await r.text()}`);
    } catch (e) { console.error(e); wrong.push(`${f.name}: sunucuya ulaşılamadı.`); }
    [wait.hidden, wait.textContent] = was;
  }
  if (!blends) for (const f of pictures) if (!f.path) wrong.push(`${f.name}: GLB, VRM, BLEND ya da 7z dosyası değil.`);
  for (const f of models) {
    if (!await own.isGlb(f)) { wrong.push(`${f.name}: GLB, VRM, BLEND ya da 7z dosyası değil.`); continue; }
    const p = { id: `glb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, n: f.name.replace(/\.(glb|vrm)$/i, '').slice(0, 40) || 'Model', at: Date.now(), file: new Blob([await f.arrayBuffer()], { type: 'model/gltf-binary' }) };
    try { await own.put(p); } catch (e) { console.error(e); wrong.push(`${p.n}: tarayıcıya kaydedilemedi (alan dolu ya da kapalı). Sayfa kapanınca gider.`); }
    guests.push(p); last = p.id;
  }
  if (last) { if (style === 'outside') meet(last); else chooseStyle('outside', last); }
  if (wrong.length) alert(wrong.join('\n'));
}
// What the GitHub panel keeps of a model besides its file, under the same names as here
const PAINT = 'carmen3d:paint', BONES = 'carmen3d:bones', readKey = k => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
function hubSide() {
  return {
    models: () => guests.filter(g => g.file instanceof Blob),
    settings: id => ({ physics: physics.all[id], physicsCarmen: physics.all[`carmen:${id}`], bones: physics.bones.all[id], paint: readKey(PAINT)[id] }),
    restore(id, s) {
      if (s.physics) physics.all[id] = s.physics; if (s.physicsCarmen) physics.all[`carmen:${id}`] = s.physicsCarmen; physics.save();
      if (s.bones) { physics.bones.all[id] = s.bones; try { localStorage.setItem(BONES, JSON.stringify(physics.bones.all)); } catch { /* only for this visit */ } }
      if (s.paint) { const all = readKey(PAINT); all[id] = s.paint; try { localStorage.setItem(PAINT, JSON.stringify(all)); } catch { /* only for this visit */ } }
    },
    async add(p) { await own.put(p); guests.push(p); if (style === 'outside') list(); },
  };
}
async function sendOff() {
  const p = guestOf(guest); if (!p || !confirm(`${p.n} bu tarayıcıdan kaldırılsın mı? Bilgisayarındaki dosyaya dokunulmaz.`)) return;
  try { await own.drop(p.id); } catch (e) { console.error(e); alert('Kaldırılamadı. Ayrıntı konsolda.'); return; }
  guests = guests.filter(g => g !== p); physics.drop(p.id); physics.drop(`carmen:${p.id}`); forget(p.id); meet('');
}
function openPhysics(on) { if (on) anim?.open(false); document.body.classList.toggle('phys', on); $('#phys-open').setAttribute('aria-pressed', on); physics?.bones.show(); resize(); }
function chooseStyle(s, id) {
  style = s; const other = s === 'outside'; $('#acts').hidden = other; $('#drop').hidden = true; $('#tools .glb').hidden = other; $('#hub-open').hidden = !other; // meet() shows what fits the model
  document.querySelectorAll('[data-style]').forEach(b => b.setAttribute('aria-pressed', b.dataset.style === s));
  $('#stage').hidden = other; $('#stage2').hidden = !other; $('#open').hidden = other; openPhysics(false); zoomTo(0); resize(); list(); actions();
  if (other) meet(id || guest); else show(id || [shown, resume].find(i => person(i) && !guestOf(i)) || STORY[0].id);
}
function actions() { if (/^my/.test(action) && !ROUND[action]) action = 'own'; $('#acts').innerHTML = [...ACTIONS, ...(anim?.moves() || [])].map(([a, n]) => `<button data-act="${a}" aria-pressed="${a === action}">${n.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)}</button>`).join(''); }
function list() {
  if (style === 'outside') {
    const add = document.createElement('button'); add.id = 'add'; add.textContent = '+ GLB yükle'; add.className = 'ready'; add.onclick = () => $('#glb-file').click();
    $('#cast').replaceChildren(...guests.map(p => { const b = document.createElement('button'); b.dataset.id = p.id; b.textContent = p.n; b.className = 'ready'; b.setAttribute('aria-pressed', p.id === guest); return b; }), add); return;
  }
  $('#cast').replaceChildren(...people().map(p => { const b = document.createElement('button'); b.dataset.id = p.id; b.textContent = p.n; b.classList.toggle('ready', !!figures[p.id]); b.classList.toggle('mine', mine.includes(p)); b.setAttribute('aria-pressed', p.id === shown); return b; }));
}

// ---------- Files ----------

function download(blob, n, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${n.replace(/[^\p{L}\p{N}]+/gu, '-')}.${type}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
async function toGlb(p) {
  const n = p.n, spec = structuredClone(p.spec), geo = await order('glb', spec, true).promise; geo.rig.tune = physics.setupOf(physKey(p === draft ? DRAFT : p.id));
  return pack(geo, spec, await facePng(faceTextures(faceLook(spec)), FACE, spec.skin), n, { run: !hasSkirt(spec), maker: { n, age: p.age, role: p.role, about: p.about, col: p.col }, moves: anim?.moves() || [] });
}
async function saveGlb() {
  const p = person(shown), all = document.querySelectorAll('.glb'), label = (t, off) => all.forEach(b => { b.disabled = off; b.textContent = t; }); if (!p) return;
  label('Hazırlanıyor…', true);
  try { download(new Blob([await toGlb(p)], { type: 'model/gltf-binary' }), p.n, 'glb'); } catch (e) { console.error(e); alert('GLB hazırlanamadı. Ayrıntı konsolda.'); }
  label('GLB indir', false);
}

// ---------- Studio ----------

// The body only gives while it moves: she walks while that is being set, then goes back to what she did
let before = '';
function tryOut(on) {
  if (on && action !== 'walk' && action !== 'run') { const was = action; chooseAction('walk'); before = was; } else if (!on && before) chooseAction(before);
}

function store() { try { keep(mine); return true; } catch { alert('Kaydedilemedi: tarayıcının alanı dolu ya da kapalı. Karakteri dosyaya aktarabilirsin.'); return false; } }
function edit() {
  if (style === 'outside') chooseStyle('carmen', shown); // leave() goes back
  const p = person(shown); studio.start(p, mine.includes(p)); draft = studio.draft; draft.from = shown;
  openPhysics(false); anim?.open(false); document.body.classList.add('studio'); resize(); redraw();
  // The figure being copied stays on screen until the draft is ready
  const wait = setInterval(() => { if (!draft) clearInterval(wait); else if (figures[DRAFT]) { clearInterval(wait); shown = DRAFT; dressed(figures[DRAFT]); } }, 30);
}
function leave(id) { const to = person(id || draft.from) ? id || draft.from : STORY[0].id; tryOut(false); draft = null; document.body.classList.remove('studio'); zoomTo(0); resize(); list(); if (guestOf(to)) chooseStyle('outside', to); else show(to); if (!working) forget(DRAFT); }
function setup() {
  studio = new Studio({
    changed(d, k) { draft = d; tryOut(k.startsWith('flex')); redraw(); }, focus: zoomTo, closed: () => leave(),
    saved(d) {
      const i = mine.findIndex(p => p.id === d.id); mine = i < 0 ? [...mine, d] : mine.with(i, d);
      const from = draft.from; physics.copy(`carmen:${from}`, `carmen:${d.id}`); draft = studio.draft; draft.from = i < 0 ? d.id : from; forget(d.id); list();
      if (store()) { $('#save').textContent = 'Kaydedildi'; setTimeout(() => { $('#save').textContent = 'Kaydet'; }, 1400); }
    },
    removed(id) { mine = mine.filter(p => p.id !== id); store(); physics.drop(`carmen:${id}`); forget(id); leave(STORY[0].id); },
    imported(l) { mine = [...mine, ...l]; store(); leave(l[0].id); },
    picture(n) { const g = figures[shown]; if (!g) return; draw(g); r.canvas.toBlob(b => download(b, n, 'png')); },
  });
  physics = new Physics(); $('#phys-open').onclick = () => openPhysics(!document.body.classList.contains('phys')); $('#phys-close').onclick = () => openPhysics(false);
  hub = new Hub(hubSide()); $('#hub-open').onclick = () => hub.open(guest);
  anim = new Anim(actions); actions(); $('#anim-open').onclick = () => { const on = !anim.shown; if (on) openPhysics(false); anim.open(on); resize(); }; $('#anim-close').onclick = () => { anim.open(false); resize(); };
  $('#open').onclick = edit;
  for (const b of document.querySelectorAll('.glb')) b.onclick = saveGlb;
}
function chooseAction(a) { action = a; before = ''; clock = 0; document.querySelectorAll('[data-act]').forEach(b => b.setAttribute('aria-pressed', b.dataset.act === a)); }
function zoomTo(v) { view.want = clamp(+v); $('#face').setAttribute('aria-pressed', view.want > 0.5); }

// Its own app: works offline, and can be installed where the browser offers it
function install() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(e => console.warn('sw', e));
  const b = $('#install'); let ask = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; b.hidden = false; });
  addEventListener('appinstalled', () => { b.hidden = true; });
  b.onclick = () => { ask?.prompt(); ask = null; b.hidden = true; };
}

function start() {
  const c = $('#stage');
  r = new Renderer(c); r.resize(16, 16, 4, 16); r.frame.uNoise = r.texture(256, 256, noiseTexture(), { repeat: true, mips: true }); r.frame.uShadowM = new Float32Array(16);
  actions();
  $('#cast').onclick = e => { const b = e.target.closest('[data-id]'); if (b) (style === 'outside' ? meet : show)(b.dataset.id); };
  $('#drop').onclick = sendOff; $('#glb-file').onchange = e => { const l = [...e.target.files]; e.target.value = ''; if (l.length) welcome(l); };
  addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length && !draft) welcome([...e.dataTransfer.files]); });
  $('#acts').onclick = e => { const b = e.target.closest('[data-act]'); if (b) chooseAction(b.dataset.act); };
  $('#styles').onclick = e => { const s = e.target.closest('[data-style]')?.dataset.style; if (s && s !== style) chooseStyle(s); };
  $('#face').onclick = () => zoomTo(view.want > 0.5 ? 0 : 1);
  $('#turn').onclick = e => { auto = !auto; e.currentTarget.setAttribute('aria-pressed', auto); };
  const fingers = new Map(); let gap = 0;
  for (const c of [$('#stage'), $('#stage2')]) {
    c.onpointerdown = e => { c.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; };
    c.onpointerup = c.onpointercancel = e => { fingers.delete(e.pointerId); gap = 0; };
    c.onpointermove = e => {
      const p = fingers.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size > 1) { const [a, b] = [...fingers.values()], l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoomTo(view.want + (l - gap) * 0.005); gap = l; return; }
      view.yaw += dx * 0.009; view.spin = dx * 0.25; view.rise = clamp(view.rise + dy * 0.0016, -0.5, 0.5);
    };
    c.addEventListener('wheel', e => { e.preventDefault(); zoomTo(view.want - Math.sign(e.deltaY) * 0.2); }, { passive: false });
    c.ondblclick = () => { Object.assign(view, { yaw: 0.35, spin: 0, rise: 0 }); zoomTo(0); };
  }
  addEventListener('resize', resize); resize(); setup(); list();
  chooseAction('own');
  const first = location.hash.slice(1);
  if (first.startsWith('disaridan')) { shown = STORY[0].id; chooseStyle('outside', first.split('/')[1]); } else show(first !== DRAFT && person(first) ? first : STORY[0].id);
  for (const { id } of people()) make(id).catch(e => console.error(id, e));
  requestAnimationFrame(frame);
  window.room = { chooseStyle, meet, welcome, get guests() { return guests; }, get guest() { return guest; }, motion, get stage() { return stage; }, get physics() { return physics; }, get anim() { return anim; }, get hub() { return hub; }, tidy, toGlb, person, get draft() { return draft; }, get mine() { return mine; }, get idle() { return !working; }, get studio() { return studio; }, sculpt, STORY, view, figures, show, chooseAction, make, still(id, a, secs, yaw) { shown = id; chooseAction(a); Object.assign(view, { yaw, zoom: 0, want: 0, rise: 0, spin: 0 }); const g = figures[id]; g.actor.sim = null; for (let k = secs * 60 + 1; k > 0; k--) step(g, 1 / 60); g.actor.face = 0; draw(g); return r.canvas.toDataURL('image/png'); }, shot(id, a, yaw, zoom) { shown = person(id) ? id : STORY[0].id; chooseAction(a); Object.assign(view, { yaw, zoom, want: zoom, rise: 0, spin: 0 }); settle(figures[id]); figures[id].actor.face = 0; draw(figures[id]); return r.canvas.toDataURL('image/png'); } };
}
install();
try { start(); } catch (e) { console.error(e); $('#wait').textContent = `3D açılamadı: ${e.message}`; }
