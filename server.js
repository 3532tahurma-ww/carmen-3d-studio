// Local server for 3D Studio (ES modules and workers do not run from file://). This computer only, no dependencies.
// Usage: node server.js [port] [--open]. Keep the port: the browser stores characters and models per address.
const http = require('http'), fs = require('fs'), path = require('path');
const root = __dirname, port = +process.argv[2] || 8140, url = `http://localhost:${port}/`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };
const open = () => { if (process.argv.includes('--open')) require('child_process').exec(`start "" "${url}"`); };

http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(req.url.split('?')[0]); } catch { p = ''; }
  const f = path.join(root, p.endsWith('/') ? p + 'index.html' : p), gone = () => { res.writeHead(404); res.end(); };
  if (!f.startsWith(root + path.sep) || !TYPES[path.extname(f)]) return gone();
  fs.readFile(f, (e, d) => { if (e) return gone(); res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)], 'Cache-Control': 'no-store' }); res.end(d); });
}).on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  // Started twice: show the one that runs
  http.get(url + 'manifest.json', r => { let t = ''; r.on('data', c => { t += c; }).on('end', () => { if (t.includes('carmen-3d-studio')) { console.log(`3D Studio zaten acik: ${url}`); open(); } else { console.log(`${port} numarali port baska bir programda.`); process.exitCode = 1; } }); }).on('error', () => { console.log(`${port} numarali port baska bir programda.`); process.exitCode = 1; });
}).listen(port, '127.0.0.1', () => { console.log(`3D Studio: ${url}\nKapatmak icin bu pencereyi kapat.`); open(); });