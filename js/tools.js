// Herramientas y entrada: Apple Pencil, dedos y ratón.
import { el, icon, iconButton, toolButton, menu, toast } from './ui.js';
import { drawSegments, drawItem, headOf, FONTS, PAPERS, bbox, spacingOf, samples, transform, visibleItems, inPolygon, distToSegment, recognize, textHeight, INK } from './render.js';
import * as db from './db.js';
import { settings, saveSettings } from './settings.js';
import { improve, ruleFor } from './handwriting.js';
import { saveElement } from './elements.js';
import { letterModel, memory, remember } from './myletters.js';
import { beautify, toText } from './beautify.js';
import { drawTip, tipReach } from './tips.js';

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
  shape: [[2, 3.5, 6], 1, 20, 0.5], text: [[20, 28, 44], 12, 90, 2], tape: [[24, 36, 54], 14, 90, 2], sticky: [[20, 26, 34], 14, 60, 2],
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

/** Muestra, sobre el papel de la hoja, cómo sale la herramienta con los ajustes que tiene. */
function preview(tool) {
  const o = settings[tool], W = 300, H = 74;
  const canvas = el('canvas', { class: 'tool-preview', width: W * 3, height: H * 3, 'aria-hidden': 'true' });
  const draw = (now = {}) => {
    const v = { ...o, ...now }, ctx = canvas.getContext('2d'), page = { paperColor: hooks.paper() };
    ctx.setTransform(3, 0, 0, 3, 0, 0);
    ctx.fillStyle = PAPERS[page.paperColor] || PAPERS.white;
    ctx.fillRect(0, 0, W, H);
    const wave = (n, a) => Array.from({ length: n }, (_, k) => { const t = k / (n - 1); return [26 + t * (W - 52), H / 2 + Math.sin(t * Math.PI * 3) * a * (1 - t * 0.35), 0.12 + 0.8 * Math.sin(t * Math.PI) ** 1.3]; });
    if (tool === 'pen') drawItem(ctx, { ...v, t: 'stroke', tool, pen: v.kind, points: wave(70, 20) }, page);
    else if (tool === 'highlighter') {
      drawItem(ctx, { t: 'text', text: 'Lo importante', size: 26, color: INK, x: 62, y: 20, w: 220 }, page);
      drawItem(ctx, { ...v, t: 'stroke', tool, points: v.straight ? [[46, H / 2, 0.5], [W - 46, H / 2, 0.5]] : wave(40, 3) }, page);
    } else if (tool === 'shape') {
      const flat = ['line', 'arrow', 'double'].includes(v.kind);
      drawItem(ctx, { ...v, t: 'shape', shape: v.kind, x1: flat ? 60 : 110, y1: flat ? 50 : 12, x2: flat ? W - 60 : 190, y2: flat ? 24 : H - 12 }, page);
    } else if (tool === 'tape') drawItem(ctx, { ...v, t: 'tape', x1: 40, y1: H / 2, x2: W - 40, y2: H / 2 }, page);
    else if (tool === 'text') drawItem(ctx, { ...v, t: 'text', text: 'Así se verá', size: Math.min(v.size, 44), x: 20, y: H / 2 - Math.min(v.size, 44) * 0.6, w: W - 40 }, page);
  };
  draw();
  return { canvas, draw };
}

