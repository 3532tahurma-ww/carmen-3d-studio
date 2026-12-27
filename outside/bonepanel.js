// "Kemikler" in the physics panel: pick a bone on the model, read and type its coordinates, add new ones. The work is done by bones.js.
import { MADE } from './tune.js';

const KEY = 'carmen3d:bones', $ = s => document.querySelector(s), FAR = 400;
export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const TYPES = [['on', 'Sallanan'], ['free', 'Fizik eklenebilir'], ['body', 'İskelet'], ['locked', 'Diğer']];
const NOTES = { body: 'Ana iskelet kemiği: yeri yalnızca gösterilir.', locked: 'Bu kemiğe fizik eklenemez; yeri yalnızca gösterilir.' };
const num = (v, min, max, or) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or), point = p => (Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p.map(v => num(v, -FAR, FAR)) : null);

function tidy(d) {
  const moved = {}, made = [], names = new Set();
  for (const [n, p] of Object.entries(d?.moved || {})) if (point(p)) moved[n] = point(p);
  for (const m of Array.isArray(d?.made) ? d.made : []) {
    const from = point(m?.from), to = point(m?.to), name = String(m?.name || '').slice(0, 40); if (!from || !to || !name || names.has(name)) continue;
    names.add(name); made.push({ name, from, to, radius: num(m.radius, 0.5, 60, 6), parts: Math.round(num(m.parts, 1, 8, 3)), kind: MADE.includes(m.kind) ? m.kind : MADE[0] });
  }
  return { moved, made };
}

