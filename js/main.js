import * as db from './db.js';
import { initLobby, showLobby } from './lobby.js';
import { initEditor, openEditor, closeEditor } from './editor.js';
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

async function open(id) {
  closeModals();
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
  await closeEditor();
  sessionStorage.removeItem('apuntes-open');
  show(false);
  await showLobby();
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
  initEditor(editor, exit, change);
  const last = sessionStorage.getItem('apuntes-open');
  if (last) await open(last); else { show(false); await showLobby(); }
  initUpdates(() => inNotebook);
}

addEventListener('pagehide', db.flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) db.flush(); });
addEventListener('save-error', (e) => toast('No se pudo guardar: ' + e.detail.message + '. Libera espacio.'));
document.addEventListener('gesturestart', (e) => e.preventDefault());

init();
