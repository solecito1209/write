// Lector de escritura a mano: convierte los trazos de una palabra en letras y las contrasta con un diccionario.
// Red convolucional pequeña, entrenada con UJIpenchars2, PluColl y Pendigits (CC BY 4.0). Funciona sin conexión.
export const CLASSES = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export const CHANNELS = 13;
export const STEP = 0.2; // distancia entre puntos, en alturas de minúscula
const BLANK = CLASSES.length;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const bounds = (strokes) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (const p of s) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};

// Valor alrededor del que se juntan más números.
function mode(values, width) {
  let best = values[0], top = -1;
  for (const v of values) {
    let n = 0, sum = 0;
    for (const o of values) { const d = Math.abs(o - v) / width; if (d < 1) { n += 1 - d; sum += o * (1 - d); } }
    if (n > top) { top = n; best = sum / n; }
  }
  return best;
}

// Cimas y valles de un trazo, sin contar el temblor: [[y, desnivel con los vecinos, esCima], …].
function turns(s, min) {
  const ys = [s[0][1]];
  let dir = 0;
  for (const [, y] of s) {
    const last = ys.at(-1);
    if (dir > 0 ? y >= last : dir < 0 ? y <= last : false) ys[ys.length - 1] = y;
    else if (Math.abs(y - last) > min) { dir = Math.sign(y - last); ys.push(y); }
  }
  return ys.map((y, i) => {
    const near = [ys[i - 1], ys[i + 1]].filter((v) => v !== undefined).map((v) => v - y);
    return near.length ? [y, Math.max(...near.map(Math.abs)), near[0] > 0] : null;
  }).filter(Boolean);
}

/** Línea base y altura de las minúsculas: dónde se juntan los pies y las cabezas de las letras. */
export function metrics(strokes) {
  const b = bounds(strokes);
  const sizes = strokes.map((s) => bounds([s]).h).sort((x, y) => x - y);
  const typical = sizes[Math.floor(sizes.length * 0.7)] || 1; // una letra normal, sin puntos ni tildes
  const found = strokes.flatMap((s) => (bounds([s]).h < typical * 0.35 ? [] : turns(s, typical * 0.16)));
  const lows = found.filter((t) => !t[2] && t[1] > typical * 0.3).map((t) => t[0]);
  if (!lows.length) return { base: b.y1, xh: Math.max(b.h, 1) };
  const base = mode(lows, typical * 0.3);
  // Solo cuentan las cabezas que bajan casi hasta la línea: así no confunde el interior de una «e» o una «a».
  const tops = found.filter(([y, drop, top]) => top && base - y > typical * 0.3 && drop > (base - y) * 0.62).map((t) => base - t[0]).sort((x, y) => x - y);
  if (!tops.length) return { base, xh: Math.max(typical, 1e-6) };
  // Las minúsculas son el grupo más bajo con suficientes cabezas; por encima quedan palos y mayúsculas.
  const count = (h) => tops.filter((t) => Math.abs(t - h) < h * 0.2).length;
  const most = Math.max(...tops.map(count));
  const low = tops.find((h) => count(h) >= Math.max(most * 0.5, 1));
  const group = tops.filter((t) => t > low * 0.95 && t < low * 1.35);
  return { base, xh: group[group.length >> 1] * 1.15 }; // las cabezas de arcos y ganchos quedan algo por debajo
}

/** Separa puntos, tildes y virgulillas del cuerpo de las letras. Devuelve índices. */
export function splitMarks(strokes, xh) {
  const boxes = strokes.map((s) => bounds([s]));
  const marks = [];
  boxes.forEach((b, i) => {
    if (strokes.length < 2 || Math.max(b.w, b.h) > xh) return;
    const below = (pad) => {
      let y = Infinity;
      strokes.forEach((s, j) => {
        if (j === i || Math.max(boxes[j].w, boxes[j].h) < xh * 0.35) return;
        for (const p of s) if (p[0] > b.x0 - pad && p[0] < b.x1 + pad) y = Math.min(y, p[1]);
      });
      return y;
    };
    // Primero lo que tiene justo debajo; la letra de al lado solo cuenta si no hay nada.
    let under = below(xh * 0.02);
    if (under === Infinity && Math.max(b.w, b.h) < xh * 0.6) under = below(xh * 0.3);
    if (under < Infinity && b.y1 < under - xh * 0.04) marks.push(i);
  });
  return { body: strokes.map((_, i) => i).filter((i) => !marks.includes(i)), marks };
}

