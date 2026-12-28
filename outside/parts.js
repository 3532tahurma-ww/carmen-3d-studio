// "Parçalar" in the side panel, for both styles: every part of the figure on its own, shown or hidden. Only for looking: nothing is kept.
// source: { list() -> [{ id, label, kind, on }], set(id, on) }; Carmen figures give their sections, models from outside their meshes
import { el } from './bonepanel.js';

const $ = s => document.querySelector(s);

export class Parts {
  constructor() { this.source = null; $('#parts-more').ontoggle = () => this.draw(); }
  attach(source) { this.source = source || null; this.draw(); }
  set(ids, on) { for (const id of ids) this.source.set(id, on); this.draw(); }
  draw() {
    const box = $('#parts'), more = $('#parts-more'), list = this.source?.list() || [], off = list.filter(p => !p.on).length, button = (textContent, onclick) => el('button', { type: 'button', textContent, onclick });
    more.hidden = !list.length; more.querySelector('summary').textContent = off ? `Parçalar (${off} gizli)` : 'Parçalar';
    if (!more.open || !list.length) { box.replaceChildren(); return; }
    box.replaceChildren(
      el('p', { textContent: this.source.paint ? 'Kutuyla bir parçayı gizle ya da göster, renk kutusuyla boya (dokusu varsa üstüne karışır). "Yalnız" yalnızca o parçayı bırakır.' : 'Kutuyla bir parçayı gizle ya da göster. "Yalnız" yalnızca o parçayı bırakır.' }),
      ...list.map(p => el('div', { className: 'part' },
        el('label', { className: 'flag' }, el('input', { type: 'checkbox', checked: p.on, onchange: e => this.set([p.id], e.target.checked) }), p.kind ? `${p.label} · ${p.kind}` : p.label),
        ...(this.source.paint ? [el('span', { className: 'paint' },
          el('input', { type: 'color', value: p.color, ariaLabel: `${p.label} rengi`, oninput: e => this.source.paint(p.id, e.target.value), onchange: () => this.draw() }),
          ...(p.painted ? [el('button', { type: 'button', textContent: '↺', title: 'Dosyadaki rengine döndür', ariaLabel: `${p.label}: dosyadaki rengine döndür`, onclick: () => { this.source.paint(p.id, null); this.draw(); } })] : []))] : []),
        button('Yalnız', () => { this.set(list.map(q => q.id), false); this.set([p.id], true); }))),
      el('div', { className: 'pair' }, button('Hepsini göster', () => this.set(list.map(q => q.id), true)), button('Tersine çevir', () => { for (const q of list) this.source.set(q.id, !q.on); this.draw(); })),
    );
  }
}
