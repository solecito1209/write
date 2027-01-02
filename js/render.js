// Dibujo de hojas y objetos, y geometría asociada.
import { get } from './db.js';

export const INK = '#1c1c1e';
export const TEMPLATES = {
  blank: 'En blanco', lines: 'Rayado', narrow: 'Rayado fino', grid: 'Cuadrícula', dots: 'Puntos',
  cornell: 'Cornell', music: 'Pentagramas', planner: 'Semana', checklist: 'Tareas',
  monthly: 'Mes', habits: 'Hábitos', meeting: 'Reunión', isometric: 'Isométrica',
};
const SPACING = { lines: 40, narrow: 28, grid: 32, dots: 32, cornell: 38, checklist: 48, isometric: 36, meeting: 40 };
export const spacingOf = (page) => page.spacing || SPACING[page.template] || 40;
export const PAPERS = { white: '#ffffff', cream: '#fbf5e4', black: '#1d1e22' };
const FONT = '-apple-system, system-ui, sans-serif';

/* ---------- Archivos: imágenes y PDF ---------- */

let onReady = () => {};
export const onAssetReady = (fn) => { onReady = fn; };

const images = new Map(); // asset -> {img, promise}
function loadImage(id) {
  let entry = images.get(id);
  if (!entry) {
    images.set(id, entry = {});
    entry.promise = (async () => {
      const asset = await get('assets', id);
      if (!asset) return;
      const img = new Image();
      img.src = URL.createObjectURL(asset.blob);
      await img.decode();
      entry.img = img;
      onReady();
    })().catch(() => {});
  }
  return entry;
}

