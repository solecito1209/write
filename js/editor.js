// Editor de un cuaderno: vista, historial, hojas y barra de herramientas.
import * as db from './db.js';
import { el, icon, iconButton, popover, toolButton, ask, menu, modal, confirmAction, toast, pickFile, spacingControl, switchRow, templatePicker } from './ui.js';
import { TEMPLATES, drawPage, drawPaper, drawItem, spacingOf, pageCanvas, onAssetReady, preload, bbox, transform, visibleItems } from './render.js';
import { settings, saveSettings } from './settings.js';
import { exportPng, exportPdf } from './files.js';
import { createTools, TOOL_LIST, quickOptions, panelOptions } from './tools.js';
import { createAudio } from './audio.js';
import { askText, teachDialog, writeText } from './myletters.js';
import { elementsDialog } from './elements.js';
import { cardsDialog } from './cards.js';

export const ed = {
  nb: null, pages: [], index: 0,
  view: { scale: 1, x: 0, y: 0 }, fitted: true,
  layer: 0, reading: false, action: null, selection: null, clipboard: [], ruler: null, laser: [],
  get page() { return this.pages[this.index]; },
};

let onSwitch, root, stage, base, live, bctx, lctx, onExit, tools, audio;
const history = new Map(); // id de hoja -> { undo: [], redo: [] }
const stacks = () => {
  if (!history.has(ed.page.id)) history.set(ed.page.id, { undo: [], redo: [] });
  return history.get(ed.page.id);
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
const animate = (node, frames, duration = 260) => {
  if (!reduceMotion.matches) node.animate(frames, { duration, easing: 'cubic-bezier(.2,.8,.2,1)' });
};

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

function renderLive() {
  clear(lctx);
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
const fitScale = () => clampScale(Math.min((stage.clientWidth - 24) / ed.page.w, 1.6));
export function fit() {
  const w = stage.clientWidth;
  ed.view.scale = fitScale();
  ed.view.x = (w - ed.page.w * ed.view.scale) / 2;
  ed.view.y = 12;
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
export function commit(items, { repaint = true } = {}) {
  const h = stacks();
  h.undo.push(ed.page.items);
  if (h.undo.length > 100) h.undo.shift();
  h.redo = [];
  ed.page.items = items;
  touch();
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

export function showPage(i, { keepView = false } = {}) {
  tools.reset();
  morph = null;
  const before = ed.index;
  ed.index = Math.max(0, Math.min(ed.pages.length - 1, i));
  ed.nb.lastPage = ed.index;
  db.saveSoon('notebooks', ed.nb);
  syncBar();
  if (keepView) schedule(true); else fit();
  if (ed.index !== before) {
    const from = ed.index > before ? 70 : -70;
    animate(stage, [{ opacity: 0, transform: `translateX(${from}px)` }, { opacity: 1, transform: 'none' }]);
  }
  preload(ed.page).then(() => schedule(true));
}

const blankLike = (p) => ({
  id: db.uid(), nbId: ed.nb.id, w: 1000, h: 1414,
  template: p.pdf ? 'blank' : p.template, paperColor: p.paperColor, spacing: p.spacing, items: [],
});

function insertPage(page, at) {
  ed.pages.splice(at, 0, page);
  ed.nb.pageIds.splice(at, 0, page.id);
  touch(page);
}
export function addPage(at = ed.index + 1) {
  insertPage(blankLike(ed.page), at);
  showPage(at);
}
export const nextPage = () => {
  if (ed.index < ed.pages.length - 1) showPage(ed.index + 1);
  else if (!ed.reading) addPage();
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
          el('span', {}, `${i + 1}`, p.bookmark && el('i', { class: 'mark', html: icon('bookmark') }), p.title && el('small', {}, p.title)),
          iconButton('more', 'Opciones de hoja', (e) => menu(e.currentTarget, [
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
    actions: [{ label: 'Todas las hojas', value: 'all' }, { label: 'Esta hoja', value: 'one', kind: 'primary' }],
  });
  if (!scope) return;
  for (const p of scope === 'all' ? ed.pages : [page]) {
    if (p.pdf) continue;
    Object.assign(p, { template, paperColor, spacing: gap.value() });
    touch(p);
  }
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

async function writeWithMyLetter() {
  const text = await askText();
  if (!text || !ed.nb) return;
  const spacing = spacingOf(ed.page);
  const ruled = ['lines', 'narrow'].includes(ed.page.template) && !ed.page.pdf;
  // Empieza debajo de lo último escrito, apoyado en el renglón.
  const end = Math.max(0, ...visibleItems(ed.page).map((i) => { const b = bbox(i); return b.y + b.h; }));
  const first = 100 + Math.max(1, Math.ceil((end - 100) / spacing) + (end ? 1 : 0)) * spacing - (ruled ? 2 : 0);
  if (first > ed.page.h - 30) return toast('No queda espacio en esta hoja. Añade una y prueba otra vez.');
  const { strokes, missing, rest } = writeText(text, { first, spacing, bottom: ed.page.h - 30, pen: settings.pen });
  if (!strokes.length) return toast('Enséñale esas letras a Write en «Corrección de letra».');
  if (ed.layer) strokes.forEach((s) => { s.layer = ed.layer; });
  commit([...ed.page.items, ...strokes]);
  setTool('lasso');
  tools.select(strokes);
  if (rest) toast('No cupo todo el texto en la hoja.');
  else if (missing.size) toast('Sin enseñar todavía: ' + [...missing].join(' '));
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
/** Alterna con la herramienta anterior (doble toque con un dedo). */
export function swapTool() {
  setTool(previousTool === settings.tool ? 'eraser' : previousTool);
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
  bar.label.textContent = `${ed.index + 1} / ${ed.pages.length}`;
  bar.prev.disabled = ed.index === 0;
  bar.layer.hidden = !ed.layer && !ed.page.hiddenLayers?.length;
  bar.layer.textContent = LAYERS[ed.layer];
}
export function syncBar() {
  if (!ed.nb) return;
  syncState();
  bar.options.replaceChildren(...quickOptions(refreshTool, openPanel));
  if (shownTool !== settings.tool) animate(bar.options, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], 220);
  shownTool = settings.tool;
}

function handwritingDialog() {
  const h = settings.handwriting;
  const toggle = (key, label, hint) => switchRow(label, hint, h[key], (v) => { h[key] = v; saveSettings(); });
  const wait = el('select', { 'aria-label': 'Cuándo corregir la letra' },
    [[1000, 'Tras 1 s sin escribir'], [1500, 'Tras 1,5 s sin escribir'], [2000, 'Tras 2 s sin escribir'], [3000, 'Tras 3 s sin escribir'], [0, 'Solo al cambiar de renglón']]
      .map(([v, label]) => el('option', { value: v }, label)));
  wait.value = h.wait;
  wait.onchange = () => { h.wait = +wait.value; saveSettings(); };
  modal({ title: 'Corrección de letra', body: el('div', { class: 'stack' },
    toggle('smooth', 'Embellecer la forma', 'Quita el temblor y redondea o endereza los trazos.'),
    el('button', { class: 'btn', onclick: teachDialog }, el('span', { html: icon('letter') }), 'Enseñar mi letra'),
    toggle('align', 'Ordenar renglones y tamaños', 'Asienta las letras en la línea y las iguala.'),
    el('h4', {}, 'Cuándo se corrige'), wait,
    el('small', {}, 'Si no te gusta un cambio, toca Deshacer.')) });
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
  bar.zoom = el('button', { class: 'zoom-label', title: 'Ajustar a la pantalla', 'aria-label': 'Ajustar a la pantalla', onclick: () => fit() });
  bar.title = el('button', {
    class: 'title', title: 'Cambiar nombre', onclick: async () => {
      const name = await ask('Nombre del cuaderno', ed.nb.title);
      if (!name) return;
      ed.nb.title = bar.title.textContent = name;
      syncTabs();
      ed.nb.updated = Date.now();
      db.saveSoon('notebooks', ed.nb);
    },
  });
  bar.audio = audio.button;
  bar.mode = iconButton('eye', 'Modo lectura', () => { tools.reset(); ed.reading = !ed.reading; syncBar(); schedule(true); });

  const more = iconButton('more', 'Más opciones', (e) => menu(e.currentTarget, [
    { icon: 'book', label: 'Papel y renglones', run: templateDialog },
    { icon: 'wand', label: 'Corrección de letra', run: handwritingDialog },
    { icon: 'letter', label: 'Escribir con mi letra', run: writeWithMyLetter },
    { icon: 'star', label: 'Elementos y pegatinas', run: insertElement },
    { icon: 'layers', label: 'Capas', run: layersDialog },
    { icon: 'cards', label: 'Tarjetas de estudio', run: () => cardsDialog(ed.nb) },
    { icon: 'finger', label: settings.finger ? 'No dibujar con el dedo' : 'Dibujar con el dedo', run: () => { settings.finger = !settings.finger; saveSettings(); toast(settings.finger ? 'El dedo dibuja' : 'El dedo solo mueve la hoja'); } },
    { icon: 'bookmark', label: ed.page.bookmark ? 'Quitar marcador' : 'Marcar esta hoja', run: () => { ed.page.bookmark = !ed.page.bookmark; touch(); toast(ed.page.bookmark ? 'Hoja marcada' : 'Marcador quitado'); } },
    { icon: 'image', label: 'Exportar hoja como imagen', run: () => exportPng(ed.nb, ed.page, ed.index) },
    { icon: 'share', label: 'Exportar cuaderno en PDF', run: () => exportPdf(ed.nb, ed.pages) },
    { icon: 'mic', label: 'Grabaciones', run: () => audio.list() },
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
      el('div', { class: 'group' }, bar.undo, bar.redo, bar.audio, bar.mode, iconButton('pages', 'Hojas', () => pagesDialog()), iconButton('plus', 'Añadir hoja', () => addPage(), 'add-page'), more)),
    bar.tabs,
    el('div', { class: 'toolrow' },
      el('div', { class: 'tools' }, toolButtons, el('span', { class: 'sep' }), bar.ruler),
      bar.options),
    el('div', { class: 'workspace' },
      stage,
      el('nav', { class: 'pager' }, bar.layer, bar.prev, bar.label, iconButton('next', 'Hoja siguiente (o nueva)', nextPage), bar.zoom),
      audio.player));
}

export function initEditor(node, exit, change) {
  root = node;
  onExit = exit;
  onSwitch = change;
  audio = createAudio(ed, { schedule, syncBar, showPage });
  build();
  tools = createTools(ed, { stage, schedule, commit, undo, redo, zoomAt, clampView, fit, showPage, nextPage, syncBar, paintOnTop, setTool, touch, drawNow, morph: startMorph, swapTool, viewKey, clearInk, inkContext });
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

export async function openEditor(id) {
  const nb = await db.get('notebooks', id);
  if (!nb) return false;
  const pages = (await Promise.all(nb.pageIds.map((p) => db.get('pages', p)))).filter(Boolean);
  if (!pages.length) pages.push({ id: db.uid(), nbId: id, w: 1000, h: 1414, template: 'lines', paperColor: 'white', items: [] });
  nb.pageIds = pages.map((p) => p.id);
  nb.recordings ||= [];
  Object.assign(ed, { nb, pages, layer: 0, index: Math.min(nb.lastPage || 0, pages.length - 1), selection: null, action: null, ruler: null, fitted: true,
    // En un celular se abre para repasar; con un toque se pasa a editar.
    reading: Math.min(screen.width, screen.height) < 600 });
  bar.title.textContent = nb.title;
  root.style.setProperty('--nb', nb.cover.color);
  await syncTabs();
  syncBar();
  await new Promise(requestAnimationFrame); // espera a que la pantalla tenga tamaño
  resize();
  showPage(ed.index);
  return true;
}

export async function closeEditor() {
  if (!ed.nb) return;
  tools.reset();
  await audio.stop();
  await db.flush();
  history.clear();
  ed.nb = null;
  ed.pages = [];
}
