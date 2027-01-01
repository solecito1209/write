// Elementos: pegatinas y trozos de tus apuntes guardados para reutilizarlos.
import * as db from './db.js';
import { el, modal, toast } from './ui.js';
import { bbox, drawItem, preload, transform } from './render.js';

const STICKERS = ['⭐', '❗', '❓', '✅', '❌', '💡', '📌', '🔥', '❤️', '👀', '📚', '🧠', '⏰', '📅', '🎯', '🏆', '🧪', '🌍', '💬', '👉'];

const bounds = (items) => {
  const b = items.map(bbox);
  const x = Math.min(...b.map((i) => i.x)), y = Math.min(...b.map((i) => i.y));
  return { x, y, w: Math.max(...b.map((i) => i.x + i.w)) - x, h: Math.max(...b.map((i) => i.y + i.h)) - y };
};

export async function saveElement(items) {
  const b = bounds(items);
  await db.put('kit', { id: db.uid(), type: 'element', created: Date.now(), items: items.map((i) => ({ ...transform(i, { dx: -b.x, dy: -b.y }), layer: undefined })) });
  toast('Guardado en tus elementos');
}

async function thumbnail(items) {
  await preload({ items });
  const b = bounds(items);
  const canvas = el('canvas', { width: 180, height: 180 });
  const ctx = canvas.getContext('2d');
  const k = Math.min(3, 156 / Math.max(b.w, b.h, 1));
  ctx.translate(90 - (b.x + b.w / 2) * k, 90 - (b.y + b.h / 2) * k);
  ctx.scale(k, k);
  items.forEach((i) => drawItem(ctx, i, { paperColor: 'white' }));
  return canvas;
}

/** Devuelve los objetos elegidos, con su esquina en (0, 0), o null. */
export async function elementsDialog() {
  const own = el('div', { class: 'elements' });
  const pick = (items) => own.closest('dialog').close_(items);
  const draw = async () => {
    const saved = (await db.all('kit')).filter((k) => k.type === 'element').sort((a, b) => b.created - a.created);
    own.replaceChildren(...saved.map((k) => {
      const use = el('button', { class: 'element', 'aria-label': 'Poner elemento', onclick: () => pick(k.items) });
      thumbnail(k.items).then((c) => use.append(c));
      return el('div', { class: 'element-box' }, use,
        el('button', { class: 'cell-clear', 'aria-label': 'Eliminar elemento', onclick: async () => { await db.del('kit', k.id); draw(); } }, '×'));
    }));
    if (!saved.length) own.append(el('p', { class: 'note' }, 'Rodea algo con el lazo y toca la estrella para guardarlo aquí.'));
  };
  draw();
  const now = Date.now();
  return modal({
    title: 'Elementos', wide: true,
    body: el('div', { class: 'stack' },
      el('h4', {}, 'Tuyos'), own,
      el('h4', {}, 'Pegatinas'),
      el('div', { class: 'stickers big' }, STICKERS.map((s) => el('button', { 'aria-label': 'Pegatina ' + s, onclick: () => pick([{ t: 'text', x: 0, y: 0, w: 110, size: 80, color: '#1c1c1e', text: s, ts: now }]) }, s)))),
  });
}
