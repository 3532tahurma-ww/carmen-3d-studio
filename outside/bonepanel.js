// "Kemikler" in the physics panel: pick a bone on the model, read and type its coordinates, add new ones. The work is done by bones.js.
import { MADE } from './tune.js';

const KEY = 'carmen3d:bones', $ = s => document.querySelector(s), FAR = 400;
export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const TYPES = [['on', 'Sallanan'], ['soft', 'Yumuşak doku'], ['free', 'Fizik eklenebilir'], ['body', 'İskelet'], ['locked', 'Diğer']];
const NOTES = { body: 'Ana iskelet kemiği: yeri yalnızca gösterilir.', locked: 'Bu kemiğe fizik eklenemez; yeri yalnızca gösterilir.' };
// Beden: a soft bone on the skin of the body, with an area and a spring of its own (flesh.js)
const KINDS = [...MADE, 'Beden'], KIND_LABEL = { Beden: 'Beden (yumuşak doku)' };
// Fixes of the model (fixes.js): what each tool is for
const TOOLS = [['smooth', 'Ağırlıkları yumuşat (yırtılma, sivri bozulma)'], ['bind', 'Bir kemiğe bağla (yanlış kemiğe giden deri)'], ['move', 'Şekli kaydır'], ['push', 'İçeri çek / dışarı it']];
const SEGS = { hips: 'Kalça', waist: 'Bel', chest: 'Göğüs', neck: 'Boyun', head: 'Baş', arm: 'üst kol', fore: 'ön kol', hand: 'el', thigh: 'uyluk', shin: 'baldır', foot: 'ayak' };
const segLabel = s => { const m = s.match(/^(arm|fore|hand|thigh|shin|foot)([lr])$/); return m ? `${m[2] === 'l' ? 'Sol' : 'Sağ'} ${SEGS[m[1]]}` : SEGS[s] || s; };
const num = (v, min, max, or) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or), point = p => (Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p.map(v => num(v, -FAR, FAR)) : null);

function tidy(d) {
  const moved = {}, made = [], names = new Set(), soft = {}, fix = [];
  for (const f of Array.isArray(d?.fix) ? d.fix : []) {
    const at = point(f?.at), r = point(f?.r), name = String(f?.name || '').slice(0, 40); if (!at || !r || !name || fix.some(q => q.name === name) || !TOOLS.some(([k]) => k === f.tool)) continue;
    fix.push({ name, tool: f.tool, at, r: r.map(v => num(v, 0.5, 80, 6)), power: num(f.power, 0, 1, 1), part: String(f.part || '').slice(0, 80), bone: String(f.bone || '').slice(0, 80), by: point(f.by) || [0, 0, 0], mirror: !!f.mirror, on: f.on !== false });
  }
  for (const [n, p] of Object.entries(d?.moved || {})) if (point(p)) moved[n] = point(p);
  for (const [n, s] of Object.entries(d?.soft || {})) if (point(s?.at) && point(s?.r)) soft[n] = { at: point(s.at), r: s.r.map(v => num(v, 0.5, 60, 8)), share: num(s.share, 0, 1, 0.8) };
  for (const m of Array.isArray(d?.made) ? d.made : []) {
    const from = point(m?.from), to = point(m?.to), name = String(m?.name || '').slice(0, 40); if (!from || !to || !name || names.has(name)) continue;
    names.add(name); made.push({ name, from, to, radius: num(m.radius, 0.5, 60, 6), parts: Math.round(num(m.parts, 1, 8, 3)), kind: KINDS.includes(m.kind) ? m.kind : MADE[0], ...(m.kind === 'Beden' ? { mirror: !!m.mirror } : {}) });
  }
  return { moved, made, soft, fix };
}