let pdfLib;
export async function pdfjs() {
  if (!pdfLib) {
    pdfLib = await import('../vendor/pdfjs/pdf.min.mjs');
    pdfLib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfLib;
}
export async function openPdf(blob) {
  const lib = await pdfjs();
  const dir = new URL('../vendor/pdfjs/', import.meta.url).href;
  return lib.getDocument({
    data: await blob.arrayBuffer(), cMapUrl: dir + 'cmaps/', cMapPacked: true,
    standardFontDataUrl: dir + 'standard_fonts/', wasmUrl: dir + 'wasm/',
  }).promise;
}

const docs = new Map();     // asset -> Promise<documento>
const pdfCache = new Map(); // "asset:n" -> {canvas, promise}
function loadPdfPage({ asset, n }) {
  const key = asset + ':' + n;
  let entry = pdfCache.get(key);
  if (entry) { pdfCache.delete(key); pdfCache.set(key, entry); return entry; }
  pdfCache.set(key, entry = {});
  // La memoria de un iPad es limitada: solo se conservan las últimas hojas.
  while (pdfCache.size > 6) pdfCache.delete(pdfCache.keys().next().value);
  entry.promise = (async () => {
    if (!docs.has(asset)) docs.set(asset, get('assets', asset).then((a) => openPdf(a.blob)));
    const page = await (await docs.get(asset)).getPage(n);
    const viewport = page.getViewport({ scale: 1800 / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    entry.canvas = canvas;
    onReady();
  })().catch((err) => { console.error('PDF', err); });
  return entry;
}

export async function preload(page) {
  const waits = page.items.filter((i) => i.t === 'image').map((i) => loadImage(i.asset).promise);
  if (page.pdf) waits.push(loadPdfPage(page.pdf).promise);
  await Promise.all(waits);
}

/* ---------- Papel ---------- */

export function drawPaper(ctx, page) {
  drawSheet(ctx, page);
  if (page.date) drawDay(ctx, page);
}

/** Hasta dónde llega el encabezado de una hoja de diario. */
export const headOf = (page) => (!page.date ? 0 : page.cont ? 70 : 176);

// Encabezado de una entrada de diario: el día en grande, el ánimo y la idea para escribir.
function drawDay(ctx, page) {
  const { w, paperColor, tint = '#a44ee0' } = page;
  const dark = paperColor === 'black';
  const [y, m, d] = page.date.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const upper = (t) => t[0].toUpperCase() + t.slice(1);
  const rounded = 'ui-rounded, "SF Pro Rounded", ' + FONT;
  const head = headOf(page);
  ctx.save();
  ctx.fillStyle = PAPERS[paperColor] || PAPERS.white;
  ctx.fillRect(0, 0, w, head);
  ctx.globalAlpha = dark ? 0.3 : 0.14;
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, w, head);
  ctx.globalAlpha = 1;
  ctx.textBaseline = 'alphabetic';
  // El color de la tapa, aclarado u oscurecido para que siempre se lea sobre el papel.
  const strong = `color-mix(in srgb, ${tint} 72%, ${dark ? '#fff' : '#111'})`;
  const text = dark ? '#f2f2f7' : '#26262b';
  ctx.fillStyle = tint;
  ctx.fillStyle = strong;
  if (page.cont) {
    ctx.font = `600 24px ${rounded}`;
    ctx.fillText(upper(date.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })), 60, 44);
    if (page.prompt) { ctx.font = `600 20px ${rounded}`; ctx.textAlign = 'right'; ctx.fillText(page.prompt, w - (page.mood ? 110 : 60), 43); }
    if (page.mood) { ctx.font = `38px ${FONT}`; ctx.textAlign = 'right'; ctx.fillText(page.mood, w - 54, 48); }
    ctx.restore();
    return;
  }
  ctx.font = `800 118px ${rounded}`;
  ctx.fillText(String(d), 54, 128);
  const x = 54 + ctx.measureText(String(d)).width + 26;
  ctx.fillStyle = text;
  ctx.font = `700 40px ${rounded}`;
  ctx.fillText(upper(date.toLocaleDateString('es', { weekday: 'long' })), x, 82);
  ctx.globalAlpha = 0.72;
  ctx.font = `500 27px ${rounded}`;
  ctx.fillText(upper(date.toLocaleDateString('es', { month: 'long' })) + ' de ' + y, x, 120);
  ctx.globalAlpha = 1;
  if (page.mood) {
    ctx.font = `76px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(page.mood, w - 54, 118);
    ctx.textAlign = 'left';
  }
  if (page.prompt) {
    ctx.fillStyle = strong;
    ctx.font = `600 24px ${rounded}`;
    ctx.fillText(page.prompt, 60, 161);
  }
  ctx.restore();
}

function drawSheet(ctx, page) {
  const { w, h, template } = page;
  const dark = page.paperColor === 'black';
  ctx.fillStyle = PAPERS[page.paperColor] || PAPERS.white;
  ctx.fillRect(0, 0, w, h);
  if (page.pdf) {
    const { canvas } = loadPdfPage(page.pdf);
    if (canvas) ctx.drawImage(canvas, 0, 0, w, h);
    return;
  }
  const line = page.bold ? (dark ? '#5d6270' : '#a9b8d0') : dark ? '#3b3e47' : '#d3dcea';
  ctx.save();
  ctx.strokeStyle = line;
  ctx.fillStyle = dark ? '#575b66' : '#b3bdce';
  ctx.lineWidth = page.bold ? 2.5 : 1;
  const gap = spacingOf(page);
  ctx.beginPath();
  const hline = (y, x1 = 0, x2 = w) => { ctx.moveTo(x1, y); ctx.lineTo(x2, y); };
  const vline = (x, y1 = 0, y2 = h) => { ctx.moveTo(x, y1); ctx.lineTo(x, y2); };
  if (template === 'lines' || template === 'narrow') {
    for (let y = 100; y < h; y += gap) hline(y);
  } else if (template === 'grid') {
    for (let y = gap; y < h; y += gap) hline(y);
    for (let x = gap; x < w; x += gap) vline(x);
  } else if (template === 'cornell') {
    for (let y = 112 + gap; y < h - 250; y += gap) hline(y, 270, w);
    hline(112); hline(h - 250); vline(260, 112, h - 250);
  } else if (template === 'music') {
    for (let y = 120; y < h - 80; y += 110) for (let i = 0; i < 5; i++) hline(y + i * 13, 60, w - 60);
  } else if (template === 'planner') {
    const top = 130, row = (h - top - 60) / 4;
    for (let r = 0; r <= 4; r++) hline(top + r * row, 50, w - 50);
    [50, w / 2, w - 50].forEach((x) => vline(x, top, top + 4 * row));
  } else if (template === 'checklist') {
    for (let y = 140; y < h - 40; y += gap) { hline(y, 110, w - 60); const box = Math.min(24, gap - 8); ctx.rect(62, y - box - 2, box, box); }
  } else if (template === 'isometric') {
    const step = gap * Math.sqrt(3);
    for (let x = step; x < w; x += step) vline(x);
    for (let y = -w; y < h + w; y += gap * 2) {
      ctx.moveTo(0, y); ctx.lineTo(w, y + w / Math.sqrt(3));
      ctx.moveTo(0, y); ctx.lineTo(w, y - w / Math.sqrt(3));
    }
  } else if (template === 'monthly') {
    const top = 190, cw = (w - 100) / 7, ch = (h - top - 60) / 6;
    for (let r = 0; r <= 6; r++) hline(top + r * ch, 50, w - 50);
    for (let c = 0; c <= 7; c++) vline(50 + c * cw, top, top + 6 * ch);
  } else if (template === 'habits') {
    const top = 170, rows = Math.floor((h - top - 50) / 46), left = 300, cw = (w - 50 - left) / 15;
    for (let r = 0; r <= rows; r++) hline(top + r * 46, 50, w - 50);
    vline(50, top, top + rows * 46);
    for (let c = 0; c <= 15; c++) vline(left + c * cw, top, top + rows * 46);
  } else if (template === 'meeting') {
    hline(130, 60, w - 60); hline(190, 60, w - 60);
    for (let y = 290; y < h * 0.68; y += gap) hline(y, 60, w - 60);
    for (let y = h * 0.68 + 100; y < h - 40; y += gap) { hline(y, 100, w - 60); ctx.rect(62, y - 24, 20, 20); }
  }
  ctx.stroke();
  const label = (text, x, y) => ctx.fillText(text, x, y);
  if (['monthly', 'habits', 'meeting'].includes(template)) {
    ctx.fillStyle = dark ? '#aeb2bd' : '#6b7486';
    ctx.font = '600 22px ' + FONT;
    if (template === 'monthly') ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].forEach((d, i) => label(d, 58 + i * (w - 100) / 7, 176));
    else if (template === 'habits') { label('Hábito', 58, 156); for (let d = 0; d < 15; d++) label(String(d + 1), 306 + d * (w - 350) / 15, 156); }
    else { label('Reunión', 60, 120); label('Fecha y asistentes', 60, 180); label('Notas', 60, 246); label('Pendientes', 60, h * 0.68 + 50); }
  }
  if (template === 'dots') {
    for (let y = gap; y < h; y += gap) for (let x = gap; x < w; x += gap) ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
  }
  if (template === 'planner') {
    ctx.fillStyle = dark ? '#aeb2bd' : '#6b7486';
    ctx.font = '600 22px ' + FONT;
    const row = (h - 190) / 4;
    ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo', 'Notas']
      .forEach((d, i) => ctx.fillText(d, i % 2 ? w / 2 + 14 : 64, 130 + Math.floor(i / 2) * row + 32));
  }
  ctx.restore();
}

/* ---------- Objetos ---------- */

const measure = document.createElement('canvas').getContext('2d');
export const FONTS = { plain: FONT, rounded: 'ui-rounded, "SF Pro Rounded", ' + FONT, serif: 'ui-serif, Georgia, "Times New Roman", serif', mono: 'ui-monospace, Menlo, Consolas, monospace' };
export const fontOf = (i) => `${i.bold ? '700 ' : ''}${i.size}px ${FONTS[i.font] || FONT}`;
export function wrapText(item, width = item.w) {
  const { text } = item;
  measure.font = fontOf(item);
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (let word of para.split(/(?<= )/)) {
      if (line && measure.measureText(line + word).width > width) { out.push(line); line = ''; }
      while (measure.measureText(word).width > width && word.length > 1) {
        let i = word.length - 1;
        while (i > 1 && measure.measureText(word.slice(0, i)).width > width) i--;
        out.push(word.slice(0, i));
        word = word.slice(i);
      }
      line += word;
    }
    out.push(line);
  }
  return out;
}
export const textHeight = (i) => wrapText(i).length * i.size * 1.3;

/** Ancho del trazo según la presión. `press` es cuánto influye: 0 nada, 1 normal, 1.5 mucho. */
export const penWidth = (s, pr) => {
  if (s.press !== undefined) pr = Math.max(0, Math.min(1, 0.5 + (pr - 0.5) * s.press));
  if (s.pen === 'fountain') return s.size * (0.4 + pr * 1.2);
  if (s.pen === 'brush') return s.size * (0.15 + pr * pr * 4);
  return s.size;
};

function drawStroke(ctx, s, color, dark) {
  const p = s.points;
  const marker = s.tool === 'highlighter';
  const pencil = s.pen === 'pencil' && !marker;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = color;
  if (marker) {
    ctx.globalAlpha *= (s.alpha ?? 0.45) * (dark ? 0.9 : 1);
    if (s.tip === 'chisel') ctx.lineCap = 'butt';
    if (!dark) ctx.globalCompositeOperation = 'multiply';
  }
  if (pencil) ctx.globalAlpha *= 0.72;
  if (p.length === 1) {
    if (marker && s.tip === 'chisel') { ctx.fillRect(p[0][0] - s.size * 0.18, p[0][1] - s.size / 2, s.size * 0.36, s.size); return; }
    ctx.beginPath();
    ctx.arc(p[0][0], p[0][1], (marker ? s.size : penWidth(s, p[0][2])) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const single = marker || pencil || s.pen === 'ball';
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const path = (dx, dy) => {
    let from = p[0];
    if (single) { ctx.beginPath(); ctx.moveTo(from[0] + dx, from[1] + dy); }
    for (let i = 1; i < p.length; i++) {
      const to = i === p.length - 1 ? p[i] : mid(p[i], p[i + 1]);
      if (!single) { ctx.lineWidth = penWidth(s, p[i][2]); ctx.beginPath(); ctx.moveTo(from[0], from[1]); }
      ctx.quadraticCurveTo(p[i][0] + dx, p[i][1] + dy, to[0] + dx, to[1] + dy);
      if (!single) ctx.stroke();
      from = to;
    }
    if (single) ctx.stroke();
  };
  ctx.lineWidth = pencil ? s.size * 0.8 : s.size;
  path(0, 0);
  if (pencil) { // segunda pasada tenue para dar textura de grafito
    ctx.lineWidth = s.size * 0.35;
    path(s.size * 0.35, s.size * 0.25);
  }
}

// Vértices de las formas de lados rectos.
function corners({ shape, x1, y1, x2, y2 }) {
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = (x2 - x1) / 2, ry = (y2 - y1) / 2;
  const ring = (n, f = () => 1) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2 - Math.PI / 2; return [cx + Math.cos(a) * rx * f(i), cy + Math.sin(a) * ry * f(i)]; });
  if (shape === 'rect') return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
  if (shape === 'diamond') return [[cx, y1], [x2, cy], [cx, y2], [x1, cy]];
  if (shape === 'star') return ring(10, (i) => (i % 2 ? 0.42 : 1));
  if (shape === 'hexagon') return ring(6);
  return [[cx, y1], [x2, y2], [x1, y2]];
}
const isLine = (shape) => shape === 'line' || shape === 'arrow' || shape === 'double';

function drawShape(ctx, s, color) {
  const { x1, y1, x2, y2, shape } = s;
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = s.size;
  ctx.lineCap = ctx.lineJoin = 'round';
  if (s.dash === 'dashed') ctx.setLineDash([s.size * 3 + 4, s.size * 2 + 4]);
  else if (s.dash === 'dotted') ctx.setLineDash([0.1, s.size * 2 + 2]);
  ctx.beginPath();
  if (isLine(shape)) {
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.stroke();
    if (shape === 'line') return;
    ctx.setLineDash([]);
    ctx.beginPath();
    const a = Math.atan2(y2 - y1, x2 - x1), head = Math.min(12 + s.size * 2.5, Math.hypot(x2 - x1, y2 - y1) * 0.5);
    for (const d of [-0.45, 0.45]) {
      ctx.moveTo(x2, y2); ctx.lineTo(x2 - head * Math.cos(a + d), y2 - head * Math.sin(a + d));
      if (shape === 'double') { ctx.moveTo(x1, y1); ctx.lineTo(x1 + head * Math.cos(a + d), y1 + head * Math.sin(a + d)); }
    }
    ctx.stroke();
    return;
  }
  if (shape === 'ellipse') ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
  else { corners(s).forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); }
  if (s.fill) { ctx.save(); ctx.globalAlpha *= s.fill === 'solid' ? 1 : 0.18; ctx.fill(); ctx.restore(); }
  ctx.stroke();
}

/**
 * Dibuja solo los tramos [from, to) de un trazo opaco: la latencia no crece con su longitud.
 * `atStart` indica que points[0] es el principio real del trazo.
 */
export function drawSegments(ctx, s, from, to, page, atStart = true) {
  const p = s.points;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const single = s.pen === 'ball';
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = inkColor(s.color, page);
  ctx.lineWidth = s.size;
  if (single) ctx.beginPath();
  for (let i = from; i < to; i++) {
    const a = atStart && i === 1 ? p[0] : mid(p[i - 1], p[i]);
    const b = i === p.length - 1 ? p[i] : mid(p[i], p[i + 1]);
    if (!single) { ctx.lineWidth = penWidth(s, p[i][2]); ctx.beginPath(); }
    if (!single || i === from) ctx.moveTo(a[0], a[1]);
    ctx.quadraticCurveTo(p[i][0], p[i][1], b[0], b[1]);
    if (!single) ctx.stroke();
  }
  if (single) ctx.stroke();
  ctx.restore();
}
// La tinta negra se ve blanca sobre papel negro.
export const inkColor = (color, page) => (page.paperColor === 'black' && color === INK ? '#f2f2f7' : color);

export function drawItem(ctx, item, page) {
  const dark = page.paperColor === 'black';
  // La tinta negra se ve blanca sobre papel negro.
  const color = dark && item.color === INK ? '#f2f2f7' : item.color;
  ctx.save();
  if (item.t === 'stroke') drawStroke(ctx, item, color, dark);
  else if (item.t === 'shape') drawShape(ctx, item, color);
  else if (item.t === 'image') {
    const { img } = loadImage(item.asset);
    if (img) ctx.drawImage(img, item.x, item.y, item.w, item.h);
    else { ctx.fillStyle = '#8884'; ctx.fillRect(item.x, item.y, item.w, item.h); }
  } else if (item.t === 'text' || item.t === 'sticky') {
    const sticky = item.t === 'sticky';
    const pad = sticky ? 14 : 0;
    if (sticky) {
      ctx.shadowColor = '#0003'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
      ctx.fillStyle = item.color;
      ctx.fillRect(item.x, item.y, item.w, item.h);
      ctx.shadowColor = 'transparent';
      ctx.beginPath(); ctx.rect(item.x, item.y, item.w, item.h); ctx.clip();
    }
    ctx.fillStyle = sticky ? INK : color;
    ctx.font = fontOf(item);
    ctx.textBaseline = 'top';
    const inner = item.w - pad * 2, side = { center: 0.5, right: 1 }[item.align] || 0;
    ctx.textAlign = item.align || 'left';
    wrapText(item, inner)
      .forEach((line, i) => ctx.fillText(side ? line.trimEnd() : line, item.x + pad + inner * side, item.y + pad + i * item.size * 1.3));
  } else if (item.t === 'tape') {
    const len = Math.hypot(item.x2 - item.x1, item.y2 - item.y1);
    ctx.translate(item.x1, item.y1);
    ctx.rotate(Math.atan2(item.y2 - item.y1, item.x2 - item.x1));
    ctx.globalAlpha *= item.open ? 0.18 : 1;
    ctx.fillStyle = item.color;
    ctx.fillRect(0, -item.size / 2, len, item.size);
    ctx.beginPath();
    ctx.rect(0, -item.size / 2, len, item.size);
    ctx.clip();
    ctx.strokeStyle = ctx.fillStyle = '#ffffff66';
    ctx.beginPath();
    const half = item.size / 2, pattern = item.pattern || 'stripes';
    if (pattern === 'stripes') {
      ctx.lineWidth = 6;
      for (let x = -item.size; x < len + item.size; x += 18) { ctx.moveTo(x, half); ctx.lineTo(x + item.size, -half); }
      ctx.stroke();
    } else if (pattern === 'dots') {
      for (let y = -half + 8, r = 0; y < half; y += 12, r++) for (let x = r % 2 ? 14 : 6; x < len; x += 16) { ctx.moveTo(x + 2.8, y); ctx.arc(x, y, 2.8, 0, Math.PI * 2); }
      ctx.fill();
    } else if (pattern === 'grid') {
      ctx.lineWidth = 1.6;
      for (let x = 0; x < len; x += 12) { ctx.moveTo(x, -half); ctx.lineTo(x, half); }
      for (let y = -half; y < half; y += 12) { ctx.moveTo(0, y); ctx.lineTo(len, y); }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Objetos de las capas que no están ocultas. */
export const visibleItems = (page) => page.items.filter((i) => !page.hiddenLayers?.includes(i.layer || 0));

export function drawPage(ctx, page, { hidden, alphaOf } = {}) {
  drawPaper(ctx, page);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, page.w, page.h);
  ctx.clip();
  // La cinta siempre queda por encima para poder tapar contenido.
  const shown = visibleItems(page);
  if (shown.some((i) => i.layer)) shown.sort((a, b) => (a.layer || 0) - (b.layer || 0));
  const order = [...shown.filter((i) => i.t !== 'tape'), ...shown.filter((i) => i.t === 'tape')];
  for (const item of order) {
    if (hidden?.has(item)) continue;
    ctx.globalAlpha = alphaOf ? alphaOf(item) : 1;
    drawItem(ctx, item, page);
  }
  ctx.restore();
}

/** Hoja completa en un lienzo aparte (miniaturas y exportación). */
export async function pageCanvas(page, width) {
  await preload(page);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round(width * page.h / page.w);
  const ctx = canvas.getContext('2d');
  ctx.scale(width / page.w, width / page.w);
  drawPage(ctx, page);
  return canvas;
}

/* ---------- Geometría ---------- */

export function samples(i) {
  if (i.t === 'stroke') return i.points;
  if (i.t === 'shape' || i.t === 'tape') {
    const { x1, y1, x2, y2 } = i;
    const seg = (a, b) => Array.from({ length: 17 }, (_, k) => [a[0] + (b[0] - a[0]) * k / 16, a[1] + (b[1] - a[1]) * k / 16]);
    if (i.t === 'tape' || isLine(i.shape)) return seg([x1, y1], [x2, y2]);
    if (i.shape === 'ellipse') {
      return Array.from({ length: 48 }, (_, k) => {
        const a = k / 48 * Math.PI * 2;
        return [(x1 + x2) / 2 + Math.cos(a) * Math.abs(x2 - x1) / 2, (y1 + y2) / 2 + Math.sin(a) * Math.abs(y2 - y1) / 2];
      });
    }
    const c = corners(i);
    return c.flatMap((p, k) => seg(p, c[(k + 1) % c.length]));
  }
  const b = bbox(i);
  const out = [];
  for (let a = 0; a <= 4; a++) for (let c = 0; c <= 4; c++) out.push([b.x + b.w * a / 4, b.y + b.h * c / 4]);
  return out;
}

export function bbox(i) {
  if (i.t === 'image' || i.t === 'sticky') return { x: i.x, y: i.y, w: i.w, h: i.h };
  if (i.t === 'text') return { x: i.x, y: i.y, w: i.w, h: textHeight(i) };
  const pts = i.t === 'stroke' ? i.points : [[i.x1, i.y1], [i.x2, i.y2]];
  let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity;
  for (const p of pts) { x = Math.min(x, p[0]); y = Math.min(y, p[1]); X = Math.max(X, p[0]); Y = Math.max(Y, p[1]); }
  const r = (i.size || 0) / 2;
  return { x: x - r, y: y - r, w: X - x + 2 * r, h: Y - y + 2 * r };
}

/** Copia del objeto movida (dx, dy) y escalada k desde el origen (ox, oy). */
export function transform(i, { dx = 0, dy = 0, k = 1, ox = 0, oy = 0 }) {
  const X = (x) => ox + (x - ox) * k + dx;
  const Y = (y) => oy + (y - oy) * k + dy;
  if (i.t === 'stroke') return { ...i, size: i.size * k, points: i.points.map((p) => [X(p[0]), Y(p[1]), p[2]]) };
  if (i.t === 'shape' || i.t === 'tape') return { ...i, size: i.size * k, x1: X(i.x1), y1: Y(i.y1), x2: X(i.x2), y2: Y(i.y2) };
  const out = { ...i, x: X(i.x), y: Y(i.y), w: i.w * k };
  if (i.h) out.h = i.h * k;
  if (i.size) out.size = i.size * k;
  return out;
}

export function distToSegment(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len)) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}

export function inPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/* ---------- Reconocimiento de formas ---------- */

function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  let max = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distToSegment(pts[i][0], pts[i][1], pts[0], pts.at(-1));
    if (d > max) { max = d; at = i; }
  }
  if (max <= eps) return [pts[0], pts.at(-1)];
  return [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)];
}

/** Convierte un trazo a mano en línea, rectángulo, elipse o triángulo. */
export function recognize(stroke) {
  const p = stroke.points;
  if (p.length < 5) return null;
  const a = p[0], z = p.at(-1);
  const base = { t: 'shape', color: stroke.color, size: stroke.size, fill: false };
  const b = bbox({ ...stroke, size: 0 });
  const diag = Math.hypot(b.w, b.h);
  if (diag < 30) return null;
  const chord = Math.hypot(z[0] - a[0], z[1] - a[1]);
  const dev = Math.max(...p.map((q) => distToSegment(q[0], q[1], a, z)));
  if (chord > diag * 0.8 && dev < chord * 0.07) return { ...base, shape: 'line', x1: a[0], y1: a[1], x2: z[0], y2: z[1] };
  if (chord > diag * 0.3) return null;
  // Figura cerrada: se parte del punto opuesto al inicio para hallar bien las esquinas.
  let far = 0;
  p.forEach((q, i) => { if (Math.hypot(q[0] - a[0], q[1] - a[1]) > Math.hypot(p[far][0] - a[0], p[far][1] - a[1])) far = i; });
  let corners = [...simplify(p.slice(0, far + 1), diag * 0.07).slice(0, -1), ...simplify(p.slice(far), diag * 0.07).slice(0, -1)];
  // Descarta vértices casi rectos, como el punto donde empezó el trazo.
  corners = corners.filter((c, i) => {
    const prev = corners[(i + corners.length - 1) % corners.length], next = corners[(i + 1) % corners.length];
    return distToSegment(c[0], c[1], prev, next) > diag * 0.07;
  });
  const shape = corners.length === 3 ? 'triangle' : corners.length === 4 ? 'rect' : 'ellipse';
  return { ...base, shape, x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y + b.h };
}
