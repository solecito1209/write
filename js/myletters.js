// «Mi letra»: lo que la app sabe de tu caligrafía. Sirve para corregir y para escribir texto con ella.
import * as db from './db.js';
import { el, modal } from './ui.js';
import { STYLES, glyphs } from './alphabet.js';

const GROUPS = {
  'Minúsculas': 'abcdefghijklmnñopqrstuvwxyz',
  'Mayúsculas': 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ',
  'Números y signos': '0123456789.,:;¿?¡!()-+=/',
};
// Cada casilla mide 100 × 120; la letra se apoya en BASE y una minúscula mide X_HEIGHT.
const W = 100, H = 120, BASE = 84, X_HEIGHT = 38;
const MEMORY = 400;

let letters = { id: 'letters', glyphs: {} };
let style = { id: 'style', strokes: [] };
let modelCache = null;

export async function loadLetters() {
  letters = await db.get('kit', 'letters') || letters;
  style = await db.get('kit', 'style') || style;
  modelCache = null;
}

/** Trazos de las letras que has enseñado: [{ char, points }]. */
export function letterModel() {
  modelCache ||= Object.entries(letters.glyphs).flatMap(([char, strokes]) => strokes.map((points) => ({ char, points })));
  return modelCache;
}
/** Trazos recientes de cualquier cuaderno: la corrección mejora cuanto más escribes. */
export const memory = () => style.strokes;
export function remember(strokes) {
  const fresh = strokes.filter((s) => s.points.length > 2 && s.points.length < 220).map((s) => ({ points: s.points }));
  if (!fresh.length) return;
  style.strokes = [...style.strokes, ...fresh].slice(-MEMORY);
  db.saveSoon('kit', style);
}

const taught = (chars) => [...chars].filter((c) => letters.glyphs[c]?.length).length;
export const ready = () => taught(GROUPS['Minúsculas']) === GROUPS['Minúsculas'].length;

/* ---------- Enseñar la letra ---------- */

function cell(char, onChange) {
  const canvas = el('canvas', { width: W * 3, height: H * 3, 'aria-label': 'Casilla para la letra ' + char });
  const ctx = canvas.getContext('2d');
  const clear = el('button', { class: 'cell-clear', 'aria-label': 'Borrar ' + char }, '×');
  const node = el('div', { class: 'cell' }, canvas, clear);
  let current = null;
  const ink = getComputedStyle(document.documentElement);
  const draw = () => {
    const strokes = letters.glyphs[char] || [];
    node.classList.toggle('done', strokes.length > 0);
    ctx.setTransform(3, 0, 0, 3, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 1;
    ctx.strokeStyle = ink.getPropertyValue('--line');
    ctx.beginPath();
    ctx.moveTo(8, BASE); ctx.lineTo(W - 8, BASE);
    ctx.moveTo(8, BASE - X_HEIGHT); ctx.lineTo(W - 8, BASE - X_HEIGHT);
    ctx.stroke();
    if (!strokes.length && !current) {
      ctx.fillStyle = ink.getPropertyValue('--muted');
      ctx.globalAlpha = 0.35;
      ctx.font = '72px ui-rounded, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(char, W / 2, BASE);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = ink.getPropertyValue('--text');
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    for (const pts of [...strokes, ...(current ? [current] : [])]) {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y + BASE) : ctx.moveTo(x, y + BASE)));
      if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1] + BASE);
      ctx.stroke();
    }
  };
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) / r.width * W * 10) / 10, Math.round(((e.clientY - r.top) / r.height * H - BASE) * 10) / 10, 0.5];
  };
  canvas.onpointerdown = (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); current = [point(e)]; draw(); };
  canvas.onpointermove = (e) => {
    if (!current) return;
    const all = e.getCoalescedEvents?.() || [];
    for (const ev of all.length ? all : [e]) current.push(point(ev));
    draw();
  };
  const finish = (keep) => () => {
    if (current && keep) {
      (letters.glyphs[char] ||= []).push(current);
      modelCache = null;
      db.saveSoon('kit', letters);
    }
    current = null;
    draw();
    onChange();
  };
  canvas.onpointerup = finish(true);
  canvas.onpointercancel = finish(false);
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  clear.onclick = () => { delete letters.glyphs[char]; modelCache = null; db.saveSoon('kit', letters); draw(); onChange(); };
  draw();
  return node;
}

export async function teachDialog() {
  let tab = 'Minúsculas';
  const tabs = el('div', { class: 'seg' });
  const grid = el('div', { class: 'cells' });
  const label = () => tabs.replaceChildren(...Object.entries(GROUPS).map(([name, chars]) =>
    el('button', { class: tab === name ? 'active' : '', onclick: () => { tab = name; fill(); } }, `${name} ${taught(chars)}/${[...chars].length}`)));
  const fill = () => { label(); grid.replaceChildren(...[...GROUPS[tab]].map((c) => cell(c, label))); };
  fill();
  await modal({
    title: 'Mi letra', wide: true,
    body: el('div', { class: 'stack' },
      el('p', { class: 'note' }, 'Escribe cada letra como más te guste. Write la usará como modelo al corregir y para pasar texto a tu letra.'),
      tabs, grid),
    actions: [{ label: 'Listo', value: true, kind: 'primary' }],
  });
  await db.flush();
}

/* ---------- Texto con tu letra ---------- */

const ACCENTS = { '\u0301': 'acute', '\u0308': 'dots' };
const boxOf = (strokes) => {
  const pts = strokes.flat();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys) };
};

