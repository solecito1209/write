// Importar PDF, exportar (PNG, PDF) y copias de seguridad.
import * as db from './db.js';
import { pageCanvas, openPdf } from './render.js';
import { el, modal, toast } from './ui.js';
import { loadLetters } from './myletters.js';

const safeName = (s) => (s || 'cuaderno').replace(/[\\/:*?"<>|]/g, '-');

/** Muestra el archivo listo: compartir exige un toque reciente en iPadOS. Devuelve si se guardó o compartió. */
export async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  const canShare = navigator.canShare?.({ files: [file] });
  const url = URL.createObjectURL(blob);
  let saved = false;
  const body = el('div', { class: 'stack' },
    el('p', {}, `${name} · ${(blob.size / 1048576).toFixed(1)} MB`),
    canShare && el('button', { class: 'btn primary', onclick: () => navigator.share({ files: [file] }).then(() => { saved = true; }, () => {}) }, 'Compartir o guardar en Archivos'),
    el('a', { class: 'btn', href: url, download: name, onclick: () => { saved = true; } }, 'Descargar'));
  await modal({ title: 'Archivo listo', body });
  URL.revokeObjectURL(url);
  return saved;
}

export const exportPng = async (nb, page, index) => {
  const canvas = await pageCanvas(page, 2000);
  canvas.toBlob((b) => deliver(b, `${safeName(nb.title)}-hoja-${index + 1}.png`), 'image/png');
};

// PDF mínimo: una imagen JPEG por hoja.
async function buildPdf(pages) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let length = 0;
  const push = (data) => { const d = typeof data === 'string' ? enc.encode(data) : data; parts.push(d); length += d.length; };
  const object = (n, body) => { offsets[n] = length; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
  push('%PDF-1.4\n');
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  object(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  object(2, () => push(`<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`));
  for (let i = 0; i < pages.length; i++) {
    const canvas = await pageCanvas(pages[i], 1654);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    const jpg = new Uint8Array(await blob.arrayBuffer());
    const W = 595, H = +(595 * pages[i].h / pages[i].w).toFixed(2);
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    const n = 3 + i * 3;
    object(n, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${n + 1} 0 R /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> >>`));
    object(n + 1, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    object(n + 2, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
      push(jpg);
      push('\nendstream');
    });
    canvas.width = canvas.height = 0; // libera memoria en iPadOS
  }
  const xref = length;
  push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let n = 1; n < offsets.length; n++) push(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

export async function exportPdf(nb, pages) {
  const note = toast(`Creando PDF de ${pages.length} hojas…`, 'Ocultar', () => {}, true);
  try {
    const blob = await buildPdf(pages);
    note.remove();
    await deliver(blob, safeName(nb.title) + '.pdf');
  } catch (err) {
    toast('No se pudo crear el PDF: ' + err.message);
  }
}

/** Convierte un PDF en un cuaderno para escribir encima. */
export async function importPdf(file, folderId) {
  const doc = await openPdf(file);
  const asset = { id: db.uid(), blob: new Blob([file], { type: 'application/pdf' }) };
  const nbId = db.uid();
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const v = (await doc.getPage(n)).getViewport({ scale: 1 });
    pages.push({ id: db.uid(), nbId, w: 1000, h: Math.round(1000 * v.height / v.width), template: 'blank', paperColor: 'white', pdf: { asset: asset.id, n }, items: [] });
  }
  const now = Date.now();
  const notebook = {
    id: nbId, title: file.name.replace(/\.pdf$/i, ''), folderId, cover: { color: '#e5484d', style: 'pdf' },
    favorite: false, trashed: 0, created: now, updated: now, pageIds: pages.map((p) => p.id), lastPage: 0, recordings: [],
  };
  await db.batch({ put: { assets: [asset], pages, notebooks: [notebook] } });
  return notebook;
}

/* ---------- Copias de seguridad ---------- */

const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

export async function backup() {
  await db.flush();
  const [folders, notebooks, pages, assets, kit] = await Promise.all(['folders', 'notebooks', 'pages', 'assets', 'kit'].map(db.all));
  const packed = [];
  for (const a of assets) packed.push({ id: a.id, data: await toDataUrl(a.blob) });
  const json = JSON.stringify({ app: 'apuntes', version: 2, folders, notebooks, pages, kit, assets: packed });
  return deliver(new Blob([json], { type: 'application/json' }), `apuntes-${new Date().toISOString().slice(0, 10)}.json`);
}

const list = (v) => Array.isArray(v) && v.every((x) => x && typeof x.id === 'string');

/** Restaura sin pisar nada: lo que ya existe se conserva. Devuelve cuadernos añadidos. */
export async function restore(file) {
  let data = JSON.parse(await file.text());
  if (data.app !== 'apuntes') throw new Error('el archivo no es una copia de Write');
  if (data.version === 1) {
    const converted = data.notes.map(db.fromV1);
    data = { version: 2, folders: [], assets: [], notebooks: converted.map((c) => c.notebook), pages: converted.flatMap((c) => c.pages) };
  }
  if (![data.folders, data.notebooks, data.pages, data.assets].every(list)
    || !data.notebooks.every((n) => Array.isArray(n.pageIds))
    || !data.pages.every((p) => Array.isArray(p.items))) throw new Error('la copia está dañada');

  const have = async (store) => new Set((await db.all(store)).map((x) => x.id));
  const [folders, assets, kit] = await Promise.all(['folders', 'assets', 'kit'].map(have));
  const newKit = list(data.kit) ? data.kit.filter((k) => !kit.has(k.id)) : [];
  const local = await db.all('notebooks');
  const newBooks = [];
  const wanted = new Set();
  let pages = data.pages;
  for (const n of data.notebooks) {
    const mine = local.find((x) => x.id === n.id);
    if (!mine) { newBooks.push(n); n.pageIds.forEach((id) => wanted.add(id)); continue; }
    // Solo si la copia es más nueva y aún no se importó.
    const title = n.title + ' (copia más reciente)';
    if (n.updated <= mine.updated || local.some((x) => x.title === title && x.updated === n.updated)) continue;
    const id = db.uid();
    const ids = new Map(n.pageIds.map((old) => [old, db.uid()]));
    pages = pages.concat(data.pages.filter((p) => ids.has(p.id)).map((p) => ({ ...p, id: ids.get(p.id), nbId: id })));
    newBooks.push({ ...n, id, title, pageIds: n.pageIds.map((old) => ids.get(old)) });
    ids.forEach((fresh) => wanted.add(fresh));
  }
  const newAssets = [];
  for (const a of data.assets.filter((a) => !assets.has(a.id))) {
    if (!String(a.data).startsWith('data:')) throw new Error('la copia está dañada');
    newAssets.push({ id: a.id, blob: await (await fetch(a.data)).blob() });
  }
  await db.batch({ put: {
    folders: data.folders.filter((f) => !folders.has(f.id)),
    notebooks: newBooks,
    pages: pages.filter((p) => wanted.has(p.id)),
    assets: newAssets,
    kit: newKit,
  } });
  if (newKit.length) await loadLetters();
  return newBooks.length;
}
