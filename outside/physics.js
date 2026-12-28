// The physics panel of both styles: which loose parts of a figure swing, and how. Kept in this browser, per figure.
// springs: Springs of a model from outside, or Chains of a Carmen figure (chains.js)
import { defaults, MADE } from './tune.js';
import { BonePanel, el } from './bonepanel.js';
import { Parts } from './parts.js';

const KEY = 'carmen3d:physics', $ = s => document.querySelector(s);
const FIELDS = [['swing', 'Salınım (ne kadar uzağa)', 0, 3], ['firm', 'Sertlik (ne kadar hızlı döner)', 0.3, 3], ['bounce', 'Yaylanma (ne kadar sürer)', 0.6, 0.95], ['weight', 'Ağırlık (aşağı çeker)', 0, 1], ['wind', 'Rüzgâr', 0, 3]];
const KINDS = [['Kulak', /(^|[-_])ear(?=[lr_\d]|$)/i], ['Saç', /hair|braid|strand|pony|bangs|fringe|ahoge|^(back\d|front-?1)_|髪|毛|もみあげ/i], ['Kuyruk', /(?<!de)tail|尻尾|しっぽ/i], ['Kumaş', /cape|cloak|coat|cloth|skirt|dress|jacket|scarf|ribbon|sleeve|veil|hood|スカート|リボン|マント|袖/i], ['Aksesuar', /./], ['Beden', /(?!)/]];
const nice = n => n.replace(/^(DEF-|LAT-|J_Sec_)/, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();

function load() { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
export function clean(setup) {
  const out = {};
  for (const [name, s] of Object.entries(setup && typeof setup === 'object' ? setup : {})) {
    const c = { on: !!s?.on };
    for (const [k, , min, max] of FIELDS) c[k] = Number.isFinite(s?.[k]) ? Math.min(max, Math.max(min, s[k])) : defaults[k];
    if (MADE.includes(s?.made)) c.made = s.made;
    out[name] = c;
  }
  return out;
}

export class Physics {
  constructor() {
    this.all = load(); this.chosen = new Set(); this.springs = null; this.bones = new BonePanel(this); this.parts = new Parts();
    $('#phys-all').onclick = () => { const l = this.chains(); this.chosen = new Set(this.chosen.size === l.length ? [] : l.map(c => c.name)); this.draw(); };
    $('#phys-shake').onclick = () => this.springs?.nudge(this.chosen);
    $('#phys-reset').onclick = () => { for (const n of this.chosen) { const { made } = this.springs.tune(n); if (made) this.springs.setup[n] = { on: true, ...defaults, made }; else delete this.springs.setup[n]; } this.store(); this.draw(); };
  }
  chains() { return this.springs?.chains() || []; }
  setupOf(id) { return clean(this.all[id]); }
  // A figure was opened: its own settings go to its springs. null: it is still loading, undefined: it has none
  attach(id, springs) { if (!springs) this.parts.attach(null); this.id = id; this.springs = springs; this.chosen.clear(); if (springs) { springs.setup = this.setupOf(id); springs.build?.(); } this.bones.attach(id, springs?.editor); this.draw(); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.all)); return true; } catch { return false; } }
  copy(from, to) { if (this.all[from] && !this.all[to]) { this.all[to] = this.setupOf(from); this.save(); } }
  drop(id) { this.bones.drop(id); if (this.all[id]) { delete this.all[id]; this.save(); } }
  store() { this.all[this.id] = this.springs.setup; $('#phys-note').textContent = this.save() ? '' : 'Kaydedilemedi: tarayıcının alanı dolu ya da kapalı.'; }
  set(k, v) { for (const n of this.chosen) this.springs.setup[n] = { ...this.springs.tune(n), [k]: v }; this.store(); }
  // Adds a bone (kind) or takes added ones away
  make(names, kind) {
    if (!kind) { const own = names.filter(n => this.bones.owns(n)); if (own.length) this.bones.remove(own); names = names.filter(n => !own.includes(n)); }
    for (const n of names) this.springs.make(n, kind); this.store();
    this.chosen = new Set(kind ? names : []); this.draw(); if (kind) setTimeout(() => this.springs?.nudge(names), 80); // it starts to swing with the next picture
  }
  // The bone panel has changed the skeleton
  changed() { const names = new Set(this.chains().map(c => c.name)); for (const n of this.chosen) if (!names.has(n)) this.chosen.delete(n); for (const [n, s] of Object.entries(this.springs.setup)) if (s.made && !names.has(n)) delete this.springs.setup[n]; this.store(); this.draw(); }
  focus(name) { this.chosen = new Set([name]); this.draw(); setTimeout(() => this.springs?.nudge([name]), 80); }
  draw() {
    this.bones.draw();
    const list = this.chains(), { chosen } = this, groups = Object.fromEntries(KINDS.map(([k]) => [k, []]));
    for (const c of list) groups[c.kind || KINDS.find(([, r]) => r.test(c.name))[0]].push(c);
    $('#phys-parts').replaceChildren(...Object.entries(groups).filter(([, l]) => l.length).map(([k, l]) => el('fieldset', {}, el('legend', { textContent: k }), ...l.map(({ name, label }) => el('button', {
      type: 'button', textContent: `${this.springs.tune(name).on ? '● ' : '○ '}${label || nice(name)}`, ariaPressed: String(chosen.has(name)),
      onclick: () => { if (!chosen.delete(name)) { chosen.add(name); this.springs.nudge([name]); } this.draw(); },
    })))));
    if (!list.length) $('#phys-parts').textContent = this.springs === null ? 'Yükleniyor…' : 'Bu karakterde salınabilecek saç, kumaş ya da aksesuar yok.';
    $('#phys-all').textContent = list.length && chosen.size === list.length ? 'Seçimi kaldır' : 'Tümünü seç';
    for (const id of ['all', 'shake', 'reset']) $(`#phys-${id}`).disabled = id === 'all' ? !list.length : !chosen.size;
    // Several parts together: the first one shows its values
    const first = chosen.size && this.springs.tune([...chosen][0]), body = [...chosen].every(n => list.find(c => c.name === n)?.kind === 'Beden');
    $('#phys-fields').replaceChildren(...(first ? [
      el('label', { className: 'flag' }, el('input', { type: 'checkbox', checked: first.on, onchange: e => { this.set('on', e.target.checked); this.draw(); this.springs.nudge(chosen); } }), 'Fizik açık'),
      ...([...chosen].every(n => this.springs.tune(n).made) ? [el('button', { type: 'button', textContent: 'Eklenen kemiği çıkar', onclick: () => this.make([...chosen]) })] : []),
      ...(first.on ? FIELDS.filter(([k]) => !(body && k === 'wind')).map(([k, label, min, max]) => {
        const at = v => `${Math.round((v - min) / (max - min) * 100)}`, out = el('output', { textContent: at(first[k]) }), i = el('input', { type: 'range', min, max, step: (max - min) / 100, value: first[k] });
        i.oninput = () => { out.textContent = at(+i.value); this.set(k, +i.value); }; i.onchange = () => this.springs.nudge(chosen);
        return el('label', { className: 'slide' }, el('span', { textContent: label }), out, i);
      }) : [])] : list.length ? [el('p', { textContent: 'Yukarıdan bir ya da birkaç parça seç. ● fizik açık, ○ kapalı.' })] : []));
  }
}
