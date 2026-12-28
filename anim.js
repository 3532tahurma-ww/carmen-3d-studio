// The animation editor: new movements made of key poses, played like the ready ones in both styles (the puppet carries them to models from outside).
// A movement: { name, round: seconds, keys: [[t 0-1, pose]] }; the first key is at 0 and the loop closes back on it.
import { full, learn, sample } from './engine/actor.js';
import { ACTS, STAND } from './engine/moves.js';
import { el } from './outside/bonepanel.js';

const KEY = 'carmen3d:moves', $ = s => document.querySelector(s);
// Sliders: key, label, min, max. Torso keys are in radians, feet in metres
const BODY = [
  ['Kalça', [['hy', 'Yükseklik', -0.5, 0.15], ['hx', 'Yana kayma', -0.15, 0.15], ['hz', 'İleri-geri', -0.25, 0.25], ['hp', 'Öne eğilme', -0.6, 1.3], ['hr', 'Yana eğilme', -0.5, 0.5], ['hw', 'Dönme', -0.9, 0.9]]],
  ['Bel', [['sp', 'Öne eğilme', -0.6, 0.9], ['sr', 'Yana eğilme', -0.5, 0.5], ['sw', 'Dönme', -0.8, 0.8]]],
  ['Göğüs', [['cp', 'Öne eğilme', -0.6, 0.9], ['cr', 'Yana eğilme', -0.5, 0.5], ['cw', 'Dönme', -0.8, 0.8]]],
  ['Baş', [['np', 'Öne eğilme', -0.8, 0.8], ['nr', 'Yana eğilme', -0.6, 0.6], ['nw', 'Dönme', -1.3, 1.3]]],
  ['Bütün beden', [['ry', 'Kendi çevresinde dönme', -3.14, 3.14], ['k', 'Dizler açık', 0, 0.6]]],
];
const SIDE = [
  ['Kol', [['f', 'Öne kaldırma', -1.5, 3.1], ['o', 'Yana kaldırma', -0.3, 2.8], ['t', 'Kendi ekseninde dönme', -1.6, 1.6], ['e', 'Dirsek bükme', 0, 2.6], ['w', 'Bilek', -1.2, 1.2]]],
  ['Ayak', [['x', 'Dışa açma', -0.35, 0.35], ['y', 'Yerden yükseklik', 0, 0.8], ['z', 'İleri-geri', -0.7, 0.7], ['p', 'Eğim (topuk-burun)', -1.2, 1.6]]],
];
// What changes sign when left and right swap
const FLIP = new Set(['hx', 'hr', 'hw', 'sr', 'sw', 'cr', 'cw', 'nr', 'nw', 'ry']);
const READY = [['wave', 'El salla'], ['hip', 'Eli belde'], ['clasp', 'Eller önde'], ['sit', 'Otur'], ['bend', 'Eğil'], ['curtsy', 'Reverans'], ['dance', 'Dans et'], ['spin', 'Piruet'], ['think', 'Düşün'], ['hair', 'Saçını düzelt']];
const round3 = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 1000) / 1000]));
const fin = (v, min, max, or) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);

function tidy(all) {
  const out = {};
  for (const [id, m] of Object.entries(all || {})) {
    if (!/^my[a-z0-9]+$/.test(id) || !Array.isArray(m?.keys)) continue;
    const keys = m.keys.filter(k => Array.isArray(k) && Number.isFinite(k[0]) && k[1] && typeof k[1] === 'object').map(([t, o]) => [fin(t, 0, 0.99, 0), full(o)]).sort((a, b) => a[0] - b[0]);
    if (!keys.length) continue; keys[0][0] = 0;
    out[id] = { name: String(m.name || 'Hareket').slice(0, 40), round: fin(m.round, 0.5, 30, 4), keys };
  }
  return out;
}

