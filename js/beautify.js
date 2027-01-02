// Letra bonita: lee cada palabra y, solo si está segura, la reescribe entera con un alfabeto cuidado, a tu tamaño y en su renglón.
import { box, groupLines, resample as spread, slantOf } from './handwriting.js';
import { metrics, splitMarks } from './reader.js';
import { glyphs } from './alphabet.js';
import { myGlyphs } from './myletters.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const median = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
const fix = (p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, p[2]];

/* ---------- Lectura en segundo plano ---------- */

let worker = null, turn = 0;
const waiting = new Map();
/** Lee varias palabras: [{ strokes: [[x, y], …][], m }]. */
export function readWords(words) {
  if (!worker) {
    worker = new Worker(new URL('./reader-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w?.reject(new Error(data.error)); else w?.resolve(data.result); };
    worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message)); waiting.clear(); worker = null; };
  }
  const id = ++turn;
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker.postMessage({ id, words }); });
}
/** Carga el lector por adelantado para que la primera corrección no espere. */
export const warmUp = () => readWords([]).catch(() => {});

/* ---------- Renglones y palabras ---------- */

/** Parte los trazos en palabras, de arriba abajo y de izquierda a derecha. Los trazos siguen en orden de escritura. */
export function splitWords(strokes, { spacing = 0, top = 100 } = {}) {
  const order = new Map(strokes.map((s, i) => [s, i]));
  const entries = strokes.map((s) => ({ s, points: s.points, b: box(s.points) })).filter(({ b }) => b.y1 - b.y0 < 130 && b.x1 - b.x0 < 900);
  if (!entries.length) return [];
  const lines = groupLines(entries, { spacing, top }).map(({ items, rule: known }) => {
    const m = metrics(items.map((e) => e.points));
    if (spacing) { // en papel rayado la línea base se conoce
      const rule = top + Math.round((m.base - top) / spacing) * spacing - 2;
      if (Math.abs(rule - m.base) < m.xh * 0.12) m.base = rule;
    }
    const sorted = [...items].sort((a, b) => a.b.x0 - b.b.x0);
    const gaps = [];
    let right = -Infinity;
    for (const e of sorted) { if (e.b.x0 > right && right > -Infinity) gaps.push(e.b.x0 - right); right = Math.max(right, e.b.x1); }
    // Entre palabras hay bastante más aire que entre letras; se mide con los huecos pequeños del renglón.
    const limit = clamp((gaps.length > 2 ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length * 0.3)] : 0) * 2.6, m.xh * 0.9, m.xh * 1.5);
    const words = [];
    for (const e of sorted) {
      const w = words.at(-1);
      if (w && e.b.x0 - w.x1 < limit) { w.items.push(e.s); w.x1 = Math.max(w.x1, e.b.x1); } else words.push({ items: [e.s], x1: e.b.x1 });
    }
    return { y: m.base, words: words.map((w) => ({ strokes: w.items.sort((a, b) => order.get(a) - order.get(b)), m, rule: known, x0: box(w.items.flatMap((s) => s.points)).x0 })) };
  });
  return lines.sort((a, b) => a.y - b.y).flatMap((l, line) => l.words.map((w) => ({ ...w, line })));
}

/** Puntos y comas: pequeños, a la altura de la línea y sin letra debajo. Se apartan antes de leer. */
function signsOf(strokes, spacing) {
  const signs = [];
  const words = splitWords(strokes, { spacing });
  const sizes = strokes.map((s) => { const b = box(s.points); return Math.max(b.y1 - b.y0, b.x1 - b.x0); }).sort((a, b) => a - b);
  const letter = (sizes[Math.floor(sizes.length * 0.7)] || 0) * 0.35;
  const real = new Set(words.filter((w) => w.strokes.some((s) => { const b = box(s.points); return Math.max(b.y1 - b.y0, b.x1 - b.x0) > letter; })).map((w) => w.line));
  for (const w of words) {
    if (!real.has(w.line)) continue; // un punto sin letras en su renglón es el de una «i» o una «j» de abajo
    const { marks } = splitMarks(w.strokes.map((s) => s.points), w.m.xh);
    w.strokes.forEach((s, i) => {
      const b = box(s.points);
      if (marks.includes(i) || b.x1 - b.x0 > w.m.xh * 0.45 || b.y1 - b.y0 > w.m.xh * 0.6 || b.y0 < w.m.base - w.m.xh * 0.3) return;
      signs.push({ s, x: b.x0, y: w.m.base, sign: b.y1 - b.y0 > w.m.xh * 0.22 ? ',' : '.' });
    });
  }
  return signs;
}

