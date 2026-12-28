// Keeps the models from outside inside the app itself, as Lara Gallery does: in its own folder models/ on this computer (server.js answers in place of GitHub),
// and in its own repository when it is served from GitHub Pages (owner and repository read from the address, with a token).
// Each model is two files: the model itself and <name>.3dstudio.json with its settings (physics, bones, fixes, colours).
// The token stays in memory unless "remember" is ticked, and goes only to api.github.com.
import { el } from './outside/bonepanel.js';

const KEY = 'carmen3d:github', $ = s => document.querySelector(s), LIMIT = 95 * 1024 * 1024, FOLDER = 'models';
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
// Where the app itself lives: on this computer its own folder, on owner.github.io/repo that repository, elsewhere asked
function home() {
  if (LOCAL) return { repo: 'local/3d-studio', api: `${location.origin}/api` };
  if (location.hostname.endsWith('.github.io')) { const owner = location.hostname.split('.')[0], seg = location.pathname.split('/').filter(Boolean)[0]; return { repo: `${owner}/${seg || location.hostname}`, api: 'https://api.github.com' }; }
  return { repo: '', api: 'https://api.github.com' };
}
const safe = s => String(s).normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'model';

// Bytes to base64 without building one huge string by hand
const b64 = blob => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(blob); });

export class Hub {
  // own: { models() -> [{ id, n, at, file }], settings(id) -> {}, restore(id, settings), add(model) -> Promise }
  constructor(own) {
    const h = home(); this.own = own; this.api = h.api; this.fixed = !!h.repo; this.token = '';
    try { const s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; this.conf = { repo: h.repo || s.repo || '', branch: s.branch || '', folder: FOLDER, remember: !!s.token }; this.token = s.token || ''; } catch { this.conf = { repo: h.repo, branch: '', folder: FOLDER, remember: false }; }
    if (LOCAL) this.token = 'local'; // this computer's server needs none
    $('#hub-close').onclick = () => $('#hub').close();
  }
  open(current) { this.current = current; this.draw(); $('#hub').showModal(); }
  keep() {
    if (LOCAL) return; const { repo, branch, remember } = this.conf;
    try { localStorage.setItem(KEY, JSON.stringify({ ...(this.fixed ? {} : { repo }), branch, ...(remember && this.token ? { token: this.token } : {}) })); } catch { /* only for this visit */ }
  }
  say(text, bad) { const n = $('#hub-note'); n.textContent = text; n.classList.toggle('bad', !!bad); }

