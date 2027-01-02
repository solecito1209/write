// Editor de un cuaderno: vista, historial, hojas y barra de herramientas.
import * as db from './db.js';
import { el, icon, iconButton, popover, toolButton, ask, menu, modal, confirmAction, toast, pickFile, spacingControl, templatePicker } from './ui.js';
import { TEMPLATES, headOf, drawPage, drawPaper, drawItem, spacingOf, pageCanvas, onAssetReady, preload, bbox, transform, visibleItems } from './render.js';
import { settings, saveSettings } from './settings.js';
import { exportPng, exportPdf } from './files.js';
import { createTools, TOOL_LIST, quickOptions, panelOptions } from './tools.js';
import { createAudio } from './audio.js';
import { askText, writeText } from './myletters.js';
import { warmUp } from './beautify.js';
import { elementsDialog } from './elements.js';
import { cardsDialog } from './cards.js';
import { calendarDialog, dateDialog, isDiary, moodPanel, placeFor, shortDate, stats, today } from './diary.js';
import { blankLike, dated, isNote } from './sheets.js';

export const ed = {
  nb: null, pages: [], index: 0,
  view: { scale: 1, x: 0, y: 0 }, fitted: true,
  layer: 0, reading: false, action: null, selection: null, clipboard: [], ruler: null, laser: [],
  get page() { return this.pages[this.index]; },
};

let onSwitch, onSettings, onNewNote, root, stage, base, live, bctx, lctx, onExit, tools, audio;
const history = new Map(); // id de hoja -> { undo: [], redo: [] }
const stacks = (page = ed.page) => {
  if (!history.has(page.id)) history.set(page.id, { undo: [], redo: [] });
  return history.get(page.id);
};

/* ---------- Dibujo en pantalla ---------- */

let frame = 0, needsBase = false;
export function schedule(all = false) {
  needsBase ||= all;
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    if (!ed.nb) return;
    if (needsBase) renderBase();
    needsBase = false;
    renderLive();
  });
}

const setTransform = (ctx) => {
  const dpr = devicePixelRatio || 1;
  ctx.setTransform(dpr * ed.view.scale, 0, 0, dpr * ed.view.scale, dpr * ed.view.x, dpr * ed.view.y);
};
const clear = (ctx) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); setTransform(ctx); };

let ink, ictx;
const viewKey = () => [ed.view.x, ed.view.y, ed.view.scale, ink.width, ink.height].join();
const clearInk = () => clear(ictx);
const inkContext = () => { setTransform(ictx); return ictx; };

