// Almacenamiento local (IndexedDB). Todo vive en el dispositivo.
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// «kit» guarda lo que sirve en todos los cuadernos: tu letra y tus elementos.
const STORES = ['notebooks', 'pages', 'folders', 'assets', 'kit'];
let db;

export function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('apuntes', 3);
    req.onupgradeneeded = () => {
      const d = req.result;
      const t = req.transaction;
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      // Migra las notas de la primera versión a cuadernos + hojas.
      if (d.objectStoreNames.contains('notes')) {
        t.objectStore('notes').getAll().onsuccess = (e) => {
          for (const n of e.target.result) {
            const { notebook, pages } = fromV1(n);
            t.objectStore('notebooks').put(notebook);
            pages.forEach((p) => t.objectStore('pages').put(p));
          }
          d.deleteObjectStore('notes');
        };
      }
    };
    req.onsuccess = () => { db = req.result; db.onversionchange = () => db.close(); resolve(); };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('cierra las otras ventanas de Write'));
  });
}

export function fromV1(n) {
  const pages = n.pages.map((p) => ({
    id: p.id, nbId: n.id, w: 1000, h: 1414, template: p.paper || 'lines', paperColor: 'white',
    items: p.strokes.map((s) => ({ t: 'stroke', pen: 'fountain', ...s })),
  }));
  const notebook = {
    id: n.id, title: n.title, folderId: null, cover: { color: '#3b6ef5', style: 'band' },
    favorite: false, trashed: 0, created: n.updated, updated: n.updated,
    pageIds: pages.map((p) => p.id), lastPage: 0, recordings: [],
  };
  return { notebook, pages };
}

function run(stores, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const req = fn(t);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('no hay espacio suficiente'));
  });
}

export const get = (store, id) => run(store, 'readonly', (t) => t.objectStore(store).get(id));
export const all = (store) => run(store, 'readonly', (t) => t.objectStore(store).getAll());
export const put = (store, value) => run(store, 'readwrite', (t) => { t.objectStore(store).put(value); });
export const del = (store, id) => run(store, 'readwrite', (t) => { t.objectStore(store).delete(id); });

/** Escribe y borra varias cosas en una sola transacción. */
export const batch = ({ put: puts = {}, del: dels = {} }) => run(STORES, 'readwrite', (t) => {
  for (const [s, list] of Object.entries(puts)) list.forEach((v) => t.objectStore(s).put(v));
  for (const [s, ids] of Object.entries(dels)) ids.forEach((id) => t.objectStore(s).delete(id));
});

/* Guardado diferido: agrupa cambios seguidos. */
const dirty = new Map();
let timer = null, waitingSince = 0;
export function saveSoon(store, value) {
  dirty.set(store + ':' + value.id, [store, value]);
  waitingSince ||= Date.now();
  clearTimeout(timer);
  timer = setTimeout(flush, 1500);
}
/** Aplaza el guardado mientras se escribe, sin pasar de unos segundos. */
export function defer() {
  if (!dirty.size || Date.now() - waitingSince > 8000) return;
  clearTimeout(timer);
  timer = setTimeout(flush, 1500);
}
export function forget(store, id) { dirty.delete(store + ':' + id); }
export async function flush() {
  clearTimeout(timer);
  waitingSince = 0;
  if (!dirty.size) return;
  const pending = [...dirty];
  dirty.clear();
  const puts = {};
  for (const [, [store, value]] of pending) (puts[store] ||= []).push(value);
  try {
    await batch({ put: puts });
  } catch (err) {
    pending.forEach(([k, v]) => { if (!dirty.has(k)) dirty.set(k, v); });
    dispatchEvent(new CustomEvent('save-error', { detail: err }));
  }
}

/** Elimina archivos (imágenes, PDF, audios) que ya no usa ninguna hoja. */
export async function collectGarbage() {
  await flush();
  const used = new Set();
  for (const p of await all('pages')) {
    if (p.pdf) used.add(p.pdf.asset);
    p.items.forEach((i) => i.asset && used.add(i.asset));
  }
  for (const n of await all('notebooks')) n.recordings?.forEach((r) => used.add(r.asset));
  for (const k of await all('kit')) k.items?.forEach((i) => i.asset && used.add(i.asset));
  const assets = await all('assets');
  await batch({ del: { assets: assets.filter((a) => !used.has(a.id)).map((a) => a.id) } });
}
