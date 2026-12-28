// Opens .7z archives in the browser and hands out the GLB and VRM files inside. No library: the 7z headers, LZMA and LZMA2 are read here,
// Deflate by the browser. After the format description of 7-Zip (7zFormat.txt) and the LZMA specification of the LZMA SDK.
const SIGN = [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], MODEL = /\.(glb|vrm|blend)$/i, IMAGE = /\.(png|jpe?g|tga|tiff?|exr|hdr|bmp|webp)$/i;
const fail = text => Object.assign(new Error(text), { mine: true }), bad = () => fail('Arşiv bozuk ya da eksik inmiş.');
const METHODS = { '040202': 'BZip2', '030401': 'PPMd', '0303011b': 'BCJ2', '06f10701': 'şifreleme' };

export const is7z = bytes => SIGN.every((b, i) => bytes[i] === b);

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

class Reader {
  constructor(b) { this.b = b; this.p = 0; }
  byte() { if (this.p >= this.b.length) throw bad(); return this.b[this.p++]; }
  u32() { let v = 0; for (let i = 0; i < 4; i++) v += this.byte() * 2 ** (8 * i); return v; }
  num() { const first = this.byte(); let mask = 0x80, v = 0; for (let i = 0; i < 8; i++) { if (!(first & mask)) return v + (first & (mask - 1)) * 2 ** (8 * i); v += this.byte() * 2 ** (8 * i); mask >>= 1; } return v; }
  take(n) { if (this.p + n > this.b.length) throw bad(); const d = this.b.subarray(this.p, this.p + n); this.p += n; return d; }
  bits(n) { const out = []; let v = 0, mask = 0; for (let i = 0; i < n; i++) { if (!mask) { v = this.byte(); mask = 0x80; } out.push(!!(v & mask)); mask >>= 1; } return out; }
  digests(n) { const all = this.byte(), defined = all ? Array(n).fill(true) : this.bits(n); return defined.map(d => (d ? this.u32() : null)); }
}