/* Mientras se desplaza o se amplía se mueve una imagen de la hoja: no se redibuja cada trazo. */
let snapshot = null, settle = null;
function takeSnapshot() {
  const width = Math.min(2200, Math.round(ed.page.w * ed.view.scale * (devicePixelRatio || 1)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round(width * ed.page.h / ed.page.w);
  const ctx = canvas.getContext('2d');
  ctx.scale(width / ed.page.w, width / ed.page.w);
  drawPage(ctx, ed.page);
  return canvas;
}
function moving() {
  ed.moving = true;
  clearTimeout(settle);
  settle = setTimeout(() => { ed.moving = false; schedule(true); }, 180);
}
export function drawNow() {
  if (!needsBase) renderLive(); else schedule();
}

/* La letra corregida fluye hasta su sitio, de izquierda a derecha. */
const MORPH_MS = 300, STAGGER_MS = 150;
let morph = null;
// Reparte n puntos a lo largo del trazo para interpolar sin que la tinta «resbale».
function resample(points, n) {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = at.at(-1);
  let j = 0;
  return Array.from({ length: n }, (_, k) => {
    const d = total * k / (n - 1);
    while (j < points.length - 2 && at[j + 1] < d) j++;
    const a = points[j], b = points[j + 1] || a;
    const t = at[j + 1] > at[j] ? (d - at[j]) / (at[j + 1] - at[j]) : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  });
}
function startMorph(changes) {
  const order = [...changes].sort((a, b) => a[0].points[0][0] - b[0].points[0][0]);
  const pairs = order.map(([from, to], i) => {
    const n = Math.max(2, from.points.length, to.points.length);
    return { to, a: resample(from.points, n), b: resample(to.points, n), delay: STAGGER_MS * i / Math.max(1, order.length - 1) };
  });
  morph = { pairs, page: ed.page.id, start: performance.now() };
  schedule(true);
}
function drawMorph(ctx) {
  const elapsed = performance.now() - morph.start;
  for (const { to, a, b, delay } of morph.pairs) {
    const t = Math.max(0, Math.min(1, (elapsed - delay) / MORPH_MS));
    const k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    drawItem(ctx, { ...to, points: a.map((p, i) => [p[0] + (b[i][0] - p[0]) * k, p[1] + (b[i][1] - p[1]) * k, p[2] + (b[i][2] - p[2]) * k]) }, ed.page);
  }
  if (elapsed < MORPH_MS + STAGGER_MS && morph.page === ed.page.id) schedule();
  else { morph = null; schedule(true); }
}

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const animate = (node, frames, duration = 260, easing = 'cubic-bezier(.2,.8,.2,1)') => (reduceMotion.matches ? null : node.animate(frames, { duration, easing }));

function renderBase() {
  clear(bctx);
  const { scale } = ed.view;
  const percent = Math.round(scale / fitScale() * 100) + '%';
  if (bar.zoom.textContent !== percent) bar.zoom.textContent = percent;
  bctx.save();
  bctx.shadowColor = '#0004';
  bctx.shadowBlur = 18;
  bctx.fillStyle = '#fff';
  bctx.fillRect(0, 0, ed.page.w, ed.page.h);
  bctx.restore();
  if (ed.moving && !ed.action && !ed.selection) {
    snapshot ||= takeSnapshot();
    bctx.drawImage(snapshot, 0, 0, ed.page.w, ed.page.h);
    return;
  }
  snapshot = null;
  let hidden = ed.action?.hidden || ed.selection?.hidden;
  if (morph?.page === ed.page.id) hidden = new Set([...(hidden || []), ...morph.pairs.map((p) => p.to)]);
  drawPage(bctx, ed.page, { hidden, alphaOf: audio.alphaOf(scale) });
}

// Limpiar solo lo que cambió: en un iPad la capa viva tiene casi cuatro millones de píxeles.
let lastArea = null;
function clearLive() {
  const area = morph ? null : tools.area();
  if (area && lastArea) {
    const k = ed.view.scale * (devicePixelRatio || 1), X = ed.view.x * (devicePixelRatio || 1), Y = ed.view.y * (devicePixelRatio || 1);
    const box = (a) => [Math.floor(a[0] * k + X) - 2, Math.floor(a[1] * k + Y) - 2, Math.ceil(a[2] * k + X) + 2, Math.ceil(a[3] * k + Y) + 2];
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    const now = box(area);
    lctx.clearRect(lastArea[0], lastArea[1], lastArea[2] - lastArea[0], lastArea[3] - lastArea[1]);
    lctx.clearRect(now[0], now[1], now[2] - now[0], now[3] - now[1]);
    lastArea = now;
    setTransform(lctx);
    return;
  }
  clear(lctx);
  lastArea = area && [0, 0, 0, 0];
}

function renderLive() {
  clearLive();
  if (morph) drawMorph(lctx);
  tools.drawOverlay(lctx);
}

/** Pinta un objeto nuevo encima sin rehacer toda la hoja. */
export function paintOnTop(draw) {
  setTransform(bctx);
  bctx.save();
  bctx.beginPath();
  bctx.rect(0, 0, ed.page.w, ed.page.h);
  bctx.clip();
  draw(bctx);
  bctx.restore();
}

/* ---------- Vista ---------- */

const clampScale = (s) => Math.min(8, Math.max(0.2, s));
export function clampView() {
  const w = stage.clientWidth, h = stage.clientHeight, m = 100;
  const v = ed.view;
  v.scale = clampScale(v.scale);
  v.x = Math.min(w - m, Math.max(m - ed.page.w * v.scale, v.x));
  v.y = Math.min(h - m, Math.max(m - ed.page.h * v.scale, v.y));
}
export function zoomAt(k, sx, sy, fromX = sx, fromY = sy) {
  const v = ed.view;
  k = clampScale(v.scale * k) / v.scale;
  v.scale *= k;
  v.x = sx - (fromX - v.x) * k;
  v.y = sy - (fromY - v.y) * k;
  ed.fitted = false;
  clampView();
  moving();
  tools.positionOverlays();
  schedule(true);
}
/* Movimiento de la hoja: por tiempo y no por fotogramas, así aprovecha los hercios que tenga la pantalla. */
let motion = 0;
export const stopGlide = () => { cancelAnimationFrame(motion); motion = 0; };
function glideTo(target, ms = 320) {
  stopGlide();
  const from = { ...ed.view }, start = performance.now(), page = ed.page;
  if (reduceMotion.matches) ms = 1;
  const tick = (now) => {
    if (!ed.nb || ed.page !== page) return stopGlide();
    const t = Math.min(1, Math.max(0, now - start) / ms), k = 1 - (1 - t) ** 4;
    for (const key of ['scale', 'x', 'y']) ed.view[key] = from[key] + (target[key] - from[key]) * k;
    moving();
    tools.positionOverlays();
    schedule(true);
    motion = t < 1 ? requestAnimationFrame(tick) : 0;
  };
  motion = requestAnimationFrame(tick);
}
/** Al soltar, la hoja sigue un poco y frena. Si estaba ajustada, vuelve a su centro. */
function glide(vx, vy, fitted) {
  stopGlide();
  const centre = (stage.clientWidth - ed.page.w * ed.view.scale) / 2;
  if (fitted) vx = 0;
  if (reduceMotion.matches || (Math.hypot(vx, vy) < 0.05 && !(fitted && Math.abs(ed.view.x - centre) > 1))) { if (fitted) { ed.view.x = centre; schedule(true); } return; }
  let last = performance.now();
  const page = ed.page;
  const tick = (now) => {
    if (!ed.nb || ed.page !== page) return stopGlide();
    const dt = Math.min(40, Math.max(0, now - last));
    last = now;
    const y = ed.view.y, x = ed.view.x;
    ed.view.x += vx * dt;
    ed.view.y += vy * dt;
    if (fitted) ed.view.x = centre + (ed.view.x - centre) * Math.exp(-dt / 70);
    clampView();
    if (Math.abs(ed.view.y - y) < 0.01) vy = 0;
    const slow = Math.exp(-dt / 325);
    vx *= slow; vy *= slow;
    moving();
    tools.positionOverlays();
    schedule(true);
    const home = !fitted || Math.abs(ed.view.x - centre) < 0.5;
    if (Math.hypot(vx, vy) > 0.02 || !home) motion = requestAnimationFrame(tick);
    else { if (fitted) ed.view.x = centre; motion = 0; }
  };
  motion = requestAnimationFrame(tick);
}

const fitScale = () => clampScale(Math.min((stage.clientWidth - 24) / ed.page.w, 1.6));
export function fit(smooth = false) {
  const scale = fitScale();
  const target = { scale, x: (stage.clientWidth - ed.page.w * scale) / 2, y: 12 };
  if (smooth === true) glideTo(target); else { stopGlide(); Object.assign(ed.view, target); }
  ed.fitted = true;
  tools.positionOverlays();
  schedule(true);
}
function resize() {
  if (!ed.nb) return;
  const dpr = devicePixelRatio || 1;
  for (const c of [base, ink, live]) {
    c.width = Math.round(stage.clientWidth * dpr);
    c.height = Math.round(stage.clientHeight * dpr);
  }
  if (ed.fitted) fit(); else clampView();
  renderBase();
  renderLive();
}

/* ---------- Historial y guardado ---------- */

export function touch(page = ed.page) {
  db.saveSoon('pages', page);
  ed.nb.updated = Date.now();
  db.saveSoon('notebooks', ed.nb);
}

/** Toda modificación de una hoja pasa por aquí. Los objetos nunca se mutan. */
export function commit(items, { repaint = true, page = ed.page } = {}) {
  const h = stacks(page);
  h.undo.push(page.items);
  if (h.undo.length > 100) h.undo.shift();
  h.redo = [];
  page.items = items;
  touch(page);
  syncState();
  schedule(repaint);
}

function step(from, to) {
  if (ed.action) return;
  tools.finishText();
  tools.dropPending();
  morph = null;
  const h = stacks();
  if (!h[from].length) return;
  ed.selection = null;
  h[to].push(ed.page.items);
  ed.page.items = h[from].pop();
  touch();
  tools.positionOverlays();
  syncBar();
  schedule(true);
}
export const undo = () => step('undo', 'redo');
export const redo = () => step('redo', 'undo');

/* ---------- Hojas ---------- */

// Copia de lo que se ve, para pasarla como una hoja de verdad.
function photo() {
  if (!base.width) return null;
  const c = el('canvas', { class: 'turning', width: base.width, height: base.height });
  const ctx = c.getContext('2d');
  ctx.drawImage(base, 0, 0);
  ctx.drawImage(ink, 0, 0);
  c.edge = Math.max(0, ed.view.x);
  return c;
}
function turnPage(old, forward) {
  stage.querySelectorAll('.turning').forEach((n) => n.remove());
  const sheet = forward ? old : base;
  stage.classList.add('turn');
  if (forward) stage.append(old); else stage.prepend(old);
  sheet.style.transformOrigin = `${forward ? old.edge : Math.max(0, ed.view.x)}px 40%`;
  const up = { transform: 'rotateY(-104deg) skewY(-3deg)', filter: 'brightness(.72)' }, flat = { transform: 'none', filter: 'none' };
  const run = animate(sheet, forward ? [flat, up] : [up, flat], 480, forward ? 'cubic-bezier(.45,.05,.55,.95)' : 'cubic-bezier(.2,.75,.25,1)');
  const end = () => { old.remove(); if (!stage.querySelector('.turning')) stage.classList.remove('turn'); };
  if (run) run.onfinish = run.oncancel = end; else end();
}

export function showPage(i, { keepView = false } = {}) {
  tools.reset();
  morph = null;
  const before = ed.index;
  const turned = reduceMotion.matches || before === i ? null : photo();
  ed.index = Math.max(0, Math.min(ed.pages.length - 1, i));
  ed.nb.lastPage = ed.index;
  db.saveSoon('notebooks', ed.nb);
  syncBar();
  if (keepView) schedule(true); else fit();
  if (turned && ed.index !== before) turnPage(turned, ed.index > before);
  preload(ed.page).then(() => schedule(true));
}

/* ---------- Diario ---------- */

/** Añade una hoja suelta con la fecha que se pida y la abre. */
function addDay(date = today()) {
  const page = dated(ed.nb, ed.pages, ed.page, date), at = placeFor(ed.pages, date);
  insertPage(page, at);
  showPage(at);
}
function openDay(date) {
  const at = ed.pages.findIndex((p) => p.date === date);
  if (at >= 0) showPage(at); else addDay(date);
}
/** Cambia el día de una hoja y la lleva a su sitio. */
async function changeDate(page = ed.page) {
  const date = await dateDialog(page.date || today());
  if (!date || date === page.date || !ed.nb) return;
  const current = ed.page;
  const before = { date: page.date, cont: page.cont, at: ed.pages.indexOf(page) };
  const put = (next, at) => {
    const from = ed.pages.indexOf(page);
    if (from < 0) return;
    for (const list of [ed.pages, ed.nb.pageIds]) list.splice(from, 1);
    Object.assign(page, next);
    at ??= placeFor(ed.pages, page.date);
    ed.pages.splice(at, 0, page);
    ed.nb.pageIds.splice(at, 0, page.id);
    ed.index = ed.nb.lastPage = Math.max(0, ed.pages.indexOf(current));
    touch(page);
    syncBar();
    schedule(true);
  };
  // Con algo escrito, el encabezado no cambia de tamaño para no tapar la tinta.
  put({ date, cont: page.items.length ? page.cont : ed.pages.some((p) => p !== page && p.date === date) || undefined });
  toast(`Ahora es del ${shortDate(date)}`, 'Deshacer', () => ed.nb && put({ date: before.date, cont: before.cont }, before.at));
}
const openMood = (anchor) => {
  const page = ed.page;
  moodPanel(anchor, () => page, (change) => { Object.assign(page, change); touch(page); schedule(true); });
};
async function openCalendar() {
  const date = await calendarDialog(ed.pages, ed.page.date);
  if (date && ed.nb) openDay(date);
}
/** Si hoy aún no tiene hoja, la ofrece sin interrumpir. */
export function offerToday() {
  if (isDiary(ed.nb) && !ed.reading && !ed.pages.some((p) => p.date === today())) toast('Hoy aún no tiene hoja', 'Añadirla', () => isDiary(ed.nb) && addDay());
}

function insertPage(page, at) {
  ed.pages.splice(at, 0, page);
  ed.nb.pageIds.splice(at, 0, page.id);
  touch(page);
}
export function addPage(at = ed.index + 1) {
  if (isNote(ed.nb)) return onNewNote(ed.nb.folderId); // otra hoja suelta, en la misma carpeta
  if (isDiary(ed.nb)) return addDay(); // siempre con la fecha de hoy
  insertPage(blankLike(ed.nb, ed.page), at);
  showPage(at);
}
export const nextPage = () => {
  if (ed.index < ed.pages.length - 1) showPage(ed.index + 1);
  else if (!ed.reading && !isNote(ed.nb)) addPage();
};

async function deletePage(i) {
  if (ed.pages.length === 1) return toast('El cuaderno necesita al menos una hoja.');
  if (!await confirmAction('Eliminar hoja', `La hoja ${i + 1} no se podrá recuperar.`)) return;
  await db.flush();
  const [page] = ed.pages.splice(i, 1);
  ed.nb.pageIds.splice(i, 1);
  history.delete(page.id);
  db.forget('pages', page.id);
  await db.del('pages', page.id);
  touch(ed.pages[0]);
  showPage(Math.min(ed.index, ed.pages.length - 1));
}

function movePage(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= ed.pages.length) return;
  for (const list of [ed.pages, ed.nb.pageIds]) [list[i], list[j]] = [list[j], list[i]];
  if (ed.index === i) ed.index = j; else if (ed.index === j) ed.index = i;
  touch(ed.pages[j]);
  syncBar();
}

function pagesDialog(view = 'all') {
  const grid = el('div', { class: 'thumbs' });
  const tabs = el('div', { class: 'seg' });
  const go = (i) => { grid.closest('dialog').close_(null); showPage(i); };
  const rename = async (p, i) => {
    const title = await ask('Título de la hoja ' + (i + 1), p.title || '');
    if (title === null) return;
    p.title = title;
    touch(p);
    draw();
  };
  const draw = () => {
    tabs.replaceChildren(...[['all', 'Todas'], ['marked', 'Marcadas'], ['index', 'Índice']].map(([key, label]) =>
      el('button', { class: view === key ? 'active' : '', onclick: () => { view = key; draw(); } }, label)));
    grid.classList.toggle('index', view === 'index');
    if (view === 'index') {
      const titled = ed.pages.map((p, i) => [p, i]).filter(([p]) => p.title);
      grid.replaceChildren(...(titled.length
        ? titled.map(([p, i]) => el('button', { class: 'index-row', onclick: () => go(i) }, el('strong', {}, p.title), el('span', {}, String(i + 1))))
        : [el('p', { class: 'note' }, 'Ponle título a una hoja desde ⋯ y aparecerá aquí como índice del cuaderno.')]));
      return;
    }
    grid.replaceChildren(...ed.pages.map((p, i) => {
      if (view === 'marked' && !p.bookmark) return null;
      const holder = el('button', { class: 'thumb', 'aria-label': 'Ir a la hoja ' + (i + 1), style: `aspect-ratio:${p.w}/${p.h}`, onclick: () => go(i) });
      pageCanvas(p, 260).then((c) => holder.append(c));
      return el('figure', { class: i === ed.index ? 'current' : '' }, holder,
        el('figcaption', {},
          el('span', {}, p.date ? shortDate(p.date) : `${i + 1}`, p.bookmark && el('i', { class: 'mark', html: icon('bookmark') }), p.title && el('small', {}, p.title)),
          iconButton('more', 'Opciones de hoja', (e) => menu(e.currentTarget, [
            p.date && { icon: 'calendar', label: 'Cambiar fecha', run: () => changeDate(p).then(draw) },
            { icon: 'text', label: 'Poner título', run: () => rename(p, i) },
            { icon: 'plus', label: 'Añadir hoja después', run: () => { addPage(i + 1); draw(); } },
            { icon: 'copy', label: 'Duplicar', run: () => { insertPage({ ...p, id: db.uid() }, i + 1); showPage(i + 1); draw(); } },
            { icon: 'back', label: 'Mover antes', run: () => { movePage(i, -1); draw(); } },
            { icon: 'next', label: 'Mover después', run: () => { movePage(i, 1); draw(); } },
            { icon: 'bookmark', label: p.bookmark ? 'Quitar marcador' : 'Marcar', run: () => { p.bookmark = !p.bookmark; touch(p); draw(); } },
            { icon: 'trash', label: 'Eliminar', danger: true, run: () => deletePage(i).then(draw) },
          ]))));
    }).filter(Boolean));
    if (view === 'all') grid.append(el('figure', {}, el('button', { class: 'thumb add', 'aria-label': 'Añadir hoja al final', html: icon('plus'), onclick: () => { addPage(ed.pages.length); draw(); } })));
    else if (!grid.children.length) grid.append(el('p', { class: 'note' }, 'No hay hojas marcadas.'));
  };
  draw();
  modal({ title: 'Hojas', wide: true, body: el('div', { class: 'stack' }, tabs, grid) });
}

async function templateDialog() {
  const page = ed.page;
  let template = page.template;
  const paper = el('div', { class: 'seg' });
  let paperColor = page.paperColor;
  const draft = () => ({ template, paperColor });
  const gap = spacingControl(draft, () => {}, drawPaper, spacingOf(page));
  const picker = templatePicker(TEMPLATES, () => paperColor, template, (v) => { template = v; gap.draw(); }, drawPaper);
  const drawSeg = () => paper.replaceChildren(...[['white', 'Blanco'], ['cream', 'Crema'], ['black', 'Negro']].map(([key, label]) =>
    el('button', { class: key === paperColor ? 'active' : '', onclick: () => { paperColor = key; drawSeg(); picker.draw(); gap.draw(); } }, label)));
  drawSeg();
  const scope = await modal({
    title: 'Papel y renglones', wide: true, body: el('div', { class: 'stack' }, paper, picker.node, gap.node),
    actions: [!isNote(ed.nb) && { label: 'Todas las hojas', value: 'all' }, { label: isNote(ed.nb) ? 'Guardar' : 'Esta hoja', value: 'one', kind: 'primary' }].filter(Boolean),
  });
  if (!scope) return;
  for (const p of scope === 'all' ? ed.pages : [page]) {
    if (p.pdf) continue;
    Object.assign(p, { template, paperColor, spacing: gap.value() });
    touch(p);
  }
  if (isNote(ed.nb)) { settings.sheet = { template, paperColor, spacing: gap.value() }; saveSettings(); } // la próxima hoja suelta sale igual
  syncBar();
  schedule(true);
}

/* ---------- Capas ---------- */

const LAYERS = ['Capa 1', 'Capa 2', 'Capa 3'];
function layersDialog() {
  const rows = el('div', { class: 'box' });
  const draw = () => rows.replaceChildren(...LAYERS.map((name, n) => {
    const hidden = ed.page.hiddenLayers?.includes(n);
    const count = ed.page.items.filter((i) => (i.layer || 0) === n).length;
    return el('div', { class: 'layer' + (ed.layer === n ? ' active' : '') },
      el('button', { class: 'layer-name', onclick: () => {
        ed.layer = n;
        if (hidden) toggle(n);
        update();
      } }, el('strong', {}, name), el('small', {}, ed.layer === n ? 'Escribes aquí' : count ? `${count} ${count === 1 ? 'objeto' : 'objetos'}` : 'Vacía')),
      iconButton(hidden ? 'hide' : 'eye', hidden ? 'Mostrar' : 'Ocultar', () => {
        if (!hidden && ed.layer === n) return toast('Elige antes otra capa para escribir.');
        toggle(n);
        update();
      }));
  }).reverse());
  const toggle = (n) => {
    const now = new Set(ed.page.hiddenLayers || []);
    if (!now.delete(n)) now.add(n);
    ed.page.hiddenLayers = [...now];
    tools.select([]);
    touch();
  };
  const update = () => { draw(); syncState(); schedule(true); };
  draw();
  modal({ title: 'Capas', body: el('div', { class: 'stack' }, el('p', { class: 'note' }, 'Separa, por ejemplo, los apuntes de las respuestas, y oculta lo que no quieras ver.'), rows) });
}

/* ---------- Elementos y texto con tu letra ---------- */

/** Coloca objetos nuevos en el centro de lo que se ve y los deja seleccionados. */
function place(items) {
  const at = [(stage.clientWidth / 2 - ed.view.x) / ed.view.scale, (stage.clientHeight / 2 - ed.view.y) / ed.view.scale];
  const b = items.map(bbox);
  const w = Math.max(...b.map((i) => i.x + i.w)), h = Math.max(...b.map((i) => i.y + i.h));
  const dx = Math.max(10, Math.min(ed.page.w - w - 10, at[0] - w / 2)), dy = Math.max(10, Math.min(ed.page.h - h - 10, at[1] - h / 2));
  const fresh = items.map((i) => ({ ...transform(i, { dx, dy }), ts: Date.now(), layer: ed.layer || undefined }));
  commit([...ed.page.items, ...fresh]);
  setTool('lasso');
  tools.select(fresh);
  preload(ed.page).then(() => schedule(true));
}
export async function insertElement() {
  const items = await elementsDialog();
  if (items && ed.nb) place(items);
}

async function writeFromText() {
  const { text, style } = await askText(settings.handwriting.style) || {};
  if (!text || !ed.nb) return;
  const spacing = spacingOf(ed.page);
  const ruled = ['lines', 'narrow'].includes(ed.page.template) && !ed.page.pdf;
  // Empieza debajo de lo último escrito, apoyado en el renglón.
  const end = Math.max(headOf(ed.page), ...visibleItems(ed.page).map((i) => { const b = bbox(i); return b.y + b.h; }));
  const first = 100 + Math.max(1, Math.ceil((end - 100) / spacing) + (end ? 1 : 0)) * spacing - (ruled ? 2 : 0);
  if (first > ed.page.h - 30) return toast('No queda espacio en esta hoja. Añade una y prueba otra vez.');
  const { strokes, missing, rest } = writeText(text, { first, spacing, bottom: ed.page.h - 30, pen: settings.pen, style });
  if (!strokes.length) return toast('Ese texto no tiene letras que se puedan escribir.');
  if (ed.layer) strokes.forEach((s) => { s.layer = ed.layer; });
  commit([...ed.page.items, ...strokes]);
  setTool('lasso');
  tools.select(strokes);
  if (rest) toast('No cupo todo el texto en la hoja.');
  else if (missing.size) toast('Sin escribir: ' + [...missing].join(' '));
}

async function addImage() {
  const file = await pickFile('image/*');
  if (!file) return;
  try {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    // Se reduce antes de guardar para no llenar el almacenamiento.
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = img.width * k;
    canvas.height = img.height * k;
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const png = file.type === 'image/png';
    const blob = await new Promise((r) => canvas.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.9));
    const asset = { id: db.uid(), blob };
    await db.put('assets', asset);
    const w = Math.min(600, canvas.width), h = w * canvas.height / canvas.width;
    const cy = (stage.clientHeight / 2 - ed.view.y) / ed.view.scale;
    const item = { t: 'image', layer: ed.layer || undefined, asset: asset.id, x: (ed.page.w - w) / 2, y: Math.max(20, Math.min(ed.page.h - h - 20, cy - h / 2)), w, h };
    commit([...ed.page.items, item]);
    setTool('lasso');
    tools.select([item]);
    await preload(ed.page);
    schedule(true);
  } catch {
    toast('No se pudo abrir la imagen.');
  }
}