export const resample = (s, step) => {
  const out = [s[0]];
  let left = step;
  for (let i = 1; i < s.length; i++) {
    let a = s[i - 1];
    const b = s[i];
    let d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (d >= left) {
      a = [a[0] + (b[0] - a[0]) * left / d, a[1] + (b[1] - a[1]) * left / d];
      out.push(a);
      d -= left;
      left = step;
    }
    left -= d;
  }
  if (out.length < 2) out.push(s.at(-1));
  return out;
};

/** Recorre la palabra como una secuencia de pasos del lápiz. `at[t]` es el trazo de cada paso. */
export function sequence(strokes, { base, xh }) {
  const { body, marks } = splitMarks(strokes, xh);
  const hats = marks.map((i) => ({ ...bounds([strokes[i]]) }));
  // Barras de «t» puestas al final de la palabra: se quitan del orden y se anotan donde cruzan.
  const bars = [], order = [];
  let right = -Infinity;
  for (const i of body) {
    const b = bounds([strokes[i]]);
    const late = b.w > xh * 0.3 && b.h < b.w * 0.45 && b.y0 < base - xh * 0.5 && b.x1 < right - xh * 0.25 && order.length;
    if (late) bars.push(b); else order.push(i);
    right = Math.max(right, b.x1);
  }
  const rows = [], at = [], spot = []; // spot: punto del trazo en cada paso
  let last = null;
  for (const i of order) {
    const pts = resample(strokes[i], STEP * xh);
    if (last) {
      const dx = clamp((pts[0][0] - last[0]) / xh, -3, 3), dy = clamp((pts[0][1] - last[1]) / xh, -3, 3);
      for (let r = 0; r < 2; r++) { rows.push([0, 0, 0, 0, (base - pts[0][1]) / xh - 0.5, 1, 0, 0, 0, 0, dx, dy, 0]); at.push(i); spot.push(0); }
    }
    let angle = null;
    for (let k = 1; k < pts.length; k++) {
      const a = Math.atan2(pts[k][1] - pts[k - 1][1], pts[k][0] - pts[k - 1][0]);
      const turn = angle === null ? 0 : a - angle;
      angle = a;
      const [x, y] = pts[k];
      const hat = hats.find((m) => x > m.x0 - xh * 0.25 && x < m.x1 + xh * 0.25 && m.y1 < y);
      const bar = bars.some((m) => x > m.x0 && x < m.x1 && Math.abs(y - m.y0) < xh * 0.5);
      rows.push([Math.cos(a), Math.sin(a), Math.cos(turn) - 1, Math.sin(turn), clamp((base - y) / xh - 0.5, -3, 3), 0, k === 1 ? 1 : 0,
        hat ? 1 : 0, hat ? clamp(Math.max(hat.w, hat.h) / xh, 0, 1) : 0, bar ? 1 : 0, 0, 0, k === pts.length - 1 ? 1 : 0]);
      at.push(i);
      spot.push(k);
    }
    last = pts.at(-1);
  }
  const data = new Float32Array(rows.length * CHANNELS);
  rows.forEach((r, t) => data.set(r, t * CHANNELS));
  return { data, length: rows.length, at, spot, marks };
}

/* ---------- Red: una entrada y bloques residuales de convoluciones separables ---------- */

let net = null, loading = null;
const unpack = ({ shape, scale, data }) => {
  const raw = atob(data);
  const out = new Float32Array(raw.length);
  for (let i = 0; i < out.length; i++) out[i] = ((raw.charCodeAt(i) << 24) >> 24) * scale;
  return { shape, data: out };
};
export function loadModel(model) { net = Object.fromEntries(Object.entries(model).map(([k, v]) => [k, unpack(v)])); }