export class BonePanel {
  // physics: the panel around it
  constructor(physics) {
    this.physics = physics; this.chosen = ''; this.sketch = null; this.kind = MADE[0]; this.wrong = {}; this.data = tidy();
    try { this.all = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { this.all = {}; }
    $('#phys-more').ontoggle = () => this.show();
    const canvas = $('#stage2'); let down = null;
    canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('click', e => { if (!this.open || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const r = canvas.getBoundingClientRect(), name = this.editor.pick(e.clientX - r.left, e.clientY - r.top); if (name) this.choose(name); });
  }
  get open() { return !!this.editor && $('#phys-more').open && document.body.classList.contains('phys'); }
  attach(id, editor) {
    this.id = id; this.editor = editor; this.chosen = ''; this.sketch = null; this.wrong = {}; this.data = tidy(this.all[id]);
    if (editor && (this.data.made.length || Object.keys(this.data.moved).length)) this.wrong = editor.apply(this.data);
    $('#phys-more').hidden = !editor; this.show();
  }
  show() { if (this.editor && this.editor.shown !== this.open) this.editor.show(this.open); this.draw(); }
  save() { this.all[this.id] = this.data; try { localStorage.setItem(KEY, JSON.stringify(this.all)); return true; } catch { return false; } }
  drop(id) { if (this.all[id]) { delete this.all[id]; try { localStorage.setItem(KEY, JSON.stringify(this.all)); } catch { /* it goes with the page */ } } }
  owns(name) { return this.data.made.some(m => m.name === name); }
  choose(name) { this.chosen = name; this.sketch = null; this.draw(); }
  change() { this.data = tidy(this.data); this.wrong = this.editor.apply(this.data); const kept = this.save(); this.physics.changed(); if (!kept) $('#phys-note').textContent = 'Kaydedilemedi: tarayıcının alanı dolu ya da kapalı.'; }
  remove(names) { this.data.made = this.data.made.filter(m => !names.includes(m.name)); if (names.includes(this.chosen)) this.chosen = ''; this.change(); }
  start() {
    const from = this.editor.place(this.chosen) || this.editor.place(this.editor.list().find(b => b.type === 'body')?.name) || [0, 100, 0];
    this.sketch = { from: [...from], to: [from[0], Math.round((from[1] - 20) * 10) / 10, from[2]], radius: 8, parts: 3, kind: this.kind }; this.chosen = ''; this.draw();
  }
  finish() {
    let n = 1; const taken = new Set(this.editor.list().map(b => b.name).concat(this.data.made.map(m => m.name))); while (taken.has(`Kemik ${n}`)) n++;
    const name = `Kemik ${n}`, sketch = { ...this.sketch, name }; this.data.made.push(sketch); this.change();
    if (this.wrong[name]) { const text = this.wrong[name]; this.data.made.pop(); this.change(); $('#bone-note').textContent = text; return; }
    this.chosen = name; this.sketch = null; this.physics.focus(name);
  }

  xyz(title, p, set, fixed) {
    return el('fieldset', { className: 'xyz', disabled: !!fixed }, el('legend', { textContent: title }), ...['X', 'Y', 'Z'].map((axis, i) => {
      const input = el('input', { type: 'number', step: 0.5, min: -FAR, max: FAR, value: p[i], ariaLabel: `${title} ${axis}` });
      input.onchange = () => { const v = input.valueAsNumber; if (!Number.isFinite(v)) { input.value = p[i]; return; } const q = [...p]; q[i] = num(v, -FAR, FAR); set(q); };
      return el('label', {}, axis, input);
    }));
  }
  kinds(value, set) { return el('label', { className: 'row' }, 'Parça türü', el('select', { onchange: e => set(e.target.value) }, ...MADE.map(k => el('option', { textContent: k, selected: k === value })))); }
  // The fields of a bone made here; done: after each change
  fields(m, done) {
    const number = (label, key, min, max, step) => el('label', { className: 'row' }, label, el('input', { type: 'number', min, max, step, value: m[key], onchange: e => { m[key] = num(e.target.valueAsNumber, min, max, m[key]); done(); } }));
    return [this.xyz('Başlangıç (cm)', m.from, p => { m.from = p; done(); }), this.xyz('Uç (cm)', m.to, p => { m.to = p; done(); }), number('Kalınlık (cm)', 'radius', 0.5, 60, 0.5), number('Kaç parça', 'parts', 1, 8, 1), this.kinds(m.kind, k => { m.kind = k; done(); })];
  }
  draw() {
    const box = $('#bones'), { editor } = this; if (!editor || !this.open) { box.replaceChildren(); return; }
    const list = editor.list(), bone = list.find(b => b.name === this.chosen), own = this.data.made.find(m => m.name === this.chosen), out = []; editor.chosen = this.chosen; editor.sketch = this.sketch;
    const button = (textContent, onclick) => el('button', { type: 'button', textContent, onclick }), names = own && !bone ? [{ name: own.name, type: 'on' }, ...list] : list;
    out.push(el('p', { textContent: 'Modeldeki bir noktaya dokun ya da listeden seç. Pembe sallanır, maviye fizik eklenebilir, gri yalnızca gösterilir. X: sağ-sol, Y: yerden yükseklik, Z: ön-arka.' }),
      el('label', { className: 'row' }, 'Kemik', el('select', { id: 'bone-list', onchange: e => this.choose(e.target.value) }, el('option', { value: '', textContent: 'Seç…', selected: !this.chosen }), ...TYPES.map(([t, label]) => el('optgroup', { label }, ...names.filter(b => b.type === t).map(b => el('option', { value: b.name, textContent: b.name, selected: b.name === this.chosen })))).filter(g => g.children.length))));
    if (this.sketch) out.push(...this.fields(this.sketch, () => this.draw()), el('div', { className: 'pair' }, button('Kemiği ekle', () => this.finish()), button('Vazgeç', () => this.choose(''))));
    else if (own) out.push(...this.fields(own, () => this.change()), button('Kemiği sil', () => this.remove([own.name])));
    else if (bone) {
      const fixed = bone.type === 'body' || bone.type === 'locked';
      out.push(this.xyz('Konum (cm)', editor.place(bone.name), p => { this.data.moved[bone.name] = p; this.change(); }, fixed));
      if (fixed) out.push(el('p', { textContent: NOTES[bone.type] }));
      if (this.data.moved[bone.name]) out.push(button('İlk yerine döndür', () => { delete this.data.moved[bone.name]; this.change(); }));
      if (bone.type === 'free') out.push(this.kinds(this.kind, k => { this.kind = k; }), button('Bu kemiğe fizik ekle', () => this.physics.make([bone.name], this.kind)));
    }
    if (!this.sketch) out.push(button('+ Yeni kemik', () => this.start()));
    out.push(el('p', { id: 'bone-note', role: 'status', textContent: this.wrong[this.chosen] || '' })); box.replaceChildren(...out);
  }
}