// The parts of a header
function packInfo(r) {
  const pos = r.num(), n = r.num(), sizes = [];
  for (let t = r.byte(); t; t = r.byte()) { if (t === 9) for (let i = 0; i < n; i++) sizes.push(r.num()); else if (t === 10) r.digests(n); else throw bad(); }
  return { pos, sizes };
}
function folder(r) {
  const coders = [], n = r.num(); let ins = 0, outs = 0;
  for (let i = 0; i < n; i++) {
    const b = r.byte(), id = Array.from(r.take(b & 15), x => x.toString(16).padStart(2, '0')).join(''), c = { id, ins: 1, outs: 1, props: new Uint8Array(0), in0: ins, out0: outs };
    if (b & 0x10) { c.ins = r.num(); c.outs = r.num(); }
    if (b & 0x20) c.props = r.take(r.num());
    if (b & 0x80) throw bad();
    ins += c.ins; outs += c.outs; coders.push(c);
  }
  const binds = []; for (let i = 0; i < outs - 1; i++) binds.push({ in: r.num(), out: r.num() });
  const packed = [], count = ins - binds.length;
  if (count === 1) { for (let i = 0; i < ins; i++) if (!binds.some(b => b.in === i)) { packed.push(i); break; } } else for (let i = 0; i < count; i++) packed.push(r.num());
  return { coders, binds, packed, outs, sizes: [], crc: null, main: [...Array(outs).keys()].find(o => !binds.some(b => b.out === o)) };
}
function unpackInfo(r) {
  if (r.byte() !== 11) throw bad();
  const n = r.num(); if (r.byte() !== 0) throw fail('Bu arşiv türü desteklenmiyor (dış veri akışı).');
  const folders = Array.from({ length: n }, () => folder(r));
  if (r.byte() !== 12) throw bad();
  for (const f of folders) for (let i = 0; i < f.outs; i++) f.sizes.push(r.num());
  for (let t = r.byte(); t; t = r.byte()) { if (t === 10) r.digests(n).forEach((c, i) => { folders[i].crc = c; }); else throw bad(); }
  return folders;
}
// Files within each folder: sizes and CRCs
function subStreams(r, folders) {
  const counts = folders.map(() => 1); let t = r.byte();
  if (t === 13) { folders.forEach((_, i) => { counts[i] = r.num(); }); t = r.byte(); }
  const sizes = folders.map((f, i) => {
    if (!counts[i]) return [];
    const l = []; let sum = 0; if (t === 9) for (let k = 0; k < counts[i] - 1; k++) { const s = r.num(); l.push(s); sum += s; }
    l.push(f.sizes[f.main] - sum); return l;
  });
  if (t === 9) t = r.byte();
  const crcs = folders.map((f, i) => (counts[i] === 1 && f.crc !== null ? [f.crc] : Array(counts[i]).fill(null)));
  for (; t; t = r.byte()) {
    if (t !== 10) throw bad();
    const open = crcs.flatMap((l, i) => (counts[i] === 1 && folders[i].crc !== null ? [] : l.map((_, k) => [i, k]))), got = r.digests(open.length);
    open.forEach(([i, k], j) => { crcs[i][k] = got[j]; });
  }
  return { sizes, crcs };
}
function streams(r) {
  const s = { pack: null, folders: [], subs: null };
  for (let t = r.byte(); t; t = r.byte()) { if (t === 6) s.pack = packInfo(r); else if (t === 7) s.folders = unpackInfo(r); else if (t === 8) s.subs = subStreams(r, s.folders); else throw bad(); }
  s.subs ||= { sizes: s.folders.map(f => [f.sizes[f.main]]), crcs: s.folders.map(f => [f.crc]) };
  return s;
}
function filesInfo(r) {
  const n = r.num(), files = Array.from({ length: n }, () => ({ name: '', empty: false }));
  for (let t = r.byte(); t; t = r.byte()) {
    const q = new Reader(r.take(r.num()));
    if (t === 14) q.bits(n).forEach((e, i) => { files[i].empty = e; });
    else if (t === 17) {
      if (q.byte() !== 0) throw fail('Bu arşiv türü desteklenmiyor (dış dosya adları).');
      const d = q.b.subarray(1), text = new TextDecoder('utf-16le'); let start = 0, k = 0;
      for (let i = 0; i + 1 < d.length && k < n; i += 2) if (!d[i] && !d[i + 1]) { files[k++].name = text.decode(d.subarray(start, i)); start = i + 2; }
    }
  }
  return files;
}

