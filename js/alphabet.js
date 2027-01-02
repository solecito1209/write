// Alfabetos de una sola línea, dibujados para Write. Son el modelo de la «letra bonita».
// Rejilla: línea base 0, minúsculas 50, mayúsculas 82, y hacia arriba. Cada texto es un trazo.
//   M x y · L x y · Q x y x y · C x y x y x y · A cx cy rx ry a0 a1 (arco, en grados)
const STEM = 'L 6 0 L 6 27';
const BOWL = 'A 23 25 20 25.5 48 318';
const EXIT = (x) => `L ${x} 12 Q ${x} 0 ${x + 9} 1`;
const TAIL = 'L 43 -14 C 43 -38 12 -40 5 -27';
const DOT = (x) => `M ${x} 70 L ${x + 0.8} 68.5`;

// Cada letra puede tener varias formas: se usa la más parecida a como la escribes.
const ROUND = {
  a: [[`${BOWL} L 43 49 ${EXIT(43)}`], ['M 7 41 C 14 54 38 53 38 34 L 38 10 Q 38 0 46 1 L 38 10 C 32 -3 4 -5 4 12 C 4 27 26 28 38 28']],
  b: [[`M 6 92 ${STEM} A 26 25 20 25.5 165 -158`], ['M 6 92 L 6 0', 'M 7 32 A 26 25 20 25.5 155 -158']],
  c: [['A 24 25 21 25.5 42 318']],
  d: [[`${BOWL} L 43 92 ${EXIT(43)}`], [BOWL, `M 43 92 ${EXIT(43)}`]],
  e: [['M 4 26 L 41 26 C 42 42 34 50.5 23 50.5 C 11 50.5 3 40 3 25 C 3 9 12 -0.5 24 -0.5 C 31 -0.5 37 3 41 9']],
  f: [['M 35 86 C 29 94 14 94 14 74 L 14 0', 'M 2 50 L 30 50'], ['M 35 86 C 29 94 14 94 14 74 L 14 0 L 14 40 L 30 50']],
  g: [[`${BOWL} L 43 49 ${TAIL}`], [BOWL, `M 43 50 ${TAIL}`]],
  h: [[`M 6 92 ${STEM} C 9 42 17 50.5 26 50.5 C 37 50.5 41 43 41 33 ${EXIT(41)}`]],
  i: [[`M 8 50 ${EXIT(8)}`, DOT(8)]],
  j: [['M 20 50 L 20 -16 C 20 -34 8 -38 -2 -32', DOT(20)]],
  k: [['M 6 92 L 6 0', 'M 37 50 L 8 22 L 39 0'], ['M 6 92 L 6 0', 'M 37 50 L 8 22', 'M 16 30 L 39 0'], ['M 6 92 L 6 0 L 6 20 L 36 50 L 15 29 L 39 0']],
  l: [[`M 8 92 ${EXIT(8)}`], ['M 8 92 L 8 0']],
  m: [[`M 6 50 ${STEM} C 9 42 15 50.5 23 50.5 C 32 50.5 35 43 35 33 L 35 0 L 35 27 C 38 42 44 50.5 52 50.5 C 61 50.5 64 43 64 33 ${EXIT(64)}`]],
  n: [[`M 6 50 ${STEM} C 9 42 17 50.5 26 50.5 C 37 50.5 41 43 41 33 ${EXIT(41)}`]],
  o: [['A 24 25 21 25.5 100 460']],
  p: [['M 6 50 L 6 -38 L 6 27 A 26 25 20 25.5 165 -158'], ['M 6 50 L 6 -38', 'M 7 32 A 26 25 20 25.5 155 -158']],
  q: [[`${BOWL} L 43 49 L 43 -38 L 50 -31`], [`${BOWL} L 43 49 L 43 -38`], [BOWL, 'M 43 50 L 43 -38']],
  r: [[`M 6 50 ${STEM} C 9 42 18 54 32 47`]],
  s: [['M 34 41 C 28 54 5 53 5 38 C 5 25 36 28 36 12 C 36 -4 9 -4 3 9']],
  t: [['M 16 78 L 16 14 C 16 1 24 -2 33 4', 'M 2 50 L 32 50'], ['M 16 78 L 16 0', 'M 2 50 L 31 50']],
  u: [[`M 6 50 L 6 19 C 6 6 12 -0.5 21 -0.5 C 31 -0.5 40 8 41 24 L 41 50 ${EXIT(41)}`]],
  v: [['M 3 50 L 21 0 L 39 50']],
  w: [['M 3 50 L 17 0 L 31 46 L 45 0 L 59 50'], ['M 5 50 L 5 17 C 5 -5 31 -5 31 17 L 31 46 L 31 17 C 31 -5 57 -5 57 17 L 57 50']],
  x: [['M 4 50 L 38 0', 'M 37 50 L 4 0']],
  y: [[`M 6 50 L 6 22 C 6 8 12 1 21 1 C 32 1 42 9 43 24 L 43 50 ${TAIL}`], ['M 4 50 L 22 4', 'M 41 50 L 14 -36'], ['M 4 50 L 22 4 L 41 50 L 14 -36']],
  z: [['M 4 50 L 37 50 L 3 0 L 39 0'], ['M 4 50 L 37 50 L 3 0 L 39 0', 'M 11 26 L 31 26']],
  A: [['M 4 0 L 32 82 L 60 0', 'M 14 28 L 50 28'], ['M 32 82 L 4 0', 'M 32 82 L 60 0', 'M 14 28 L 50 28']],
  B: [['M 8 82 L 8 0', 'M 8 82 C 46 84 46 44 10 44 C 58 46 58 -2 8 0'], ['M 8 82 L 8 0 L 8 82 C 46 84 46 44 10 44 C 58 46 58 -2 8 0']],
  C: [['A 38 41 33 42 48 312']],
  D: [['M 8 82 L 8 0', 'M 8 82 C 72 84 72 -2 8 0'], ['M 8 82 L 8 0 L 8 82 C 72 84 72 -2 8 0']],
  E: [['M 48 82 L 8 82 L 8 0 L 50 0', 'M 8 43 L 42 43'], ['M 8 82 L 8 0', 'M 8 82 L 48 82', 'M 8 43 L 42 43', 'M 8 0 L 50 0'], ['M 8 82 L 8 0 L 50 0', 'M 8 82 L 48 82', 'M 8 43 L 42 43'], ['M 45 72 C 34 88 10 84 10 64 C 10 50 22 44 34 44 C 20 44 6 38 6 21 C 6 -5 38 -5 48 13']],
  F: [['M 48 82 L 8 82 L 8 0', 'M 8 43 L 42 43'], ['M 8 82 L 8 0', 'M 8 82 L 48 82', 'M 8 43 L 42 43']],
  G: [['M 61 69 C 42 94 5 84 5 41 C 5 -3 42 -9 63 13 L 63 38 L 40 38'], ['M 61 69 C 42 94 5 84 5 41 C 5 -3 42 -9 63 13', 'M 40 38 L 63 38 L 63 2']],
  H: [['M 8 82 L 8 0', 'M 56 82 L 56 0', 'M 8 43 L 56 43']],
  I: [['M 10 82 L 10 0'], ['M 4 82 L 36 82', 'M 20 82 L 20 0', 'M 4 0 L 36 0']],
  J: [['M 38 82 L 38 20 C 38 -6 8 -6 4 15'], ['M 38 82 L 38 20 C 38 -6 8 -6 4 15', 'M 20 82 L 56 82']],
  K: [['M 8 82 L 8 0', 'M 52 82 L 10 36 L 56 0'], ['M 8 82 L 8 0', 'M 52 82 L 10 36', 'M 22 48 L 56 0']],
  L: [['M 8 82 L 8 0 L 48 0']],
  M: [['M 6 0 L 10 82 L 39 22 L 68 82 L 72 0'], ['M 8 82 L 8 0', 'M 8 82 L 39 22 L 70 82 L 70 0']],
  N: [['M 8 0 L 8 82 L 56 0 L 56 82'], ['M 8 82 L 8 0', 'M 8 82 L 56 0 L 56 82']],
  O: [['A 39 41 34 42 100 460']],
  P: [['M 8 82 L 8 0', 'M 8 82 C 56 86 56 36 8 38'], ['M 8 0 L 8 82 C 56 86 56 36 8 38'], ['M 8 82 L 8 0 L 8 82 C 56 86 56 36 8 38']],
  Q: [['A 39 41 34 42 100 460', 'M 48 20 L 74 -7']],
  R: [['M 8 82 L 8 0', 'M 8 82 C 54 86 54 38 10 40 L 52 0'], ['M 8 0 L 8 82 C 54 86 54 38 10 40 L 52 0'], ['M 8 82 L 8 0 L 8 82 C 54 86 54 38 10 40 L 52 0']],
  S: [['M 47 68 C 40 88 7 87 7 62 C 7 40 50 46 50 21 C 50 -6 12 -6 4 15']],
  T: [['M 30 82 L 30 0', 'M 2 82 L 58 82']],
  U: [['M 8 82 L 8 28 C 8 -10 56 -10 56 28 L 56 82']],
  V: [['M 4 82 L 30 0 L 56 82']],
  W: [['M 4 82 L 22 0 L 42 72 L 62 0 L 80 82']],
  X: [['M 6 82 L 52 0', 'M 51 82 L 5 0']],
  Y: [['M 4 82 L 29 40', 'M 54 82 L 29 40 L 29 0'], ['M 4 82 L 29 40 L 54 82', 'M 29 40 L 29 0']],
  Z: [['M 6 82 L 52 82 L 4 0 L 55 0'], ['M 6 82 L 52 82 L 4 0 L 55 0', 'M 14 42 L 44 42']],
  0: [['A 25 40 21 41 100 460']],
  1: [['M 6 64 L 22 81 L 22 0'], ['M 14 81 L 14 0']],
  2: [['M 6 62 C 8 88 44 88 44 60 C 44 40 20 22 5 0 L 47 0']],
  3: [['M 7 70 C 14 88 42 86 42 63 C 42 48 30 43 20 43 C 34 43 46 36 46 21 C 46 -6 10 -6 4 14']],
  4: [['M 34 81 L 4 24 L 50 24', 'M 36 46 L 36 0'], ['M 36 0 L 36 81 L 4 24 L 50 24']],
  5: [['M 42 81 L 12 81 L 9 46 C 24 56 46 48 46 25 C 46 -5 12 -6 4 12'], ['M 12 81 L 9 46 C 24 56 46 48 46 25 C 46 -5 12 -6 4 12', 'M 12 81 L 42 81']],
  6: [['M 37 80 C 16 66 5 45 5 24 C 5 -7 45 -7 45 23 C 45 51 10 52 5 26']],
  7: [['M 5 81 L 45 81 L 18 0'], ['M 5 81 L 45 81 L 18 0', 'M 16 42 L 42 42']],
  8: [['M 41 66 C 36 86 8 84 8 63 C 8 42 45 44 45 20 C 45 -6 5 -6 5 20 C 5 42 42 44 42 63']],
  9: [['M 44 58 C 40 30 5 32 5 57 C 5 86 44 88 44 56 C 44 34 38 14 28 0'], ['A 24 57 19.5 24 48 318 L 44 78 L 40 0']],
  '.': [['M 5 2 L 6 1']], ',': [['M 7 4 Q 7 -6 1 -12']], ':': [['M 5 38 L 6 37', 'M 5 3 L 6 2']], ';': [['M 6 38 L 7 37', 'M 7 4 Q 7 -6 1 -12']],
  '!': [['M 6 82 L 6 24', 'M 6 2 L 6.8 1']], '¡': [['M 6 50 L 6.8 49', 'M 6 30 L 6 -30']],
  '?': [['M 4 64 C 6 88 42 88 42 62 C 42 44 22 42 22 22', 'M 22 2 L 22.8 1']], '¿': [['M 42 -14 C 40 -38 4 -38 4 -12 C 4 6 24 8 24 28', 'M 24 49 L 24.8 48']],
  '(': [['M 20 92 C 0 64 0 16 20 -12']], ')': [['M 4 92 C 24 64 24 16 4 -12']], '-': [['M 4 26 L 32 26']], '+': [['M 20 44 L 20 8', 'M 2 26 L 38 26']], '=': [['M 4 34 L 38 34', 'M 4 18 L 38 18']],
  '/': [['M 34 88 L 4 -8']], '"': [['M 5 86 L 5 68', 'M 17 86 L 17 68']], "'": [['M 5 86 L 5 68']], '%': [['M 48 80 L 8 0', 'A 14 66 10 13 90 450', 'A 46 14 10 13 90 450']], '*': [['M 18 76 L 18 44', 'M 4 68 L 32 52', 'M 32 68 L 4 52']],
};