/* ---------- Barra ---------- */

let previousTool = 'eraser';
const SHORTCUTS = { p: 'pen', h: 'highlighter', e: 'eraser', l: 'lasso', f: 'shape', t: 'text', n: 'sticky' };
/** Herramienta a la que lleva el cambio rápido. */
function swapTarget() {
  const back = previousTool === settings.tool || previousTool === 'image' ? 'pen' : previousTool;
  if (settings.swap.what === 'last') return back === settings.tool ? 'eraser' : back;
  return settings.tool === 'eraser' ? back : 'eraser';
}
export function swapTool() {
  setTool(swapTarget());
  toast(TOOL_LIST.find(([id]) => id === settings.tool)[1]);
}
export function setTool(tool) {
  if (tool === 'image') return addImage();
  if (tool !== settings.tool) previousTool = settings.tool;
  tools.reset();
  settings.tool = tool;
  saveSettings();
  syncBar();
  schedule(true);
}

/** Botón flotante para la otra mano: un toque cambia; mientras se mantiene, el lápiz borra; arrastrándolo se mueve. */
function swapButton() {
  const o = settings.swap;
  let start = null, timer = null, held = null;
  const put = () => { b.style.top = `clamp(8px, ${o.y * 100}%, calc(100% - 140px))`; b.style.left = o.side === 'left' ? '10px' : 'auto'; b.style.right = o.side === 'right' ? '10px' : 'auto'; };
  const back = (tool) => { if (!ed.nb) return; if (ed.action) setTimeout(() => back(tool), 50); else { setTool(tool); b.classList.remove('held'); } }; // sin cortar el trazo
  const b = el('button', { class: 'swap', title: 'Cambio rápido: toca para cambiar, mantén para borrar' });
  b.onpointerdown = (e) => {
    e.preventDefault();
    if (held) return;
    b.setPointerCapture(e.pointerId);
    start = { x: e.clientX, y: e.clientY, moved: false };
    timer = setTimeout(() => {
      if (ed.action) return;
      held = settings.tool;
      b.classList.add('held');
      setTool(held === 'eraser' ? swapTarget() : 'eraser');
    }, 180);
  };
  b.onpointermove = (e) => {
    if (!start || held) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 12) return;
    start.moved = true;
    clearTimeout(timer);
    b.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const end = (e) => {
    clearTimeout(timer);
    if (!start) return;
    const { moved } = start, area = b.parentElement.getBoundingClientRect(), r = b.getBoundingClientRect();
    start = null;
    if (moved) {
      o.side = r.left + r.width / 2 < area.left + area.width / 2 ? 'left' : 'right';
      o.y = Math.max(0, (r.top - area.top) / area.height);
      saveSettings();
      b.style.transform = '';
      put();
      const now = b.getBoundingClientRect();
      animate(b, [{ transform: `translate(${r.left - now.left}px, ${r.top - now.top}px)` }, { transform: 'none' }], 320);
    } else if (held) { back(held); held = null; } else if (e.type === 'pointerup' && !ed.action) {
      const s = stage.getBoundingClientRect();
      tools.swap(r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top);
    }
  };
  b.onpointerup = b.onpointercancel = end;
  b.onclick = (e) => { if (!e.detail) swapTool(); }; // teclado
  put();
  return b;
}

