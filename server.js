// Local server for 3D Studio (ES modules and workers do not run from file://). This computer only, no dependencies.
// Usage: node server.js [port] [--open]. Keep the port: the browser stores characters and models per address.
const http = require('http'), fs = require('fs'), path = require('path');
const root = __dirname, port = +process.argv[2] || 8140, url = `http://localhost:${port}/`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };
const open = () => { if (process.argv.includes('--open')) require('child_process').exec(`start "" "${url}"`); };

// .blend files for the "Dışarıdan" tab: Blender on this computer turns them into GLB. BLENDER may name blender.exe; else the newest in Program Files
const os = require('os'), { execFile } = require('child_process'), MOST = 2 * 1024 ** 3;
function blender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Blender Foundation');
  try { for (const n of fs.readdirSync(base).filter(n => /^Blender \d/.test(n)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))) { const f = path.join(base, n, 'blender.exe'); if (fs.existsSync(f)) return f; } } catch { /* not there */ }
  return '';
}
// Modifiers applied, skins and shape keys kept; no animations (the tab has its own); only what renders, so helper shapes of rigs stay out.
// Textures that lie elsewhere are looked for by name among the files sent with it; packed ones (UDIM tiles too) go to disk, where the exporter reads them.
// A texture that is nowhere is left out rather than failing the whole file; report.json says what was left out
const EXPORT = `import bpy, sys, os, json
out, base = sys.argv[sys.argv.index('--') + 1:][:2]
report = {'missing': [], 'udim': [], 'bare': False}
names = {i.name: bpy.path.basename((i.filepath_raw or i.filepath).replace('\\\\', '/')) or i.name for i in bpy.data.images}
try: bpy.ops.file.find_missing_files(directory=base)
except Exception as e: print('3DSTUDIO find', e)
try: bpy.ops.file.unpack_all(method='WRITE_LOCAL')
except Exception as e: print('3DSTUDIO unpack', e)
def there(img):
    p = bpy.path.abspath(img.filepath_raw or img.filepath)
    if img.source == 'TILED': return any(os.path.exists(p.replace('<UDIM>', str(t.number)).replace('1001', str(t.number))) for t in img.tiles)
    return os.path.exists(p)
white = None
def blank():
    global white
    if white is None:
        white = bpy.data.images.new('3dstudio_white', 4, 4); white.pixels = [1.0] * 64; white.filepath_raw = os.path.join(os.path.dirname(out), 'white.png'); white.file_format = 'PNG'; white.save()
    return white
# A colour texture that is left out becomes plain white, so that the part can be painted in the app; data textures (normal, roughness) just go
def drop(test, paint=True):
    gone = set()
    for tree in [m.node_tree for m in bpy.data.materials if m.node_tree] + list(bpy.data.node_groups):
        for n in tree.nodes:
            img = getattr(n, 'image', None)
            if img and img != white and test(img):
                gone.add(names.get(img.name, img.name))
                n.image = blank() if paint and img.colorspace_settings.name not in ('Non-Color', 'Raw', 'Linear', 'Linear Rec.709', 'Generic Data', 'Non-Colour Data') else None
    return sorted(gone)
report['missing'] = drop(lambda i: i.source in ('FILE', 'TILED') and not i.packed_file and not there(i))
def export():
    try: bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_skins=True, export_morph=True, export_animations=False, use_renderable=True, export_yup=True)
    except TypeError as e:
        print('3DSTUDIO plain export', e); bpy.ops.export_scene.gltf(filepath=out, export_format='GLB')
try: export()
except Exception as e:
    print('3DSTUDIO again without UDIM', e); report['udim'] = drop(lambda i: i.source == 'TILED')
    try: export()
    except Exception as e:
        print('3DSTUDIO again without textures', e); drop(lambda i: True, False); report['bare'] = True; export()
with open(os.path.join(os.path.dirname(out), 'report.json'), 'w', encoding='utf-8') as f: json.dump(report, f)
`;
// A .blend with the files sent beside it (textures): [header length u32][header JSON { blend, files: [{ path, size }] }][the files one after another]
const PACK = 'application/x-3dstudio-pack';
function unpackUpload(file, into) {
  const all = fs.readFileSync(file), n = all.readUInt32LE(0), head = JSON.parse(all.subarray(4, 4 + n).toString('utf8')); let at = 4 + n, blend = '';
  for (const { path: p, size } of head.files) {
    const to = path.resolve(into, path.normalize(String(p)).replace(/^([a-z]:)?[\\/]+/i, '').replace(/^(\.\.[\\/])+/, ''));
    if (!to.startsWith(into + path.sep) || !(size >= 0) || at + size > all.length) throw new Error('bad pack');
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, all.subarray(at, at + size)); at += size;
    if (p === head.blend) blend = to;
  }
  fs.rmSync(file); if (!blend) throw new Error('no blend'); return blend;
}
function convert(req, res) {
  const say = (code, text) => { if (res.headersSent) return; res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(text); }, exe = blender();
  if (!exe) { req.resume(); return say(500, 'Blender bulunamadı. Blender\'ı kur ya da BLENDER ortam değişkenine blender.exe yolunu yaz.'); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '3dstudio-blend-')), files = path.join(dir, 'in'), packed = req.headers['content-type'] === PACK, upload = path.join(dir, packed ? 'upload.bin' : 'model.blend');
  const out = path.join(dir, 'model.glb'), script = path.join(dir, 'export.py'), clean = () => fs.rm(dir, { recursive: true, force: true }, () => {});
  fs.writeFileSync(script, EXPORT); fs.mkdirSync(files); let size = 0;
  const file = fs.createWriteStream(upload);
  req.on('data', c => { size += c.length; if (size > MOST) { req.destroy(); file.destroy(); clean(); say(413, 'Dosya çok büyük (en çok 2 GB).'); } });
  req.on('aborted', () => { file.destroy(); clean(); });
  req.pipe(file).on('finish', () => {
    let input = upload; if (packed) try { input = unpackUpload(upload, files); } catch (e) { console.log('Blender upload:', e.message); clean(); return say(400, 'Gönderilen dosyalar okunamadı.'); }
    // Scripts inside the file never run
    execFile(exe, ['-b', '--factory-startup', '--disable-autoexec', input, '--python', script, '--', out, packed ? files : dir], { timeout: 10 * 60000, maxBuffer: 64 * 1024 ** 2, windowsHide: true }, (e, stdout, stderr) => {
      fs.readFile(out, (no, glb) => {
        let report = {}; try { report = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')); } catch { /* none */ }
        if (!no && glb.length) { res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'X-3DStudio-Report': encodeURIComponent(JSON.stringify(report)) }); res.end(glb); return clean(); }
        const why = `${stdout}\n${stderr}`.split(/\r?\n/).filter(l => /error|exception|failed/i.test(l)).slice(-4).join('\n');
        console.log('Blender:', e?.message || '', why); say(500, e?.killed ? 'Blender 10 dakikada bitiremedi.' : `Blender dosyayı çeviremedi.${why ? `\n${why}` : ''}`); clean();
      });
    });
  });
}
// Only pages of this server may ask for it: not other sites in the browser
const local = h => h === `localhost:${port}` || h === `127.0.0.1:${port}`;