// Cursiva de caligrafía: entradas y salidas curvas; el resto (también «b» y «s», que en cursiva se confunden) sale de la redonda, estrecha e inclinada.
const ITALIC = {
  a: [['A 22 25 19 25.5 42 318 C 40 30 42 42 42 49 L 41 13 C 41 -2 51 0 58 12']],
  d: [['A 22 25 19 25.5 42 318 C 40 34 42 74 42 94 L 41 13 C 41 -2 51 0 58 12']],
  e: [['M 3 20 C 20 22 40 32 36 45 C 32 55 4 52 4 23 C 4 -5 32 -4 46 14']],
  f: [['M 10 50 C 30 62 42 92 32 94 C 22 95 18 70 18 40 L 18 -20 C 18 -38 4 -38 2 -28', 'M 4 46 L 36 50']],
  g: [['A 22 25 19 25.5 42 318 C 40 30 42 42 42 49 L 41 -14 C 40 -40 12 -40 8 -26 C 6 -14 34 -6 56 12']],
  h: [['M 2 64 C 12 76 22 96 14 94 C 7 92 7 62 7 0 L 7 24 C 12 42 20 50.5 29 50.5 C 39 50.5 41 42 40 32 L 39 13 C 39 -2 49 0 56 12']],
  i: [['M 2 36 L 11 50 L 10 13 C 10 -2 20 0 27 12', DOT(14)]],
  j: [['M 10 36 L 21 50 L 20 -14 C 19 -40 -6 -38 -4 -26 C -2 -14 18 -6 36 12', DOT(24)]],
  k: [['M 2 64 C 12 76 22 96 14 94 C 7 92 7 62 7 0 L 7 20 C 16 44 38 56 38 42 C 38 30 20 26 12 26 C 24 26 28 -6 50 10']],
  l: [['M 2 30 C 14 46 26 92 18 94 C 9 96 9 58 9 20 C 9 -6 22 -2 30 12']],
  m: [['M 1 38 C 4 48 8 52 8 42 L 7 0 L 7 24 C 11 42 17 50.5 25 50.5 C 33 50.5 35 43 35 33 L 34 0 L 34 24 C 38 42 44 50.5 52 50.5 C 60 50.5 62 42 62 32 L 61 13 C 61 -2 71 0 78 12']],
  n: [['M 1 38 C 4 48 8 52 8 42 L 7 0 L 7 24 C 11 42 19 50.5 28 50.5 C 38 50.5 41 42 40 32 L 39 13 C 39 -2 49 0 56 12']],
  o: [['M 27 50 C 10 54 3 38 3 24 C 3 8 10 -0.5 21 -0.5 C 34 -0.5 40 12 40 28 C 40 42 34 51 25 50 C 24 40 38 38 52 44']],
  p: [['M 2 36 L 10 50 L 8 -38 L 9 22 C 13 42 20 50.5 29 50.5 C 40 50.5 43 38 43 26 C 43 10 36 -0.5 26 -0.5 C 18 -0.5 12 4 10 12']],
  q: [['A 22 25 19 25.5 42 318 C 40 30 42 42 42 49 L 41 -38 L 54 -22']],
  r: [['M 1 38 C 4 48 8 52 8 42 L 7 0 L 7 24 C 11 42 22 56 34 46']],
  t: [['M 2 32 L 18 78 L 15 14 C 15 -2 26 0 33 12', 'M 2 50 L 32 51']],
  u: [['M 2 38 L 10 50 L 8 16 C 8 4 13 -0.5 20 -0.5 C 31 -0.5 40 12 41 28 L 42 50 L 41 13 C 41 -2 51 0 58 12']],
  v: [['M 1 40 C 4 50 9 52 11 42 L 21 0 C 32 14 42 34 38 50 C 42 44 46 43 51 44']],
  w: [['M 1 40 C 4 50 9 52 10 42 C 8 20 10 -0.5 20 -0.5 C 29 -0.5 33 18 34 46 C 33 18 36 -0.5 45 -0.5 C 55 -0.5 64 24 59 50 C 62 44 66 43 71 44']],
  x: [['M 4 44 C 12 56 18 46 21 25 C 24 2 32 -6 44 8', 'M 40 50 C 28 46 14 4 2 0']],
  y: [['M 2 38 L 10 50 L 8 18 C 8 6 13 1 20 1 C 31 1 40 12 41 28 L 42 50 L 41 -14 C 40 -40 12 -40 8 -26 C 6 -14 34 -6 56 12']],
  z: [['M 5 44 C 14 54 24 46 38 50 L 3 0 C 14 8 26 -6 42 4']],
};

