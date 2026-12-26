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
import { facePng, pack } from './glb.js';

const $ = s => document.querySelector(s), DRAFT = 'draft';
const STORY = CAST.map(({ look, ...c }) => ({ ...c, spec: expand(c.id, look) }));
let mine = load(), draft = null, studio = null;
const people = () => [...STORY, ...mine], person = id => (id === DRAFT ? draft : people().find(p => p.id === id)), tone = p => p.col || p.spec.topC;
const FOV = 38 * Math.PI / 180, LAYOUT = [3, 3, 2, 4, 4, 4], lin = c => c.map(v => v ** 2.2);
const ACTIONS = [['own', 'Duruş'], ['idle', 'Rahat'], ['walk', 'Yürü'], ['run', 'Koş'], ['sit', 'Otur'], ['bend', 'Eğil'], ['dance', 'Dans et'], ['spin', 'Piruet'], ['curtsy', 'Reverans'], ['hair', 'Saçını düzelt'], ['think', 'Düşün'], ['wave', 'El salla']];
const view = { yaw: 0.35, spin: 0, zoom: 0, want: 0, rise: 0 }, figures = {};
let r, shown = '', action = 'own', time = 0, last = 0, clock = 0, auto = false;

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
    const old = figures[id], g = { mesh: r.mesh({ data: d.data, layout: LAYOUT, index: d.index }), face: r.faces(faceTextures(faceLook(j.spec))), actor: new Actor(d.rig.chains, d.rig.count, j.spec.height, d.rig.soft, j.spec.flex), size: j.spec.height, act: j.spec.pose, skirt: hasSkirt(j.spec) };
    if (old) r.drop(old.mesh, old.face);
    return figures[id] = g;
  });
}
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

function resize() { const k = Math.min(2, devicePixelRatio || 1), c = r.canvas; r.resize(Math.max(1, Math.round(c.clientWidth * k)), Math.max(1, Math.round(c.clientHeight * k)), 4, 16); }
function step(g, dt) {
  const name = action === 'own' ? g.act : action, moving = { walk: 1.35, run: 4.6 }[name] || 0;
  clock += dt;
  const act = ROUND[name] ? { name, t: clock / ROUND[name] % 1 } : null;
  g.actor.update(dt, { x: 0, y: 0, z: 0, yaw: view.yaw, mode: 'ground', speed: moving, vy: 0, act });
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
  const body = variant => { r.use('actor', variant); if (sits) { r.set({ uBones: stoolBones(smooth(0, 0.6, sits), S), uFace: g.face, uExpr: 0, uCam: eye, uLine: 0.9, uHeadUp: [0, 1, 0], uGlow: [0, 0, 0, 0], uGone: 0 }); r.draw(stool); } r.set({ uBones: g.actor.palette, uFace: g.face, uExpr: g.actor.face, uCam: eye, uLine: 0.9, uHeadUp: g.actor.axes('head')[1], uGlow: [0, 0, 0, 0], uGone: 0 }); r.draw(g.mesh); };
  r.begin(); r.cull('back'); body(''); r.cull('front'); r.recede(true); body('LINE'); r.recede(false); r.cull(null); r.sky(); r.finish(1);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now; time += dt;
  const g = figures[shown];
  if (!g || !person(shown)) return;
  view.zoom = lerp(view.zoom, view.want, ease(8, dt));
  if (auto) view.yaw += dt * 0.6; else { view.yaw += view.spin * dt; view.spin *= 1 - ease(4, dt); }
  step(g, dt); draw(g);
}

// ---------- Page ----------

function settle(g) { g.actor.sim = null; for (let k = 0; k < 90; k++) step(g, 1 / 60); }
function dressed(g) { $('[data-act=run]').hidden = g.skirt; if (g.skirt && action === 'run') chooseAction('walk'); settle(g); }
async function show(id) {
  shown = id; const c = person(id);
  document.querySelectorAll('[data-id]').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
  $('#name').textContent = c.n; $('#role').textContent = [c.age, c.role].filter(Boolean).join(' · '); $('#about').textContent = c.about;
  history.replaceState(null, '', `#${id}`);
  const wait = $('#wait'); wait.hidden = !!figures[id]; wait.textContent = `${c.n} yontuluyor…`;
  try { const g = await make(id, true); if (shown !== id) return; wait.hidden = true; dressed(g); } catch (e) { console.error(e); if (shown === id) { wait.hidden = false; wait.textContent = 'Model üretilemedi. Ayrıntı konsolda.'; } }
}
function list() { $('#cast').replaceChildren(...people().map(p => { const b = document.createElement('button'); b.dataset.id = p.id; b.textContent = p.n; b.classList.toggle('ready', !!figures[p.id]); b.classList.toggle('mine', mine.includes(p)); b.setAttribute('aria-pressed', p.id === shown); return b; })); }