// Puntos y tildes que quedaron solos, muy altos: pasan a la palabra que tienen debajo.
function adopt(words) {
  const size = (w) => { const b = box(w.strokes.flatMap((s) => s.points)); return Math.max(b.x1 - b.x0, b.y1 - b.y0); };
  const usual = median(words.map((w) => w.m.xh).filter((v) => v > 3)) || 0;
  return words.filter((w) => {
    if (words.length < 2 || size(w) > usual * 0.6) return true;
    const b = box(w.strokes.flatMap((s) => s.points)), x = (b.x0 + b.x1) / 2;
    const host = words.filter((o) => o !== w && size(o) > usual * 0.6).map((o) => ({ o, b: box(o.strokes.flatMap((s) => s.points)) }))
      .filter(({ o, b: p }) => x > p.x0 - usual * 0.4 && x < p.x1 + usual * 0.4 && b.y1 < o.m.base && p.y0 - b.y1 < usual * 1.6).sort((p, q) => p.o.m.base - q.o.m.base)[0];
    if (!host) return true;
    host.o.strokes.push(...w.strokes);
    return false;
  });
}

const plain = (w) => ({ m: w.m, strokes: w.strokes.map((s) => s.points.map((p) => [p[0], p[1]])) });
/** Separa y lee las palabras. Si un trozo suelto no dice nada, prueba a unirlo con su vecino: hay quien escribe muy abierto. */
async function readInk(strokes, spacing, read) {
  let words = adopt(splitWords(strokes, { spacing }));
  const order = new Map(strokes.map((s, i) => [s, i]));
  const readings = await read(words.map(plain));
  words.forEach((w, i) => { w.r = readings[i]; });
  const solid = (w) => w.r?.known && w.r.plain.length > 1 && w.r.sure > 0.6;
  for (let round = 0; round < 3; round++) {
    const pairs = [];
    for (let i = 0; i < words.length - 1; i++) {
      const close = (k) => words[k + 1]?.line === words[k].line && words[k + 1].x0 - box(words[k].strokes.flatMap((s) => s.points)).x1 < words[k].m.xh * 2.2;
      const join = (n) => { const list = words.slice(i, i + n); pairs.push({ i, n, w: { ...list[0], strokes: list.flatMap((w) => w.strokes).sort((p, q) => order.get(p) - order.get(q)) } }); };
      if (!close(i) || (solid(words[i]) && solid(words[i + 1]))) continue;
      join(2);
      if (!solid(words[i + 1]) && i + 2 < words.length && close(i + 1)) join(3);
    }
    if (!pairs.length) break;
    const joint = await read(pairs.map((p) => plain(p.w)));
    const good = pairs.map((p, k) => ({ ...p, r: joint[k] })).filter(({ r }) => r?.known && r.sure > 0.7 && r.plain.length > 2).sort((a, b) => b.r.sure - a.r.sure);
    const used = new Set();
    for (const { i, n, w, r } of good) {
      const span = Array.from({ length: n }, (_, k) => i + k);
      if (span.some((k) => used.has(k))) continue;
      for (const k of span) { used.add(k); words[k] = null; }
      words[i] = { ...w, r };
    }
    if (!used.size) break;
    words = words.filter(Boolean);
  }
  return words;
}

/* ---------- ¿Se ha leído bien? ---------- */

const bare = (r) => r?.plain.toLowerCase() || '';
// La misma palabra vista de varias maneras: algo mayor, algo menor, más tumbada, más derecha.
const VIEWS = [[0.86, 0], [1.16, 0], [1, 0.16], [1, -0.16]];
const view = (w, [k, lean]) => ({
  m: { ...w.m, xh: w.m.xh * k },
  strokes: w.strokes.map((s) => s.points.map((p) => [p[0] - (p[1] - w.m.base) * lean, p[1]])),
});
const MISS = 12;
/**
 * Junta las cinco lecturas y elige palabra. Devuelve la lectura elegida, o null si hay duda:
 * cambiar una palabra por otra es mucho peor que dejarla fea. Lo que no está en el diccionario no se reescribe.
 */