const bar = {};
const refreshTool = () => { syncBar(); schedule(); };
const openPanel = (anchor) => popover(anchor, (redraw) => panelOptions(() => { refreshTool(); redraw(); }));
let shownTool;
function syncState() {
  if (!ed.nb) return;
  // Nunca se escribe en una capa que esta hoja tiene oculta.
  const off = ed.page.hiddenLayers || [];
  if (off.includes(ed.layer)) ed.layer = LAYERS.findIndex((_, n) => !off.includes(n));
  for (const [id, b] of Object.entries(bar.tools)) b.classList.toggle('active', id === settings.tool);
  bar.ruler.classList.toggle('active', Boolean(ed.ruler));
  root.classList.toggle('reading', ed.reading);
  bar.mode.innerHTML = icon(ed.reading ? 'pen' : 'eye');
  bar.mode.title = ed.reading ? 'Editar' : 'Modo lectura';
  bar.mode.setAttribute('aria-label', bar.mode.title);
  bar.undo.disabled = !stacks().undo.length;
  bar.redo.disabled = !stacks().redo.length;
  const to = settings.swap.what === 'wheel' ? 'palette' : swapTarget();
  bar.swap.hidden = !settings.swap.button || ed.reading;
  bar.swap.className = `swap tool tool-${to}` + (bar.swap.classList.contains('held') ? ' held' : '');
  bar.swap.innerHTML = icon(to);
  bar.swap.setAttribute('aria-label', settings.swap.what === 'wheel' ? 'Abrir la rueda de herramientas' : 'Cambiar a ' + TOOL_LIST.find(([id]) => id === to)[1]);
  const diary = isDiary(ed.nb);
  root.classList.toggle('diary', diary);
  root.classList.toggle('note', isNote(ed.nb));
  bar.label.textContent = diary && ed.page.date ? shortDate(ed.page.date) : `${ed.index + 1} / ${ed.pages.length}`;
  bar.prev.disabled = ed.index === 0;
  bar.layer.hidden = !ed.layer && !ed.page.hiddenLayers?.length;
  bar.layer.textContent = LAYERS[ed.layer];
}
export function syncBar() {
  if (!ed.nb) return;
  syncState();
  bar.options.replaceChildren(...quickOptions(refreshTool, openPanel));
  if (shownTool && shownTool !== settings.tool) slidePill(bar.tools[shownTool], bar.tools[settings.tool]);
  if (shownTool !== settings.tool) animate(bar.options, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], 220);
  shownTool = settings.tool;
}