// Convolución completa: kernel [salida, entrada, k]; x es [T, entrada].
function conv(x, T, { shape: [O, I, K], data: w }, bias, stride) {
  const N = Math.ceil(T / stride), out = new Float32Array(N * O), half = K >> 1;
  for (let t = 0; t < N; t++) for (let o = 0; o < O; o++) {
    let sum = bias[o];
    for (let k = 0; k < K; k++) {
      const s = t * stride + k - half;
      if (s < 0 || s >= T) continue;
      for (let i = 0, a = o * I * K + k, b = s * I; i < I; i++, a += K) sum += w[a] * x[b + i];
    }
    out[t * O + o] = sum;
  }
  return out;
}
function depthwise(x, T, C, w, bias, dil) {
  const K = w.shape[2], half = K >> 1, out = new Float32Array(T * C);
  for (let t = 0; t < T; t++) for (let c = 0; c < C; c++) {
    let sum = bias[c];
    for (let k = 0; k < K; k++) { const s = t + (k - half) * dil; if (s >= 0 && s < T) sum += w.data[c * K + k] * x[s * C + c]; }
    out[t * C + c] = sum;
  }
  return out;
}
function dense(x, T, w, bias) {
  const [O, I] = w.shape, out = new Float32Array(T * O);
  for (let t = 0; t < T; t++) for (let o = 0; o < O; o++) {
    let sum = bias[o];
    for (let i = 0, a = o * I, b = t * I; i < I; i++) sum += w.data[a + i] * x[b + i];
    out[t * O + o] = sum;
  }
  return out;
}
const relu = (x) => { for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] = 0; return x; };

/** Logaritmo de la probabilidad de cada letra en cada paso: [T/2, 63]. */
export function run(data, T) {
  const C = net['in.weight'].shape[0];
  let x = relu(conv(data, T, net['in.weight'], net['in.bias'].data, 2));
  T = Math.ceil(T / 2);
  for (let b = 0; net[`b${b}.d.weight`]; b++) {
    const dil = 2 ** (b % 4);
    let y = depthwise(x, T, C, net[`b${b}.d.weight`], net[`b${b}.d.bias`].data, dil);
    y = relu(dense(y, T, net[`b${b}.p.weight`], net[`b${b}.p.bias`].data));
    y = dense(y, T, net[`b${b}.q.weight`], net[`b${b}.q.bias`].data);
    for (let i = 0; i < y.length; i++) x[i] += y[i];
  }
  const out = dense(relu(x), T, net['out.weight'], net['out.bias'].data);
  const O = BLANK + 1;
  for (let t = 0; t < T; t++) {
    let top = -Infinity, sum = 0;
    for (let o = 0; o < O; o++) top = Math.max(top, out[t * O + o]);
    for (let o = 0; o < O; o++) sum += Math.exp(out[t * O + o] - top);
    const norm = top + Math.log(sum);
    for (let o = 0; o < O; o++) out[t * O + o] -= norm;
  }
  return { logp: out, T };
}

/* ---------- Diccionario ---------- */

let words = null; // árbol de letras: Map por nodo, con `word` y `rank`
export function loadWords(list, study = []) {
  words = { next: new Map() };
  const add = (w, rank) => {
    let node = words;
    for (const c of strip(w)) {
      let n = node.next.get(c);
      if (!n) node.next.set(c, n = { next: new Map() });
      node = n;
    }
    if (!node.forms) node.forms = [];
    if (!node.forms.includes(w)) node.forms.push(w);
    node.rank = Math.min(node.rank ?? Infinity, rank);
  };
  list.forEach(add);
  // En unos apuntes estas palabras son mucho más corrientes que en una película.
  for (const w of study) add(w, STUDY_RANK);
}
const STUDY_RANK = 3000;
export const strip = (w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const add = (a, b) => (a === -Infinity ? b : b === -Infinity ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b)));

/** Búsqueda en haz. Con `tree`, solo palabras del diccionario (mayúscula inicial o todo en mayúsculas incluidos). */
function beam(logp, T, tree, width) {
  const O = BLANK + 1;
  let beams = new Map([['', { text: '', blank: 0, ink: -Infinity, node: tree, last: -1 }]]);
  for (let t = 0; t < T; t++) {
    const row = t * O;
    const next = new Map();
    const get = (text, node, last) => {
      let b = next.get(text);
      if (!b) next.set(text, b = { text, blank: -Infinity, ink: -Infinity, node, last });
      return b;
    };
    const cands = [];
    for (let c = 0; c < BLANK; c++) if (logp[row + c] > -7) cands.push(c);
    for (const b of beams.values()) {
      const all = add(b.blank, b.ink);
      const same = get(b.text, b.node, b.last);
      same.blank = add(same.blank, all + logp[row + BLANK]);
      if (b.last >= 0) same.ink = add(same.ink, b.ink + logp[row + b.last]);
      for (const c of cands) {
        const ch = CLASSES[c];
        let node = null;
        if (tree) { node = b.node.next.get(ch.toLowerCase()); if (!node) continue; }
        const from = c === b.last ? b.blank : all;
        if (from === -Infinity) continue;
        const n = get(b.text + ch, node, c);
        n.ink = add(n.ink, from + logp[row + c]);
      }
    }
    beams = new Map([...next.values()].map((b) => [b.text, b, add(b.blank, b.ink)]).sort((a, b) => b[2] - a[2]).slice(0, width).map(([k, b]) => [k, b]));
  }
  return [...beams.values()].map((b) => ({ text: b.text, node: b.node, score: add(b.blank, b.ink) })).sort((a, b) => b.score - a.score);
}