const MARKS = { '\u0301': [[[-4, 0], [7, 14]]], '\u0303': [[[-13, 2], [-7, 9], [0, 7], [6, 3], [13, 10]]], '\u0308': [[[-8, 3], [-7.4, 2]], [[8, 3], [8.6, 2]]] };

function parse(text) {
  const out = [];
  const tok = text.split(/\s+/);
  const num = (n) => tok.splice(0, n).map(Number);
  const curve = (fn, n) => { for (let i = 1; i <= n; i++) out.push(fn(i / n)); };
  while (tok.length) {
    const op = tok.shift();
    const [x0, y0] = out.at(-1) || [0, 0];
    if (op === 'M') out.push(num(2));
    else if (op === 'L') { const [x, y] = num(2); const n = Math.max(1, Math.round(Math.hypot(x - x0, y - y0) / 5)); curve((t) => [x0 + (x - x0) * t, y0 + (y - y0) * t], n); }
    else if (op === 'Q') { const [a, b, x, y] = num(4); curve((t) => { const u = 1 - t; return [u * u * x0 + 2 * u * t * a + t * t * x, u * u * y0 + 2 * u * t * b + t * t * y]; }, 8); }
    else if (op === 'C') { const [a, b, c, d, x, y] = num(6); curve((t) => { const u = 1 - t; return [u ** 3 * x0 + 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 * x, u ** 3 * y0 + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * y]; }, 16); }
    else if (op === 'A') {
      const [cx, cy, rx, ry, a0, a1] = num(6);
      const n = Math.max(6, Math.round(Math.abs(a1 - a0) / 9));
      for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
    }
  }
  return out;
}
// Suaviza lo justo para que las uniones parezcan hechas a mano y no con regla.
const soften = (pts) => pts.map((p, i) => (!i || i === pts.length - 1 ? p : [0, 1].map((k) => (pts[i - 1][k] + 4 * p[k] + pts[i + 1][k]) / 6)));

