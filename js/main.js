import * as db from './db.js';
import { createNote, initLobby, settingsDialog, showLobby } from './lobby.js';
import { ed, initEditor, openEditor, closeEditor, offerToday, pageRect, syncBar } from './editor.js';
import { pageCanvas } from './render.js';
import { initUpdates, offerUpdate } from './update.js';
import { toast, closeModals } from './ui.js';
import { loadLetters } from './myletters.js';

const lobby = document.querySelector('#lobby');
const editor = document.querySelector('#editor');
let inNotebook = false;

/* ---------- Entrar y salir de una hoja ---------- */

// La hoja tocada crece hasta su sitio en el editor, y al volver encoge hasta su miniatura. Solo se mueve con `transform`.
const EASE = 'cubic-bezier(.32,.72,0,1)';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const done = (run) => run.finished.catch(() => {});

/** Sitio de una miniatura; `cut` es la parte de abajo que su marco no deja ver. */
function boxOf(frame) {
  const f = frame?.getBoundingClientRect(), r = frame?.querySelector('canvas')?.getBoundingClientRect() || f;
  if (!r?.width || f.bottom < 0 || f.top > innerHeight) return null;
  return { left: r.left, top: r.top, width: r.width, cut: Math.max(0, 1 - f.height / r.height) };
}
/** Copia de la hoja para moverla entre las dos pantallas. */
async function copyOf(page, rect) {
  const copy = await pageCanvas(page, Math.round(Math.min(1500, rect.width * (devicePixelRatio || 1))));
  copy.className = 'flying';
  copy.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
  document.body.append(copy);
  return copy;
}
const awayFrom = (big, small) => ({
  transform: `translate(${small.left - big.left}px, ${small.top - big.top}px) scale(${small.width / big.width})`,
  clipPath: `inset(0 0 ${small.cut * 100}% 0)`,
});
const HOME = { transform: 'none', clipPath: 'inset(0 0 0% 0)' };
async function vanish(copy) {
  await done(copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' }));
  copy.remove();
}

let opening = false, leaving = false;
/** Abre un cuaderno; `page` es la hoja por la que se entra y `from`, su miniatura. */
async function open(id, { page, from } = {}) {
  if (opening || leaving) return; // un doble toque no abre dos veces
  opening = true;
  closeModals();
  const swap = inNotebook;
  inNotebook = true;
  const box = !swap && !calm() ? boxOf(from) : null;
  if (!swap) { document.body.classList.add('crossing'); editor.classList.add('waiting'); }
  editor.hidden = false;
  let copy = null;
  try {
    if (!await openEditor(id, page)) return await exit();
    sessionStorage.setItem('apuntes-open', id);
    if (calm()) return;
    if (swap) { editor.querySelector('.stage').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }); return; }
    const rect = pageRect();
    if (box) { copy = await copyOf(ed.page, rect); editor.classList.add('landing'); }
    editor.classList.remove('waiting');
    editor.animate(box ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: box ? 240 : 320, easing: box ? 'ease-out' : EASE });
    if (copy) await done(copy.animate([awayFrom(rect, box), HOME], { duration: 440, easing: EASE }));
  } finally {
    opening = false;
    editor.classList.remove('waiting', 'landing');
    if (!swap) document.body.classList.remove('crossing');
    lobby.hidden = inNotebook;
    if (copy) vanish(copy);
  }
}

let switching = false;
/** Cambia de pestaña sin pasar por el inicio. */
async function change(id) {
  if (switching) return;
  switching = true;
  try {
    await closeEditor();
    await open(id);
  } finally { switching = false; }
}

async function exit() {
  if (leaving) return;
  leaving = true;
  let copy = null;
  try {
    const page = ed.page, rect = page && pageRect(), id = ed.nb?.id;
    await closeEditor();
    sessionStorage.removeItem('apuntes-open');
    if (page && !calm()) copy = await copyOf(page, rect);
    document.body.classList.add('crossing');
    editor.classList.add('landing');
    lobby.hidden = false;
    await showLobby(id);
    inNotebook = false;
    if (copy) {
      const target = [...lobby.querySelectorAll(`[data-page="${CSS.escape(page.id)}"]`)].find((n) => n.offsetWidth);
      target?.scrollIntoView({ block: 'nearest' });
      const box = boxOf(target);
      editor.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' }).id = 'out';
      await done(copy.animate(box ? [HOME, awayFrom(rect, box)] : [{ transform: 'none', opacity: 1 }, { transform: 'scale(.94)', opacity: 0 }], { duration: box ? 400 : 240, easing: EASE, fill: 'forwards' }));
    }
  } finally {
    inNotebook = false;
    editor.hidden = true;
    lobby.hidden = false;
    editor.getAnimations().forEach((a) => a.cancel());
    editor.classList.remove('landing');
    document.body.classList.remove('crossing');
    if (copy) vanish(copy);
    leaving = false;
  }
  offerUpdate();
}

async function init() {
  try {
    await db.openDB();
  } catch (err) {
    document.body.textContent = 'No se puede acceder al almacenamiento de este navegador: ' + err.message;
    return;
  }
  navigator.storage?.persist?.();
  initLobby(lobby, open);
  await loadLetters();
  initEditor(editor, exit, change, async () => { await settingsDialog(true); syncBar(); }, async (folderId) => change(await createNote(folderId)));
  const last = sessionStorage.getItem('apuntes-open');
  if (last) await open(last); else { editor.hidden = true; lobby.hidden = false; await showLobby(); }
  initUpdates(() => inNotebook);
}

addEventListener('pagehide', db.flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) db.flush(); else if (inNotebook) offerToday(); });
addEventListener('save-error', (e) => toast('No se pudo guardar: ' + e.detail.message + '. Libera espacio.'));
document.addEventListener('gesturestart', (e) => e.preventDefault());

init();
