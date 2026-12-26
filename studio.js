// Carmen 3D Studio: the editing panel, and the characters kept in this browser.
import { FIELDS, clean, defaults, random, shapeOf } from './spec.js';
import { preset } from './outfits.js';

const KEY = 'carmen3d:characters', $ = s => document.querySelector(s), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const tidy = c => ({ id: /^my-[\w-]{1,40}$/.test(c?.id) ? c.id : `my-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, n: String(c?.n || 'İsimsiz').slice(0, 30), age: Math.min(99, Math.max(18, Math.round(+c?.age) || 25)), role: String(c?.role || '').slice(0, 80), about: String(c?.about || '').slice(0, 400), spec: clean(c?.spec) });

export function load() { try { return JSON.parse(localStorage.getItem(KEY) || '[]').map(tidy); } catch { return []; } }
export function keep(list) { localStorage.setItem(KEY, JSON.stringify(list)); }

// hooks: changed(draft, field), saved(draft), removed(id), closed(), focus(face), picture(), imported(list)
export class Studio {
  constructor(hooks) {
    this.hooks = hooks; this.tab = 'Yüz'; this.draft = null; this.inputs = {};
    $('#tabs').append(...Object.keys(FIELDS).map(t => el('button', { type: 'button', textContent: t, onclick: () => this.open(t) })));
    for (const k of ['n', 'age', 'role']) $(`#my-${k}`).oninput = e => { this.draft[k] = e.target.value; this.dirty = true; };
    $('#save').onclick = () => { const d = tidy(this.draft); this.draft = structuredClone(d); this.dirty = false; this.head(); hooks.saved(d); };
    $('#dice').onclick = () => { this.draft.spec = random(); this.touch(); this.fields(); };
    $('#blank').onclick = () => { this.draft.spec = clean({ ...defaults(), smile: 0.7 }); this.touch(); this.fields(); };
    $('#photo').onclick = () => hooks.picture(this.draft.n);
    $('#remove').onclick = () => { if (confirm(`${this.draft.n} silinsin mi? Geri alınamaz.`)) hooks.removed(this.draft.id); };
    $('#leave').onclick = () => { if (!this.dirty || confirm('Kaydedilmemiş değişiklikler var. Çıkılsın mı?')) hooks.closed(); };
    $('#export').onclick = () => this.write();
    $('#import').onclick = () => $('#file').click();
    $('#file').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { const raw = JSON.parse(await f.text()), list = (Array.isArray(raw) ? raw : [raw]).filter(c => c && typeof c.spec === 'object').slice(0, 200).map(c => tidy({ ...c, id: '' })); if (!list.length) throw new Error('empty'); hooks.imported(list); } catch { alert('Bu dosyada karakter bulunamadı.'); }
    };
  }
  start(person, own) {
    this.draft = own ? structuredClone(person) : { id: '', n: `${person.n} kopyası`, age: person.age, role: '', about: '', spec: structuredClone(person.spec) };
    this.draft.spec = clean(this.draft.spec); this.own = own; this.dirty = false; this.head(); this.open(this.tab);
  }
  head() { const d = this.draft; $('#my-n').value = d.n; $('#my-age').value = d.age; $('#my-role').value = d.role; $('#remove').hidden = !d.id; }
  touch(k = '') { this.dirty = true; this.hooks.changed(this.draft, k); }
  open(tab) {
    this.tab = tab;
    for (const b of $('#tabs').children) b.setAttribute('aria-pressed', b.textContent === tab);
    this.fields(); $('#fields').scrollTop = 0; this.hooks.focus(tab === 'Yüz' || tab === 'Saç');
  }
  set(k, v) {
    const s = this.draft.spec, was = s[k]; s[k] = v;
    if (k === 'shape') Object.assign(s, shapeOf(v));
    if (k === 'dress' && v !== was) Object.assign(s, preset(v, s, was));
    if (k === 'shape' || k === 'dress') this.fields();
    this.touch(k);
  }
  fields() {
    const s = this.draft.spec, off = { top: s.dress !== 'none', bottom: s.dress !== 'none' };
    $('#fields').replaceChildren(...FIELDS[this.tab].filter(([k]) => !off[k]).map(([k, label, f]) => {
      if (f.kind === 'flag') { const i = el('input', { type: 'checkbox', checked: s[k], onchange: e => this.set(k, e.target.checked) }); return el('label', { className: 'flag' }, i, label); }
      if (f.kind === 'pick') return el('fieldset', {}, el('legend', { textContent: label }), ...f.options.flatMap(([v, n, group], i) => [...(group && group !== f.options[i - 1]?.[2] ? [el('span', { className: 'group', textContent: group })] : []), el('button', { type: 'button', textContent: n, ariaPressed: String(s[k] === v), onclick: e => { for (const b of e.target.parentNode.querySelectorAll('button')) b.ariaPressed = String(b === e.target); this.set(k, v); } })]));
      if (f.kind === 'color') {
        const i = el('input', { type: 'color', value: s[k], ariaLabel: `${label}, özel renk`, oninput: e => this.set(k, e.target.value) });
        return el('fieldset', { className: 'colors' }, el('legend', { textContent: label }), ...(f.swatches || []).map(c => { const b = el('button', { type: 'button', className: 'dot', ariaLabel: `${label} ${c}`, onclick: () => { i.value = c; this.set(k, c); } }); b.style.background = c; return b; }), i);
      }
      const at = v => `${Math.round((v - f.min) / (f.max - f.min) * 100)}`, out = el('output', { textContent: at(s[k]) });
      const i = el('input', { type: 'range', min: f.min, max: f.max, step: (f.max - f.min) / 100, value: s[k], oninput: e => { out.textContent = at(+e.target.value); this.set(k, +e.target.value); } });
      return el('label', { className: 'slide' }, el('span', { textContent: label }), out, i);
    }));
  }
  write() {
    const d = tidy(this.draft), a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })), download: `${d.n.replace(/[^\p{L}\p{N}]+/gu, '-')}.json` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
}
export { tidy };