// The packed streams of a folder, from where they lie in the file
function packsOf(buf, s, i) {
  let at = 32 + s.pack.pos, k = 0;
  for (let j = 0; j < i; j++) for (let n = s.folders[j].packed.length; n > 0; n--) at += s.pack.sizes[k++];
  return s.folders[i].packed.map(() => { const size = s.pack.sizes[k++]; if (at + size > buf.length) throw bad(); const d = buf.subarray(at, at + size); at += size; return d; });
}
async function unfold(buf, s, i) {
  const f = s.folders[i], packs = packsOf(buf, s, i);
  const out = async o => {
    const c = f.coders.find(x => o >= x.out0 && o < x.out0 + x.outs); if (c.outs !== 1) throw fail('Bu arşivin sıkıştırma yöntemi desteklenmiyor.');
    const inputs = []; for (let j = 0; j < c.ins; j++) { const at = c.in0 + j, b = f.binds.find(x => x.in === at); inputs.push(b ? await out(b.out) : packs[f.packed.indexOf(at)]); }
    return decode(c, inputs, f.sizes[o]);
  };
  const data = await out(f.main);
  if (f.crc !== null && crc32(data) !== f.crc) throw bad();
  return data;
}
async function decode({ id, props }, [input], size) {
  if (id === '00') return input.subarray(0, size);
  if (id === '030101') return lzma(input, props, size);
  if (id === '21') return lzma2(input, size);
  if (id === '040108') return new Uint8Array(await new Response(new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()).subarray(0, size);
  if (id === '03') { const out = input.slice(0, size), d = (props[0] || 0) + 1; for (let i = d; i < out.length; i++) out[i] = (out[i] + out[i - d]) & 255; return out; }
  if (id === '03030103') return x86(input.slice(0, size));
  if (id === '06f10701') throw fail('Arşiv şifreli. Şifresiz olarak yeniden sıkıştır.');
  throw fail(`Bu arşivin sıkıştırma yöntemi desteklenmiyor${METHODS[id] ? ` (${METHODS[id]})` : ''}. 7-Zip ile LZMA2 seçerek yeniden sıkıştır.`);
}

// LZMA: a range coder with adaptive bit probabilities. The output is the dictionary; start: where the dictionary begins (LZMA2 resets it)
const U = n => new Uint16Array(n), lenCoder = () => ({ choice: U(2), low: U(128), mid: U(128), high: U(256) });
class Lzma {
  constructor(out) { Object.assign(this, { out, pos: 0, start: 0, state: 0, reps: [0, 0, 0, 0], lit: U(0x300), match: U(192), rep: U(12), g0: U(12), g1: U(12), g2: U(12), long: U(192), slot: U(256), special: U(115), align: U(16), len: lenCoder(), repLen: lenCoder() }); }
  props(d) { if (d >= 225) throw bad(); this.lc = d % 9; d = (d / 9) | 0; this.lp = d % 5; this.pb = (d / 5) | 0; this.lit = U(0x300 << (this.lc + this.lp)); }
  reset() {
    for (const p of [this.lit, this.match, this.rep, this.g0, this.g1, this.g2, this.long, this.slot, this.special, this.align, ...Object.values(this.len), ...Object.values(this.repLen)]) p.fill(1024);
    this.state = 0; this.reps = [0, 0, 0, 0];
  }
  init(input, at) { this.input = input; this.ip = at; this.range = 0xffffffff; this.code = 0; for (let i = 0; i < 5; i++) this.code = (this.code * 256 + (input[this.ip++] | 0)) % 4294967296; }
  bit(p, i) {
    const prob = p[i], bound = (this.range >>> 11) * prob; let b;
    if (this.code < bound) { this.range = bound; p[i] = prob + ((2048 - prob) >> 5); b = 0; } else { this.range -= bound; this.code -= bound; p[i] = prob - (prob >> 5); b = 1; }
    if (this.range < 16777216) { this.range *= 256; this.code = this.code * 256 + (this.input[this.ip++] | 0); }
    return b;
  }
  direct(n) {
    let v = 0;
    for (; n > 0; n--) { this.range = this.range >>> 1; let b = 0; if (this.code >= this.range) { this.code -= this.range; b = 1; } v = v * 2 + b; if (this.range < 16777216) { this.range *= 256; this.code = this.code * 256 + (this.input[this.ip++] | 0); } }
    return v;
  }
  tree(p, base, n) { let m = 1; for (let i = 0; i < n; i++) m = (m << 1) + this.bit(p, base + m); return m - (1 << n); }
  back(p, base, n) { let m = 1, v = 0; for (let i = 0; i < n; i++) { const b = this.bit(p, base + m); m = (m << 1) + b; v |= b << i; } return v; }
  length(L, ps) { return !this.bit(L.choice, 0) ? this.tree(L.low, ps * 8, 3) : !this.bit(L.choice, 1) ? 8 + this.tree(L.mid, ps * 8, 3) : 16 + this.tree(L.high, 0, 8); }
  distance(len) {
    const slot = this.tree(this.slot, (len < 4 ? len : 3) * 64, 6); if (slot < 4) return slot;
    const n = (slot >> 1) - 1, d = (2 | (slot & 1)) * 2 ** n;
    return slot < 14 ? d + this.back(this.special, d - slot, n) : d + this.direct(n - 4) * 16 + this.back(this.align, 0, 4);
  }
  run(end) {
    const { out, lit, lc } = this, pbm = (1 << this.pb) - 1, lpm = (1 << this.lp) - 1; let { state, pos } = this, [r0, r1, r2, r3] = this.reps;
    if (end > out.length) throw bad();
    while (pos < end) {
      const ps = pos & pbm;
      if (!this.bit(this.match, (state << 4) + ps)) {
        const base = 0x300 * (((pos & lpm) << lc) + ((pos > this.start ? out[pos - 1] : 0) >> (8 - lc))); let s = 1;
        if (state >= 7) { let m = out[pos - r0 - 1]; while (s < 0x100) { const mb = (m >> 7) & 1; m <<= 1; const b = this.bit(lit, base + ((1 + mb) << 8) + s); s = (s << 1) | b; if (mb !== b) break; } }
        while (s < 0x100) s = (s << 1) | this.bit(lit, base + s);
        out[pos++] = s & 255; state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6; continue;
      }
      let len;
      if (this.bit(this.rep, state)) {
        if (pos === this.start) throw bad();
        if (!this.bit(this.g0, state)) {
          if (!this.bit(this.long, (state << 4) + ps)) { state = state < 7 ? 9 : 11; out[pos] = out[pos - r0 - 1]; pos++; continue; }
        } else { let d; if (!this.bit(this.g1, state)) d = r1; else { if (!this.bit(this.g2, state)) d = r2; else { d = r3; r3 = r2; } r2 = r1; } r1 = r0; r0 = d; }
        len = this.length(this.repLen, ps); state = state < 7 ? 8 : 11;
      } else {
        r3 = r2; r2 = r1; r1 = r0; len = this.length(this.len, ps); state = state < 7 ? 7 : 10;
        r0 = this.distance(len); if (r0 === 0xffffffff) break; // the end mark
      }
      if (r0 >= pos - this.start) throw bad();
      len += 2; const from = pos - r0 - 1; for (let k = 0; k < len && pos < end; k++) out[pos++] = out[from + k];
    }
    Object.assign(this, { state, pos, reps: [r0, r1, r2, r3] });
  }
}
function lzma(input, props, size) { const out = new Uint8Array(size), d = new Lzma(out); d.props(props[0]); d.reset(); d.init(input, 0); d.run(size); return out; }
// LZMA2: chunks of LZMA or of plain bytes, each saying what it resets
function lzma2(input, size) {
  const out = new Uint8Array(size), d = new Lzma(out); let p = 0, ready = false;
  for (;;) {
    const c = input[p++]; if (c === undefined) throw bad(); if (!c) break;
    if (c < 0x80) { if (c > 2) throw bad(); const n = (input[p] << 8 | input[p + 1]) + 1; p += 2; if (c === 1) d.start = d.pos; if (d.pos + n > size) throw bad(); out.set(input.subarray(p, p + n), d.pos); d.pos += n; p += n; continue; }
    const un = (c & 31) * 65536 + (input[p] << 8) + input[p + 1] + 1, packed = (input[p + 2] << 8) + input[p + 3] + 1, mode = (c >> 5) & 3; p += 4;
    if (mode === 3) d.start = d.pos;
    if (mode >= 2) { d.props(input[p++]); ready = true; } else if (!ready) throw bad();
    if (mode >= 1) d.reset();
    d.init(input, p); d.run(d.pos + un); p += packed;
  }
  return out;
}
// The x86 filter (BCJ): calls and jumps were turned into absolute addresses before packing
function x86(buf) {
  const ALLOWED = [1, 1, 1, 0, 1, 0, 0, 0], BIT = [0, 1, 2, 2, 3, 3, 3, 3], ms = b => b === 0 || b === 255; let mask = 0, prev = -5;
  for (let i = 0; i <= buf.length - 5;) {
    if (buf[i] !== 0xe8 && buf[i] !== 0xe9) { i++; continue; }
    const off = i - prev; prev = i;
    if (off > 5) mask = 0; else for (let k = 0; k < off; k++) { mask &= 0x77; mask <<= 1; }
    let b = buf[i + 4];
    if (ms(b) && ALLOWED[(mask >> 1) & 7] && mask >> 1 < 0x10) {
      let src = (b * 16777216 + (buf[i + 3] << 16) + (buf[i + 2] << 8) + buf[i + 1]) >>> 0, dest;
      for (;;) { dest = (src - (i + 5)) >>> 0; if (!mask) break; const k = BIT[mask >> 1]; b = (dest >>> (24 - k * 8)) & 255; if (!ms(b)) break; src = (dest ^ (2 ** (32 - k * 8) - 1)) >>> 0; }
      buf[i + 4] = (dest >>> 24) & 1 ? 255 : 0; buf[i + 3] = (dest >>> 16) & 255; buf[i + 2] = (dest >>> 8) & 255; buf[i + 1] = dest & 255; i += 5; mask = 0;
    } else { i++; mask |= 1; if (ms(b)) mask |= 0x10; }
  }
  return buf;
}

// The GLB and VRM files of an archive: [{ name, data }]. names: everything it holds, to say what is there when nothing fits
export async function unpack(file) {
  try {
    const buf = new Uint8Array(await file.arrayBuffer()), v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    if (!is7z(buf)) throw fail('7z arşivi değil.');
    if (buf.length < 32) throw fail('Arşiv eksik: dosyanın tamamı inmemiş olabilir.');
    const at = 32 + v.getUint32(12, true) + v.getUint32(16, true) * 2 ** 32, size = v.getUint32(20, true) + v.getUint32(24, true) * 2 ** 32;
    if (!size) return { models: [], names: [] };
    if (at + size > buf.length) throw fail('Arşiv eksik: dosyanın tamamı inmemiş olabilir.');
    let r = new Reader(buf.subarray(at, at + size)), t = r.byte();
    while (t === 0x17) { r = new Reader(await unfold(buf, streams(r), 0)); t = r.byte(); } // the header is packed too
    if (t !== 1) throw bad();
    let main = null, files = [];
    for (t = r.byte(); t; t = r.byte()) {
      if (t === 2) for (let p = r.byte(); p; p = r.byte()) r.take(r.num());
      else if (t === 3) streams(r); else if (t === 4) main = streams(r); else if (t === 5) files = filesInfo(r); else throw bad();
    }
    if (!main) return { models: [], names: files.map(f => f.name) };
    const list = []; let k = 0;
    main.folders.forEach((_, i) => { let from = 0; main.subs.sizes[i].forEach((n, j) => { while (files[k]?.empty) k++; list.push({ folder: i, from, size: n, crc: main.subs.crcs[i][j], name: files[k++]?.name || '' }); from += n; }); });
    // A .blend takes the pictures of the archive with it: its textures often lie beside it
    const named = list.filter(e => MODEL.test(e.name)), wanted = named.length ? named : list, blend = named.some(e => /\.blend$/i.test(e.name)), pictures = blend ? list.filter(e => IMAGE.test(e.name)) : [], done = new Map(), models = [], textures = [];
    for (const e of [...wanted, ...pictures]) {
      if (!done.has(e.folder)) done.set(e.folder, await unfold(buf, main, e.folder));
      const data = done.get(e.folder).subarray(e.from, e.from + e.size);
      if (e.crc !== null && crc32(data) !== e.crc) throw bad();
      if (pictures.includes(e)) textures.push({ path: e.name, data });
      else if (named.length || (data[0] === 0x67 && data[1] === 0x6c && data[2] === 0x54 && data[3] === 0x46)) models.push({ name: e.name.split(/[\\/]/).pop() || 'model.glb', path: e.name, data });
    }
    return { models, textures, names: list.map(e => e.name).filter(Boolean) };
  } catch (e) {
    if (e.mine) throw e;
    console.error(e); throw fail('Arşiv açılamadı; bozuk olabilir. Ayrıntı konsolda.');
  }
}