export class BonePanel {
  // physics: the panel around it
  constructor(physics) {
    this.physics = physics; this.chosen = ''; this.sketch = null; this.together = { mirror: true, pair: true }; this.kind = MADE[0]; this.wrong = {}; this.data = tidy(); this.fixName = ''; this.placing = false;
    try { this.all = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { this.all = {}; }
    $('#phys-more').ontoggle = () => this.show();
    const canvas = $('#stage2'); let down = null;
    canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('click', e => {
      if (!this.open || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const f = this.fixOf(); if (f && this.placing) { const at = this.editor.surface(x, y); if (at) { f.at = at; this.change(); this.draw(); } return; }
      const name = this.editor.pick(x, y); if (name) this.choose(name);
    });
  }
  get open() { return !!this.editor && $('#phys-more').open && document.body.classList.contains('phys'); }
  attach(id, editor) {
    this.id = id; this.editor = editor; this.chosen = ''; this.sketch = null; this.wrong = {}; this.data = tidy(this.all[id]); this.fixName = ''; this.placing = false;
    if (editor && (this.data.made.length || Object.keys(this.data.moved).length || Object.keys(this.data.soft).length || this.data.fix.length)) this.wrong = editor.apply(this.data);
    $('#phys-more').hidden = !editor; this.show();
  }
  show() { if (this.editor && this.editor.shown !== this.open) this.editor.show(this.open); this.draw(); }
  save() { this.all[this.id] = this.data; try { localStorage.setItem(KEY, JSON.stringify(this.all)); return true; } catch { return false; } }
  drop(id) { if (this.all[id]) { delete this.all[id]; try { localStorage.setItem(KEY, JSON.stringify(this.all)); } catch { /* it goes with the page */ } } }
  owns(name) { return this.data.made.some(m => m.name === name); }
  choose(name) { this.chosen = name; this.sketch = null; this.fixName = ''; this.placing = false; this.draw(); }
  fixOf() { return this.data.fix.find(f => f.name === this.fixName) || null; }
  newFix() {
    let n = 1; while (this.data.fix.some(f => f.name === `Düzeltme ${n}`)) n++;
    const at = this.editor.joint('footl') || [0, 10, 0], f = { name: `Düzeltme ${n}`, tool: 'smooth', at, r: [8, 8, 8], power: 1, part: '', bone: 'footl', by: [0, 0, 0], mirror: true, on: true };
    this.data.fix.push(f); this.fixName = f.name; this.chosen = ''; this.sketch = null; this.placing = true; this.change(); this.draw();
  }
  change() { this.data = tidy(this.data); this.wrong = this.editor.apply(this.data); const kept = this.save(); this.physics.changed(); if (!kept) $('#phys-note').textContent = 'Kaydedilemedi: tarayıcının alanı dolu ya da kapalı.'; }
  remove(names) { this.data.made = this.data.made.filter(m => !names.includes(m.name)); if (names.includes(this.chosen)) this.chosen = ''; this.change(); }
  start() {
    const from = this.editor.place(this.chosen) || this.editor.place(this.editor.list().find(b => b.type === 'body')?.name) || [0, 100, 0];
    this.sketch = { from: [...from], to: [from[0], Math.round((from[1] - 20) * 10) / 10, from[2]], radius: 8, parts: 3, kind: this.kind, mirror: false }; this.chosen = ''; this.draw();
  }
  finish() {
    let n = 1; const taken = new Set(this.editor.list().map(b => b.name).concat(this.data.made.map(m => m.name))); while (taken.has(`Kemik ${n}`)) n++;
    const name = `Kemik ${n}`, sketch = { ...this.sketch, name }; this.data.made.push(sketch); this.change();
    if (this.wrong[name]) { const text = this.wrong[name]; this.data.made.pop(); this.change(); $('#bone-note').textContent = text; return; }
    this.chosen = this.editor.list().find(b => b.mine === name)?.name || name; this.sketch = null; this.physics.focus(name);
  }
  // A soft bone made here goes with the areas set for it
  unmake(name) { for (const b of this.editor.list()) if (b.mine === name) delete this.data.soft[b.name]; this.remove([name]); }

  xyz(title, p, set, fixed) {
    return el('fieldset', { className: 'xyz', disabled: !!fixed }, el('legend', { textContent: title }), ...['X', 'Y', 'Z'].map((axis, i) => {
      const input = el('input', { type: 'number', step: 0.5, min: -FAR, max: FAR, value: p[i], ariaLabel: `${title} ${axis}` });
      input.onchange = () => { const v = input.valueAsNumber; if (!Number.isFinite(v)) { input.value = p[i]; return; } const q = [...p]; q[i] = num(v, -FAR, FAR); set(q); };
      return el('label', {}, axis, input);
    }));
  }
  kinds(value, set, list = MADE) { return el('label', { className: 'row' }, 'Parça türü', el('select', { onchange: e => set(e.target.value) }, ...list.map(k => el('option', { value: k, textContent: KIND_LABEL[k] || k, selected: k === value })))); }
  // The fields of a bone made here; done: after each change
  fields(m, done) {
    const number = (label, key, min, max, step) => el('label', { className: 'row' }, label, el('input', { type: 'number', min, max, step, value: m[key], onchange: e => { m[key] = num(e.target.valueAsNumber, min, max, m[key]); done(); } }));
    const kind = this.kinds(m.kind, k => { m.kind = this.kind = k; done(); }, this.sketch ? KINDS : MADE);
    if (m.kind === 'Beden') return [
      el('p', { textContent: 'Gövdenin herhangi bir yerine yumuşak doku kemiği: halkaların içindeki deri kemikle birlikte esner ve kendi yayıyla sallanır. Eklendikten sonra alanı ve etkisi Yumuşak doku olarak ayarlanır, fiziği Fizik panelinde.' }),
      kind, this.xyz('Merkez (cm)', m.from, p => { m.from = p; done(); }), number('Alanın yarıçapı (cm)', 'radius', 0.5, 60, 0.5),
      el('label', { className: 'flag' }, el('input', { type: 'checkbox', checked: !!m.mirror, onchange: e => { m.mirror = e.target.checked; done(); } }), 'Karşı tarafa da ekle (simetrik)'),
    ];
    return [this.xyz('Başlangıç (cm)', m.from, p => { m.from = p; done(); }), this.xyz('Uç (cm)', m.to, p => { m.to = p; done(); }), number('Kalınlık (cm)', 'radius', 0.5, 60, 0.5), number('Kaç parça', 'parts', 1, 8, 1), kind];
  }
  // A soft bone of the body: the area it takes skin from and how much of it
  softFields(name) {
    const { editor, together: t } = this, s = editor.softOf(name), kin = editor.kin(name), button = (textContent, onclick) => el('button', { type: 'button', textContent, onclick });
    // The bones that change with this one; flip: on the other side, so X turns round
    const group = () => { const l = [[name, false]]; if (kin.pair && t.pair) l.push([kin.pair, false]); if (kin.mirror && t.mirror) for (const [n] of [...l]) { const m = editor.kin(n).mirror; if (m) l.push([m, true]); } return l; };
    const set = patch => { const v = { ...s, ...patch }; for (const [n, flip] of group()) this.data.soft[n] = { ...v, at: flip ? [-v.at[0], v.at[1], v.at[2]] : [...v.at], r: [...v.r] }; this.change(); };
    const flag = (key, text) => el('label', { className: 'flag' }, el('input', { type: 'checkbox', checked: t[key], onchange: e => { t[key] = e.target.checked; } }), text);
    const scale = k => set({ r: s.r.map(v => num(Math.round(v * k * 10) / 10, 0.5, 60, v)) }), pct = v => `${Math.round(v * 100)}%`;
    const out = el('output', { textContent: pct(s.share) }), share = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.share, oninput: e => { out.textContent = pct(+e.target.value); }, onchange: e => set({ share: +e.target.value }) });
    return [
      el('p', { textContent: 'Turuncu noktalar bu kemiğin taşıdığı deri (parlak olan daha çok taşır). Halkalar alanın sınırı: içindeki deri kemikle birlikte esner, merkezden uzaklaştıkça daha az.' }),
      ...(kin.mirror ? [flag('mirror', 'Sağ ve sol birlikte (simetrik)')] : []),
      ...(kin.pair ? [flag('pair', 'Kalçanın iki kemiği birlikte (kalça ve bacak tarafı)')] : []),
      this.xyz('Alanın merkezi (cm)', s.at, at => set({ at })),
      this.xyz('Alanın yarıçapı (cm)', s.r, r => set({ r: r.map((v, i) => num(v, 0.5, 60, s.r[i])) })),
      el('div', { className: 'pair' }, button('Alanı küçült', () => scale(0.85)), button('Alanı büyüt', () => scale(1.15))),
      el('label', { className: 'slide' }, el('span', { textContent: 'Etki (deriden ne kadarını alır)' }), out, share),
      ...(group().some(([n]) => this.data.soft[n]) ? [button('İlk haline döndür', () => { for (const [n] of group()) delete this.data.soft[n]; this.change(); })] : []),
    ];
  }
  // "Model düzeltmeleri": mends of the surface in an area, kept with the model
  fixFields() {
    const { editor } = this, f = this.fixOf(), button = (textContent, onclick, props = {}) => el('button', { type: 'button', textContent, onclick, ...props }), out = [];
    const set = patch => { Object.assign(f, patch); this.change(); this.draw(); };
    out.push(el('h3', { textContent: 'Model düzeltmeleri' }),
      el('p', { textContent: 'Modelde bozulan bir yer varsa (ayak, dirsek, giysinin içinden çıkan ten…) orayı bir alanla seç ve düzelt. Mavi noktalar düzeltmenin etki ettiği yer; parlak olan daha çok etkilenir. Düzeltmeler dosyayı değiştirmez, model için kaydedilir.' }));
    if (this.data.fix.length) out.push(el('label', { className: 'row' }, 'Düzeltme', el('select', { onchange: e => { this.fixName = e.target.value; this.chosen = ''; this.sketch = null; this.placing = false; this.draw(); } }, el('option', { value: '', textContent: 'Seç…', selected: !f }), ...this.data.fix.map(q => el('option', { value: q.name, textContent: `${q.name}${q.on ? '' : ' (kapalı)'}`, selected: q === f })))));
    out.push(button('+ Yeni düzeltme', () => this.newFix()));
    if (!f) { editor.fix = null; return out; }
    editor.fix = f;
    const parts = (this.physics.parts.source?.list() || []).map(p => p.label), { seg, rest } = editor.bindable(), scale = k => set({ r: f.r.map(v => num(Math.round(v * k * 10) / 10, 0.5, 80, v)) });
    const pct = v => `${Math.round(v * 100)}%`, out2 = el('output', { textContent: pct(f.power) });
    out.push(
      el('label', { className: 'row' }, 'Ne yapsın', el('select', { onchange: e => set({ tool: e.target.value }) }, ...TOOLS.map(([k, t]) => el('option', { value: k, textContent: t, selected: k === f.tool })))),
      el('label', { className: 'row' }, 'Hangi parçada', el('select', { onchange: e => set({ part: e.target.value }) }, el('option', { value: '', textContent: 'Bütün parçalar', selected: !f.part }), ...parts.map(p => el('option', { value: p, textContent: p, selected: p === f.part })))),
      button(this.placing ? 'Modele tıkla: alanın merkezi oraya gelir' : 'Modelde tıklayarak yerleştir', () => { this.placing = !this.placing; this.draw(); }, { ariaPressed: this.placing }),
      this.xyz('Alanın merkezi (cm)', f.at, at => set({ at })),
      this.xyz('Alanın yarıçapı (cm)', f.r, r => set({ r: r.map((v, i) => num(v, 0.5, 80, f.r[i])) })),
      el('div', { className: 'pair' }, button('Alanı küçült', () => scale(0.85)), button('Alanı büyüt', () => scale(1.15))),
      el('label', { className: 'slide' }, el('span', { textContent: 'Güç' }), out2, el('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: f.power, oninput: e => { out2.textContent = pct(+e.target.value); }, onchange: e => set({ power: +e.target.value }) })),
    );
    if (f.tool === 'bind') out.push(el('label', { className: 'row' }, 'Kemik', el('select', { onchange: e => set({ bone: e.target.value }) },
      el('optgroup', { label: 'Beden' }, ...seg.map(s => el('option', { value: s, textContent: segLabel(s), selected: s === f.bone }))),
      ...(rest.length ? [el('optgroup', { label: 'Diğer kemikler' }, ...rest.map(s => el('option', { value: s, textContent: s, selected: s === f.bone })))] : []))));
    if (f.tool === 'move') out.push(this.xyz('Ne kadar kaysın (cm)', f.by, by => set({ by })));
    if (f.tool === 'push') out.push(el('label', { className: 'row' }, 'Miktar (cm; eksi içeri, artı dışarı)', el('input', { type: 'number', min: -20, max: 20, step: 0.1, value: f.by[0], onchange: e => set({ by: [num(e.target.valueAsNumber, -20, 20, f.by[0]), 0, 0] }) })));
    const flag = (key, text) => el('label', { className: 'flag' }, el('input', { type: 'checkbox', checked: f[key], onchange: e => set({ [key]: e.target.checked }) }), text);
    out.push(flag('mirror', 'Karşı tarafa da uygula (simetrik)'), flag('on', 'Açık (kapatıp önceki haliyle karşılaştır)'),
      button('Düzeltmeyi sil', () => { this.data.fix = this.data.fix.filter(q => q !== f); this.fixName = ''; this.placing = false; editor.fix = null; this.change(); this.draw(); }));
    return out;
  }
  draw() {
    const box = $('#bones'), { editor } = this; if (!editor || !this.open) { box.replaceChildren(); return; }
    const list = editor.list(), bone = list.find(b => b.name === this.chosen), own = this.data.made.find(m => m.name === this.chosen && (m.kind !== 'Beden' || !bone)), out = []; editor.chosen = this.chosen; editor.sketch = this.sketch;
    const button = (textContent, onclick) => el('button', { type: 'button', textContent, onclick }), names = own && !bone ? [{ name: own.name, type: 'on' }, ...list] : list;
    out.push(el('p', { textContent: 'Modeldeki bir noktaya dokun ya da listeden seç. Pembe sallanır, turuncu yumuşak dokudur, maviye fizik eklenebilir, gri yalnızca gösterilir. X: sağ-sol, Y: yerden yükseklik, Z: ön-arka.' }),
      el('label', { className: 'row' }, 'Kemik', el('select', { id: 'bone-list', onchange: e => this.choose(e.target.value) }, el('option', { value: '', textContent: 'Seç…', selected: !this.chosen }), ...TYPES.map(([t, label]) => el('optgroup', { label }, ...names.filter(b => b.type === t).map(b => el('option', { value: b.name, textContent: b.label || b.name, selected: b.name === this.chosen })))).filter(g => g.children.length))));
    if (this.sketch) out.push(...this.fields(this.sketch, () => { editor.sketch = this.sketch; this.draw(); }), el('div', { className: 'pair' }, button('Kemiği ekle', () => this.finish()), button('Vazgeç', () => this.choose(''))));
    else if (own) out.push(...this.fields(own, () => this.change()), button('Kemiği sil', () => this.unmake(own.name)));
    else if (bone?.type === 'soft') out.push(...this.softFields(bone.name), ...(bone.mine ? [button('Kemiği sil', () => this.unmake(bone.mine))] : []));
    else if (bone) {
      const fixed = bone.type === 'body' || bone.type === 'locked';
      out.push(this.xyz('Konum (cm)', editor.place(bone.name), p => { this.data.moved[bone.name] = p; this.change(); }, fixed));
      if (fixed) out.push(el('p', { textContent: NOTES[bone.type] }));
      if (this.data.moved[bone.name]) out.push(button('İlk yerine döndür', () => { delete this.data.moved[bone.name]; this.change(); }));
      if (bone.type === 'free') out.push(this.kinds(this.kind, k => { this.kind = k; }), button('Bu kemiğe fizik ekle', () => this.physics.make([bone.name], this.kind)));
    }
    if (!this.sketch) out.push(button('+ Yeni kemik', () => this.start()));
    out.push(...this.fixFields());
    out.push(el('p', { id: 'bone-note', role: 'status', textContent: this.wrong[this.chosen] || '' })); box.replaceChildren(...out);
  }
}