/** El resto de ajustes: se abre tocando de nuevo la herramienta activa. */
export function panelOptions(refresh) {
  const { tool, o, set, swatch, dots } = helpers(refresh);
  const show = ['pen', 'highlighter', 'shape', 'tape', 'text'].includes(tool) ? preview(tool) : null;
  const seg = (key, entries) => el('div', { class: 'seg' }, entries.map(([v, label]) =>
    el('button', { class: o[key] === v ? 'active' : '', onclick: () => set(key, v) }, label)));
  const chip = (key, label) => el('button', { class: 'chip' + (o[key] ? ' active' : ''), 'aria-pressed': String(Boolean(o[key])), onclick: () => set(key, !o[key]) }, label);
  const chips = (...list) => el('div', { class: 'chip-row' }, list);
  const colors = () => {
    const list = tool === 'highlighter' ? HIGHLIGHTS : settings.colors;
    const picker = el('input', { type: 'color', value: o.color, 'aria-label': 'Color personalizado' });
    picker.onchange = () => set('color', picker.value);
    return el('div', { class: 'swatches' }, list.map((c) => swatch(c, () => set('color', c))),
      el('label', { class: 'swatch custom' + (list.includes(o.color) ? '' : ' active'), style: `--c:${shown(o.color)}` }, picker));
  };
  const plain = (list) => el('div', { class: 'swatches' }, list.map((c) => swatch(c, () => set('color', c))));
  // Control con nombre y valor: la muestra cambia mientras se arrastra.
  const range = (key, label, [min, max, step], say) => {
    const value = el('output', {}, say(o[key]));
    const input = el('input', { type: 'range', min, max, step, value: o[key], 'aria-label': label });
    input.oninput = () => { value.textContent = say(+input.value); show?.draw({ [key]: +input.value }); };
    input.onchange = () => set(key, +input.value);
    return el('label', { class: 'slider' }, el('span', {}, label), input, value);
  };
  const percent = (v) => Math.round(v * 100) + ' %';
  const size = (label = 'Grosor') => range('size', label, SIZES[tool].slice(1), (v) => String(v).replace('.', ','));
  const hint = (text) => el('small', {}, text);
  const body = {
    pen: () => [seg('kind', [['fountain', 'Estilográfica'], ['ball', 'Bolígrafo'], ['brush', 'Pincel'], ['pencil', 'Lápiz']]), colors(), size(),
      ['fountain', 'brush'].includes(o.kind) && range('press', 'Presión', [0, 1.5, 0.1], percent),
      range('steady', 'Pulso firme', [0, 1, 0.1], (v) => (v ? percent(v) : 'No')), savedPens(o, refresh)],
    highlighter: () => [seg('tip', [['round', 'Punta redonda'], ['chisel', 'Punta plana']]), colors(), size(), range('alpha', 'Intensidad', [0.2, 0.8, 0.05], percent), chips(chip('straight', 'Línea recta'))],
    eraser: () => [seg('mode', [['stroke', 'Trazo entero'], ['pixel', 'Precisión']]), size('Tamaño'), chips(chip('onlyHighlighter', 'Solo resaltador'), chip('back', 'Volver al terminar')), hint('«Volver al terminar» recupera la herramienta anterior al levantar el lápiz.')],
    shape: () => [seg('kind', [['line', 'Línea'], ['arrow', 'Flecha'], ['double', 'Doble flecha'], ['rect', 'Rectángulo'], ['ellipse', 'Elipse'], ['triangle', 'Triángulo'], ['diamond', 'Rombo'], ['hexagon', 'Hexágono'], ['star', 'Estrella']]), colors(), size(),
      seg('dash', [['solid', 'Continua'], ['dashed', 'Rayas'], ['dotted', 'Puntos']]),
      !['line', 'arrow', 'double'].includes(o.kind) && seg('fill', [[false, 'Sin relleno'], [true, 'Suave'], ['solid', 'Sólido']]),
      chips(chip('regular', 'Medidas exactas')), hint('Líneas cada 15° y formas con lados iguales.')],
    text: () => [seg('font', [['plain', 'Normal'], ['rounded', 'Redonda'], ['serif', 'Clásica'], ['mono', 'Máquina']]), colors(), size('Tamaño'),
      seg('align', [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']]), chips(chip('bold', 'Negrita')), hint('Toca la hoja para escribir.')],
    sticky: () => [plain(STICKIES), size('Letra'), hint('Toca la hoja para pegar una nota.')],
    tape: () => [seg('pattern', [['stripes', 'Rayas'], ['dots', 'Lunares'], ['grid', 'Cuadros'], ['plain', 'Lisa']]), plain(TAPES), size('Ancho'), hint('Toca una cinta para ver lo que tapa.')],
    laser: () => [seg('mode', [['trail', 'Con rastro'], ['dot', 'Solo punto']]), plain(FIXED.laser), o.mode === 'trail' && seg('fade', [[700, 'Breve'], [1800, 'Medio'], [4000, 'Largo']]), hint('No deja marca.')],
    lasso: () => [seg('mode', [['free', 'A mano'], ['rect', 'Rectángulo']]), seg('only', [['all', 'Todo'], ['ink', 'Solo escritura'], ['marks', 'Solo resaltado'], ['rest', 'Solo objetos']]), hint('Rodea algo para moverlo o cambiarlo.')],
  }[tool];
  return [show?.canvas, ...(body?.() || [])].filter(Boolean);
}

/** Plumas guardadas: tipo, color, grosor y presión en un toque. */
function savedPens(o, refresh) {
  const KEYS = ['kind', 'color', 'size', 'press', 'steady'];
  const now = Object.fromEntries(KEYS.map((k) => [k, o[k]]));
  const same = (p) => KEYS.every((k) => p[k] === now[k]);
  const done = () => { saveSettings(); refresh(); };
  const known = settings.pens.some(same);
  return el('div', { class: 'saved-pens' }, settings.pens.map((p) => {
    const c = el('canvas', { width: 132, height: 84 }), ctx = c.getContext('2d');
    ctx.scale(3, 3);
    drawItem(ctx, { ...p, t: 'stroke', tool: 'pen', pen: p.kind, size: Math.min(p.size, 9), points: Array.from({ length: 24 }, (_, i) => [7 + i * 1.3, 14 + Math.sin(i / 23 * Math.PI * 2) * 7, 0.2 + 0.6 * Math.sin(i / 23 * Math.PI)]) }, { paperColor: hooks.paper() });
    return el('button', { class: 'saved-pen' + (same(p) ? ' active' : ''), style: `background:${PAPERS[hooks.paper()] || PAPERS.white}`, 'aria-label': 'Usar pluma guardada', onclick: () => { Object.assign(o, p); done(); } }, c);
  }), known
    ? el('button', { class: 'chip', onclick: () => { settings.pens = settings.pens.filter((p) => !same(p)); done(); } }, 'Quitar')
    : settings.pens.length < 5 && el('button', { class: 'chip', onclick: () => { settings.pens = [...settings.pens, now]; done(); } }, '+ Guardar pluma'));
}

/* ---------- Motor ---------- */

export function createTools(ed, app) {
  const { stage } = app;
  const touches = new Map();
  let gesture = null;
  let editing = null; // cuadro de texto abierto
  let selectionBar = null;

  // Dónde está la hoja en la pantalla se mide al empezar cada gesto, no en cada punto.
  let frame = { left: 0, top: 0 };
  const place = () => { frame = stage.getBoundingClientRect(); };
  const screen = (e) => [e.clientX - frame.left, e.clientY - frame.top];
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

  /* ----- Punta del lápiz al flotar: con la forma, el tamaño y el color con que va a salir ----- */
  function tip(ctx) {
    const { at, born, lean } = ed.hover, tool = settings.tool, o = settings[tool];
    if (tool === 'eraser') { // lo que se va a borrar se ve antes de tocar
      const reach = o.size;
      for (const i of visibleItems(ed.page)) {
        if (!erasable(i)) continue;
        const b = bbox(i);
        if (at[0] < b.x - reach || at[0] > b.x + b.w + reach || at[1] < b.y - reach || at[1] > b.y + b.h + reach) continue;
        const pts = samples(i), r = reach + i.size / 2;
        if (o.mode === 'stroke' && pts.some((p, j) => distToSegment(at[0], at[1], p, pts[j + 1] || p) <= r)) drawItem(ctx, { ...i, color: '#ff4d6d' }, ed.page);
      }
    }
    if (drawTip(ctx, { at, tool, o, page: ed.page, scale: ed.view.scale, born, lean })) app.schedule();
  }
  const erasable = (i) => ['stroke', 'shape', 'tape'].includes(i.t) && !(settings.eraser.onlyHighlighter && i.tool !== 'highlighter');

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
    const page = ed.page;
    busy = busy.then(async () => {
      const final = await prettier(strokes, changes, soften, ruleFor(page));
      // Mientras se leía pudo deshacerse o borrarse algo: solo se cambia lo que sigue en la hoja.
      const pairs = [...final].filter(([s]) => page.items.includes(s));
      if (!pairs.length) return;
      const swap = new Map(pairs);
      app.commit(page.items.flatMap((i) => swap.get(i) || [i]), { repaint: false, page });
      if (page === ed.page) app.morph(pairsOf(swap));
    }).catch((err) => console.error('Corrección', err));
  }
  let busy = Promise.resolve();
  /** Lee las letras y las lleva al estilo elegido. Si el lector falla, queda la corrección básica. */
  async function prettier(strokes, changes, soften, spacing) {
    const out = new Map([...changes].map(([s, n]) => [s, [n]]));
    const { style, amount } = settings.handwriting;
    if (!soften || style === 'none' || !amount) return out;
    const clean = strokes.map((s) => changes.get(s) || s);
    try {
      const nicer = await beautify(clean, { style, amount, spacing, raw: strokes });
      strokes.forEach((s, i) => { const n = nicer.get(clean[i]); if (n) out.set(s, n); });
    } catch (err) { console.error('Lector', err); }
    return out;
  }
  // Un trazo que desaparece se funde con el nuevo más cercano.
  const pairsOf = (swap) => {
    const fresh = [...swap.values()].flat();
    const mid = (s) => { const b = bbox(s); return [b.x + b.w / 2, b.y + b.h / 2]; };
    return [...swap].flatMap(([from, list]) => {
      if (list.length) return list.map((to) => [from, to]);
      const [x, y] = mid(from);
      const to = fresh.reduce((a, s) => { const [p, q] = mid(s), d = Math.hypot(p - x, q - y); return !a || d < a.d ? { s, d } : a; }, null)?.s;
      return to ? [[from, to]] : [];
    });
  };

  /* ----- Acciones de cada herramienta ----- */

  const penReach = (s) => s.size * 2.4 + 6;
  function strokeAction(start, tool) {
    const o = settings[tool];
    const snap = rulerSnapper(start);
    const straight = tool === 'highlighter' && o.straight;
    const first = snap ? snap(start) : start;
    const look = tool === 'pen' ? { pen: o.kind, press: o.press === 1 ? undefined : o.press } : { alpha: o.alpha === 0.45 ? undefined : o.alpha, tip: o.tip === 'chisel' ? 'chisel' : undefined };
    const stroke = { t: 'stroke', tool, ...look, color: o.color, size: o.size, points: [first], ts: Date.now() };
    const hold = tool === 'pen' ? (o.steady || 0) * 0.82 : 0; // pulso firme: la tinta sigue al lápiz con algo de calma
    let raw = first;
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
      predict(pts) { ahead = straight || snap || hold ? [] : pts.slice(0, 2); },
      // Solo cambia la punta: no hace falta limpiar toda la pantalla.
      area() {
        if (shape || !incremental || stroke.points.length < 3) return null;
        const pts = [...stroke.points.slice(-3), ...ahead], r = penReach(stroke);
        return [Math.min(...pts.map((p) => p[0])) - r, Math.min(...pts.map((p) => p[1])) - r, Math.max(...pts.map((p) => p[0])) + r, Math.max(...pts.map((p) => p[1])) + r];
      },
      move(pt) {
        if (shape) return;
        if (snap) pt = snap(pt);
        if (straight) { stroke.points = [first, pt]; return; }
        const last = stroke.points.at(-1);
        raw = pt;
        if (hold) pt = [round(last[0] + (pt[0] - last[0]) * (1 - hold)), round(last[1] + (pt[1] - last[1]) * (1 - hold)), pt[2]];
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
        if (hold && !shape) stroke.points.push(raw); // termina donde se levantó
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
        // Texto, imágenes y notas se quitan con el lazo, no con el borrador.
        if (!erasable(item) || ed.page.hiddenLayers?.includes(item.layer || 0)) { next.push(item); continue; }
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
      end() {
        if (changed) { ed.page.items = original; app.commit(items); }
        if (changed && o.back) app.swapBack();
      },
      cancel() { ed.page.items = original; app.schedule(true); },
    };
  }

  // Líneas cada 15°; las demás formas, con ancho y alto iguales.
  function exact(a, b, line) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    if (line) { const turn = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * Math.PI / 12, len = Math.hypot(dx, dy); return [round(a[0] + Math.cos(turn) * len), round(a[1] + Math.sin(turn) * len)]; }
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return [a[0] + side * (Math.sign(dx) || 1), a[1] + side * (Math.sign(dy) || 1)];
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
      move(pt) { const p = { x: pt[0], y: pt[1], t: performance.now() }; if (settings.laser.mode === 'dot') ed.laser = [p]; else ed.laser.push(p); },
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
    let poly = [start];
    const { mode, only } = settings.lasso;
    const wanted = (i) => only === 'all' || (only === 'ink' ? i.t === 'stroke' && i.tool === 'pen' : only === 'marks' ? i.tool === 'highlighter' : i.t !== 'stroke');
    return {
      move(pt) { if (mode === 'rect') poly = [start, [pt[0], start[1]], pt, [start[0], pt[1]]]; else poly.push(pt); },
      draw(ctx) {
        ctx.beginPath();
        poly.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        if (mode === 'rect') ctx.closePath();
        ctx.fillStyle = '#0a84ff14';
        ctx.fill();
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
            if (!wanted(i)) return false;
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
      sel.items.some((i) => i.t === 'stroke' && i.tool === 'pen') && iconButton('wand', 'Mejorar letra', async () => {
        const ink = penStrokes(sel.items);
        const swap = await prettier(ink, improved(ink, {}), true, ruleFor(ed.page));
        if (ed.selection !== sel || !swap.size) return;
        app.commit(ed.page.items.flatMap((i) => swap.get(i) || [i]));
        select(sel.items.flatMap((i) => swap.get(i) || [i]));
      }),
      penStrokes(sel.items).length > 0 && iconButton('letter', 'Convertir en texto', () => convert(sel)),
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

  const penStrokes = (items) => items.filter((i) => i.t === 'stroke' && i.tool === 'pen');
  async function convert(sel) {
    const ink = penStrokes(sel.items);
    const text = await toText(ink, { spacing: ruleFor(ed.page) }).catch(() => '');
    if (ed.selection !== sel) return;
    if (!text) return toast('No se pudo leer esa letra.');
    const b = union(ink), gone = new Set(ink);
    const lines = text.split('\n').length;
    const size = Math.round(Math.max(18, Math.min(60, (lines > 1 ? b.h / lines : spacingOf(ed.page)) * 0.72)));
    const item = { t: 'text', x: b.x, y: b.y, w: Math.max(200, Math.min(ed.page.w - b.x - 20, b.w + 60)), size, color: ink[0].color, text, ts: Date.now(), layer: ink[0].layer };
    app.commit([...ed.page.items.filter((i) => !gone.has(i)), item]);
    select([item]);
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
      const content = textHeight({ ...item, text: area.value + ' ', w: item.w - pad * 2 }) + pad * 2;
      Object.assign(area.style, {
        left: sx + 'px', top: sy + 'px', width: item.w + 'px', height: Math.max(item.h || 0, content) + 'px',
        padding: pad + 'px', fontSize: item.size + 'px', fontWeight: item.bold ? 700 : 400, textAlign: item.align || 'left', fontFamily: FONTS[item.font] || FONTS.plain, transform: `scale(${k})`,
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
      ? { t: 'sticky', x: Math.min(pt[0], ed.page.w - 280), y: pt[1], w: 280, h: 220, size: o.size, color: o.color, text: '', ts: Date.now() }
      : { t: 'text', x: pt[0], y: pt[1] - o.size * 0.6, w: Math.max(200, Math.min(700, ed.page.w - pt[0] - 20)), size: o.size, color: o.color, bold: o.bold || undefined, align: o.align === 'left' ? undefined : o.align, font: o.font === 'plain' ? undefined : o.font, text: '', ts: Date.now() };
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

  const onDate = ([x, y]) => ed.page.date && y > 0 && y < Math.min(140, headOf(ed.page)) && x > 0 && x < 620;
  function startAction(pt) {
    const action = toolAction(pt);
    if (!action || !onDate(pt)) return action;
    let moved = false;
    const { move, end, cancel } = action;
    return Object.assign(action, {
      move(q) { moved ||= Math.hypot(q[0] - pt[0], q[1] - pt[1]) * ed.view.scale > 6; if (moved) move(q); },
      end() { if (moved) return end(); cancel(); app.schedule(true); app.changeDate(); },
    });
  }
  function toolAction(pt) {
    const tool = settings.tool;
    if (tool === 'eraser') return eraserAction(pt);
    if (tool === 'lasso') return lassoAction(pt);
    if (!inPage(pt)) return null;
    if (tool === 'pen' || tool === 'highlighter') return strokeAction(pt, tool);
    if (tool === 'laser') return laserAction();
    if (tool === 'shape') {
      const o = settings.shape;
      return dragShape(pt, (a, b) => {
        if (o.regular) b = exact(a, b, ['line', 'arrow', 'double'].includes(o.kind));
        return { t: 'shape', shape: o.kind, x1: a[0], y1: a[1], x2: b[0], y2: b[1], color: o.color, size: o.size, fill: o.fill, dash: o.dash === 'solid' ? undefined : o.dash, ts: Date.now() };
      });
    }
    if (tool === 'tape') {
      const o = settings.tape;
      const drag = dragShape(pt, (a, b) => ({ t: 'tape', x1: a[0], y1: a[1], x2: b[0], y2: b[1], size: o.size, color: o.color, pattern: o.pattern, open: false }), 20);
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

  /* ----- Cambio rápido: Safari no avisa del doble toque ni del apretón del Pencil, así que se usa la punta ----- */
  let wheel = null, press = null, tapped = null, lastTap = 0;
  const TAPPABLE = ['pen', 'highlighter', 'eraser', 'lasso', 'shape', 'laser'];
  const swap = (x, y) => (settings.swap.what === 'wheel' ? openWheel(x, y) : app.swapTool());
  /** Dos toques seguidos de la punta en el mismo sitio. Devuelve true si cambió de herramienta. */
  function penTap(e) {
    const p = press, before = tapped;
    press = tapped = null;
    if (!p || !settings.swap.tap || !TAPPABLE.includes(settings.tool) || e.timeStamp - p.t > 220) return false;
    // Muy juntos y muy seguidos: los puntos de «…» o «ü» van más separados.
    if (!before || p.t - before.t > 300 || Math.hypot(p.x - before.x, p.y - before.y) > 9 || before.page !== ed.page) { tapped = { t: e.timeStamp, x: p.x, y: p.y, items: p.items, page: ed.page }; return false; }
    cancelAction();
    if (ed.page.items !== before.items) app.undo(); // lo que dejó el primer toque
    swap(...screen(e));
    return true;
  }
  const closeWheel = () => { wheel?.remove(); wheel = null; };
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
    if (!gesture) gesture = { t: performance.now(), fingers: 0, travel: 0, dx: 0, dy: 0, trail: [], fitted: ed.fitted, ruler: onRuler(toPoint(e)), at: toPoint(e) };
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
    gesture.trail.push([e.timeStamp, gesture.dx, gesture.dy]);
    if (gesture.trail.length > 8) gesture.trail.shift();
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
    const fling = () => {
      const recent = g.trail.filter(([t]) => e.timeStamp - t < 90), a = recent[0], z = recent.at(-1);
      const dt = z && a ? z[0] - a[0] : 0;
      app.glide(dt > 4 ? (z[1] - a[1]) / dt : 0, dt > 4 ? (z[2] - a[2]) / dt : 0, g.fitted && g.fingers === 1);
    };
    if (quick && g.fingers === 2) { if (!ed.reading) app.undo(); }
    else if (quick && g.fingers === 3) { if (!ed.reading) app.redo(); }
    else if (quick && g.fingers === 1) {
      // Tocar una cinta la destapa; dos toques seguidos cambian de herramienta.
      if (onDate(g.at)) app.changeDate();
      else if (!toggleTape(g.at) && !ed.reading) {
        if (performance.now() - lastTap < 350) { lastTap = 0; swap(...screen(e)); }
        else lastTap = performance.now();
      }
    }
    else if (g.fingers === 1 && !g.ruler && g.fitted && Math.abs(g.dx) > 90 && Math.abs(g.dx) > 2 * Math.abs(g.dy)) {
      if (g.dx < 0) app.nextPage(); else if (ed.index > 0) app.showPage(ed.index - 1); else app.fit(true);
    } else if (!g.ruler && g.travel >= 8) fling();
  }

  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.selection-bar, .text-editor, .wheel')) return;
    e.preventDefault();
    place();
    app.stopGlide();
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
      if (e.pointerType === 'pen') press = { t: e.timeStamp, x: e.clientX, y: e.clientY, items: ed.page.items };
      app.drawNow(); // el primer punto aparece al instante
    } else if (e.pointerType === 'touch') startTouch(e);
  });

  /**
   * Adelanta la punta unos milisegundos para tapar lo que tarda la pantalla. Usa la predicción del sistema si la hay;
   * si no, la velocidad reciente, y se fía menos en las curvas cerradas para no pasarse.
   */
  function foresee(a, e, events) {
    const known = e.getPredictedEvents?.() || [];
    const trail = a.trail ||= [];
    for (const ev of events.length ? events : [e]) trail.push({ x: ev.clientX, y: ev.clientY, t: ev.timeStamp });
    while (trail.length > 2 && e.timeStamp - trail[0].t > 32) trail.shift();
    if (known.length) return known;
    const z = trail.at(-1), first = trail[0], mid = trail[trail.length >> 1];
    if (trail.length < 3 || z.t - mid.t < 2 || mid.t - first.t < 2) return [];
    const now = [(z.x - mid.x) / (z.t - mid.t), (z.y - mid.y) / (z.t - mid.t)];
    const old = [(mid.x - first.x) / (mid.t - first.t), (mid.y - first.y) / (mid.t - first.t)];
    const fast = Math.hypot(...now), before = Math.hypot(...old);
    if (fast < 0.05 || before < 0.02) return [];
    const along = (now[0] * old[0] + now[1] * old[1]) / (fast * before);
    const trust = Math.max(0, Math.min(1, (along - 0.5) / 0.4)) * Math.min(1, fast / before);
    const ms = Math.min(18 * trust, 14 / fast);
    return ms < 2 ? [] : [0.5, 1].map((k) => ({ clientX: z.x + now[0] * ms * k, clientY: z.y + now[1] * ms * k, pointerType: e.pointerType, pressure: e.pressure }));
  }

  stage.addEventListener('pointermove', (e) => {
    const a = ed.action;
    if (a && e.pointerId === a.id) {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 7) press = tapped = null;
      a.at = [e.clientX, e.clientY];
      const events = e.getCoalescedEvents?.() || [];
      for (const ev of events.length ? events : [e]) a.move(toPoint(ev));
      const guess = a.predict && e.pointerType !== 'touch' ? foresee(a, e, events) : [];
      a.predict?.(guess.map(toPoint));
      app.drawNow(); // sin esperar al siguiente fotograma
    } else if (touches.has(e.pointerId)) moveTouch(e);
    else if (e.pointerType === 'pen' && !a) {
      // Lápiz flotando sobre la pantalla (iPad compatibles).
      if (!e.buttons) {
        if (!ed.hover) place();
        // Hacia dónde se inclina el lápiz, si el iPad lo dice; con margen para que no parpadee.
        const tilt = e.azimuthAngle !== undefined && e.altitudeAngle < 1.5 ? Math.cos(e.azimuthAngle) : Math.sign(e.tiltX || 0);
        const lean = Math.abs(tilt) > 0.25 ? Math.sign(tilt) : ed.hover?.lean || 1;
        ed.hover = { at: toPoint(e), born: ed.hover?.born ?? performance.now(), lean };
        app.drawNow();
      }
    }
  });
  stage.addEventListener('pointerleave', () => { if (ed.hover) { ed.hover = null; app.schedule(); } });
  const release = (cancelled) => (e) => {
    if (cancelled) press = tapped = null;
    if (ed.action && e.pointerId === ed.action.id) { if (e.pointerType === 'pen' && penTap(e)) return; (cancelled ? cancelAction : endAction)(); }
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
    /** Zona de la pantalla que cambia en este momento, o null si puede ser cualquiera. En puntos de la hoja. */
    area() {
      if (ed.ruler || ed.laser.length || ed.selection) return null;
      if (ed.action) return ed.action.area?.() || null;
      if (!ed.hover || settings.tool === 'eraser') return null;
      const r = tipReach(settings.tool, settings[settings.tool], ed.view.scale) / ed.view.scale, [x, y] = ed.hover.at;
      return [x - r, y - r, x + r, y + r];
    },
    swap, select, finishText, positionOverlays, dropPending,
    settled: () => busy,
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
      press = tapped = null;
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
      if (ed.hover && !ed.action) tip(ctx);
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
        const now = performance.now(), life = settings.laser.mode === 'dot' ? 250 : settings.laser.fade;
        ed.laser = ed.laser.filter((p) => now - p.t < life || (ed.action && p === ed.laser.at(-1)));
        const color = settings.laser.color;
        ctx.strokeStyle = ctx.fillStyle = color;
        ctx.lineCap = 'round';
        ctx.lineWidth = 6 / ed.view.scale;
        for (let i = 1; i < ed.laser.length; i++) {
          ctx.globalAlpha = Math.max(0, 1 - (now - ed.laser[i].t) / life);
          ctx.lineWidth = (2 + 5 * ctx.globalAlpha) / ed.view.scale;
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
  hooks = { clipboard: () => ed.clipboard.length, paste, dark: () => ed.page.paperColor === 'black', paper: () => ed.page.paperColor };
  return api;
}
