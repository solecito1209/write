// Editor de un cuaderno: vista, historial, hojas y barra de herramientas.
import * as db from './db.js';
import { el, icon, iconButton, toolButton, ask, menu, modal, confirmAction, toast, pickFile, spacingControl } from './ui.js';
import { TEMPLATES, drawPage, drawPaper, drawItem, spacingOf, pageCanvas, onAssetReady, preload } from './render.js';
import { settings, saveSettings } from './settings.js';
import { exportPng, exportPdf } from './files.js';
import { createTools, TOOL_LIST, toolOptions } from './tools.js';
import { createAudio } from './audio.js';

export const ed = {
  nb: null, pages: [], index: 0,
  view: { scale: 1, x: 0, y: 0 }, fitted: true,
  reading: false, action: null, selection: null, clipboard: [], ruler: null, laser: [],
  get page() { return this.pages[this.index]; },
};

let root, stage, base, live, bctx, lctx, onExit, tools, audio;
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
const MORPH_MS = 650, STAGGER_MS = 450;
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
export function fit() {
  const w = stage.clientWidth;
  ed.view.scale = clampScale(Math.min((w - 24) / ed.page.w, 1.6));
  ed.view.x = (w - ed.page.w * ed.view.scale) / 2;
  ed.view.y = 12;
  ed.fitted = true;
  tools.positionOverlays();
  schedule(true);
}
function resize() {
  if (!ed.nb) return;
  const dpr = devicePixelRatio || 1;
  for (const c of [base, live]) {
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

function pagesDialog(onlyBookmarks = false) {
  const grid = el('div', { class: 'thumbs' });
  const draw = () => {
    grid.replaceChildren(...ed.pages.map((p, i) => {
      if (onlyBookmarks && !p.bookmark) return null;
      const holder = el('button', { class: 'thumb', style: `aspect-ratio:${p.w}/${p.h}`, onclick: () => { grid.closest('dialog').close_(null); showPage(i); } });
      pageCanvas(p, 260).then((c) => holder.append(c));
      return el('figure', { class: i === ed.index ? 'current' : '' }, holder,
        el('figcaption', {},
          el('span', {}, `${i + 1}`, p.bookmark && el('i', { class: 'mark', html: icon('bookmark') })),
          iconButton('more', 'Opciones de hoja', (e) => menu(e.currentTarget, [
            { icon: 'plus', label: 'Añadir hoja después', run: () => { addPage(i + 1); draw(); } },
            { icon: 'copy', label: 'Duplicar', run: () => { insertPage({ ...p, id: db.uid() }, i + 1); showPage(i + 1); draw(); } },
            { icon: 'back', label: 'Mover antes', run: () => { movePage(i, -1); draw(); } },
            { icon: 'next', label: 'Mover después', run: () => { movePage(i, 1); draw(); } },
            { icon: 'bookmark', label: p.bookmark ? 'Quitar marcador' : 'Marcar', run: () => { p.bookmark = !p.bookmark; touch(p); draw(); } },
            { icon: 'trash', label: 'Eliminar', danger: true, run: () => deletePage(i).then(draw) },
          ]))));
    }).filter(Boolean));
    if (!grid.children.length) grid.append(el('p', {}, 'No hay hojas marcadas.'));
  };
  draw();
  const filter = el('button', { class: 'btn', onclick: () => { onlyBookmarks = !onlyBookmarks; filter.textContent = onlyBookmarks ? 'Ver todas' : 'Solo marcadas'; draw(); } }, 'Solo marcadas');
  modal({ title: 'Hojas', wide: true, body: el('div', { class: 'stack' }, filter, grid) });
}

async function templateDialog() {
  const page = ed.page;
  const template = el('select', { class: 'field', 'aria-label': 'Plantilla' }, Object.entries(TEMPLATES).map(([k, v]) => el('option', { value: k }, v)));
  template.value = page.template;
  const paper = el('select', { class: 'field', 'aria-label': 'Color del papel' },
    el('option', { value: 'white' }, 'Papel blanco'), el('option', { value: 'cream' }, 'Papel crema'), el('option', { value: 'black' }, 'Papel negro'));
  paper.value = page.paperColor;
  const draft = () => ({ template: template.value, paperColor: paper.value });
  const gap = spacingControl(draft, () => {}, drawPaper, spacingOf(page));
  template.onchange = paper.onchange = () => gap.draw();
  const scope = await modal({
    title: 'Papel y renglones', body: el('div', { class: 'stack' }, template, paper, gap.node),
    actions: [{ label: 'Todas las hojas', value: 'all' }, { label: 'Esta hoja', value: 'one', kind: 'primary' }],
  });
  if (!scope) return;
  for (const p of scope === 'all' ? ed.pages : [page]) {
    if (p.pdf) continue;
    p.template = template.value;
    p.paperColor = paper.value;
    p.spacing = gap.value();
    touch(p);
  }
  syncBar();
  schedule(true);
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
    const item = { t: 'image', asset: asset.id, x: (ed.page.w - w) / 2, y: Math.max(20, Math.min(ed.page.h - h - 20, cy - h / 2)), w, h };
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
let shownTool;
function syncState() {
  if (!ed.nb) return;
  for (const [id, b] of Object.entries(bar.tools)) b.classList.toggle('active', id === settings.tool);
  bar.ruler.classList.toggle('active', Boolean(ed.ruler));
  bar.finger.classList.toggle('active', settings.finger);
  root.classList.toggle('reading', ed.reading);
  bar.mode.innerHTML = icon(ed.reading ? 'pen' : 'eye');
  bar.mode.title = ed.reading ? 'Editar' : 'Modo lectura';
  bar.mode.setAttribute('aria-label', bar.mode.title);
  bar.undo.disabled = !stacks().undo.length;
  bar.redo.disabled = !stacks().redo.length;
  bar.label.textContent = `${ed.index + 1} / ${ed.pages.length}`;
  bar.prev.disabled = ed.index === 0;
}
export function syncBar() {
  if (!ed.nb) return;
  syncState();
  bar.options.replaceChildren(...toolOptions(() => { syncBar(); schedule(); }));
  if (shownTool !== settings.tool) animate(bar.options, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], 220);
  shownTool = settings.tool;
}

function build() {
  bar.tools = {};
  const toolButtons = TOOL_LIST.map(([id, label, short]) => (bar.tools[id] = toolButton(id, short, label, () => setTool(id), 'tool tool-' + id)));
  bar.ruler = toolButton('ruler', 'Regla', 'Regla', () => { tools.toggleRuler(); syncBar(); }, 'tool tool-ruler');
  bar.finger = toolButton('finger', 'Dedo', 'Dibujar con el dedo', () => { settings.finger = !settings.finger; saveSettings(); syncBar(); }, 'tool tool-finger');
  bar.undo = iconButton('undo', 'Deshacer', undo);
  bar.redo = iconButton('redo', 'Rehacer', redo);
  bar.prev = iconButton('back', 'Hoja anterior', () => showPage(ed.index - 1));
  bar.label = el('button', { class: 'page-label', title: 'Ver hojas', onclick: () => pagesDialog() });
  bar.options = el('div', { class: 'options' });
  bar.title = el('button', {
    class: 'title', title: 'Cambiar nombre', onclick: async () => {
      const name = await ask('Nombre del cuaderno', ed.nb.title);
      if (!name) return;
      ed.nb.title = bar.title.textContent = name;
      ed.nb.updated = Date.now();
      db.saveSoon('notebooks', ed.nb);
    },
  });
  bar.audio = audio.button;
  bar.mode = iconButton('eye', 'Modo lectura', () => { tools.reset(); ed.reading = !ed.reading; syncBar(); schedule(true); });

  const more = iconButton('more', 'Más opciones', (e) => menu(e.currentTarget, [
    { icon: 'book', label: 'Papel y renglones', run: templateDialog },
    { icon: 'bookmark', label: ed.page.bookmark ? 'Quitar marcador' : 'Marcar esta hoja', run: () => { ed.page.bookmark = !ed.page.bookmark; touch(); toast(ed.page.bookmark ? 'Hoja marcada' : 'Marcador quitado'); } },
    { icon: 'fit', label: 'Ajustar a la pantalla', run: fit },
    { icon: 'image', label: 'Exportar hoja como imagen', run: () => exportPng(ed.nb, ed.page, ed.index) },
    { icon: 'share', label: 'Exportar cuaderno en PDF', run: () => exportPdf(ed.nb, ed.pages) },
    { icon: 'mic', label: 'Grabaciones', run: () => audio.list() },
    { icon: 'eraser', label: 'Borrar toda la hoja', danger: true, run: () => { tools.reset(); commit([]); toast('Hoja borrada', 'Deshacer', undo); } },
  ]));

  base = el('canvas');
  live = el('canvas');
  stage = el('main', { class: 'stage' }, base, live);
  bctx = base.getContext('2d');
  lctx = live.getContext('2d', { desynchronized: true });

  root.replaceChildren(
    el('header', { class: 'topbar' },
      iconButton('back', 'Volver a mis apuntes', () => onExit()),
      bar.title,
      el('div', { class: 'group' }, bar.undo, bar.redo, bar.audio, bar.mode, iconButton('pages', 'Hojas', () => pagesDialog()), iconButton('plus', 'Añadir hoja', () => addPage(), 'add-page'), more)),
    el('div', { class: 'toolrow' },
      el('div', { class: 'tools' }, toolButtons, el('span', { class: 'sep' }), bar.ruler, bar.finger),
      bar.options),
    el('div', { class: 'workspace' },
      stage,
      el('nav', { class: 'pager' }, bar.prev, bar.label, iconButton('next', 'Hoja siguiente (o nueva)', nextPage), iconButton('fit', 'Ajustar', fit)),
      audio.player));
}

export function initEditor(node, exit) {
  root = node;
  onExit = exit;
  audio = createAudio(ed, { schedule, syncBar, showPage });
  build();
  tools = createTools(ed, { stage, schedule, commit, undo, redo, zoomAt, clampView, fit, showPage, nextPage, syncBar, paintOnTop, setTool, touch, drawNow, morph: startMorph, swapTool });
  new ResizeObserver(resize).observe(stage);
  onAssetReady(() => { if (ed.nb) schedule(true); });
  addEventListener('keydown', (e) => {
    if (!ed.nb || e.target.matches('input, textarea') || document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if ((e.metaKey || e.ctrlKey) && key === 'y') { e.preventDefault(); redo(); }
    else if (key === 'delete' || key === 'backspace') tools.deleteSelection();
  });
}

export async function openEditor(id) {
  const nb = await db.get('notebooks', id);
  if (!nb) return false;
  const pages = (await Promise.all(nb.pageIds.map((p) => db.get('pages', p)))).filter(Boolean);
  if (!pages.length) pages.push({ id: db.uid(), nbId: id, w: 1000, h: 1414, template: 'lines', paperColor: 'white', items: [] });
  nb.pageIds = pages.map((p) => p.id);
  nb.recordings ||= [];
  Object.assign(ed, { nb, pages, index: Math.min(nb.lastPage || 0, pages.length - 1), selection: null, action: null, ruler: null, fitted: true,
    // En un celular se abre para repasar; con un toque se pasa a editar.
    reading: Math.min(screen.width, screen.height) < 600 });
  bar.title.textContent = nb.title;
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