// ---------- Files ----------

function download(blob, n, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${n.replace(/[^\p{L}\p{N}]+/gu, '-')}.${type}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
async function toGlb(p) {
  const n = p.n, spec = structuredClone(p.spec), geo = await order('glb', spec, true).promise;
  return pack(geo, spec, await facePng(faceTextures(faceLook(spec)), FACE, spec.skin), n, { run: !hasSkirt(spec) });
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
  const p = person(shown); studio.start(p, mine.includes(p)); draft = studio.draft; draft.from = shown;
  document.body.classList.add('studio'); resize(); redraw();
  // The figure being copied stays on screen until the draft is ready
  const wait = setInterval(() => { if (!draft) clearInterval(wait); else if (figures[DRAFT]) { clearInterval(wait); shown = DRAFT; dressed(figures[DRAFT]); } }, 30);
}
function leave(id) { const to = person(id || draft.from) ? id || draft.from : STORY[0].id; tryOut(false); draft = null; document.body.classList.remove('studio'); zoomTo(0); resize(); list(); show(to); if (!working) forget(DRAFT); }
function setup() {
  studio = new Studio({
    changed(d, k) { draft = d; tryOut(k.startsWith('flex')); redraw(); }, focus: zoomTo, closed: () => leave(),
    saved(d) {
      const i = mine.findIndex(p => p.id === d.id); mine = i < 0 ? [...mine, d] : mine.with(i, d);
      const from = draft.from; draft = studio.draft; draft.from = i < 0 ? d.id : from; forget(d.id); list();
      if (store()) { $('#save').textContent = 'Kaydedildi'; setTimeout(() => { $('#save').textContent = 'Kaydet'; }, 1400); }
    },
    removed(id) { mine = mine.filter(p => p.id !== id); store(); forget(id); leave(STORY[0].id); },
    imported(l) { mine = [...mine, ...l]; store(); leave(l[0].id); },
    picture(n) { const g = figures[shown]; if (!g) return; draw(g); r.canvas.toBlob(b => download(b, n, 'png')); },
  });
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
  $('#acts').innerHTML = ACTIONS.map(([a, n]) => `<button data-act="${a}">${n}</button>`).join('');
  $('#cast').onclick = e => { const b = e.target.closest('[data-id]'); if (b) show(b.dataset.id); };
  $('#acts').onclick = e => { const b = e.target.closest('[data-act]'); if (b) chooseAction(b.dataset.act); };
  $('#face').onclick = () => zoomTo(view.want > 0.5 ? 0 : 1);
  $('#turn').onclick = e => { auto = !auto; e.currentTarget.setAttribute('aria-pressed', auto); };
  const fingers = new Map(); let gap = 0;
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
  addEventListener('resize', resize); resize(); setup(); list();
  chooseAction('own');
  const first = location.hash.slice(1); show(first !== DRAFT && person(first) ? first : STORY[0].id);
  for (const { id } of people()) make(id).catch(e => console.error(id, e));
  requestAnimationFrame(frame);
  window.room = { tidy, toGlb, person, get draft() { return draft; }, get mine() { return mine; }, get idle() { return !working; }, get studio() { return studio; }, sculpt, STORY, view, figures, show, chooseAction, make, still(id, a, secs, yaw) { shown = id; chooseAction(a); Object.assign(view, { yaw, zoom: 0, want: 0, rise: 0, spin: 0 }); const g = figures[id]; g.actor.sim = null; for (let k = secs * 60 + 1; k > 0; k--) step(g, 1 / 60); g.actor.face = 0; draw(g); return r.canvas.toDataURL('image/png'); }, shot(id, a, yaw, zoom) { shown = person(id) ? id : STORY[0].id; chooseAction(a); Object.assign(view, { yaw, zoom, want: zoom, rise: 0, spin: 0 }); settle(figures[id]); figures[id].actor.face = 0; draw(figures[id]); return r.canvas.toDataURL('image/png'); } };
}
install();
try { start(); } catch (e) { console.error(e); $('#wait').textContent = `3D açılamadı: ${e.message}`; }
