// Las hojas de un cuaderno a la vista: elegir por dónde entrar, añadir, ordenar y marcar.
import * as db from './db.js';
import { el, icon, iconButton, menu, ask, confirmAction, toast } from './ui.js';
import { pageCanvas } from './render.js';
import { dateDialog, isDiary, placeFor, shortDate, stats, today } from './diary.js';

export const isNote = (nb) => nb?.kind === 'note'; // hoja suelta
export const blankLike = (nb, p) => ({
  id: db.uid(), nbId: nb.id, w: 1000, h: 1414,
  template: p.pdf ? 'blank' : p.template, paperColor: p.paperColor, spacing: p.spacing, items: [],
});
// La primera hoja de un día lleva el encabezado grande; las demás, uno fino.
export const dated = (nb, pages, like, date) => ({ ...blankLike(nb, like), date, tint: nb.cover.color, cont: pages.some((p) => p.date === date) || undefined });

export const loadSheets = async (nb) => (await Promise.all(nb.pageIds.map((id) => db.get('pages', id)))).filter(Boolean);

async function store(nb, pages, changed = [], gone = []) {
  nb.pageIds = pages.map((p) => p.id);
  nb.lastPage = Math.min(nb.lastPage || 0, pages.length - 1);
  nb.updated = Date.now();
  if (isDiary(nb)) nb.diary = stats(pages);
  await db.batch({ put: { notebooks: [nb], pages: changed }, del: { pages: gone } });
}

/** Añade una hoja al final (o la de ese día, en un diario) y devuelve su id. */
export async function addSheet(nb, pages, date = today()) {
  const like = pages.at(-1) || { template: 'lines', paperColor: 'white' };
  const diary = isDiary(nb);
  const page = diary ? dated(nb, pages, like, date) : blankLike(nb, like);
  pages.splice(diary ? placeFor(pages, date) : pages.length, 0, page);
  await store(nb, pages, [page]);
  return page.id;
}

/** Cuadrícula de hojas. `open(id, miniatura)` entra en una; `refresh` vuelve a pintar tras un cambio. */
export function sheetGrid(nb, pages, { open, refresh, onlyMarked = false }) {
  // Solo se dibujan las miniaturas que se van a ver: un PDF puede traer cientos.
  const watch = new IntersectionObserver((entries) => entries.forEach(({ isIntersecting, target }) => {
    if (!isIntersecting) return;
    watch.unobserve(target);
    pageCanvas(pages.find((p) => p.id === target.dataset.page), 340).then((c) => target.replaceChildren(c));
  }), { rootMargin: '400px' });
  const act = (run) => async () => { if (await run() !== false) refresh(); };
  const shift = (i, by) => act(() => { const [p] = pages.splice(i, 1); pages.splice(i + by, 0, p); return store(nb, pages); });
  const options = (p, i) => [
    { icon: 'text', label: 'Poner título', run: act(async () => {
      const title = await ask('Título de la hoja ' + (i + 1), p.title || '');
      if (title === null) return false;
      p.title = title;
      return store(nb, pages, [p]);
    }) },
    isDiary(nb) && { icon: 'calendar', label: 'Cambiar fecha', run: act(async () => {
      const date = await dateDialog(p.date || today());
      if (!date || date === p.date) return false;
      pages.splice(i, 1);
      if (!p.items.length) p.cont = pages.some((x) => x.date === date) || undefined;
      p.date = date;
      pages.splice(placeFor(pages, date), 0, p);
      return store(nb, pages, [p]);
    }) },
    { icon: 'bookmark', label: p.bookmark ? 'Quitar marcador' : 'Marcar', run: act(() => { p.bookmark = !p.bookmark; return store(nb, pages, [p]); }) },
    { icon: 'copy', label: 'Duplicar', run: act(() => { const c = { ...p, id: db.uid() }; pages.splice(i + 1, 0, c); return store(nb, pages, [c]); }) },
    !isDiary(nb) && i > 0 && { icon: 'back', label: 'Mover antes', run: shift(i, -1) },
    !isDiary(nb) && i < pages.length - 1 && { icon: 'next', label: 'Mover después', run: shift(i, 1) },
    { icon: 'trash', label: 'Eliminar', danger: true, run: act(async () => {
      if (pages.length === 1) { toast('El cuaderno necesita al menos una hoja.'); return false; }
      if (!await confirmAction('Eliminar hoja', `La hoja ${i + 1} no se podrá recuperar.`)) return false;
      pages.splice(i, 1);
      return store(nb, pages, [], [p.id]);
    }) },
  ];
  const tiles = pages.map((p, i) => {
    if (onlyMarked && !p.bookmark) return null;
    const thumb = el('button', { class: 'thumb ' + (p.paperColor || 'white'), 'data-page': p.id, 'aria-label': `Abrir la hoja ${i + 1}`, style: `aspect-ratio:${p.w}/${p.h}`, onclick: () => open(p.id, thumb) });
    watch.observe(thumb);
    const last = i === Math.min(nb.lastPage || 0, pages.length - 1);
    return el('figure', { class: last && pages.length > 1 ? 'current' : '' }, thumb,
      el('figcaption', {},
        el('span', {}, p.date ? shortDate(p.date) : String(i + 1), p.bookmark && el('i', { class: 'mark', html: icon('bookmark') }), p.title && el('small', {}, p.title)),
        iconButton('more', 'Opciones de la hoja ' + (i + 1), (e) => menu(e.currentTarget, options(p, i)))));
  }).filter(Boolean);
  const add = !onlyMarked && el('figure', {}, el('button', { class: 'thumb add', onclick: async () => open(await addSheet(nb, pages)) },
    el('span', { html: icon('plus') }), isDiary(nb) ? 'Hoja de hoy' : 'Añadir hoja'));
  const node = el('div', { class: 'grid thumbs sheets' }, add, tiles);
  [...node.children].forEach((n, i) => n.style.setProperty('--i', Math.min(i, 14)));
  return node;
}
