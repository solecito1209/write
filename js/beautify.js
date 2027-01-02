// Letra bonita: lee cada palabra y acerca sus letras a un alfabeto cuidado, conservando tu tamaño y tu sitio.
import { box, groupLines, resample as spread, slantOf } from './handwriting.js';
import { STEP, metrics, resample, splitMarks } from './reader.js';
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
  for (const w of splitWords(strokes, { spacing })) {
    const { marks } = splitMarks(w.strokes.map((s) => s.points), w.m.xh);
    w.strokes.forEach((s, i) => {
      const b = box(s.points);
      if (marks.includes(i) || b.x1 - b.x0 > w.m.xh * 0.45 || b.y1 - b.y0 > w.m.xh * 0.6 || b.y0 < w.m.base - w.m.xh * 0.3) return;
      signs.push({ s, x: b.x0, y: w.m.base, sign: b.y1 - b.y0 > w.m.xh * 0.22 ? ',' : '.' });
    });
  }
  return signs;
}

const plain = (w) => ({ m: w.m, strokes: w.strokes.map((s) => s.points.map((p) => [p[0], p[1]])) });
/** Separa y lee las palabras. Si un trozo suelto no dice nada, prueba a unirlo con su vecino: hay quien escribe muy abierto. */
async function readInk(strokes, spacing, read) {
  let words = splitWords(strokes, { spacing });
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

/* ---------- Comparar tinta ---------- */

// Distancia media entre dos dibujos, sin importar el orden ni el sentido de los trazos.
function gapBetween(a, b) {
  const A = a.flat(), B = b.flat();
  const one = (P, Q) => { let sum = 0; for (const p of P) { let m = Infinity; for (const q of Q) m = Math.min(m, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2); sum += Math.sqrt(m); } return sum / P.length; };
  return (one(A, B) + one(B, A)) / 2;
}
const meanDist = (a, b) => a.reduce((s, p, i) => s + dist(p, b[i]), 0) / a.length;
const with3 = (s) => s.map((p) => [p[0], p[1], p[2] ?? 0.5]);

// Pone un trazo del modelo en el mismo sentido y punto de arranque que el tuyo.
function orient(own, goal) {
  const n = own.length;
  const ways = [goal, [...goal].reverse()];
  const size = Math.max(box(goal).x1 - box(goal).x0, box(goal).y1 - box(goal).y0);
  if (dist(goal[0], goal.at(-1)) < size * 0.18 && dist(own[0], own.at(-1)) < size * 0.5) {
    for (const way of [...ways]) for (let k = 2; k < n; k += 2) ways.push([...way.slice(k), ...way.slice(1, k + 1)].slice(0, n));
  }
  let best = null;
  for (const way of ways) { const d = meanDist(own, way); if (!best || d < best.d) best = { d, way }; }
  return best;
}

const ORDERS = [null, [[0]], [[0, 1], [1, 0]], [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]];

/* ---------- Una letra ---------- */

const formsOf = (char, style) => (style === 'mine' ? myGlyphs(char) : glyphs(char, style));
const LOOKALIKE = 'cosvwxzupk';

// Coloca cada forma del modelo sobre tu letra y se queda con la que mejor encaja.
function fit(char, own, { base, xh, slant = 0 }, style, amount) {
  // Se mide sin inclinar: una letra tumbada ocupa más ancho del que tiene.
  const b = box(own.flat().map(([x, y]) => [x + (y - base) * slant, y]));
  const forms = formsOf(char, style);
  if (!forms) return null;
  const mine = own.map((s) => resample(s, xh * 0.12));
  const shared = (1 - amount) * 0.5 + 0.15; // cuánto de tu anchura se conserva
  let best = null;
  for (const form of forms) {
    const g = box(form.body.flat());
    const w = Math.max((g.x1 - g.x0) * xh, 1), ratio = clamp((b.x1 - b.x0) / w, 0.65, 1.6);
    const put = (sx) => (s) => s.map(([x, y]) => [(b.x0 + b.x1) / 2 + (x - (g.x0 + g.x1) / 2) * xh * sx - y * xh * slant, base + y * xh, 0.5]);
    const snug = put(w < xh * 0.3 ? 1 : ratio);
    const cost = gapBetween(mine, form.body.map((s) => resample(snug(s), xh * 0.12))) / xh;
    if (!best || cost < best.cost) best = { cost, char, put: put(w < xh * 0.3 ? 1 : ratio ** shared), form };
  }
  return best;
}

// Comprueba que ninguna otra letra encaje claramente mejor: cambiar una letra por otra es el peor error posible.
const ALPHABET = [...'abcdefghijklmnopqrstuvwxyz'];
function distinct(f, own, m, style, slack) {
  const same = (c) => c.toLowerCase() === f.char.normalize('NFD')[0].toLowerCase();
  // «a» y «o» solo se distinguen por la cola: ahí se exige más.
  const close = (c) => 'ao'.includes(c) && 'ao'.includes(f.char);
  return !ALPHABET.some((c) => !same(c) && (fit(c, own, m, style, 0)?.cost ?? 1) * (close(c) ? 1 : slack) < f.cost);
}

// Mezcla tu trazo con el modelo: cuanto más se aleja, más manda el modelo.
function blend(own, goal, amount, xh) {
  const n = clamp(Math.round(goal.reduce((s, p, i) => s + (i ? dist(goal[i - 1], p) : 0), 0) / 2.2), 12, 160);
  const coarse = orient(spread(with3(own), 32), spread(goal, 32));
  const d = coarse.d / xh;
  const t = amount + (1 - amount) * clamp((d - 0.1) / 0.14, 0, 1);
  const fine = orient(spread(with3(own), n), spread(goal, n));
  const mine = spread(with3(own), n);
  return { d, points: mine.map((p, i) => fix([p[0] + (fine.way[i][0] - p[0]) * t, p[1] + (fine.way[i][1] - p[1]) * t, p[2]])) };
}

// Sustituye los trazos sueltos de una letra. Devuelve [[trazo original, [trazos nuevos]], …].
function redraw(strokes, goals, amount, xh) {
  const n = strokes.length;
  if (n === goals.length && n < 4) {
    let best = null;
    for (const order of ORDERS[n]) {
      const parts = order.map((g, i) => blend(strokes[i].points, goals[g], amount, xh));
      const d = parts.reduce((s, p) => s + p.d, 0) / n;
      if (!best || d < best.d) best = { d, parts };
    }
    return strokes.map((s, i) => [s, [{ ...s, points: best.parts[i].points }]]);
  }
  if (amount < 0.45) return null; // con poca intensidad no se cambia la forma de construir la letra
  const out = new Map(strokes.map((s) => [s, []]));
  for (const g of goals) {
    const near = [...strokes].sort((a, b) => gapBetween([g], [a.points]) - gapBetween([g], [b.points])).sort((a, b) => Math.sign(out.get(a).length - out.get(b).length))[0];
    const press = median(near.points.map((p) => p[2]));
    const len = g.reduce((s, p, i) => s + (i ? dist(g[i - 1], p) : 0), 0);
    out.get(near).push({ ...near, points: spread(g, clamp(Math.round(len / 2.2), 8, 160)).map((p) => fix([p[0], p[1], press])) });
  }
  return [...out];
}

/* ---------- Letras unidas ---------- */

// Busca en un trazo largo qué tramo es cada letra, y mueve cada tramo hacia su modelo sin soltar la unión.
function joined(stroke, list, m, style, amount) {
  const { base, xh, slant = 0 } = m;
  const pts = resample(with3(stroke.points), STEP * xh);
  const N = pts.length;
  const options = list.map(({ char, spot: part, sure }) => {
    const spot = Math.round(part * (N - 1));
    const forms = sure ? formsOf(char, style)?.filter((f) => f.body.length === 1 || 'tfxij'.includes(char)) : null;
    const found = [];
    if (forms?.length) {
      const goals = forms.map((f) => { const s = spread(f.body[0].map(([x, y]) => [(x - y * slant) * xh, y * xh, 0.5]), 20); return { s, b: box(s) }; });
      for (let a = Math.max(0, spot - 22); a <= Math.min(N - 4, spot + 3); a += 1) for (let z = Math.max(a + 4, spot - 3); z <= Math.min(N - 1, spot + 22); z += 1) {
        const own = spread(pts.slice(a, z + 1), 20), b = box(own);
        for (const g of goals) {
          const w = g.b.x1 - g.b.x0, r = clamp((b.x1 - b.x0) / Math.max(w, 1), 0.65, 1.6), cx = (b.x0 + b.x1) / 2, gx = (g.b.x0 + g.b.x1) / 2;
          let sum = 0;
          for (let i = 0; i < 20; i++) sum += Math.hypot(own[i][0] - cx - (g.s[i][0] - gx) * r, own[i][1] - base - g.s[i][1]);
          const cost = sum / 20 / xh;
          if (cost < 0.3) found.push({ a, z, cost: cost - Math.min(z - a, 15) * 0.003, raw: cost, g, r: r ** ((1 - amount) * 0.5 + 0.3), cx, gx });
        }
      }
    }
    found.sort((p, q) => p.cost - q.cost);
    return [...found.slice(0, 50), { a: spot, z: spot, cost: 0.32, skip: true }];
  });
  // Encadena los tramos en orden, sin solaparse y con huecos cortos.
  let prev = options[0].map((o) => ({ o, total: o.cost, back: null }));
  for (const level of options.slice(1)) {
    prev = level.map((o) => {
      let best = null;
      for (const p of prev) {
        const gap = o.a - p.o.z;
        if (gap < -1) continue;
        const total = p.total + o.cost + Math.max(0, gap - 3) * 0.004;
        if (!best || total < best.total) best = { o, total, back: p };
      }
      return best;
    }).filter(Boolean);
    if (!prev.length) return null;
  }
  const chain = [];
  for (let p = prev.sort((a, b) => a.total - b.total)[0]; p; p = p.back) chain.unshift(p.o);
  const good = chain.filter((o) => !o.skip && o.raw < 0.2);
  if (!good.length) return null;
  const move = Array(N).fill(null);
  for (const o of good) {
    const n = o.z - o.a + 1, goal = spread(o.g.s, n);
    for (let i = 0; i < n; i++) move[o.a + i] = [(o.cx + (goal[i][0] - o.gx) * o.r - pts[o.a + i][0]) * amount, (base + goal[i][1] - pts[o.a + i][1]) * amount];
  }
  // Las uniones acompañan a las letras de los lados.
  for (let i = 0, last = -1; i <= N; i++) {
    if (i < N && !move[i]) continue;
    const A = move[last] || move[i], B = move[i] || move[last];
    for (let j = last + 1; j < i; j++) { const t = (j - last) / (i - last), e = t * t * (3 - 2 * t); move[j] = [A[0] + (B[0] - A[0]) * e, A[1] + (B[1] - A[1]) * e]; }
    last = i;
  }
  let out = pts.map((p, i) => [p[0] + move[i][0], p[1] + move[i][1], p[2]]);
  const len = out.reduce((s, p, i) => s + (i ? dist(out[i - 1], p) : 0), 0);
  out = spread(out, clamp(Math.round(len / 2), 12, 500));
  for (let pass = 0; pass < 3; pass++) out = out.map((p, i) => (i && i < out.length - 1 ? [0, 1, 2].map((k) => (out[i - 1][k] + 2 * p[k] + out[i + 1][k]) / 4) : p));
  return { ...stroke, points: out.map((p) => fix([p[0], p[1], Math.round(p[2] * 100) / 100])) };
}

/* ---------- Una palabra ---------- */

const TALL = /[bdfhklA-Z0-9]/, LOW = /[gjpqyfQJ]/;
// Sabiendo qué letras son, el tamaño y la línea base se miden mucho mejor.
function measure(strokes, r, m, { spacing, top = 100 }) {
  const groups = r.letters.map(() => []);
  const owners = strokes.map(() => new Set());
  r.letters.forEach((l, j) => { for (let t = l.from; t <= Math.min(l.to, r.at.length - 1); t++) owners[r.at[t]].add(j); });
  owners.forEach((o, i) => { if (o.size === 1) groups[[...o][0]].push(strokes[i]); });
  const sizes = [], feet = [];
  const letters = groups.map((g, j) => ({ c: r.plain[j], j, b: g.length ? box(g.flatMap((s) => s.points)) : null })).filter((l) => l.b);
  for (const { c, b } of letters) if (!LOW.test(c)) feet.push(b.y1);
  const base = feet.length ? median(feet) : m.base;
  for (const { c, j, b } of letters) {
    if (c === 't' || (!j && LOOKALIKE.includes(c.toLowerCase())) || /[ij]/.test(c)) continue;
    sizes.push((base - b.y0) / (TALL.test(c) ? 1.7 : 1));
  }
  const xh = sizes.length ? median(sizes) : m.xh;
  const rule = spacing ? top + Math.round((base - top) / spacing) * spacing - 2 : base;
  return { base: Math.abs(rule - base) < xh * 0.3 ? rule : base, xh: clamp(xh, m.xh * 0.5, m.xh * 1.8), n: sizes.length };
}

function word(strokes, m, r, style, amount, trace) {
  const { xh } = m;
  const out = new Map();
  const text = [...r.text];
  const capitals = text.length > 1 && text.slice(1).join('') === text.slice(1).join('').toUpperCase() && /[a-z]/i.test(text.slice(1).join(''));
  const count = r.letters.length;
  const sure = r.letters.map((l) => (r.known ? r.sure > 0.55 && l.p > 0.3 : l.p > 0.97 && r.sure > 0.94));
  // Qué letras pasan por cada trazo.
  const owners = strokes.map(() => []);
  const ends = strokes.map(() => 1); // último punto leído de cada trazo: `spot` se guarda como fracción
  r.at.forEach((i, t) => { ends[i] = Math.max(ends[i], r.spot[t]); });
  r.letters.forEach((l, j) => { const t = clamp(Math.round((l.from + l.to) / 2), 0, r.at.length - 1); if (l.to >= 0) owners[r.at[t]].push({ j, spot: r.spot[t] / ends[r.at[t]] }); });
  const marks = new Set(splitMarks(strokes.map((s) => s.points), xh).marks.filter((i) => box(strokes[i].points).y1 < m.base - xh * 0.6)); // con el tamaño ya bien medido
  for (const i of marks) owners[i] = [];
  const groups = r.letters.map(() => []);
  owners.forEach((o, i) => { if (o.length === 1) groups[o[0].j].push(i); });
  const center = (pts) => { const b = box(pts); return (b.x0 + b.x1) / 2; };
  const tiny = (i) => { const b = box(strokes[i].points); return Math.max(b.x1 - b.x0, b.y1 - b.y0) < xh * 0.22; };
  // Si cada letra está suelta, se reparten los trazos en orden buscando el conjunto que mejor encaja.
  const loose = strokes.map((_, i) => i).filter((i) => !marks.has(i) && !tiny(i));
  const extra = loose.length - count;
  if (r.known && extra >= 0 && extra < 6 && (groups.some((g) => !g.length) || loose.some((i) => owners[i].length !== 1))) {
    let level = new Map([[0, { total: 0, list: [] }]]);
    for (let j = 0; j < count; j++) {
      const next = new Map();
      for (const [a, { total, list }] of level) for (let n = 1; n <= 3 && a + n <= loose.length - (count - j - 1); n++) {
        const own = loose.slice(a, a + n);
        const b = box(own.flatMap((i) => strokes[i].points));
        if (b.x1 - b.x0 > xh * 2.2) continue;
        const cost = fit(text[j], own.map((i) => strokes[i].points), m, style, amount)?.cost ?? 1;
        if (cost > 0.34) continue;
        const sum = total + cost;
        if (!next.has(a + n) || sum < next.get(a + n).total) next.set(a + n, { total: sum, list: [...list, own] });
      }
      level = next;
    }
    const best = level.get(loose.length);
    if (best && best.total / count < 0.2) {
      best.list.forEach((own, j) => { groups[j] = own; for (const i of own) owners[i] = [{ j, spot: 0.5 }]; });
    }
  }
  // Trazos sin letra propia (el palo de la «k», la barra de la «t»): van con la letra donde mejor encajan.
  strokes.forEach((s, i) => {
    if (owners[i].length || marks.has(i) || tiny(i)) return;
    // Una tilde que roza la letra sigue siendo una tilde.
    const sb = box(s.points);
    if (sb.y1 < m.base - xh * 0.85 && Math.max(sb.x1 - sb.x0, sb.y1 - sb.y0) < xh * 0.9) {
      const j = groups.reduce((a, g, k) => { if (!g.length) return a; const d = Math.abs(center(g.flatMap((q) => strokes[q].points)) - center(s.points)); return a && a.d <= d ? a : { k, d }; }, null);
      if (j && j.d < xh * 0.7 && formsOf(text[j.k], style)?.[0].marks.length) { marks.add(i); return; }
    }
    let best = null;
    for (let j = 0; j < count; j++) {
      if (!groups[j].length) continue;
      const near = Math.abs(center(groups[j].flatMap((g) => strokes[g].points)) - center(s.points));
      if (near > xh * 1.4) continue;
      const own = groups[j].map((g) => strokes[g].points);
      const before = fit(text[j], own, m, style, amount), after = fit(text[j], [...own, s.points], m, style, amount);
      if (!before || !after) continue;
      const gain = before.cost - after.cost;
      if (!best || gain > best.gain) best = { j, gain };
    }
    if (best && best.gain > -0.04) groups[best.j].push(i);
  });

  // «s» y «S» se escriben igual: en la primera letra decide la altura.
  if (groups[0]?.length && LOOKALIKE.includes(text[0].toLowerCase()) && !capitals) {
    const h = (m.base - box(groups[0].flatMap((i) => strokes[i].points)).y0) / xh;
    text[0] = h > 1.6 ? text[0].toUpperCase() : h < 1.35 ? text[0].toLowerCase() : text[0];
  }

  const units = []; // letras sueltas o grupos unidos, para repartir los espacios
  r.letters.forEach((l, j) => {
    if (!groups[j].length) return;
    const idx = groups[j].sort((a, b) => a - b);
    const unit = { idx, x: center(idx.flatMap((i) => strokes[i].points)), marks: [] };
    units.push(unit);
    // Cada letra se asienta en la línea y se acerca al tamaño del renglón, aunque luego no se redibuje.
    const b = box(idx.flatMap((i) => strokes[i].points));
    let seated = idx.map((i) => strokes[i]);
    if (/\p{L}/u.test(text[j]) && !LOW.test(r.plain[j])) {
      const dy = m.base - b.y1, h = b.y1 - b.y0;
      const k = sure[j] && !TALL.test(r.plain[j]) && !/[tij]/.test(r.plain[j]) && h > xh * 0.4 ? clamp(xh / h, 0.75, 1.35) : 1;
      if (Math.abs(dy) < xh * 0.7) {
        const t = Math.max(amount, 0.6), cx = (b.x0 + b.x1) / 2, q = 1 + (k - 1) * t;
        seated = seated.map((s) => ({ ...s, points: s.points.map((p) => fix([cx + (p[0] - cx) * q, b.y1 + (p[1] - b.y1) * q + dy * t, p[2]])) }));
        idx.forEach((i, n) => out.set(strokes[i], [seated[n]]));
      }
    }
    if (!sure[j]) return;
    const own = seated.map((s) => s.points);
    const f = fit(text[j], own, m, style, amount);
    if (!f || f.cost > (r.known ? 0.2 : 0.12)) return;
    if (!distinct(f, own, m, style, r.known ? 2 : 1)) return;
    const done = redraw(seated, f.form.body.map(f.put), amount, xh);
    if (!done) return;
    done.forEach(([s, list]) => out.set(strokes[idx[seated.indexOf(s)]], list));
    unit.fit = f;
    trace?.(f.char, text[j], f.cost, l.p, r);
  });
  owners.forEach((o, i) => {
    if (o.length < 2) return;
    const s = joined(strokes[i], o.map(({ j, spot }) => ({ char: text[j], spot, sure: sure[j] })), m, style, amount);
    if (s) out.set(strokes[i], [s]);
    units.push({ idx: [i], x: center(strokes[i].points), marks: [] });
  });

  // Puntos y tildes: sobre su letra, con la forma del modelo.
  for (const i of marks) {
    const s = strokes[i], x = center(s.points);
    const host = units.reduce((a, u) => (!a || Math.abs(u.x - x) < Math.abs(a.x - x) ? u : a), null);
    if (!host) continue;
    host.marks.push(i);
    const goals = host.fit?.form.marks;
    if (goals?.length === 1 && host.marks.length === 1) out.set(s, [{ ...s, points: blend(s.points, host.fit.put(goals[0]), Math.max(amount, 0.8), xh).points }]);
  }

  // Huecos parejos entre letras, sin que la palabra crezca más de lo justo.
  units.sort((a, b) => a.x - b.x);
  if (units.length > 1) {
    const now = (i) => out.get(strokes[i]) || [strokes[i]];
    const edges = units.map((u) => box(u.idx.flatMap((i) => now(i).flatMap((s) => s.points))));
    const gaps = edges.slice(1).map((e, i) => e.x0 - edges[i].x1);
    const usual = clamp(median(gaps), style === 'elegant' ? -0.05 * xh : 0.14 * xh, xh * 0.4);
    const shifts = [0];
    gaps.forEach((g, i) => shifts.push(shifts[i] + (usual - g) * amount * 0.85));
    const all = edges.at(-1).x1 - edges[0].x0, before = box(strokes.flatMap((s) => s.points));
    // La palabra se queda centrada donde estaba.
    const start = (before.x0 + before.x1) / 2 - (edges[0].x0 + (all + shifts.at(-1)) / 2);
    units.forEach((u, k) => {
      const dx = shifts[k] + start;
      for (const i of [...u.idx, ...u.marks]) out.set(strokes[i], now(i).map((s) => ({ ...s, points: s.points.map((p) => fix([p[0] + dx, p[1], p[2]])) })));
    });
  }
  return out;
}

/**
 * Embellece la escritura. Devuelve un Map trazo -> [trazos nuevos]: una letra puede necesitar más o menos trazos que los tuyos.
 * `amount` va de 0 (tu letra tal cual) a 1 (el modelo). `raw` son los mismos trazos tal como se escribieron: se leen mejor.
 */
export async function beautify(strokes, { style = 'round', amount = 0.55, spacing = 0, raw = strokes, read = readWords, trace } = {}) {
  const out = new Map();
  if (!amount || !strokes.length) return out;
  const clean = new Map(raw.map((s, i) => [s, strokes[i]]));
  const signs = signsOf(raw, spacing);
  const gone = new Set(signs.map((g) => g.s));
  const words = await readInk(raw.filter((s) => !gone.has(s)), spacing, read);
  for (const w of words) w.strokes = w.strokes.map((s) => clean.get(s));
  // La inclinación es lo que más hace reconocible una letra: el modelo se inclina como la tuya.
  const lean = style === 'round' ? clamp(slantOf(strokes) ?? 0, -0.15, 0.45) * Math.min(1, (1 - amount) * 2) : 0;
  // Un solo tamaño por renglón: es lo que más ordena la escritura.
  const fits = words.map((w) => (w.r?.letters.length ? measure(w.strokes, w.r, w.m, { spacing }) : null));
  const lines = new Map();
  words.forEach((w, i) => { if (fits[i]?.n) lines.set(w.line, [...(lines.get(w.line) || []), ...Array(fits[i].n).fill(fits[i].xh)]); });
  words.forEach((w, i) => {
    if (!fits[i]) return;
    const usual = lines.get(w.line)?.length ? median(lines.get(w.line)) : fits[i].xh;
    const m = { base: fits[i].base, xh: fits[i].xh + (usual - fits[i].xh) * 0.7, slant: lean };
    // Primero toda la palabra se asienta en su línea; después se arreglan las letras.
    const dy = w.rule === undefined ? 0 : w.rule - m.base;
    if (!dy || Math.abs(dy) > spacing * 0.45) { word(w.strokes, m, w.r, style, amount, trace).forEach((v, k) => out.set(k, v)); return; }
    const from = new Map(w.strokes.map((s) => [{ ...s, points: s.points.map((p) => fix([p[0], p[1] + dy, p[2]])) }, s]));
    const done = word([...from.keys()], { ...m, base: w.rule }, w.r, style, amount, trace);
    from.forEach((s, moved) => out.set(s, done.get(moved) || [moved]));
  });
  // Entre palabras queda al menos el hueco que dejaste.
  const place = (w, get) => box(w.strokes.flatMap((q) => get(q)).flatMap((q) => q.points));
  for (const line of new Set(words.map((w) => w.line))) {
    const row = words.filter((w) => w.line === line && w.strokes.length).map((w) => ({ w, old: place(w, (q) => [q]), now: place(w, (q) => out.get(q) || [q]) })).sort((a, b) => a.old.x0 - b.old.x0);
    let push = 0;
    row.forEach((c, i) => {
      if (!i) return;
      const left = row[i - 1], wanted = Math.min(c.old.x0 - left.old.x1, c.w.m.xh * 0.9);
      push = clamp(left.now.x1 + wanted - c.now.x0, 0, c.w.m.xh);
      if (push < 0.5) return;
      c.now = { ...c.now, x0: c.now.x0 + push, x1: c.now.x1 + push };
      for (const q of c.w.strokes) out.set(q, (out.get(q) || [q]).map((n) => ({ ...n, points: n.points.map((p) => fix([p[0] + push, p[1], p[2]])) })));
    });
  }
  // El punto acompaña a su palabra si esta se ha movido.
  for (const g of signs) {
    const host = words.map((w) => ({ w, x: box(raw.filter((s) => w.strokes.includes(clean.get(s))).flatMap((s) => s.points)).x1 })).filter((h) => Math.abs(h.w.m.base - g.y) < h.w.m.xh && h.x < g.x + h.w.m.xh * 0.5).sort((a, b) => b.x - a.x)[0];
    if (!host || g.x - host.x > host.w.m.xh * 1.5) continue;
    const s = clean.get(g.s), b = box(s.points), end = box(host.w.strokes.flatMap((q) => (out.get(q) || [q]).flatMap((n) => n.points))).x1;
    const dx = end + host.w.m.xh * 0.22 - b.x0, dy = host.w.rule !== undefined && g.sign === '.' ? host.w.rule - b.y1 : 0;
    out.set(s, [{ ...s, points: s.points.map((p) => fix([p[0] + dx, p[1] + dy, p[2]])) }]);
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