function decide(readings) {
  const [first] = readings;
  if (first && 'ya'.includes(bare(first)) && first.letters.length === 1 && readings.every((r) => r && bare(r) === bare(first) && r.sure > 0.8)) return first;
  const seen = readings.filter((r) => r?.options.length).map((r) => new Map(r.options));
  if (seen.length < 4) return null;
  const ranked = [...new Set(seen.flatMap((o) => [...o.keys()]))].map((word) => {
    const loss = seen.reduce((sum, o) => sum + Math.min(o.get(word)?.loss ?? MISS, MISS), 0) / seen.length;
    return { word, loss, score: -loss - 0.8 * Math.log(seen.find((o) => o.has(word)).get(word).rank + 20) };
  }).sort((p, q) => q.score - p.score);
  const [best, next] = ranked;
  const same = readings.filter((r) => bare(r) === best.word && r.letters.length === r.plain.length);
  const enough = best.word.length < 3 ? 9 : 7.5;
  return same.length >= 4 && best.loss < best.word.length && (!next || best.score - next.score > enough) ? same[0] : null;
}

// Un hueco mucho mayor que los demás dentro de una palabra: seguramente son dos.
function torn({ strokes, m }) {
  const gaps = [];
  let right = -Infinity;
  for (const b of strokes.map((s) => box(s.points)).sort((p, q) => p.x0 - q.x0)) { if (b.x0 > right && right > -Infinity) gaps.push(b.x0 - right); right = Math.max(right, b.x1); }
  gaps.sort((p, q) => q - p);
  return gaps.length > 0 && gaps[0] > m.xh * 0.7 && (gaps.length < 3 || gaps[0] > gaps[1] * 1.6);
}

/* ---------- Medidas de una palabra ---------- */

const LOOKALIKE = 'cosvwxzupk';
const TALL = /[bdfhklA-Z0-9]/, LOW = /[gjpqyfQJ]/;
// Sabiendo qué letras son, el tamaño y la línea base se miden mucho mejor.
function measure({ strokes, r, m }) {
  const groups = r.letters.map(() => []);
  const owners = strokes.map(() => new Set());
  r.letters.forEach((l, j) => { for (let t = l.from; t <= Math.min(l.to, r.at.length - 1); t++) owners[r.at[t]].add(j); });
  owners.forEach((o, i) => { if (o.size === 1) groups[[...o][0]].push(strokes[i]); });
  const letters = groups.map((g, j) => ({ c: r.plain[j], j, b: g.length ? box(g.flatMap((s) => s.points)) : null })).filter((l) => l.b);
  const feet = letters.filter((l) => !LOW.test(l.c)).map((l) => l.b.y1);
  const base = feet.length ? median(feet) : m.base;
  const sizes = [];
  // Una «y» suelta no tiene pies: la línea pasa por donde acaba su cuerpo.
  if (!feet.length && letters.length) return { base: median(letters.map((l) => l.b.y0)) + (letters[0].b.y1 - letters[0].b.y0) * 0.55, xh: m.xh, n: 0, first: 0, crossed: false };
  for (const { c, j, b } of letters) {
    if (/[tij]/.test(c) || (!j && LOOKALIKE.includes(c.toLowerCase()))) continue;
    sizes.push((base - b.y0) / (TALL.test(c) ? 1.7 : 1));
  }
  const first = letters.find((l) => l.j === 0);
  // La barra de una «t» cruza el palo; la de una «T» va encima.
  let crossed = false;
  if (groups[0]?.length > 1) {
    const bars = groups[0].map((s) => box(s.points)).sort((p, q) => (p.y1 - p.y0) - (q.y1 - q.y0));
    crossed = (bars[0].y0 + bars[0].y1) / 2 - bars.at(-1).y0 > (bars.at(-1).y1 - bars.at(-1).y0) * 0.14;
  }
  return { crossed, base, xh: clamp(sizes.length ? median(sizes) : m.xh, m.xh * 0.75, m.xh * 1.5), n: sizes.length, first: first ? (base - first.b.y0) : 0 };
}

/* ---------- Escribir una palabra ---------- */