// The part of the GitHub API that hub.js uses, answered here: on this computer the app keeps its models in its own folder (models/),
// as it does in its own repository on GitHub Pages. Nothing outside models/ is written.
const SHELF = path.join(root, 'models'), held = new Map(); // uploaded blobs until a tree places them
function shelf(rel) { const to = path.resolve(root, path.normalize(String(rel)).replace(/^([a-z]:)?[\\/]+/i, '')); return to.startsWith(SHELF + path.sep) ? to : null; }
function api(req, res, p, query) {
  const send = (code, obj, raw) => { res.writeHead(code, { 'Content-Type': raw ? 'application/octet-stream' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(raw || JSON.stringify(obj ?? {})); };
  const m = p.match(/^\/api\/repos\/[^/]+\/[^/]+(\/.*)?$/); if (!m) return send(404, { message: 'Not Found' });
  const rest = m[1] || '', chunks = []; let size = 0;
  req.on('data', c => { size += c.length; if (size > MOST) { req.destroy(); return; } chunks.push(c); });
  req.on('end', () => {
    let body = null; try { body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null; } catch { return send(400, { message: 'Bad JSON' }); }
    try {
      if (rest === '') return send(200, { default_branch: 'main', permissions: { push: true }, local: true });
      if (/^\/git\/ref\/heads\//.test(rest)) return send(200, { object: { sha: 'local' } });
      if (/^\/git\/commits\/./.test(rest)) return send(200, { tree: { sha: 'local' } });
      if (rest === '/git/blobs' && req.method === 'POST') { const sha = require('crypto').randomUUID(); held.set(sha, Buffer.from(body.content, body.encoding === 'base64' ? 'base64' : 'utf8')); return send(201, { sha }); }
      if (rest === '/git/trees' && req.method === 'POST') {
        for (const e of body.tree) { const to = shelf(e.path), data = held.get(e.sha); if (!to || !data) return send(422, { message: `Yalnızca models/ klasörüne yazılabilir: ${e.path}` }); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); held.delete(e.sha); }
        return send(201, { sha: 'local' });
      }
      if (rest === '/git/commits' && req.method === 'POST') return send(201, { sha: 'local' });
      if (/^\/git\/refs\/heads\//.test(rest) && req.method === 'PATCH') return send(200, { object: { sha: 'local' } });
      if (/^\/git\/trees\//.test(rest)) {
        const tree = [], walk = d => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else tree.push({ path: path.relative(root, f).split(path.sep).join('/'), type: 'blob', sha: 'f:' + path.relative(root, f).split(path.sep).join('/') }); } };
        walk(SHELF); return send(200, { tree });
      }
      if (/^\/git\/blobs\/f:/.test(rest)) { const to = shelf(rest.slice(13)); if (!to || !fs.existsSync(to)) return send(404, { message: 'Not Found' }); return send(200, null, fs.readFileSync(to)); }
      send(404, { message: 'Not Found' });
    } catch (e) { console.log('api:', e.message); send(500, { message: e.message }); }
  });
}

http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(req.url.split('?')[0]); } catch { p = ''; }
  if (req.method === 'POST' && p === '/blend') {
    if (!local(req.headers.host) || (req.headers.origin && !local(req.headers.origin.replace(/^https?:\/\//, '')))) { req.resume(); res.writeHead(403); res.end(); return; }
    return convert(req, res);
  }
  if (p.startsWith('/api/')) {
    if (!local(req.headers.host) || (req.headers.origin && !local(req.headers.origin.replace(/^https?:\/\//, '')))) { req.resume(); res.writeHead(403); res.end(); return; }
    return api(req, res, p);
  }
  const f = path.join(root, p.endsWith('/') ? p + 'index.html' : p), gone = () => { res.writeHead(404); res.end(); };
  if (!f.startsWith(root + path.sep) || !TYPES[path.extname(f)]) return gone();
  fs.readFile(f, (e, d) => { if (e) return gone(); res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)], 'Cache-Control': 'no-store' }); res.end(d); });
}).on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  // Started twice: show the one that runs
  http.get(url + 'manifest.json', r => { let t = ''; r.on('data', c => { t += c; }).on('end', () => { if (t.includes('carmen-3d-studio')) { console.log(`3D Studio zaten acik: ${url}`); open(); } else { console.log(`${port} numarali port baska bir programda.`); process.exitCode = 1; } }); }).on('error', () => { console.log(`${port} numarali port baska bir programda.`); process.exitCode = 1; });
}).listen(port, '127.0.0.1', () => { console.log(`3D Studio: ${url}\nKapatmak icin bu pencereyi kapat.`); open(); });