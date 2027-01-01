// Herramientas y entrada: Apple Pencil, dedos y ratón.
import { el, icon, iconButton, toolButton, menu } from './ui.js';
import { drawSegments, inkColor, penWidth, drawItem, bbox, spacingOf, samples, transform, visibleItems, inPolygon, distToSegment, recognize, textHeight, INK } from './render.js';
import * as db from './db.js';
import { settings, saveSettings } from './settings.js';
import { improve, ruleFor } from './handwriting.js';
import { saveElement } from './elements.js';
import { letterModel, memory, remember } from './myletters.js';

export const TOOL_LIST = [
  ['pen', 'Pluma', 'Pluma'], ['highlighter', 'Resaltador', 'Resaltar'], ['eraser', 'Borrador', 'Borrar'],
  ['lasso', 'Lazo de selección', 'Lazo'], ['shape', 'Formas', 'Formas'], ['text', 'Texto', 'Texto'],
  ['sticky', 'Nota adhesiva', 'Nota'], ['image', 'Imagen', 'Imagen'], ['tape', 'Cinta para estudiar', 'Cinta'],
  ['laser', 'Puntero láser', 'Láser'],
];

const HIGHLIGHTS = ['#ffd60a', '#5ee06b', '#5ac8fa', '#ff7ab6', '#ff9f0a'];
const STICKIES = ['#ffe58a', '#ffc2d4', '#bfe3ff', '#c9f2b8', '#e4d1ff'];
const TAPES = ['#f4a259', '#5b8def', '#55b685', '#e8709a', '#8d8f99'];

let hooks; // se rellena en createTools

/* ---------- Opciones de la herramienta activa ---------- */

const SIZES = {
  pen: [[2, 3.5, 6], 1, 20, 0.5], highlighter: [[16, 24, 36], 8, 60, 1], eraser: [[8, 16, 32], 4, 60, 1],
  shape: [[2, 3.5, 6], 1, 20, 0.5], text: [[20, 28, 44], 12, 90, 2], tape: [[24, 36, 54], 14, 90, 2],
};
const quickKey = (tool) => ({ pen: 'ink', shape: 'ink', text: 'ink', highlighter: 'highlighter' })[tool];
const FIXED = { sticky: STICKIES, tape: TAPES, laser: ['#ff2d55', '#0a84ff', '#30d158'] };
const shown = (c) => (c === INK && hooks.dark() ? '#f2f2f7' : c);

function helpers(refresh) {
  const tool = settings.tool;
  const o = settings[tool];
  const set = (key, value) => {
    // Un color nuevo ocupa en la barra el sitio del que estaba elegido.
    const quick = settings.quick[quickKey(tool)];
    if (key === 'color' && quick && !quick.includes(value)) quick[Math.max(0, quick.indexOf(o.color))] = value;
    o[key] = value;
    saveSettings();
    refresh();
  };
  const swatch = (c, onclick) => el('button', { class: 'swatch' + (o.color === c ? ' active' : ''), style: `--c:${shown(c)}`, 'aria-label': 'Color ' + shown(c), onclick });
  const dots = () => el('div', { class: 'sizes' }, SIZES[tool][0].map((s, i) =>
    el('button', { class: 'dot line' + (o.size === s ? ' active' : ''), style: `--d:${2 + i * 3}px`, 'aria-label': 'Grosor ' + (i + 1), onclick: () => set('size', s) })));
  return { tool, o, set, swatch, dots };
}

/** Lo que está siempre a la vista en la barra: 3 grosores y 3 colores, como en Goodnotes. */
export function quickOptions(refresh, more) {
  const { tool, o, set, swatch, dots } = helpers(refresh);
  const out = [];
  if (SIZES[tool]) out.push(dots());
  const quick = settings.quick[quickKey(tool)];
  const colors = quick ? (quick.includes(o.color) ? quick : [...quick.slice(0, 2), o.color]) : FIXED[tool];
  // Tocar otra vez el color elegido abre la paleta completa.
  if (colors) out.push(el('div', { class: 'swatches' }, colors.map((c) => swatch(c, (e) => (o.color === c && quick ? more(e.currentTarget) : set('color', c))))));
  if (tool === 'lasso' && hooks.clipboard()) out.push(el('button', { class: 'chip', onclick: () => hooks.paste() }, 'Pegar'));
  return out;
}