// Aire entre letras, en alturas de minúscula.
const AIR = { round: 0.2, elegant: -0.02, mine: 0.2 };
const formOf = (char, style) => (style === 'mine' ? myGlyphs(char) : null) || glyphs(char, style === 'mine' ? 'round' : style);
const wave = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5; return (v - Math.floor(v)) * 2 - 1; };

/** Coloca las letras de una palabra en x = 0, sobre la base 0 y con minúscula = 1. */
function compose(text, { style, lean, air, wide, loose, seed }) {
  const strokes = [];
  let x = 0;
  for (const [k, char] of [...text].entries()) {
    const form = formOf(char, style)?.[0];
    if (!form) return null;
    // El ancho se mide por encima de la línea: la cola de una «j» pasa por debajo de la letra anterior.
    const all = form.body.flat(), upper = all.filter((p) => p[1] < 0.06);
    const b = box(upper.length > 1 ? upper : all);
    const k2 = 1 + wave(seed + k) * 0.02 * loose, dy = wave(seed + k * 3 + 1) * 0.03 * loose;
    const put = ([px, py]) => [x + (px - b.x0) * wide * k2 - py * lean, py * k2 + dy];
    for (const s of [...form.body, ...form.marks]) strokes.push(s.map(put));
    x += (b.x1 - b.x0) * wide * k2 + air;
  }
  return { strokes, width: x - air };
}

// Trazo final: curva limpia, y algo más de peso al bajar que al subir, como con una pluma.
function ink(points, size, press) {
  const len = points.reduce((s, p, i) => s + (i ? dist(points[i - 1], p) : 0), 0);
  let out = spread(points.map((p) => [p[0], p[1], 0.5]), clamp(Math.round(len / Math.max(size * 0.06, 1)), 2, 220));
  for (let pass = 0; pass < 2; pass++) out = out.map((p, i) => (i && i < out.length - 1 ? [(out[i - 1][0] + 2 * p[0] + out[i + 1][0]) / 4, (out[i - 1][1] + 2 * p[1] + out[i + 1][1]) / 4, 0.5] : p));
  const weight = out.map((p, i) => { const a = out[Math.max(0, i - 2)], b = out[Math.min(out.length - 1, i + 2)]; return (b[1] - a[1]) / (dist(a, b) || 1); });
  return out.map((p, i) => fix([p[0], p[1], Math.round(clamp(press * (1 + 0.16 * weight[i]), 0.05, 1) * 100) / 100]));
}

// Mayúscula o minúscula: «s» y «S» se escriben igual, así que decide la altura.
function spelling(r, size, opening) {
  const text = [...r.text];
  if (text.length === 1) return opening ? text[0] : text[0].toLowerCase();
  const rest = text.slice(1).join('');
  if (text[0] === 'T' && (size.crossed || !opening) && rest !== rest.toUpperCase()) text[0] = 't';
  if (size.first && LOOKALIKE.includes(text[0].toLowerCase()) && !(rest && rest === rest.toUpperCase() && /\p{L}/u.test(rest))) {
    const h = size.first / size.xh;
    // En mitad del renglón una mayúscula es rara: hacen falta la altura y la lectura.
    const big = opening ? h > 1.6 || (h > 1.35 && text[0] === text[0].toUpperCase()) : h > 1.65 && text[0] === text[0].toUpperCase();
    text[0] = big ? text[0].toUpperCase() : text[0].toLowerCase();
  }
  return text.join('').normalize('NFC');
}

// Reparte los trazos nuevos entre los tuyos, para que el cambio se vea como un solo movimiento.
function share(old, fresh) {
  const out = new Map(old.map((s) => [s, []]));
  const mid = (pts) => { const b = box(pts); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };
  const spots = old.map((s) => mid(s.points));
  for (const points of fresh) {
    const [x, y] = mid(points);
    let best = 0;
    spots.forEach((p, i) => { if (Math.hypot(p[0] - x, (p[1] - y) * 0.5) < Math.hypot(spots[best][0] - x, (spots[best][1] - y) * 0.5)) best = i; });
    out.get(old[best]).push({ ...old[best], points });
  }
  return out;
}