// El color de la herramienta activa viaja de un botón a otro.
function slidePill(from, to) {
  const row = to?.parentElement;
  if (!from || !row || reduceMotion.matches) return;
  const a = from.querySelector('i'), b = to.querySelector('i');
  const at = (n) => { const r = n.getBoundingClientRect(), o = row.getBoundingClientRect(); return [r.left - o.left + row.scrollLeft, r.top - o.top, r.width, r.height]; };
  const [x0] = at(a), [x1, y, w, h] = at(b);
  const pill = el('span', { class: 'pill', style: `left:${x1}px;top:${y}px;width:${w}px;height:${h}px;background:${getComputedStyle(to).getPropertyValue('--tc')}` });
  row.append(pill);
  b.classList.add('landing');
  const reachX = x0 - x1, run = pill.animate([{ transform: `translateX(${reachX}px)` }, { transform: `translateX(${reachX * 0.35}px) scaleX(${1 + Math.min(0.9, Math.abs(reachX) / 180)})`, offset: 0.4 }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.3,.9,.3,1)' });
  run.onfinish = run.oncancel = () => { pill.remove(); b.classList.remove('landing'); };
}

function build() {
  bar.tools = {};
  const toolButtons = TOOL_LIST.map(([id, label, short]) => (bar.tools[id] = toolButton(id, short, label, (e) => (id === settings.tool ? openPanel(e.currentTarget) : setTool(id)), 'tool tool-' + id)));
  bar.ruler = toolButton('ruler', 'Regla', 'Regla', () => { tools.toggleRuler(); syncBar(); }, 'tool tool-ruler');
  bar.undo = iconButton('undo', 'Deshacer', undo);
  bar.redo = iconButton('redo', 'Rehacer', redo);
  bar.prev = iconButton('back', 'Hoja anterior', () => showPage(ed.index - 1));
  bar.label = el('button', { class: 'page-label', title: 'Ver hojas', onclick: () => pagesDialog() });
  bar.options = el('div', { class: 'options' });
  bar.layer = el('button', { class: 'zoom-label', title: 'Capas', hidden: true, onclick: layersDialog });
  bar.tabs = el('nav', { class: 'tabs', 'aria-label': 'Cuadernos abiertos' });
  bar.zoom = el('button', { class: 'zoom-label', title: 'Ajustar a la pantalla', 'aria-label': 'Ajustar a la pantalla', onclick: () => fit(true) });
  bar.title = el('button', {
    class: 'title', title: 'Cambiar nombre', onclick: async () => {
      const name = await ask(isNote(ed.nb) ? 'Nombre de la hoja' : 'Nombre del cuaderno', ed.nb.title);
      if (!name) return;
      ed.nb.title = bar.title.textContent = name;
      syncTabs();
      ed.nb.updated = Date.now();
      db.saveSoon('notebooks', ed.nb);
    },
  });
  bar.audio = audio.button;
  bar.mode = iconButton('eye', 'Modo lectura', () => { tools.reset(); ed.reading = !ed.reading; syncBar(); schedule(true); });

  bar.swap = swapButton();

  const more = iconButton('more', 'Más opciones', (e) => menu(e.currentTarget, [
    { icon: 'book', label: 'Papel y renglones', run: templateDialog },
    ed.page.date && { icon: 'calendar', label: 'Cambiar fecha de la hoja', run: () => changeDate() },
    { icon: 'letter', label: 'Pasar texto a escritura', run: writeFromText },
    { icon: 'star', label: 'Elementos y pegatinas', run: insertElement },
    { icon: 'layers', label: 'Capas', run: layersDialog },
    { icon: 'cards', label: 'Tarjetas de estudio', run: () => cardsDialog(ed.nb) },
    { icon: 'finger', label: settings.finger ? 'No dibujar con el dedo' : 'Dibujar con el dedo', run: () => { settings.finger = !settings.finger; saveSettings(); toast(settings.finger ? 'El dedo dibuja' : 'El dedo solo mueve la hoja'); } },
    { icon: 'bookmark', label: ed.page.bookmark ? 'Quitar marcador' : 'Marcar esta hoja', run: () => { ed.page.bookmark = !ed.page.bookmark; touch(); toast(ed.page.bookmark ? 'Hoja marcada' : 'Marcador quitado'); } },
    { icon: 'image', label: 'Exportar hoja como imagen', run: () => exportPng(ed.nb, ed.page, ed.index) },
    { icon: 'share', label: isNote(ed.nb) ? 'Exportar en PDF' : 'Exportar cuaderno en PDF', run: () => exportPdf(ed.nb, ed.pages) },
    { icon: 'mic', label: 'Grabaciones', run: () => audio.list() },
    { icon: 'gear', label: 'Ajustes y tu letra', run: () => onSettings() },
    { icon: 'eraser', label: 'Borrar toda la hoja', danger: true, run: () => { tools.reset(); commit([]); toast('Hoja borrada', 'Deshacer', undo); } },
  ]));

  base = el('canvas');
  ink = el('canvas');
  live = el('canvas');
  stage = el('main', { class: 'stage' }, base, ink, live);
  ictx = ink.getContext('2d', { desynchronized: true });
  bctx = base.getContext('2d');
  lctx = live.getContext('2d', { desynchronized: true });

  root.replaceChildren(
    el('header', { class: 'topbar' },
      iconButton('back', 'Volver a mis apuntes', () => onExit()),
      bar.title,
      el('div', { class: 'group' }, bar.undo, bar.redo, bar.audio, bar.mode,
        iconButton('smile', 'Ánimo e ideas', (e) => openMood(e.currentTarget), 'for-diary'), iconButton('calendar', 'Calendario', openCalendar, 'for-diary'),
        iconButton('pages', 'Hojas', () => pagesDialog(), 'all-pages'), iconButton('plus', 'Añadir hoja', () => addPage(), 'add-page'), more)),
    bar.tabs,
    el('div', { class: 'toolrow' },
      el('div', { class: 'tools' }, toolButtons, el('span', { class: 'sep' }), bar.ruler),
      bar.options),
    el('div', { class: 'workspace' },
      stage, bar.swap,
      el('nav', { class: 'pager' }, bar.layer, bar.prev, bar.label, iconButton('next', 'Hoja siguiente (o nueva)', nextPage), bar.zoom),
      audio.player));
}

export function initEditor(node, exit, change, openSettings, newNote) {
  onNewNote = newNote;
  onSettings = openSettings;
  root = node;
  onExit = exit;
  onSwitch = change;
  audio = createAudio(ed, { schedule, syncBar, showPage });
  build();
  tools = createTools(ed, { stage, schedule, commit, undo, redo, zoomAt, clampView, fit, glide, stopGlide, swapBack: () => setTool(previousTool === settings.tool ? 'pen' : previousTool), showPage, nextPage, syncBar, paintOnTop, setTool, touch, changeDate, drawNow, morph: startMorph, swapTool, viewKey, clearInk, inkContext });
  new ResizeObserver(resize).observe(stage);
  onAssetReady(() => { if (ed.nb) schedule(true); });
  addEventListener('keydown', (e) => {
    if (!ed.nb || e.target.matches('input, textarea') || document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if ((e.metaKey || e.ctrlKey) && key === 'y') { e.preventDefault(); redo(); }
    else if (key === 'delete' || key === 'backspace') tools.deleteSelection();
    else if (!e.metaKey && !e.ctrlKey && !e.altKey && !ed.reading && SHORTCUTS[key]) setTool(SHORTCUTS[key]);
  });
}

/* ---------- Pestañas ---------- */

const MAX_TABS = 6;
async function syncTabs() {
  const ids = settings.tabs.includes(ed.nb.id) ? settings.tabs : [...settings.tabs, ed.nb.id].slice(-MAX_TABS);
  const books = (await Promise.all(ids.map((id) => (id === ed.nb.id ? ed.nb : db.get('notebooks', id))))).filter((n) => n && !n.trashed);
  settings.tabs = books.map((n) => n.id);
  saveSettings();
  bar.tabs.hidden = books.length < 2;
  bar.tabs.replaceChildren(...books.map((n) => el('div', { class: 'tab' + (n.id === ed.nb.id ? ' active' : ''), style: `--nb:${n.cover.color}` },
    el('button', { class: 'tab-name', onclick: () => n.id !== ed.nb?.id && onSwitch(n.id) }, n.title),
    el('button', { class: 'tab-close', 'aria-label': 'Cerrar ' + n.title, onclick: () => {
      settings.tabs = settings.tabs.filter((id) => id !== n.id);
      saveSettings();
      if (n.id === ed.nb?.id) onSwitch(settings.tabs.at(-1)); else syncTabs();
    } }, '×'))));
  bar.tabs.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Dónde está la hoja en la pantalla. */
export const pageRect = () => {
  const s = stage.getBoundingClientRect(), v = ed.view;
  return { left: s.left + v.x, top: s.top + v.y, width: ed.page.w * v.scale, height: ed.page.h * v.scale };
};

export async function openEditor(id, pageId) {
  const nb = await db.get('notebooks', id);
  if (!nb) return false;
  const pages = (await Promise.all(nb.pageIds.map((p) => db.get('pages', p)))).filter(Boolean);
  if (!pages.length) pages.push({ id: db.uid(), nbId: id, w: 1000, h: 1414, template: 'lines', paperColor: 'white', items: [] });
  nb.pageIds = pages.map((p) => p.id);
  nb.recordings ||= [];
  const asked = pages.findIndex((p) => p.id === pageId);
  Object.assign(ed, { nb, pages, layer: 0, index: asked >= 0 ? asked : Math.min(nb.lastPage || 0, pages.length - 1), selection: null, action: null, ruler: null, fitted: true,
    // En un celular se abre para repasar; con un toque se pasa a editar.
    reading: Math.min(screen.width, screen.height) < 600 });
  if (isDiary(nb)) pages.forEach((p) => { p.date ||= today(); p.tint = nb.cover.color; });
  bar.title.textContent = nb.title;
  root.style.setProperty('--nb', nb.cover.color);
  await syncTabs();
  syncBar();
  await new Promise(requestAnimationFrame); // espera a que la pantalla tenga tamaño
  resize();
  showPage(ed.index);
  offerToday();
  if (settings.handwriting.smooth && settings.handwriting.style !== 'none') setTimeout(warmUp, 600);
  return true;
}

export async function closeEditor() {
  if (!ed.nb) return;
  tools.reset();
  await tools.settled(); // la última palabra puede estar corrigiéndose
  await audio.stop();
  if (isDiary(ed.nb)) { ed.nb.diary = stats(ed.pages); db.saveSoon('notebooks', ed.nb); }
  await db.flush();
  history.clear();
  ed.nb = null;
  ed.pages = [];
}