  async call(path, { method = 'GET', body, raw } = {}) {
    const r = await fetch(`${this.api}${path}`, { method, headers: { Authorization: `Bearer ${this.token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    if (r.ok) return raw ? r.blob() : r.status === 204 ? null : r.json();
    let msg = ''; try { msg = (await r.json()).message || ''; } catch { /* no body */ }
    const e = new Error({ 401: 'Token geçersiz ya da süresi dolmuş.', 403: `İzin yok: token bu depoya yazamıyor ya da istek sınırı doldu. ${msg}`, 404: 'Depo bulunamadı ya da token bu depoyu göremiyor. "kullanıcı/depo" yazımını ve token\'ın depo iznini kontrol et.', 409: 'empty' }[r.status] || `GitHub: ${r.status} ${msg}`);
    e.status = r.status; throw e;
  }
  get where() { const [owner, name] = this.conf.repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').split('/'); if (!owner || !name) throw new Error('Depoyu "kullanıcı/depo" biçiminde yaz.'); return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`; }
  async branch() { const repo = await this.call(this.where); if (repo.permissions && !repo.permissions.push) throw new Error('Token bu depoya yazamıyor: "Contents: Read and write" izni gerekli.'); return this.conf.branch.trim() || repo.default_branch || 'main'; }
  path(p, ext) { return `${this.conf.folder.trim().replace(/^\/+|\/+$/g, '') || '3d-studio'}/${safe(p.n)}-${p.id}${ext}`; }

  // All given models in one commit
  async save(list) {
    if (!this.token) throw new Error('Önce token\'ı yaz.');
    for (const p of list) if (p.file.size > LIMIT) throw new Error(`${p.n}: dosya ${Math.round(p.file.size / 1048576)} MB. GitHub tek dosyayı 100 MB'a kadar kabul eder.`);
    const R = this.where, branch = await this.branch();
    let head = null;
    try { head = (await this.call(`${R}/git/ref/heads/${encodeURIComponent(branch)}`)).object.sha; } catch (e) {
      if (e.status === 404) throw new Error(`"${branch}" dalı yok. Dal alanını boş bırak ya da depodaki bir dalı yaz.`);
      if (e.status !== 409) throw e;
      // An empty repository has no commit to build on: a first small file starts it
      this.say('Depo boş: ilk dosya yazılıyor…');
      await this.call(`${R}/contents/${this.conf.folder.trim() || '3d-studio'}/README.md`, { method: 'PUT', body: { message: '3D Studio models', content: btoa('Models saved by 3D Studio.\n'), branch } });
      head = (await this.call(`${R}/git/ref/heads/${encodeURIComponent(branch)}`)).object.sha;
    }
    const base = (await this.call(`${R}/git/commits/${head}`)).tree.sha, tree = [];
    for (const [k, p] of list.entries()) {
      this.say(`${k + 1}/${list.length}: ${p.n} gönderiliyor (${(p.file.size / 1048576).toFixed(1)} MB)…`);
      const ext = /\.vrm$/i.test(p.file.name || '') ? '.vrm' : '.glb', model = await this.call(`${R}/git/blobs`, { method: 'POST', body: { content: await b64(p.file), encoding: 'base64' } });
      const meta = { v: 1, id: p.id, n: p.n, at: p.at, file: this.path(p, ext).split('/').pop(), settings: this.own.settings(p.id) };
      const side = await this.call(`${R}/git/blobs`, { method: 'POST', body: { content: JSON.stringify(meta, null, 1), encoding: 'utf-8' } });
      tree.push({ path: this.path(p, ext), mode: '100644', type: 'blob', sha: model.sha }, { path: this.path(p, '.3dstudio.json'), mode: '100644', type: 'blob', sha: side.sha });
    }
    const made = await this.call(`${R}/git/trees`, { method: 'POST', body: { base_tree: base, tree } });
    const commit = await this.call(`${R}/git/commits`, { method: 'POST', body: { message: `3D Studio: ${list.map(p => p.n).join(', ').slice(0, 200)}`, tree: made.sha, parents: [head] } });
    await this.call(`${R}/git/refs/heads/${encodeURIComponent(branch)}`, { method: 'PATCH', body: { sha: commit.sha } });
    return branch;
  }
  // Models in the folder that this browser does not have yet
  async fetchAll() {
    if (!this.token) throw new Error('Önce token\'ı yaz.');
    const R = this.where, branch = await this.branch().catch(e => { if (e.status === 409) throw new Error('Depo boş: getirilecek model yok.'); throw e; });
    const dir = this.conf.folder.trim().replace(/^\/+|\/+$/g, '') || '3d-studio', all = (await this.call(`${R}/git/trees/${encodeURIComponent(branch)}?recursive=1`)).tree;
    const sides = all.filter(t => t.type === 'blob' && t.path.startsWith(dir + '/') && t.path.endsWith('.3dstudio.json')), have = new Set(this.own.models().map(p => p.id)), got = [], skipped = [];
    for (const [k, s] of sides.entries()) {
      const meta = JSON.parse(await (await this.call(`${R}/git/blobs/${s.sha}`, { raw: true })).text());
      if (!meta?.id || have.has(meta.id)) { skipped.push(meta?.n || s.path); continue; }
      const file = all.find(t => t.path === `${dir}/${meta.file}`); if (!file) { skipped.push(`${meta.n} (model dosyası yok)`); continue; }
      this.say(`${k + 1}/${sides.length}: ${meta.n} getiriliyor…`);
      const blob = await this.call(`${R}/git/blobs/${file.sha}`, { raw: true });
      await this.own.add({ id: meta.id, n: String(meta.n || 'Model').slice(0, 40), at: meta.at || Date.now(), file: new Blob([blob], { type: 'model/gltf-binary' }) }); this.own.restore(meta.id, meta.settings || {}); got.push(meta.n);
    }
    return { got, skipped };
  }

  draw() {
    const c = this.conf, field = (label, key, props = {}) => el('label', { className: 'row' }, label, el('input', { value: c[key], ...props, oninput: e => { c[key] = e.target.value; this.keep(); } }));
    const run = async (work, done) => { for (const b of $('#hub-body').querySelectorAll('button')) b.disabled = true; try { this.say(done(await work())); } catch (e) { console.error(e); this.say(e.message, true); } finally { for (const b of $('#hub-body').querySelectorAll('button')) b.disabled = false; } };
    const models = this.own.models(), current = models.find(p => p.id === this.current);
    const where = LOCAL ? 'uygulamanın kendi klasörüne (3D Studio\\models)' : `bu uygulamanın kendi deposuna (${c.repo || 'kullanıcı/depo'}, models klasörü)`, place = LOCAL ? 'models klasörüne' : 'depoya';
    $('#hub-body').replaceChildren(
      el('p', { textContent: `Dışarıdan eklediğin modeller ayarlarıyla (fizik, kemikler, düzeltmeler, renkler) ${where} kaydedilir; ayrı bir depo gerekmez. ${LOCAL ? 'Klasörü GitHub\'a yüklediğinde modeller de onunla gider; uygulama GitHub Pages\'ten açılınca aynı yere kaydeder ve oradan getirir.' : 'Yazmak için bu depoya "Contents: Read and write" izni olan bir token gerekir; token yalnızca GitHub\'a gönderilir.'}` }),
      ...(LOCAL ? [] : [
        el('label', { className: 'row' }, 'Token', el('input', { type: 'password', value: this.token, autocomplete: 'off', placeholder: 'github_pat_…', oninput: e => { this.token = e.target.value.trim(); this.keep(); } })),
        ...(this.fixed ? [] : [field('Depo', 'repo', { placeholder: 'kullanıcı/depo' })]), field('Dal', 'branch', { placeholder: 'boşsa deponun ana dalı' }),
        el('label', { className: 'flag' }, el('input', { type: 'checkbox', checked: c.remember, onchange: e => { c.remember = e.target.checked; this.keep(); } }), 'Token\'ı bu tarayıcıda hatırla')]),
      el('div', { className: 'pair' },
        el('button', { type: 'button', textContent: current ? `"${current.n}" kaydet` : 'Bu modeli kaydet', disabled: !current, onclick: () => run(() => this.save([current]), () => `${current.n} ${place} kaydedildi.`) }),
        el('button', { type: 'button', textContent: `Hepsini kaydet (${models.length})`, disabled: !models.length, onclick: () => run(() => this.save(models), () => `${models.length} model ${place} kaydedildi.`) })),
      el('button', { type: 'button', textContent: LOCAL ? 'models klasöründen getir' : 'Depodan getir', onclick: () => run(() => this.fetchAll(), ({ got, skipped }) => (got.length ? `Getirildi: ${got.join(', ')}.` : 'Getirilecek yeni model yok.') + (skipped.length ? ` Zaten vardı ya da atlandı: ${skipped.join(', ')}.` : '')) }),
    );
  }
}