/** Estilos: nombre visible y forma de dibujar cada letra. */
export const STYLES = { mine: 'Mi letra', round: 'Redonda', elegant: 'Elegante' };
const SHAPE = { round: { slant: 0, narrow: 1 }, elegant: { slant: 0.24, narrow: 0.9 } };
const cache = new Map();

/**
 * Formas de un carácter en un estilo: [{ body, marks }]. Unidades de minúscula = 1, base 0, y hacia abajo.
 * `marks` son el punto, la tilde o la virgulilla.
 */
export function glyphs(char, style) {
  const key = style + char;
  if (cache.has(key)) return cache.get(key);
  const { slant, narrow } = SHAPE[style];
  const [plain, mark] = char.normalize('NFD');
  const forms = (style === 'elegant' && ITALIC[plain]) || ROUND[plain];
  const place = (s) => s.map(([x, y]) => [(x * narrow + y * slant) / 50, -y / 50]);
  const out = forms?.map((form) => {
    const strokes = form.map(parse).map(soften);
    const body = 'ij'.includes(plain) ? strokes.slice(0, 1) : strokes;
    let marks = strokes.slice(body.length);
    if (MARKS[mark]) {
      const xs = body.flat().map((p) => p[0]), top = Math.max(...body.flat().map((p) => p[1]));
      const x0 = Math.min(...xs), cx = (x0 + Math.min(Math.max(...xs), x0 + 46)) / 2;
      marks = MARKS[mark].map((m) => m.map(([x, y]) => [cx + x, top + 10 + y]));
    }
    return { body: body.map(place), marks: marks.map(place) };
  }) || null;
  cache.set(key, out);
  return out;
}