/** El resto de ajustes: se abre tocando de nuevo la herramienta activa. */
export function panelOptions(refresh) {
  const { tool, o, set, swatch, dots } = helpers(refresh);
  const seg = (key, entries) => el('div', { class: 'seg' }, entries.map(([v, label]) =>
    el('button', { class: o[key] === v ? 'active' : '', onclick: () => set(key, v) }, label)));
  const chip = (key, label) => el('button', { class: 'chip' + (o[key] ? ' active' : ''), onclick: () => set(key, !o[key]) }, label);
  const colors = () => {
    const list = tool === 'highlighter' ? HIGHLIGHTS : settings.colors;
    const picker = el('input', { type: 'color', value: o.color, 'aria-label': 'Color personalizado' });
    picker.onchange = () => set('color', picker.value);
    return el('div', { class: 'swatches' }, list.map((c) => swatch(c, () => set('color', c))),
      el('label', { class: 'swatch custom' + (list.includes(o.color) ? '' : ' active'), style: `--c:${shown(o.color)}` }, picker));
  };
  const slider = () => {
    const [, min, max, step] = SIZES[tool];
    const range = el('input', { type: 'range', min, max, step, value: o.size, 'aria-label': 'Grosor' });
    range.onchange = () => set('size', +range.value);
    return el('div', { class: 'sizes' }, dots(), range);
  };
  const hint = (text) => el('small', {}, text);
  switch (tool) {
    case 'pen': return [seg('kind', [['fountain', 'Estilográfica'], ['ball', 'Bolígrafo'], ['brush', 'Pincel'], ['pencil', 'Lápiz']]), colors(), slider()];
    case 'highlighter': return [colors(), slider(), chip('straight', 'Línea recta')];
    case 'eraser': return [seg('mode', [['stroke', 'Trazo entero'], ['pixel', 'Precisión']]), slider(), chip('onlyHighlighter', 'Solo resaltador')];
    case 'shape': return [seg('kind', [['line', 'Línea'], ['arrow', 'Flecha'], ['rect', 'Rectángulo'], ['ellipse', 'Elipse'], ['triangle', 'Triángulo']]), colors(), slider(), chip('fill', 'Relleno')];
    case 'text': return [colors(), slider(), hint('Toca la hoja para escribir.')];
    case 'sticky': return [el('div', { class: 'swatches' }, STICKIES.map((c) => swatch(c, () => set('color', c)))), hint('Toca la hoja para pegar una nota.')];
    case 'tape': return [el('div', { class: 'swatches' }, TAPES.map((c) => swatch(c, () => set('color', c)))), slider(), hint('Toca una cinta para ver lo que tapa.')];
    case 'laser': return [el('div', { class: 'swatches' }, FIXED.laser.map((c) => swatch(c, () => set('color', c)))), hint('No deja marca.')];
    case 'lasso': return [hint('Rodea algo para moverlo o cambiarlo.')];
    default: return [];
  }
}

/* ---------- Motor ---------- */