// Mayúsculas razonables: todo igual salvo, quizá, la primera letra.
function tidyCase(text) {
  const letters = text.replace(/\d/g, '');
  if (letters.length < 2) return text;
  const upper = [...letters.slice(1)].filter((c) => c !== c.toLowerCase()).length;
  return upper > (letters.length - 1) * 0.6 ? text.toUpperCase() : text[0] + text.slice(1).toLowerCase();
}

/**
 * Lee una palabra. Devuelve { text, plain, sure, letters } donde letters[i] = { char, from, to, p }:
 * tramo de pasos y seguridad de cada letra. `sure` va de 0 a 1.
 */
export function readWord(strokes, m = metrics(strokes)) {
  const seq = sequence(strokes, m);
  if (seq.length < 3) return null;
  const { logp, T } = run(seq.data, seq.length);
  const free = beam(logp, T, null, 12);
  let plain = tidyCase(free[0]?.text || ''), score = free[0]?.score ?? -Infinity, known = null;
  const options = new Map(); // palabras posibles: cuánto peor encajan que la lectura libre
  if (words && plain.length > 1 && !/\d{2}/.test(plain)) {
    let best = -Infinity;
    for (const b of beam(logp, T, words, 40)) {
      if (!b.node.forms) continue;
      const s = b.score - 0.22 * Math.log(b.node.rank + 20);
      const plainWord = b.text.toLowerCase();
      if (!options.has(plainWord)) options.set(plainWord, { loss: score - b.score, rank: b.node.rank });
      if (s > best) { best = s; known = b; }
    }
    // El diccionario manda si la palabra encaja casi tan bien como la lectura libre.
    // Con una sola letra de diferencia en una palabra larga («Ouerido») también.
    const near = known && plain.length > 4 && known.text.length === plain.length && [...known.text.toLowerCase()].filter((c, i) => c !== plain[i].toLowerCase()).length === 1;
    if (known && known.score > score - (near ? 5 : 1.2) - 0.9 * known.text.length) plain = tidyCase(known.text);
    else known = null;
  }
  // «Oue…» y «oui…» casi no existen: es una «q» con la cola corta.
  if (!known) plain = plain.replace(/^([Oo0])u(?=[ei])/, (_, c) => (c === 'o' ? 'qu' : 'Qu'));
  if (!plain) return null;
  const letters = align(logp, T, plain);
  const sure = letters.length ? letters.reduce((s, l) => s + l.p, 0) / letters.length : 0;
  return { text: accents(plain, known?.node.forms, letters, strokes, seq, m), plain, sure, known: Boolean(known), options: [...options].slice(0, 12), letters, at: seq.at, spot: seq.spot, marks: seq.marks };
}

/** Como `readWord`, pero si duda vuelve a mirar suponiendo la letra más pequeña o más grande. */
export function readBest(strokes, m = metrics(strokes)) {
  const first = readWord(strokes, m);
  const points = (r) => (r ? r.sure + (r.known ? 0.25 + Math.min(r.plain.length, 6) * 0.02 : 0) : -1);
  if (first && first.sure > (first.known ? 0.8 : 0.93)) return first;
  return [0.72, 1.4].map((k) => readWord(strokes, { ...m, xh: m.xh * k })).reduce((a, r) => (points(r) > points(a) + 0.04 ? r : a), first);
}