/** Trazos de un carácter. Las tildes se añaden solas; sin mayúscula propia se agranda la minúscula. */
function glyph(char) {
  const own = letters.glyphs;
  if (own[char]) return own[char];
  const [plain, mark] = char === 'ñ' || char === 'Ñ' ? [char] : char.normalize('NFD');
  let base = own[plain];
  if (!base && own[plain.toLowerCase()]) base = own[plain.toLowerCase()].map((s) => s.map(([x, y, p]) => [x * 1.35, y * 1.35, p]));
  if (!base) return null;
  if (!ACCENTS[mark]) return base;
  const b = boxOf(base);
  const cx = (b.x0 + b.x1) / 2, y = b.y0 - 7;
  if (ACCENTS[mark] === 'acute') {
    // La «í» no lleva además el punto.
    const body = plain === 'i' && base.length > 1 ? base.slice(0, 1) : base;
    const top = boxOf(body).y0 - 8;
    return [...body, [[cx - 2, top, 0.5], [cx + 3, top - 6, 0.5], [cx + 8, top - 12, 0.5]]];
  }
  return [...base, [[cx - 7, y, 0.5]], [[cx + 7, y, 0.5]]];
}

/** Formas de una letra que has enseñado, con las mismas medidas que los alfabetos de Write. */
export function myGlyphs(char) {
  const own = letters.glyphs[char] || (/[a-zñ]/i.test(char) ? null : glyph(char));
  if (!own?.length) return null;
  const strokes = own.map((s) => s.map(([x, y]) => [x / X_HEIGHT, y / X_HEIGHT]));
  const top = (s) => Math.min(...s.map((p) => p[1]));
  const low = (s) => Math.max(...s.map((p) => p[1]));
  const body = strokes.filter((s) => !strokes.some((o) => o !== s && low(s) < top(o)));
  return [{ body, marks: strokes.filter((s) => !body.includes(s)) }];
}

// Trazos de un carácter en el estilo elegido, en las medidas de la casilla.
function styled(char, style) {
  if (style === 'mine') return glyph(char);
  const form = glyphs(char, style)?.[0];
  return form && [...form.body, ...form.marks].map((s) => s.map(([x, y]) => [x * X_HEIGHT, y * X_HEIGHT, 0.5]));
}

/**
 * Convierte texto en trazos, renglón a renglón, con tu letra o con uno de los alfabetos.
 * Devuelve { strokes, missing, rest }: caracteres sin enseñar y texto que no cupo.
 */
export function writeText(text, { left = 90, right = 940, first, spacing, bottom, pen, style = 'mine' }) {
  const k = spacing * 0.4 / X_HEIGHT;
  const strokes = [], missing = new Set();
  const now = Date.now();
  const wobble = (amount) => (Math.random() - 0.5) * 2 * amount; // ninguna letra sale idéntica
  const measure = (word) => [...word].map((c) => {
    const g = styled(c, style);
    if (!g) { missing.add(c); return null; }
    const b = boxOf(g);
    return { g, x0: b.x0, w: Math.max(4, b.x1 - b.x0) };
  }).filter(Boolean);
  const gap = style === 'elegant' ? 2 : 9, space = style === 'elegant' ? 26 : 34;
  let x = left, y = first;
  const lines = text.normalize('NFC').split('\n');
  for (let l = 0; l < lines.length; l++) {
    const words = lines[l].split(/\s+/).filter(Boolean);
    for (let w = 0; w < words.length; w++) {
      const parts = measure(words[w]);
      const width = parts.reduce((sum, p) => sum + (p.w + gap) * k, 0);
      if (x > left && x + width > right) { x = left; y += spacing; }
      if (y > bottom) return { strokes, missing, rest: [words.slice(w).join(' '), ...lines.slice(l + 1)].join('\n') };
      for (const { g, x0, w: gw } of parts) {
        const s = k * (1 + wobble(0.03)), dy = wobble(0.8), dx = wobble(0.7);
        for (const pts of g) {
          strokes.push({
            t: 'stroke', tool: 'pen', pen: pen.kind, color: pen.color, size: pen.size, ts: now,
            points: pts.map(([px, py, p]) => [Math.round((x + dx + (px - x0) * s) * 10) / 10, Math.round((y + dy + py * s) * 10) / 10, p]),
          });
        }
        x += (gw + gap) * k;
      }
      x += space * k;
    }
    x = left;
    y += spacing;
  }
  return { strokes, missing, rest: '' };
}

/** Pide el texto y el tipo de letra. Devuelve { text, style } o null si se cancela. */
export async function askText(style) {
  const area = el('textarea', { class: 'field area', placeholder: 'Escribe o pega el texto', 'aria-label': 'Texto' });
  if (style === 'mine' && !ready()) style = 'round';
  const seg = el('div', { class: 'seg' });
  const draw = () => seg.replaceChildren(...Object.entries(STYLES).map(([key, label]) => el('button', {
    class: key === style ? 'active' : '',
    onclick: async () => {
      if (key === 'mine' && !ready()) await teachDialog(); // primero hay que enseñársela
      if (key !== 'mine' || ready()) style = key;
      draw();
    },
  }, label)));
  draw();
  setTimeout(() => area.focus(), 60);
  const ok = await modal({ title: 'Pasar texto a escritura', body: el('div', { class: 'stack' }, area, seg), actions: [{ label: 'Cancelar', value: false }, { label: 'Escribir', value: true, kind: 'primary' }] });
  return ok && area.value.trim() ? { text: area.value.trim(), style } : null;
}