export function createTools(ed, app) {
  const { stage } = app;
  const touches = new Map();
  let gesture = null;
  let editing = null; // cuadro de texto abierto
  let selectionBar = null;

  const screen = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const round = (n) => Math.round(n * 10) / 10;
  const toPoint = (e) => {
    const [sx, sy] = screen(e);
    const pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    return [round((sx - ed.view.x) / ed.view.scale), round((sy - ed.view.y) / ed.view.scale), Math.round(pressure * 100) / 100];
  };
  const toScreen = (x, y) => [x * ed.view.scale + ed.view.x, y * ed.view.scale + ed.view.y];
  const inPage = ([x, y]) => x >= 0 && y >= 0 && x <= ed.page.w && y <= ed.page.h;
  // Lo nuevo va a la capa en la que se está escribiendo.
  const append = (item) => app.commit([...ed.page.items, { ...item, layer: ed.layer || undefined }]);

  /* ----- Punta del lápiz al flotar: con el tamaño y color con que va a salir ----- */
  function drawTip(ctx, [x, y]) {
    const tool = settings.tool, o = settings[tool], px = 1 / ed.view.scale;
    if (!o && tool !== 'lasso') return;
    const color = o?.color ? inkColor(o.color, ed.page) : '#7a4df0';
    const circle = (r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5 * px;
    if (tool === 'pen') {
      ctx.globalAlpha = o.kind === 'pencil' ? 0.72 : 1;
      circle(penWidth({ pen: o.kind, size: o.size }, 0.5) / 2);
      ctx.fill();
    } else if (tool === 'highlighter') {
      ctx.globalAlpha = 0.45;
      circle(o.size / 2);
      ctx.fill();
    } else if (tool === 'eraser') {
      ctx.fillStyle = '#ffffff99';
      ctx.strokeStyle = '#6b6b75';
      circle(o.size);
      ctx.fill();
      ctx.stroke();
    } else if (tool === 'shape') {
      circle(o.size / 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 12 * px, y); ctx.lineTo(x + 12 * px, y);
      ctx.moveTo(x, y - 12 * px); ctx.lineTo(x, y + 12 * px);
      ctx.stroke();
    } else if (tool === 'text') {
      const h = o.size / 2, w = o.size / 6;
      ctx.beginPath();
      ctx.moveTo(x - w, y - h); ctx.lineTo(x + w, y - h);
      ctx.moveTo(x, y - h); ctx.lineTo(x, y + h);
      ctx.moveTo(x - w, y + h); ctx.lineTo(x + w, y + h);
      ctx.stroke();
    } else if (tool === 'sticky') {
      ctx.globalAlpha = 0.7;
      ctx.fillRect(x, y, 40, 40);
    } else if (tool === 'tape') {
      ctx.globalAlpha = 0.7;
      ctx.fillRect(x - o.size / 2, y - o.size / 2, o.size, o.size);
    } else if (tool === 'laser') {
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      circle(7 * px);
      ctx.fill();
    } else {
      ctx.setLineDash([5 * px, 4 * px]);
      circle(12 * px);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ----- Regla ----- */
  const RULER_H = 90;
  const rulerLocal = ([x, y]) => {
    const r = ed.ruler, c = Math.cos(r.angle), s = Math.sin(r.angle);
    return [(x - r.x) * c + (y - r.y) * s, -(x - r.x) * s + (y - r.y) * c];
  };
  const onRuler = (pt) => ed.ruler && Math.abs(rulerLocal(pt)[1]) <= RULER_H / 2;
  // Si el trazo empieza junto a un borde, queda pegado a él.
  const rulerSnapper = (start) => {
    if (!ed.ruler) return null;
    const [, v] = rulerLocal(start);
    if (Math.abs(Math.abs(v) - RULER_H / 2) > 40) return null;
    const edge = Math.sign(v) * (RULER_H / 2 + 2);
    return (pt) => {
      const [u] = rulerLocal(pt);
      const r = ed.ruler, c = Math.cos(r.angle), s = Math.sin(r.angle);
      return [round(r.x + u * c - edge * s), round(r.y + u * s + edge * c), pt[2]];
    };
  };
  function drawRuler(ctx) {
    const r = ed.ruler;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.angle);
    ctx.fillStyle = '#9aa7c044';
    ctx.strokeStyle = '#4a5878';
    ctx.lineWidth = 1 / ed.view.scale;
    ctx.fillRect(-900, -RULER_H / 2, 1800, RULER_H);
    ctx.strokeRect(-900, -RULER_H / 2, 1800, RULER_H);
    ctx.beginPath();
    for (let u = -880; u <= 880; u += 20) { ctx.moveTo(u, -RULER_H / 2); ctx.lineTo(u, -RULER_H / 2 + (u % 100 ? 10 : 20)); }
    ctx.stroke();
    ctx.fillStyle = '#25304a';
    ctx.font = '600 20px system-ui';
    ctx.textAlign = 'center';
    let deg = Math.round(-r.angle * 180 / Math.PI);
    deg = ((deg % 180) + 180) % 180;
    ctx.fillText(deg + '°', 0, 12);
    ctx.restore();
  }

  /* ----- Caligrafía: nunca se toca lo que se está escribiendo ----- */
  // Se corrige al pasar a otro renglón o tras varios segundos sin escribir.
  let pending = [], tidyTimer = null, pendingPage = null;
  const dropPending = () => { clearTimeout(tidyTimer); pending = []; };
  const centerY = (s) => { const b = bbox(s); return b.y + b.h / 2; };

  function queueTidy(item) {
    if (pendingPage !== ed.page.id) { pending = []; pendingPage = ed.page.id; }
    // Puntos, tildes y barras no cuentan como cambio de renglón.
    if (pending.length && bbox(item).h > spacingOf(ed.page) * 0.4) {
      const ys = pending.map(centerY).sort((a, b) => a - b);
      // Cambio de renglón: el anterior ya está terminado.
      if (Math.abs(centerY(item) - ys[ys.length >> 1]) > spacingOf(ed.page) * 0.9) flushTidy();
    }
    pending.push(item);
  }
  function waitToTidy() {
    clearTimeout(tidyTimer);
    const { wait } = settings.handwriting;
    if (pending.length && wait) tidyTimer = setTimeout(() => { if (!ed.action) flushTidy(); }, wait);
  }
  function flushTidy() {
    clearTimeout(tidyTimer);
    const batch = pending;
    pending = [];
    if (!batch.length || ed.page?.id !== pendingPage) return;
    applyTidy(batch.filter((s) => ed.page.items.includes(s)));
  }
  // Es un cambio aparte en el historial: «Deshacer» devuelve la letra original.
  const improved = (strokes, options) => improve(strokes, {
    ...options, spacing: ruleFor(ed.page),
    samples: [...memory(), ...ed.page.items.filter((i) => i.t === 'stroke' && i.tool === 'pen')],
    model: letterModel(),
  });
  function applyTidy(strokes) {
    if (!strokes.length) return;
    const { smooth: soften, align } = settings.handwriting;
    const changes = improved(strokes, { soften, align });
    remember(strokes.map((s) => changes.get(s) || s));
    if (!changes.size) return;
    app.commit(ed.page.items.map((i) => changes.get(i) || i), { repaint: false });
    app.morph([...changes]);
  }

  /* ----- Acciones de cada herramienta ----- */

  function strokeAction(start, tool) {
    const o = settings[tool];
    const snap = rulerSnapper(start);
    const straight = tool === 'highlighter' && o.straight;
    const first = snap ? snap(start) : start;
    const stroke = { t: 'stroke', tool, pen: tool === 'pen' ? o.kind : undefined, color: o.color, size: o.size, points: [first], ts: Date.now() };
    let shape = null, holdTimer = null, anchor = first;
    const arm = () => {
      clearTimeout(holdTimer);
      if (!settings.snap || snap || straight) return;
      holdTimer = setTimeout(() => {
        const found = recognize(stroke);
        if (found) { shape = { ...found, ts: stroke.ts }; app.schedule(); }
      }, 550);
    };
    arm();
    let ahead = [], drawn = 1, view = '';
    const incremental = tool === 'pen' && o.kind !== 'pencil';
    return {
      predict(pts) { ahead = straight || snap ? [] : pts.slice(0, 2); },
      move(pt) {
        if (shape) return;
        if (snap) pt = snap(pt);
        if (straight) { stroke.points = [first, pt]; return; }
        const last = stroke.points.at(-1);
        if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) * ed.view.scale >= 0.7) stroke.points.push(pt);
        if (Math.hypot(pt[0] - anchor[0], pt[1] - anchor[1]) * ed.view.scale > 6) { anchor = pt; arm(); }
      },
      draw(ctx) {
        const pts = stroke.points, n = pts.length;
        if (shape || !incremental || n < 3) {
          if (shape && drawn > 1) { app.clearInk(); drawn = 1; }
          drawItem(ctx, shape || (ahead.length ? { ...stroke, points: [...pts, ...ahead] } : stroke), ed.page);
          return;
        }
        // Lo ya escrito se queda en su capa; cada fotograma solo añade lo nuevo y la punta.
        if (view !== app.viewKey()) { view = app.viewKey(); app.clearInk(); drawn = 1; }
        if (n - 1 > drawn) { drawSegments(app.inkContext(), stroke, drawn, n - 1, ed.page); drawn = n - 1; }
        const tip = { ...stroke, points: [pts[n - 2], pts[n - 1], ...ahead] };
        drawSegments(ctx, tip, 1, tip.points.length, ed.page, false);
      },
      end() {
        clearTimeout(holdTimer);
        const item = shape || stroke;
        if (ed.layer) item.layer = ed.layer;
        const writing = tool === 'pen' && !shape && !snap;
        app.commit([...ed.page.items, item], { repaint: false });
        app.paintOnTop((ctx) => drawItem(ctx, item, ed.page));
        app.clearInk();
        if (writing && (settings.handwriting.align || settings.handwriting.smooth)) queueTidy(item);
        if (ed.page.items.some((i) => i.t === 'tape')) app.schedule(true);
      },
      cancel() { clearTimeout(holdTimer); app.clearInk(); },
    };
  }

  // Borrador de precisión: parte el trazo y quita solo lo tocado.
  function splitStroke(s, x, y, reach) {
    const dense = [s.points[0]];
    for (let i = 1; i < s.points.length; i++) {
      const a = s.points[i - 1], b = s.points[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(3, reach / 3)));
      for (let k = 1; k <= n; k++) dense.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, b[2]]);
    }
    const parts = [[]];
    for (const p of dense) {
      if (Math.hypot(p[0] - x, p[1] - y) <= reach) parts.push([]);
      else parts.at(-1).push(p);
    }
    return parts.filter((p) => p.length > 1).map((points) => ({ ...s, points }));
  }

  function eraserAction(start) {
    const o = settings.eraser;
    let items = ed.page.items, last = start, cursor = start, changed = false;
    const original = ed.page.items;
    const erase = ([x, y]) => {
      const next = [];
      let hitAny = false;
      for (const item of items) {
        const skip = (o.onlyHighlighter && item.tool !== 'highlighter') || ed.page.hiddenLayers?.includes(item.layer || 0);
        // Texto, imágenes y notas se quitan con el lazo, no con el borrador.
        if (skip || !['stroke', 'shape', 'tape'].includes(item.t)) { next.push(item); continue; }
        const reach = o.size + item.size / 2;
        const pts = samples(item);
        const hit = pts.some((p, j) => distToSegment(x, y, p, pts[j + 1] || p) <= reach);
        if (!hit) { next.push(item); continue; }
        hitAny = true;
        if (item.t === 'stroke' && o.mode === 'pixel') next.push(...splitStroke(item, x, y, reach));
      }
      if (hitAny) { items = next; ed.page.items = next; changed = true; app.schedule(true); }
    };
    erase(start);
    return {
      move(pt) {
        const n = Math.max(1, Math.ceil(Math.hypot(pt[0] - last[0], pt[1] - last[1]) / (o.size / 2)));
        for (let i = 1; i <= n; i++) erase([last[0] + (pt[0] - last[0]) * i / n, last[1] + (pt[1] - last[1]) * i / n]);
        last = cursor = pt;
      },
      draw(ctx) {
        ctx.beginPath();
        ctx.arc(cursor[0], cursor[1], o.size, 0, Math.PI * 2);
        ctx.strokeStyle = '#6e6e73';
        ctx.lineWidth = 1.5 / ed.view.scale;
        ctx.stroke();
      },
      end() { if (changed) { ed.page.items = original; app.commit(items); } },
      cancel() { ed.page.items = original; app.schedule(true); },
    };
  }

  function dragShape(start, make, minSize = 8) {
    let item = null;
    return {
      move(pt) { item = make(start, pt); },
      draw(ctx) { if (item) drawItem(ctx, item, ed.page); },
      end() { if (item && Math.hypot(item.x2 - item.x1, item.y2 - item.y1) >= minSize) append(item); },
      cancel() {},
    };
  }

  function laserAction() {
    return {
      move(pt) { ed.laser.push({ x: pt[0], y: pt[1], t: performance.now() }); },
      draw() {}, end() {}, cancel() {},
    };
  }

  /* ----- Selección con lazo ----- */

  const union = (items) => {
    const boxes = items.map(bbox);
    const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
    return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
  };

  function select(items) {
    ed.selection = items.length ? { items, hidden: null, live: items } : null;
    positionOverlays();
    app.schedule(true);
  }

  function replaceSelected(changed, keep = true) {
    const map = new Map(ed.selection.items.map((it, i) => [it, changed[i]]));
    app.commit(ed.page.items.map((it) => map.get(it) || it));
    select(keep ? changed : []);
  }

  function lassoAction(start) {
    const sel = ed.selection;
    if (sel) {
      const b = union(sel.items);
      const grip = 28 / ed.view.scale;
      const resize = Math.hypot(start[0] - b.x - b.w, start[1] - b.y - b.h) < grip;
      const inside = start[0] >= b.x && start[0] <= b.x + b.w && start[1] >= b.y && start[1] <= b.y + b.h;
      if (resize || inside) {
        let moved = false;
        sel.hidden = new Set(sel.items);
        selectionBar?.remove();
        app.schedule(true);
        return {
          move(pt) {
            moved = true;
            const t = resize
              ? { k: Math.max(0.15, Math.hypot(pt[0] - b.x, pt[1] - b.y) / Math.hypot(b.w, b.h)), ox: b.x, oy: b.y }
              : { dx: pt[0] - start[0], dy: pt[1] - start[1] };
            sel.live = sel.items.map((i) => transform(i, t));
          },
          draw() {},
          end() {
            sel.hidden = null;
            if (moved) replaceSelected(sel.live); else { positionOverlays(); app.schedule(true); }
          },
          cancel() { sel.hidden = null; sel.live = sel.items; positionOverlays(); app.schedule(true); },
        };
      }
      select([]);
    }
    const poly = [start];
    return {
      move(pt) { poly.push(pt); },
      draw(ctx) {
        ctx.beginPath();
        poly.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.setLineDash([8 / ed.view.scale, 6 / ed.view.scale]);
        ctx.strokeStyle = '#0a84ff';
        ctx.lineWidth = 2 / ed.view.scale;
        ctx.stroke();
        ctx.setLineDash([]);
      },
      end() {
        const small = poly.every((p) => Math.hypot(p[0] - start[0], p[1] - start[1]) * ed.view.scale < 8);
        if (small) { // un toque selecciona el objeto de encima
          const hit = visibleItems(ed.page).reverse().find((i) => {
            const b = bbox(i);
            return start[0] >= b.x - 6 && start[0] <= b.x + b.w + 6 && start[1] >= b.y - 6 && start[1] <= b.y + b.h + 6;
          });
          select(hit ? [hit] : []);
        } else {
          select(visibleItems(ed.page).filter((i) => {
            const pts = samples(i);
            return pts.filter((p) => inPolygon(p, poly)).length >= pts.length * 0.6;
          }));
        }
        app.syncBar();
      },
      cancel() {},
    };
  }

  const removeSelected = () => {
    const gone = new Set(ed.selection.items);
    ed.selection = null;
    positionOverlays();
    app.commit(ed.page.items.filter((i) => !gone.has(i)));
  };
  const copy = () => { ed.clipboard = ed.selection.items.map((i) => ({ ...i })); app.syncBar(); };
  function paste() {
    if (!ed.clipboard.length) return;
    const copies = ed.clipboard.map((i) => ({ ...transform(i, { dx: 30, dy: 30 }), ts: Date.now() }));
    app.commit([...ed.page.items, ...copies]);
    select(copies);
  }

  function showSelectionBar() {
    selectionBar?.remove();
    selectionBar = null;
    const sel = ed.selection;
    if (!sel) return;
    const recolor = (e) => menu(e.currentTarget, settings.colors.map((c, i) => ({
      icon: 'palette', label: [ed.page.paperColor === 'black' ? 'Blanco' : 'Negro', 'Azul', 'Rojo', 'Verde', 'Morado', 'Naranja'][i] || c,
      run: () => replaceSelected(ed.selection.items.map((it) => (it.t === 'image' || it.t === 'sticky' ? it : { ...it, color: c }))),
    })));
    const only = sel.items.length === 1 && (sel.items[0].t === 'text' || sel.items[0].t === 'sticky') ? sel.items[0] : null;
    selectionBar = el('div', { class: 'selection-bar' },
      only && iconButton('text', 'Editar texto', () => { select([]); editText(only); }),
      iconButton('copy', 'Copiar', copy),
      iconButton('paste', 'Duplicar', () => { copy(); paste(); }),
      iconButton('palette', 'Color', recolor),
      sel.items.some((i) => i.t === 'stroke' && i.tool === 'pen') && iconButton('wand', 'Mejorar letra', () => {
        const changes = improved(sel.items.filter((i) => i.t === 'stroke' && i.tool === 'pen'), {});
        replaceSelected(sel.items.map((i) => changes.get(i) || i));
      }),
      iconButton('star', 'Guardar en elementos', () => saveElement(sel.items)),
      iconButton('front', 'Traer al frente', () => {
        const set = new Set(sel.items);
        app.commit([...ed.page.items.filter((i) => !set.has(i)), ...sel.items]);
      }),
      iconButton('trash', 'Eliminar', removeSelected));
    selectionBar.onpointerdown = (e) => e.stopPropagation();
    stage.append(selectionBar);
    const b = union(sel.items);
    const [sx, sy] = toScreen(b.x + b.w / 2, b.y);
    const w = selectionBar.offsetWidth;
    selectionBar.style.left = Math.max(8, Math.min(stage.clientWidth - w - 8, sx - w / 2)) + 'px';
    selectionBar.style.top = Math.max(8, Math.min(stage.clientHeight - 60, sy - 60)) + 'px';
  }

  /* ----- Texto y notas adhesivas ----- */

  function editText(item, isNew = false) {
    finishText();
    const sticky = item.t === 'sticky';
    const area = el('textarea', { class: 'text-editor' + (sticky ? ' sticky' : ''), 'aria-label': 'Texto', spellcheck: 'true' });
    area.value = item.text;
    editing = { item, area, isNew };
    area.onpointerdown = (e) => e.stopPropagation();
    area.oninput = () => positionOverlays();
    area.onblur = () => finishText();
    area.onkeydown = (e) => { if (e.key === 'Escape') finishText(); };
    stage.append(area);
    if (!isNew) editing.hidden = new Set([item]);
    ed.selection = null;
    if (editing.hidden) ed.selection = { items: [], live: [], hidden: editing.hidden, editing: true };
    positionOverlays();
    area.focus();
    app.schedule(true);
  }

  function finishText() {
    if (!editing) return;
    const { item, area, isNew } = editing;
    editing = null;
    const text = area.value.replace(/\s+$/, '');
    area.remove();
    ed.selection = null;
    const next = { ...item, text };
    if (item.t === 'sticky') next.h = Math.max(item.h, textHeight({ ...next, w: item.w - 28 }) + 28);
    const empty = !text && item.t === 'text';
    if (isNew) { if (!empty) append(next); }
    else if (text !== item.text) app.commit(ed.page.items.flatMap((i) => (i === item ? (empty ? [] : [next]) : [i])));
    app.schedule(true);
  }

  function positionOverlays() {
    closeWheel();
    if (editing) {
      const { item, area } = editing;
      const pad = item.t === 'sticky' ? 14 : 0;
      const [sx, sy] = toScreen(item.x, item.y);
      const k = ed.view.scale;
      const content = textHeight({ text: area.value + ' ', size: item.size, w: item.w - pad * 2 }) + pad * 2;
      Object.assign(area.style, {
        left: sx + 'px', top: sy + 'px', width: item.w + 'px', height: Math.max(item.h || 0, content) + 'px',
        padding: pad + 'px', fontSize: item.size + 'px', transform: `scale(${k})`,
        color: item.t === 'sticky' ? INK : ed.page.paperColor === 'black' && item.color === INK ? '#f2f2f7' : item.color,
        background: item.t === 'sticky' ? item.color : 'transparent',
      });
      selectionBar?.remove();
      selectionBar = null;
    } else showSelectionBar();
  }

  const textAt = (pt, type) => visibleItems(ed.page).reverse().find((i) => {
    if (i.t !== type) return false;
    const b = bbox(i);
    return pt[0] >= b.x && pt[0] <= b.x + b.w && pt[1] >= b.y && pt[1] <= b.y + Math.max(b.h, i.size);
  });

  function textTap(pt, type) {
    const existing = textAt(pt, type);
    if (existing) return editText(existing);
    const o = settings[type];
    const item = type === 'sticky'
      ? { t: 'sticky', x: Math.min(pt[0], ed.page.w - 280), y: pt[1], w: 280, h: 220, size: 26, color: o.color, text: '', ts: Date.now() }
      : { t: 'text', x: pt[0], y: pt[1] - o.size * 0.6, w: Math.max(200, Math.min(700, ed.page.w - pt[0] - 20)), size: o.size, color: o.color, text: '', ts: Date.now() };
    editText(item, true);
  }

  /* ----- Cinta ----- */

  function toggleTape(pt) {
    const tape = visibleItems(ed.page).reverse().find((i) => i.t === 'tape' && distToSegment(pt[0], pt[1], [i.x1, i.y1], [i.x2, i.y2]) <= i.size / 2);
    if (!tape) return false;
    // Mostrar u ocultar no cuenta como cambio deshacible.
    ed.page.items = ed.page.items.map((i) => (i === tape ? { ...tape, open: !tape.open } : i));
    app.touch();
    app.schedule(true);
    return true;
  }

  function startAction(pt) {
    const tool = settings.tool;
    if (tool === 'eraser') return eraserAction(pt);
    if (tool === 'lasso') return lassoAction(pt);
    if (!inPage(pt)) return null;
    if (tool === 'pen' || tool === 'highlighter') return strokeAction(pt, tool);
    if (tool === 'laser') return laserAction();
    if (tool === 'shape') {
      const o = settings.shape;
      return dragShape(pt, (a, b) => ({ t: 'shape', shape: o.kind, x1: a[0], y1: a[1], x2: b[0], y2: b[1], color: o.color, size: o.size, fill: o.fill, ts: Date.now() }));
    }
    if (tool === 'tape') {
      const o = settings.tape;
      const drag = dragShape(pt, (a, b) => ({ t: 'tape', x1: a[0], y1: a[1], x2: b[0], y2: b[1], size: o.size, color: o.color, open: false }), 20);
      let moved = false;
      return { ...drag, move(q) { moved ||= Math.hypot(q[0] - pt[0], q[1] - pt[1]) * ed.view.scale > 8; if (moved) drag.move(q); }, end() { if (moved) drag.end(); else toggleTape(pt); } };
    }
    if (tool === 'text' || tool === 'sticky') {
      let moved = false;
      return { move(q) { moved ||= Math.hypot(q[0] - pt[0], q[1] - pt[1]) * ed.view.scale > 10; }, draw() {}, end() { if (!moved) textTap(pt, tool); }, cancel() {} };
    }
    return null;
  }

  function cancelAction() {
    if (!ed.action) return;
    const a = ed.action;
    ed.action = null;
    a.cancel();
    app.schedule(true);
    waitToTidy();
  }
  function endAction() {
    const a = ed.action;
    ed.action = null;
    a.end();
    app.schedule();
    waitToTidy();
  }

  /* ----- Cambio rápido: mantener el lápiz quieto abre una rueda ----- */
  let wheel = null, press = null, lastTap = 0;
  const closeWheel = () => { wheel?.remove(); wheel = null; };
  const endPress = () => { clearTimeout(press?.timer); press = null; };
  function openWheel(x, y) {
    closeWheel();
    const options = [
      ['pen', 'Pluma', () => app.setTool('pen')], ['highlighter', 'Resaltar', () => app.setTool('highlighter')],
      ['eraser', 'Borrar', () => app.setTool('eraser')], ['lasso', 'Lazo', () => app.setTool('lasso')],
      ['shape', 'Formas', () => app.setTool('shape')], ['undo', 'Deshacer', () => app.undo()],
    ];
    wheel = el('div', { class: 'wheel' }, options.map(([ic, label, run], i) => {
      const b = toolButton(ic, label, label, () => { closeWheel(); run(); }, 'tool tool-' + ic + (ic === settings.tool ? ' active' : ''));
      const a = (i / options.length) * Math.PI * 2 - Math.PI / 2;
      b.style.setProperty('--x', Math.round(Math.cos(a) * 88) + 'px');
      b.style.setProperty('--y', Math.round(Math.sin(a) * 88) + 'px');
      b.style.setProperty('--i', i);
      return b;
    }));
    wheel.style.left = Math.max(124, Math.min(stage.clientWidth - 124, x)) + 'px';
    wheel.style.top = Math.max(124, Math.min(stage.clientHeight - 124, y)) + 'px';
    stage.append(wheel);
  }

  /* ----- Gestos con dedos: mover, zoom, regla, toques ----- */

  function startTouch(e) {
    touches.set(e.pointerId, screen(e));
    if (!gesture) gesture = { t: performance.now(), fingers: 0, travel: 0, dx: 0, dy: 0, fitted: ed.fitted, ruler: onRuler(toPoint(e)), at: toPoint(e) };
    gesture.fingers = Math.max(gesture.fingers, touches.size);
  }

  function moveTouch(e) {
    const before = [...touches.values()];
    const prev = touches.get(e.pointerId);
    const now = screen(e);
    touches.set(e.pointerId, now);
    const after = [...touches.values()];
    gesture.travel += Math.hypot(now[0] - prev[0], now[1] - prev[1]);
    const center = (l) => [(l[0][0] + (l[1] || l[0])[0]) / 2, (l[0][1] + (l[1] || l[0])[1]) / 2];
    const c0 = center(before), c1 = center(after);
    const two = after.length > 1;
    const span = (l) => Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) || 1;
    if (gesture.ruler && ed.ruler) {
      ed.ruler.x += (c1[0] - c0[0]) / ed.view.scale;
      ed.ruler.y += (c1[1] - c0[1]) / ed.view.scale;
      if (two) {
        const angle = (l) => Math.atan2(l[1][1] - l[0][1], l[1][0] - l[0][0]);
        ed.ruler.angle += angle(after) - angle(before);
      }
      app.schedule();
      return;
    }
    gesture.dx += c1[0] - c0[0];
    gesture.dy += c1[1] - c0[1];
    if (gesture.travel < 8) return;
    app.zoomAt(two ? span(after) / span(before) : 1, c1[0], c1[1], c0[0], c0[1]);
    if (!two && gesture.fitted) ed.fitted = true; // deslizar no cuenta como zoom
  }

  function endTouch(e, cancelled) {
    if (!touches.delete(e.pointerId) || touches.size) return;
    const g = gesture;
    gesture = null;
    if (cancelled) return;
    const quick = performance.now() - g.t < 350 && g.travel < 14 * g.fingers;
    if (quick && g.fingers === 2) { if (!ed.reading) app.undo(); }
    else if (quick && g.fingers === 3) { if (!ed.reading) app.redo(); }
    else if (quick && g.fingers === 1) {
      // Tocar una cinta la destapa; dos toques seguidos cambian de herramienta.
      if (!toggleTape(g.at) && !ed.reading) {
        if (performance.now() - lastTap < 350) { lastTap = 0; app.swapTool(); }
        else lastTap = performance.now();
      }
    }
    else if (g.fingers === 1 && !g.ruler && g.fitted && Math.abs(g.dx) > 90 && Math.abs(g.dx) > 2 * Math.abs(g.dy)) {
      if (g.dx < 0) app.nextPage(); else if (ed.index > 0) app.showPage(ed.index - 1); else app.fit();
    }
  }

  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.selection-bar, .text-editor, .wheel')) return;
    e.preventDefault();
    if (wheel) { closeWheel(); return; }
    if (editing) { finishText(); return; }
    document.activeElement?.blur();
    stage.setPointerCapture(e.pointerId);
    if (ed.reading) { if (e.button === 0 || e.pointerType !== 'mouse') startTouch(e); return; }

    if (e.pointerType === 'pen') {
      if (!settings.penSeen) { settings.penSeen = true; settings.finger = false; saveSettings(); app.syncBar(); }
      if (ed.action && ed.action.type !== 'pen') cancelAction();
      touches.clear();
      gesture = null;
    } else if (e.pointerType === 'touch') {
      if (ed.action?.type === 'pen') return; // rechazo de la palma
      if (!settings.finger || gesture || ed.action || onRuler(toPoint(e))) {
        if (ed.action) { // un segundo dedo convierte el trazo en zoom
          startTouch({ pointerId: ed.action.id, clientX: ed.action.at[0], clientY: ed.action.at[1] });
          cancelAction();
        }
        startTouch(e);
        return;
      }
    } else if (e.button !== 0) return;

    if (ed.action) return;
    clearTimeout(tidyTimer);
    const action = startAction(toPoint(e));
    if (action) {
      ed.action = Object.assign(action, { id: e.pointerId, type: e.pointerType, at: [e.clientX, e.clientY] });
      ed.hover = null;
      db.defer();
      if (e.pointerType === 'pen') {
        const [sx, sy] = screen(e);
        press = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { press = null; cancelAction(); openWheel(sx, sy); }, 550) };
      }
      app.schedule();
    } else if (e.pointerType === 'touch') startTouch(e);
  });

  stage.addEventListener('pointermove', (e) => {
    const a = ed.action;
    if (a && e.pointerId === a.id) {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 7) endPress();
      a.at = [e.clientX, e.clientY];
      const events = e.getCoalescedEvents?.() || [];
      for (const ev of events.length ? events : [e]) a.move(toPoint(ev));
      let next = e.getPredictedEvents?.() || [];
      const before = a.last;
      a.last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      if (!next.length && e.pointerType === 'pen' && before && e.timeStamp > before.t) {
        const dx = e.clientX - before.x, dy = e.clientY - before.y;
        const k = Math.min(12 / (e.timeStamp - before.t), 10 / (Math.hypot(dx, dy) || 1));
        next = [{ clientX: e.clientX + dx * k, clientY: e.clientY + dy * k, pointerType: 'pen', pressure: e.pressure }];
      }
      a.predict?.(next.map(toPoint));
      app.drawNow(); // sin esperar al siguiente fotograma
    } else if (touches.has(e.pointerId)) moveTouch(e);
    else if (e.pointerType === 'pen' && !a) {
      // Lápiz flotando sobre la pantalla (iPad compatibles).
      if (!e.buttons) { ed.hover = toPoint(e); app.drawNow(); }
    }
  });
  stage.addEventListener('pointerleave', () => { if (ed.hover) { ed.hover = null; app.schedule(); } });
  const release = (cancelled) => (e) => {
    endPress();
    if (ed.action && e.pointerId === ed.action.id) (cancelled ? cancelAction : endAction)();
    else endTouch(e, cancelled);
  };
  stage.addEventListener('pointerup', release(false));
  stage.addEventListener('pointercancel', release(true));

  // Trackpad o ratón: desplazar, y Ctrl + rueda para zoom.
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [sx, sy] = screen(e);
    if (e.ctrlKey) app.zoomAt(Math.exp(-e.deltaY / 200), sx, sy);
    else app.zoomAt(1, sx - e.deltaX, sy - e.deltaY, sx, sy);
  }, { passive: false });

  // Evita que iPadOS active «Escribir a mano» sobre la hoja o haga zoom de la web.
  for (const type of ['touchstart', 'touchmove']) {
    stage.addEventListener(type, (e) => { if (!e.target.closest('.selection-bar, .text-editor, .wheel')) e.preventDefault(); }, { passive: false });
  }

  const api = {
    select, finishText, positionOverlays, dropPending,
    reset() {
      flushTidy();
      cancelAction();
      finishText();
      ed.selection = null;
      ed.laser = [];
      touches.clear();
      gesture = null;
      selectionBar?.remove();
      selectionBar = null;
      endPress();
      closeWheel();
      ed.hover = null;
    },
    deleteSelection() { if (ed.selection?.items.length) removeSelected(); },
    toggleRuler() {
      ed.ruler = ed.ruler ? null : { x: ed.page.w / 2, y: (stage.clientHeight / 2 - ed.view.y) / ed.view.scale, angle: 0 };
      app.schedule();
    },
    drawOverlay(ctx) {
      ed.action?.draw(ctx);
      if (ed.hover && !ed.action) drawTip(ctx, ed.hover);
      const sel = ed.selection;
      if (sel && !sel.editing) {
        if (sel.hidden) sel.live.forEach((i) => drawItem(ctx, i, ed.page));
        const b = union(sel.live);
        const px = 1 / ed.view.scale;
        ctx.setLineDash([8 * px, 6 * px]);
        ctx.strokeStyle = '#0a84ff';
        ctx.lineWidth = 2 * px;
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.setLineDash([]);
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(b.x + b.w, b.y + b.h, 10 * px, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      if (ed.ruler) drawRuler(ctx);
      if (ed.laser.length) {
        const now = performance.now();
        ed.laser = ed.laser.filter((p) => now - p.t < 700);
        const color = settings.laser.color;
        ctx.strokeStyle = ctx.fillStyle = color;
        ctx.lineCap = 'round';
        ctx.lineWidth = 6 / ed.view.scale;
        for (let i = 1; i < ed.laser.length; i++) {
          ctx.globalAlpha = 1 - (now - ed.laser[i].t) / 700;
          ctx.beginPath();
          ctx.moveTo(ed.laser[i - 1].x, ed.laser[i - 1].y);
          ctx.lineTo(ed.laser[i].x, ed.laser[i].y);
          ctx.stroke();
        }
        const head = ed.laser.at(-1);
        if (head) {
          ctx.globalAlpha = 1;
          ctx.shadowColor = color;
          ctx.shadowBlur = 20;
          ctx.beginPath();
          ctx.arc(head.x, head.y, 8 / ed.view.scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          app.schedule();
        }
        ctx.globalAlpha = 1;
      }
    },
  };
  hooks = { clipboard: () => ed.clipboard.length, paste, dark: () => ed.page.paperColor === 'black' };
  return api;
}