/** Limpieza mínima para lo que no se ha leído con seguridad: quita el temblor y mueve la palabra entera, nunca un trazo suelto. */
function settle(strokes, { dx, dy, k, x0, base }) {
  return strokes.map((s) => {
    let points = s.points;
    if (points.length > 6) for (let pass = 0; pass < 2; pass++) points = points.map((p, i) => (i && i < points.length - 1 ? [0, 1, 2].map((k) => (points[i - 1][k] + 2 * p[k] + points[i + 1][k]) / 4) : p));
    return { ...s, points: points.map((p) => fix([x0 + dx + (p[0] - x0) * k, base + dy + (p[1] - base) * k, Math.round(p[2] * 100) / 100])) };
  });
}

/**
 * Embellece la escritura. Devuelve un Map trazo -> [trazos nuevos].
 * Las palabras leídas con seguridad se reescriben enteras con el estilo elegido, a tu tamaño y sobre su renglón.
 * `others` son los recuadros { x0, x1, y0, y1 } del resto de la tinta: nunca se escribe encima.
 * Las demás conservan tu letra. `amount` va de 0 (más tuya) a 1 (más perfecta). `xh` es el tamaño que ya lleva la hoja.
 */
export async function beautify(strokes, { style = 'round', amount = 0.8, spacing = 0, top = 100, align = true, xh: usual = 0, others = [], read = readWords, trace } = {}) {
  const out = new Map();
  if (!strokes.length) return out;
  const signs = signsOf(strokes, spacing);
  const gone = new Set(signs.map((g) => g.s));
  const words = await readInk(strokes.filter((s) => !gone.has(s)), spacing, read);
  const views = style === 'none' ? [] : await read(words.flatMap((w) => VIEWS.map((v) => view(w, v))));
  words.forEach((w, i) => {
    w.box = box(w.strokes.flatMap((s) => s.points));
    const choice = style === 'none' ? null : decide([w.r, ...views.slice(i * VIEWS.length, (i + 1) * VIEWS.length)]);
    w.ok = Boolean(choice) && !torn(w);
    if (w.ok) w.r = choice;
    w.size = w.r?.letters.length ? measure(w) : { base: w.m.base, xh: w.m.xh, n: 0, first: 0 };
  });
  const own = clamp(slantOf(strokes) ?? 0, -0.1, 0.3) * (1 - amount);
  const lean = style === 'elegant' ? 0 : own;

  for (const line of new Set(words.map((w) => w.line))) {
    const row = words.filter((w) => w.line === line).sort((a, b) => a.box.x0 - b.box.x0);
    // Un renglón tiene una sola base y un solo tamaño. En papel rayado la base es la raya.
    const sizes = row.flatMap((w) => Array(w.ok ? w.size.n : 0).fill(w.size.xh));
    let xh = sizes.length ? median(sizes) : median(row.map((w) => w.size.xh));
    if (usual && xh > usual * 0.6 && xh < usual * 1.6) xh += (usual - xh) * 0.8;
    const bases = row.map((w) => w.size.base), middle = median(bases);
    const level = bases.filter((b) => Math.abs(b - middle) < xh * 0.5);
    const mean = level.reduce((a, b) => a + b, 0) / level.length;
    const rule = row[0].rule ?? top + Math.round((mean - top) / spacing) * spacing - 2;
    const base = spacing ? rule : mean;
    if (spacing) xh = Math.min(xh, spacing * 0.56);

    // Lo que ya hay escrito en este renglón, a un lado y al otro.
    const x0 = row[0].box.x0, x1 = Math.max(...row.map((w) => w.box.x1));
    const beside = others.filter((o) => o.y0 < mean - xh * 0.2 && o.y1 > mean - xh * 0.8);
    const wall = Math.max(...beside.filter((o) => (o.x0 + o.x1) / 2 < x0).map((o) => o.x1)), stop = Math.min(...beside.filter((o) => (o.x0 + o.x1) / 2 > x1).map((o) => o.x0));
    let end = wall > -Infinity ? { old: wall, now: wall } : null; // borde derecho de la palabra anterior: antes y después
    for (const w of row) {
      const dy = align ? base - w.size.base : 0;
      const was = end ? w.box.x0 - end.old : 0;
      // Huecos parejos. Una separación muy grande se hizo a propósito (columnas, tablas) y se respeta.
      const at = !end || was > xh * 3 ? Math.max(w.box.x0, end ? end.now + xh : -Infinity) : end.now + clamp(was, xh * 0.75, xh * 1.25);
      const text = w.ok ? spelling(w.r, w.size, !end || signs.some((g) => g.sign === '.' && Math.abs(g.y - w.size.base) < xh && g.x > end.old - xh && g.x < w.box.x0)) : '';
      const options = { style, lean, loose: 1.4 - amount, seed: text.length + Math.round(w.box.x0) };
      const plainAir = AIR[style] ?? AIR.round;
      let word = text && compose(text, { ...options, air: plainAir, wide: 1 });
      if (word) {
        // Se acerca a tu anchura con aire y proporción, sin llegar a deformar.
        const target = (w.box.x1 - w.box.x0) / xh, parts = [...text].length;
        const wide = clamp(1 + (target / word.width - 1) * (0.25 + (1 - amount) * 0.6), 0.88, 1.18);
        const air = style === 'elegant' || parts < 2 ? plainAir : clamp(plainAir + (target - word.width * wide) / (parts - 1) * 0.6, 0.15, 0.34);
        word = compose(text, { ...options, air, wide });
        trace?.(text, w.strokes);
        const press = median(w.strokes.flatMap((s) => s.points.map((p) => p[2])));
        const y = align ? base : w.size.base;
        const fresh = word.strokes.map((s) => ink(s.map(([px, py]) => [at + px * xh, y + py * xh]), xh, press));
        share(w.strokes, fresh).forEach((v, k) => out.set(k, v.map((s) => ({ ...s, xh: Math.round(xh * 10) / 10 }))));
        w.now = box(fresh.flat());
      } else {
        if (!w.r || w.r.sure < 0.5) { // no parece escritura: puede ser un dibujo
          w.now = w.box; w.base = w.size.base; w.xh = xh;
          end = { old: w.box.x1, now: w.box.x1 };
          continue;
        }
        const near = Math.abs(dy) < xh * 0.9;
        const k = align && w.size.n !== 0 ? clamp(xh / w.size.xh, 0.85, 1.08) : 1;
        const moved = settle(w.strokes, { dx: at - w.box.x0, dy: near ? dy : 0, k, x0: w.box.x0, base: w.size.base });
        w.strokes.forEach((s, i) => out.set(s, [moved[i]]));
        w.now = box(moved.flatMap((s) => s.points));
      }
      w.base = Math.abs(dy) < xh * 0.9 ? base : w.size.base;
      w.xh = xh;
      end = { old: w.box.x1, now: w.now.x1 };
    }
    // Si no cabe antes de lo siguiente (una palabra metida entre otras), se queda como la escribiste.
    if (end.now > stop - xh * 0.3) for (const w of row) { w.now = w.box; w.base = w.size.base; for (const s of w.strokes) out.delete(s); }
  }
  // El punto acompaña a su palabra.
  for (const g of signs) {
    const host = words.filter((w) => Math.abs(w.size.base - g.y) < w.xh && w.box.x1 < g.x + w.xh * 0.5).sort((a, b) => b.box.x1 - a.box.x1)[0];
    if (!host || g.x - host.box.x1 > host.xh * 1.5) continue;
    const b = box(g.s.points);
    const dx = host.now.x1 + host.xh * 0.2 - b.x0, dy = align && g.sign === '.' ? host.base - b.y1 : 0;
    out.set(g.s, [{ ...g.s, points: g.s.points.map((p) => fix([p[0] + dx, p[1] + dy, p[2]])) }]);
  }
  return out;
}

/** Pasa la escritura a texto. Los puntos y comas se deducen por su sitio. */
export async function toText(strokes, { spacing = 0, read = readWords } = {}) {
  const signs = signsOf(strokes, spacing);
  const gone = new Set(signs.map((g) => g.s));
  const words = (await readInk(strokes.filter((s) => !gone.has(s)), spacing, read)).filter((w) => w.r?.text);
  const ends = words.map((w) => box(w.strokes.flatMap((s) => s.points)).x1);
  for (const g of signs) {
    let host = null;
    words.forEach((w, i) => { if (Math.abs(w.m.base - g.y) < w.m.xh && ends[i] - w.m.xh * 0.5 < g.x && (!host || ends[i] > host.x)) host = { w, x: ends[i] }; });
    if (host) host.w.sign = g.sign;
  }
  return words.map((w, i) => (i ? (w.line !== words[i - 1].line ? '\n' : ' ') : '') + w.r.text + (w.sign || '')).join('');
}
