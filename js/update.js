// Actualizaciones automáticas sin reinstalar la app de la pantalla de inicio.
import { settings } from './settings.js';
import { flush } from './db.js';
import { toast } from './ui.js';

let registration = null;
let busy = () => false; // true mientras se está dentro de un cuaderno
let applying = false;

async function apply() {
  const waiting = registration?.waiting;
  if (!waiting || applying) return;
  applying = true;
  await flush();
  waiting.postMessage('activar');
}

/** Llamar cuando haya una versión en espera o al volver al lobby. */
export function offerUpdate() {
  if (!registration?.waiting || !navigator.serviceWorker.controller) return;
  if (settings.autoUpdate && !busy() && !document.querySelector('dialog[open]')) apply();
  else toast('Hay una versión nueva de Write.', 'Actualizar', apply);
}

export async function checkForUpdate(manual = false) {
  if (!registration) { if (manual) toast('Las actualizaciones funcionan en la app instalada (HTTPS).'); return; }
  try {
    await registration.update();
  } catch {
    if (manual) toast('Sin conexión: no se pudo comprobar.');
    return;
  }
  const installing = registration.installing;
  if (manual && installing) toast('Descargando la versión nueva…');
  else if (manual && !registration.waiting) toast('Ya tienes la última versión.');
  else offerUpdate();
}

export async function version() {
  const keys = await globalThis.caches?.keys?.() || [];
  const app = keys.find((k) => k.startsWith('apuntes-app-'));
  return app ? app.slice('apuntes-app-'.length) : 'desarrollo';
}

export async function initUpdates(isBusy) {
  busy = isBusy;
  if (!('serviceWorker' in navigator)) return;
  let controlled = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    if (!controlled) { controlled = true; return; } // primera instalación: no hace falta recargar
    await flush();
    location.reload();
  });
  try {
    registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  } catch { return; }
  const watch = (worker) => worker?.addEventListener('statechange', () => { if (worker.state === 'installed') offerUpdate(); });
  watch(registration.installing);
  registration.addEventListener('updatefound', () => watch(registration.installing));
  offerUpdate();
  checkForUpdate();
  // La app instalada puede pasar días abierta: se revisa al volver y cada hora.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(); });
  setInterval(checkForUpdate, 3600000);
}
