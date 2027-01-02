import * as db from './db.js';
import { initLobby, settingsDialog, showLobby } from './lobby.js';
import { initEditor, openEditor, closeEditor, offerToday } from './editor.js';
import { initUpdates, offerUpdate } from './update.js';
import { toast, closeModals } from './ui.js';
import { loadLetters } from './myletters.js';

const lobby = document.querySelector('#lobby');
const editor = document.querySelector('#editor');
let inNotebook = false;

function show(editing) {
  inNotebook = editing;
  lobby.classList.toggle('back', !editing);
  lobby.hidden = editing;
  editor.hidden = !editing;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    (editing ? editor : lobby).animate(
      [{ opacity: 0, transform: `scale(${editing ? 0.94 : 1.04})` }, { opacity: 1, transform: 'none' }],
      { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

/** La tapa crece desde su sitio y se abre como un cuaderno. */
function openCover(id) {
  const cover = document.querySelector(`#lobby [data-id="${CSS.escape(id)}"] .cover`);
  const r = cover?.getBoundingClientRect();
  if (!r?.width || r.bottom < 0 || r.top > innerHeight || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const copy = cover.cloneNode(true);
  copy.querySelectorAll('canvas').forEach((c, i) => c.replaceWith(Object.assign(document.createElement('canvas'), { width: 1, height: 1, hidden: Boolean(i) })));
  copy.style.cssText += `;position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;z-index:60;pointer-events:none;transform-origin:0 50%;will-change:transform`;
  document.body.append(copy);
  const k = Math.min(innerWidth * 0.8 / r.width, innerHeight * 0.9 / r.height);
  const x = (innerWidth - r.width * k) / 2 - r.left, y = innerHeight / 2 - r.top - r.height / 2;
  const at = `translate(${x}px, ${y}px) scale(${k})`;
  const run = copy.animate([
    { transform: 'perspective(1600px) translate(0, 0) scale(1)', opacity: 1 },
    { transform: `perspective(1600px) ${at}`, opacity: 1, offset: 0.5, easing: 'cubic-bezier(.5,0,.7,.4)' },
    { transform: `perspective(1600px) ${at} rotateY(-100deg)`, opacity: 0.4 },
  ], { duration: 560, easing: 'cubic-bezier(.2,.8,.25,1)' });
  run.onfinish = run.oncancel = () => copy.remove();
}

async function open(id) {
  closeModals();
  if (!inNotebook) openCover(id);
  show(true);
  if (!await openEditor(id)) exit();
  else sessionStorage.setItem('apuntes-open', id);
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
  const left = sessionStorage.getItem('apuntes-open');
  await closeEditor();
  sessionStorage.removeItem('apuntes-open');
  show(false);
  await showLobby();
  // El cuaderno vuelve a su sitio en la estantería.
  const cover = left && document.querySelector(`#lobby [data-id="${CSS.escape(left)}"] .cover`);
  if (cover && !matchMedia('(prefers-reduced-motion: reduce)').matches) cover.animate([{ transform: 'perspective(900px) scale(1.35) rotateY(-28deg)' }, { transform: 'none' }], { duration: 520, easing: getComputedStyle(document.documentElement).getPropertyValue('--spring') || 'ease-out' });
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
  initEditor(editor, exit, change, () => settingsDialog(true));
  const last = sessionStorage.getItem('apuntes-open');
  if (last) await open(last); else { show(false); await showLobby(); }
  initUpdates(() => inNotebook);
}

addEventListener('pagehide', db.flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) db.flush(); else if (inNotebook) offerToday(); });
addEventListener('save-error', (e) => toast('No se pudo guardar: ' + e.detail.message + '. Libera espacio.'));
document.addEventListener('gesturestart', (e) => e.preventDefault());

init();
