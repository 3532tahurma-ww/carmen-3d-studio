// The person's own GLB files. They stay in this browser (IndexedDB) and are never sent anywhere.
const NAME = 'carmen3d', STORE = 'models';
const done = r => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
let base = null;
function open() {
  return base ||= new Promise((yes, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error);
  }).catch(e => { base = null; throw e; });
}
const saved = t => new Promise((yes, no) => { t.oncomplete = yes; t.onabort = t.onerror = () => no(t.error); });

// { id, n: name, at: when it was added, file: Blob }
export async function all() { const list = await done((await open()).transaction(STORE).objectStore(STORE).getAll()); return list.sort((a, b) => a.at - b.at); }
export async function put(model) { const t = (await open()).transaction(STORE, 'readwrite'); t.objectStore(STORE).put(model); await saved(t); navigator.storage?.persist?.().catch(() => {}); }
export async function drop(id) { const t = (await open()).transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(id); await saved(t); }

export async function isGlb(file) { if (file.size < 20) return false; const v = new DataView(await file.slice(0, 8).arrayBuffer()); return v.getUint32(0, true) === 0x46546c67 && v.getUint32(4, true) === 2; }