export class Anim {
  // changed: the list of movements changed (the action buttons follow it)
  constructor(changed) {
    this.changed = changed; this.id = ''; this.key = 0; this.time = 0; this.playing = true; this.side = 'both';
    try { this.all = tidy(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { this.all = {}; }
    for (const id of Object.keys(this.all)) this.teach(id);
    this.id = Object.keys(this.all)[0] || '';
    $('#anim-close').onclick = () => this.open(false);
  }
  get shown() { return document.body.classList.contains('anim'); }
  open(on) { document.body.classList.toggle('anim', on); $('#anim-open').setAttribute('aria-pressed', on); if (on) this.draw(); }
  moves() { return Object.entries(this.all).map(([id, m]) => [id, m.name]); }
  // What the figure plays while the editor is open: { name, t } or null
  preview(dt) {
    const m = this.all[this.id]; if (!this.shown || !m) return null;
    if (this.playing) { this.time = (this.time + dt / m.round) % 1; const s = $('#anim-time'); if (s) s.value = this.time; }
    return { name: this.id, t: this.time };
  }
  teach(id) { const m = this.all[id]; learn(id, m ? [...m.keys, [1, m.keys[0][1]]] : null, m?.round); }
  save(list) {
    this.teach(this.id);
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(this.all).map(([id, m]) => [id, { ...m, keys: m.keys.map(([t, o]) => [t, round3(o)]) }])))); $('#anim-note').textContent = ''; } catch { $('#anim-note').textContent = 'Kaydedilemedi: tarayıcının alanı dolu ya da kapalı.'; }
    if (list) this.changed();
  }
  make(from) {
    const id = 'my' + Date.now().toString(36), ready = READY.find(r => r[0] === from), n = Object.keys(this.all).length + 1;
    const keys = ready ? ACTS[from].filter(([t]) => t < 1).map(([t]) => [t, sample(from, t)]) : [[0, full(STAND)], [0.5, full({ ...STAND, fL: 1.2, oL: 0.5, eL: 0.6 })]];
    this.all[id] = { name: ready ? `${ready[1]} (kopya)` : `Hareket ${n}`, round: ready ? 5 : 3, keys }; this.id = id; this.key = 0; this.time = 0;
    this.save(true); this.draw();
  }
  pick(i) { const m = this.all[this.id]; this.key = i; this.time = m.keys[i][0]; this.playing = false; this.draw(); }
  // Sets a value of the chosen key; side keys go to both sides when asked, with x mirrored
  set(k, v, sided) {
    const o = this.all[this.id].keys[this.key][1];
    if (!sided) { o[k] = v; } else for (const s of this.side === 'both' ? ['L', 'R'] : [this.side]) o[k + s] = k === 'x' && s === 'R' ? -v : v;
    this.playing = false; this.time = this.all[this.id].keys[this.key][0]; this.teach(this.id);
  }
  slider(k, label, min, max, sided) {
    const o = this.all[this.id].keys[this.key][1], s = sided ? (this.side === 'R' ? 'R' : 'L') : '', raw = o[k + s] ?? 0, value = k === 'x' && s === 'R' ? -raw : raw;
    const out = el('output', { textContent: value.toFixed(2) }), input = el('input', { type: 'range', min, max, step: 0.01, value });
    input.oninput = () => { out.textContent = (+input.value).toFixed(2); this.set(k, +input.value, sided); };
    input.onchange = () => this.save();
    return el('label', { className: 'slide' }, el('span', { textContent: label }), out, input);
  }
  draw() {
    const box = $('#anim-body'); if (!this.shown) return;
    const button = (textContent, onclick, props = {}) => el('button', { type: 'button', textContent, onclick, ...props }), m = this.all[this.id], out = [];
    out.push(el('p', { textContent: 'Kendi hareketlerini anahtar karelerle yap: bir kare seç, duruşu kaydırıcılarla ayarla. Hareket kareler arasında yumuşakça akar ve sona gelince başa döner. Kaydedilen hareketler alttaki hareket düğmelerinde iki tarafta da çıkar.' }));
    out.push(el('div', { className: 'pair' }, button('+ Yeni hareket', () => this.make('')),
      el('select', { ariaLabel: 'Hazır hareketten kopyala', onchange: e => { if (e.target.value) this.make(e.target.value); } }, el('option', { value: '', textContent: 'Hazırdan kopyala…' }), ...READY.map(([v, t]) => el('option', { value: v, textContent: t })))));
    if (Object.keys(this.all).length) out.push(el('label', { className: 'row' }, 'Hareket', el('select', { onchange: e => { this.id = e.target.value; this.key = 0; this.time = 0; this.playing = true; this.draw(); } }, ...this.moves().map(([id, n]) => el('option', { value: id, textContent: n, selected: id === this.id })))));
    if (!m) { box.replaceChildren(...out); return; }
    const key = m.keys[this.key];
    out.push(el('label', { className: 'row' }, 'Adı', el('input', { type: 'text', maxLength: 40, value: m.name, onchange: e => { m.name = e.target.value.trim().slice(0, 40) || m.name; this.save(true); this.draw(); } })));
    const sec = el('output', { textContent: `${m.round.toFixed(1)} sn` });
    out.push(el('label', { className: 'slide' }, el('span', { textContent: 'Bir turun süresi' }), sec, el('input', { type: 'range', min: 0.5, max: 20, step: 0.1, value: m.round, oninput: e => { m.round = +e.target.value; sec.textContent = `${m.round.toFixed(1)} sn`; this.teach(this.id); }, onchange: () => this.save() })));
    // The timeline: where the movement is now, and its keys
    const time = el('input', { id: 'anim-time', type: 'range', min: 0, max: 0.999, step: 0.001, value: this.time, ariaLabel: 'Zaman', oninput: e => { this.time = +e.target.value; this.playing = false; play.textContent = 'Oynat'; } });
    const play = button(this.playing ? 'Durdur' : 'Oynat', () => { this.playing = !this.playing; play.textContent = this.playing ? 'Durdur' : 'Oynat'; });
    out.push(el('fieldset', { className: 'keys' }, el('legend', { textContent: 'Zaman çizelgesi' }), time,
      el('div', { className: 'strip' }, ...m.keys.map(([t], i) => button(`${i + 1} · ${(t * m.round).toFixed(1)} sn`, () => this.pick(i), { ariaPressed: i === this.key }))),
      el('div', { className: 'pair' }, play, button('Buraya kare ekle', () => {
        const t = Math.min(0.99, Math.max(0.01, Math.round(this.time * 100) / 100)); if (m.keys.some(k => Math.abs(k[0] - t) < 0.005)) return;
        m.keys.push([t, sample(this.id, t)]); m.keys.sort((a, b) => a[0] - b[0]); this.key = m.keys.findIndex(k => k[0] === t); this.save(); this.pick(this.key);
      }))));
    // The chosen key
    const at = el('input', { type: 'number', min: 1, max: 99, step: 1, value: Math.round(key[0] * 100), disabled: this.key === 0, onchange: e => {
      const t = fin(e.target.valueAsNumber / 100, 0.01, 0.99, key[0]); if (m.keys.some(k => k !== key && Math.abs(k[0] - t) < 0.005)) { e.target.value = Math.round(key[0] * 100); return; }
      key[0] = t; m.keys.sort((a, b) => a[0] - b[0]); this.key = m.keys.indexOf(key); this.save(); this.pick(this.key);
    } });
    out.push(el('fieldset', { className: 'keys' }, el('legend', { textContent: `Kare ${this.key + 1}` }),
      el('label', { className: 'row' }, 'Yeri (turun %’si)', at),
      el('div', { className: 'pair' },
        button('Sağ-sol çevir', () => { const o = key[1], c = { ...o }; for (const k of Object.keys(o)) { const s = k.match(/^(.+)([LR])$/); if (s && s[1] + 'L' in c && s[1] + 'R' in c) { const v = c[s[1] + (s[2] === 'L' ? 'R' : 'L')]; o[k] = s[1] === 'x' || s[1] === 'hx' ? -v : v; } else if (FLIP.has(k)) o[k] = -c[k]; } this.set('k', o.k); this.save(); this.draw(); }),
        button('Ayakta duruşa döndür', () => { key[1] = full(STAND); this.set('k', key[1].k); this.save(); this.draw(); }),
        button('Kareyi kopyala', () => { const t = Math.min(0.99, key[0] + 0.1); if (m.keys.some(k => Math.abs(k[0] - t) < 0.005)) return; m.keys.push([t, { ...key[1] }]); m.keys.sort((a, b) => a[0] - b[0]); this.save(); this.pick(m.keys.findIndex(k => k[0] === t)); }),
        button('Kareyi sil', () => { m.keys.splice(this.key, 1); m.keys[0][0] = 0; this.save(); this.pick(Math.min(this.key, m.keys.length - 1)); }, { disabled: m.keys.length < 2 }))));
    for (const [title, list] of BODY) out.push(el('details', { className: 'group' }, el('summary', { textContent: title }), ...list.map(([k, l, a, b]) => this.slider(k, l, a, b, false))));
    out.push(el('fieldset', { className: 'sides' }, el('legend', { textContent: 'Kollar ve ayaklar' }), ...[['L', 'Sol'], ['R', 'Sağ'], ['both', 'İkisi birden']].map(([s, t]) => button(t, () => { this.side = s; this.draw(); }, { ariaPressed: this.side === s }))));
    for (const [title, list] of SIDE) out.push(el('details', { className: 'group', open: true }, el('summary', { textContent: `${title} (${{ L: 'sol', R: 'sağ', both: 'ikisi birden' }[this.side]})` }), ...list.map(([k, l, a, b]) => this.slider(k, l, a, b, true))));
    out.push(button('Hareketi sil', () => { if (!confirm(`"${m.name}" silinsin mi?`)) return; delete this.all[this.id]; learn(this.id, null); this.id = Object.keys(this.all)[0] || ''; this.key = 0; this.save(true); this.draw(); }));
    const opened = new Set([...box.querySelectorAll('details.group')].filter(d => d.open).map(d => d.firstChild.textContent.split(' (')[0]));
    box.replaceChildren(...out);
    if (opened.size) for (const d of box.querySelectorAll('details.group')) d.open = opened.has(d.firstChild.textContent.split(' (')[0]);
  }
}