// Reparte los pasos entre las letras ya decididas (alineación más probable).
function align(logp, T, plain) {
  const O = BLANK + 1;
  const ids = [...plain].map((c) => CLASSES.indexOf(c));
  const S = ids.length * 2 + 1;
  const cost = (t, s) => {
    if (s % 2 === 0) return logp[t * O + BLANK];
    const c = CLASSES[ids[s >> 1]];
    const other = CLASSES.indexOf(c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase());
    return Math.max(logp[t * O + ids[s >> 1]], other >= 0 ? logp[t * O + other] : -Infinity); // «o» y «O» valen igual
  };
  let prev = new Float64Array(S).fill(-Infinity);
  prev[0] = cost(0, 0); prev[1] = cost(0, 1);
  const back = [];
  for (let t = 1; t < T; t++) {
    const cur = new Float64Array(S).fill(-Infinity), from = new Int16Array(S);
    for (let s = 0; s < S; s++) {
      let best = prev[s], f = s;
      if (s > 0 && prev[s - 1] > best) { best = prev[s - 1]; f = s - 1; }
      if (s > 1 && s % 2 && ids[s >> 1] !== ids[(s >> 1) - 1] && prev[s - 2] > best) { best = prev[s - 2]; f = s - 2; }
      cur[s] = best + cost(t, s);
      from[s] = f;
    }
    back.push(from);
    prev = cur;
  }
  let s = prev[S - 1] > prev[S - 2] ? S - 1 : S - 2;
  if (prev[s] === -Infinity) return [];
  const letters = ids.map((id) => ({ char: CLASSES[id], from: Infinity, to: -1, p: 0 }));
  for (let t = T - 1; t >= 0; t--) {
    if (s % 2) {
      const l = letters[s >> 1];
      l.from = Math.min(l.from, t * 2);
      l.to = Math.max(l.to, t * 2 + 1);
      l.p = Math.max(l.p, Math.exp(cost(t, s)));
    }
    if (t) s = back[t - 1][s];
  }
  return letters;
}

// Pone las tildes: según el diccionario y los signos que se ven sobre la palabra.
function accents(plain, forms, letters, strokes, seq, { xh }) {
  const seen = seq.marks.map((i) => bounds([strokes[i]])).filter((b) => Math.max(b.w, b.h) > xh * 0.17);
  const marked = new Set();
  for (const b of seen) {
    let best = -1, near = Infinity;
    letters.forEach((l, n) => {
      if (!/[aeiounj]/i.test(l.char)) return;
      const box = bounds(seq.at.slice(l.from, l.to + 1).length ? [[...new Set(seq.at.slice(l.from, l.to + 1))].flatMap((i) => strokes[i])].filter((s) => s.length) : [[[0, 0]]]);
      const d = Math.abs((box.x0 + box.x1) / 2 - (b.x0 + b.x1) / 2);
      if (d < near) { near = d; best = n; }
    });
    // Sobre una «i», un punto corto es su punto; la tilde de «í» es más larga.
    if (best >= 0 && letters[best].char !== 'j' && !(/i/i.test(letters[best].char) && Math.max(b.w, b.h) < xh * 0.34)) marked.add(best);
  }
  // Tantos signos como «i» y «j»: son sus puntos, no la tilde de la vocal de al lado.
  if (seen.length <= [...plain].filter((c) => 'ij'.includes(c)).length) for (const i of [...marked]) if (!/i/i.test(plain[i])) marked.delete(i);
  const fit = (w) => [...w].reduce((n, c, i) => n + (strip(c) !== c ? (marked.has(i) ? 2 : -1) : marked.has(i) && !/[ij]/i.test(c) ? -0.5 : 0), 0);
  let pick = plain;
  forms = forms?.map((w) => w.normalize('NFC')).filter((w) => [...w].length === plain.length);
  if (forms?.length) pick = forms.sort((a, b) => fit(b) - fit(a))[0];
  else pick = [...plain].map((c, i) => (marked.has(i) && !/i/i.test(c) ? (c === 'n' ? 'ñ' : c === 'N' ? 'Ñ' : (/[aeou]/i.test(c) ? (c + '\u0301').normalize('NFC') : c)) : c)).join('');
  return [...pick].map((c, i) => (plain[i] !== plain[i].toLowerCase() ? c.toUpperCase() : c)).join('');
}

/** Carga los pesos y el diccionario la primera vez que hacen falta. */
export function ready() {
  loading ||= Promise.all([import('../vendor/reader/model.js'), import('../vendor/reader/words.js'), import('../vendor/reader/study.js')]).then(([m, w, s]) => { loadModel(m.default); loadWords(w.default, s.default); });
  return loading;
}
export const isReady = () => Boolean(net && words);
