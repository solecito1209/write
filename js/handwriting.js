// Mejora de caligrafía: suaviza trazos y ordena los renglones sin cambiar las letras.
// Es geometría pura sobre la tinta: compara formas con las tuyas, no lee el texto.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const quantile = (list, q) => {
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

const round = (p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, Math.round(p[2] * 100) / 100];
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** n puntos repartidos por igual a lo largo del trazo. */
export function resample(points, n) {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + dist(points[i - 1], points[i]));
  const total = at.at(-1);
  let j = 0;
  return Array.from({ length: n }, (_, k) => {
    const d = total * k / (n - 1);
    while (j < points.length - 2 && at[j + 1] < d) j++;
    const a = points[j], b = points[j + 1] || a;
    return lerp(a, b, at[j + 1] > at[j] ? (d - at[j]) / (at[j + 1] - at[j]) : 0);
  });
}
const lengthOf = (points) => points.reduce((sum, p, i) => sum + (i ? dist(points[i - 1], p) : 0), 0);

const blur = (points, passes, keep) => {
  let out = points;
  for (let pass = 0; pass < passes; pass++) {
    out = out.map((p, i) => {
      if (!i || i === out.length - 1 || keep.has(i)) return p;
      const a = out[i - 1], b = out[i + 1];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, (a[2] + 2 * p[2] + b[2]) / 4];
    });
  }
  return out;
};

// Picos de la letra (la punta de una «v», el pie de una «t»): no se redondean.
function corners(points) {
  const soft = blur(points, 2, new Set());
  const turn = soft.map((p, i) => {
    if (i < 3 || i > soft.length - 4) return 0;
    const a = soft[i - 3], b = soft[i + 3];
    const d = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]);
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  });
  const found = [];
  turn.forEach((t, i) => {
    if (t < 1.4) return;
    const last = found.at(-1);
    if (last !== undefined && i - last < 4) { if (t > turn[last]) found[found.length - 1] = i; }
    else found.push(i);
  });
  return found;
}

// Los tramos casi rectos (palos, barras de la «t») se enderezan.
function straighten(points, marks) {
  const out = [...points];
  const cuts = [0, ...marks, points.length - 1];
  for (let c = 1; c < cuts.length; c++) {
    const from = cuts[c - 1], to = cuts[c];
    const a = points[from], b = points[to], chord = dist(a, b);
    if (chord < 10) continue;
    const dx = (b[0] - a[0]) / chord, dy = (b[1] - a[1]) / chord;
    let worst = 0;
    for (let i = from + 1; i < to; i++) worst = Math.max(worst, Math.abs((points[i][0] - a[0]) * dy - (points[i][1] - a[1]) * dx));
    if (worst > chord * 0.09) continue;
    for (let i = from + 1; i < to; i++) {
      const t = (points[i][0] - a[0]) * dx + (points[i][1] - a[1]) * dy;
      out[i] = lerp(points[i], [a[0] + dx * t, a[1] + dy * t, points[i][2]], 0.8);
    }
  }
  return out;
}

// Las formas casi cerradas y ovaladas («o», «0») se redondean un poco.
function roundLoop(points) {
  const b = box(points);
  const rx = (b.x1 - b.x0) / 2, ry = (b.y1 - b.y0) / 2, cx = b.x0 + rx, cy = b.y0 + ry;
  if (rx < 4 || ry < 4 || dist(points[0], points.at(-1)) > Math.max(rx, ry) * 0.6) return points;
  const radius = (p) => Math.hypot((p[0] - cx) / rx, (p[1] - cy) / ry) || 1;
  const error = points.reduce((sum, p) => sum + Math.abs(radius(p) - 1), 0) / points.length;
  if (error > 0.17) return points;
  return points.map((p) => lerp(p, [cx + (p[0] - cx) / radius(p), cy + (p[1] - cy) / radius(p), p[2]], 0.45));
}

/** Limpia un trazo: quita el temblor, endereza palos y redondea óvalos, sin perder picos ni extremos. */
export function smooth(points) {
  if (points.length < 3 || lengthOf(points) < 6) return points;
  const even = resample(points, Math.max(3, Math.round(lengthOf(points) / 2) + 1));
  const marks = corners(even);
  return roundLoop(straighten(blur(even, 6, new Set(marks)), marks)).map(round);
}

/* ----- Tu propia letra como modelo ----- */
// Forma de un trazo sin posición ni tamaño.
function shapeOf(points, n) {
  const b = box(points);
  const size = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return { size, cx, cy, pts: resample(points, n).map((p) => [(p[0] - cx) / size, (p[1] - cy) / size]) };
}
const N = 32;
const usable = (s) => s.points.length > 2 && (() => { const b = box(s.points); const d = Math.max(b.x1 - b.x0, b.y1 - b.y0); return d >= 9 && d < 130; })();

// La forma de cada trazo se calcula una sola vez.
const shapes = new WeakMap();
const cached = (s) => {
  let shape = shapes.get(s);
  if (!shape) shapes.set(s, shape = shapeOf(s.points, N));
  return shape;
};
function compare(a, b) {
  let sum = 0, worst = 0;
  for (let i = 0; i < N; i++) { const d = dist(a.pts[i], b.pts[i]); sum += d; if (d > worst) worst = d; }
  return { mean: sum / N, worst };
}

// Letras que enseñaste en «Mi letra». Si dos letras distintas se parecen casi igual al trazo, no se toca.
function fromModel(own, model) {
  const ranked = model.map((m) => ({ m, ...compare(own, cached(m)) })).sort((a, b) => a.mean - b.mean);
  const best = ranked[0];
  if (!best || best.mean > 0.15 || best.worst > 0.36) return null;
  const rival = ranked.find((r) => r.m.char !== best.m.char && compare(cached(r.m), cached(best.m)).mean > 0.05);
  return !rival || rival.mean > best.mean * 1.3 ? [best.m] : null;
}

// Otras veces que escribiste la misma forma, en esta hoja o en otros cuadernos.
function fromHabit(stroke, own, pool) {
  const near = [];
  for (const s of pool) {
    if (s === stroke) continue;
    const shape = cached(s);
    if (shape.size < own.size * 0.5 || shape.size > own.size * 2) continue;
    const c = compare(own, shape);
    if (c.mean < 0.17) near.push({ s, ...c });
  }
  near.sort((a, b) => a.mean - b.mean);
  const close = near.filter((c) => c.mean < 0.085 && c.worst < 0.22);
  if (close.length >= 2) return close.slice(0, 8).map((c) => c.s);
  // Letra que salió torcida: solo si se parece a un grupo claro y a ningún otro.
  const lead = near[0];
  if (!lead || lead.mean > 0.125 || lead.worst > 0.3) return null;
  const same = (c) => compare(cached(lead.s), cached(c.s)).mean < 0.085;
  const family = near.filter(same);
  const rival = near.find((c) => !same(c));
  return family.length >= 4 && (!rival || rival.mean > lead.mean * 1.3) ? family.slice(0, 8).map((c) => c.s) : null;
}

/**
 * Acerca cada letra a como sueles hacerla: primero según «Mi letra», si no según la media de las repetidas.
 * Compara formas; conserva el sitio, el tamaño y un 35-40 % del trazo original.
 */
export function harmonize(strokes, samples, model = []) {
  const pool = samples.filter(usable).slice(-900);
  const known = model.filter((m) => m.points.length > 2 && lengthOf(m.points) > 15);
  const result = new Map();
  for (const stroke of strokes.filter(usable)) {
    const own = cached(stroke);
    const taught = fromModel(own, known);
    const alike = taught || fromHabit(stroke, own, pool);
    if (!alike) continue;
    const n = Math.max(N, stroke.points.length);
    const mine = shapeOf(stroke.points, n);
    const others = alike.map((s) => shapeOf(s.points, n).pts);
    const share = taught ? 1 : 0; // el modelo no se promedia con el trazo torcido
    const full = resample(stroke.points, n);
    result.set(stroke, {
      ...stroke,
      points: full.map((p, i) => {
        const avg = [0, 1].map((k) => ((share ? 0 : mine.pts[i][k]) + others.reduce((sum, o) => sum + o[i][k], 0)) / (others.length + 1 - share));
        return round(lerp(p, [mine.cx + avg[0] * mine.size, mine.cy + avg[1] * mine.size, p[2]], 0.65));
      }),
    });
  }
  return result;
}

// La presión se acerca a la habitual del renglón: la tinta queda con un grosor parejo.
function evenPressure(strokes) {
  const all = strokes.flatMap((s) => s.points.map((p) => p[2]));
  const usual = quantile(all, 0.5);
  return strokes.map((s) => ({ ...s, points: s.points.map((p) => [p[0], p[1], Math.round((p[2] + (usual - p[2]) * 0.35) * 100) / 100]) }));
}

/** Todas las mejoras juntas. Devuelve un Map trazo original -> trazo nuevo. */
export function improve(strokes, { soften = true, align = true, spacing = 0, samples = [], model = [] } = {}) {
  let next = strokes;
  if (soften) {
    const cleaned = evenPressure(strokes.map((s) => ({ ...s, points: smooth(s.points) })));
    const batch = new Set(strokes);
    const alike = harmonize(cleaned, [...samples.filter((s) => !batch.has(s)), ...cleaned], model);
    next = cleaned.map((s) => alike.get(s) || s);
  }
  const ordered = align ? tidy(next, { spacing }) : new Map();
  const changes = new Map();
  strokes.forEach((s, i) => { const final = ordered.get(next[i]) || next[i]; if (final !== s) changes.set(s, final); });
  return changes;
}

// Alturas de una letra respecto a la línea base, en alturas de x: cabeza y pie.
const PROFILES = [[1, 0], [1.9, 0], [1.4, 0], [1, -0.85], [1.9, -0.85]];
/**
 * En papel rayado se sabe dónde va cada renglón: cada trazo va al renglón donde sus alturas parecen las de una letra.
 * Así una «g» y la «l» de abajo no se mezclan aunque se toquen. Devuelve null si la escritura no sigue las líneas.
 */
function ruledLines(entries, spacing, top) {
  const height = (e) => e.b.y1 - e.b.y0;
  const typical = quantile(entries.map(height), 0.7) || 20;
  const big = entries.filter((e) => height(e) >= typical * 0.5);
  if (big.length < 4 || typical > spacing * 1.3) return null;
  const place = (e, xh, shift, only) => {
    let best = null;
    const near = Math.round((e.b.y1 - top - shift) / spacing);
    for (let row = near - 1; row <= near + 1; row++) {
      if (only && !only.has(row)) continue;
      const base = top + row * spacing + shift;
      for (const [head, foot] of PROFILES) {
        const cost = (Math.abs(base - head * xh - e.b.y0) * 0.7 + Math.abs(base - foot * xh - e.b.y1)) / xh;
        if (!best || cost < best.cost) best = { row, cost };
      }
    }
    return best;
  };
  let best = null;
  for (let xh = spacing * 0.2; xh < spacing * 0.75; xh *= 1.12) {
    for (let shift = -spacing * 0.35; shift <= spacing * 0.25; shift += spacing * 0.05) {
      const cost = big.reduce((sum, e) => sum + Math.min(place(e, xh, shift).cost, 1.2), 0) / big.length + Math.abs(shift) / spacing * 0.3;
      if (!best || cost < best.cost) best = { cost, xh, shift };
    }
  }
  if (!best || best.cost > 0.62) return null;
  const { xh, shift } = best;
  const rows = new Map();
  const put = (row, e) => { if (!rows.has(row)) rows.set(row, []); rows.get(row).push(e); };
  for (const e of big) put(place(e, xh, shift).row, e);
  // Un trazo solo en un renglón vacío casi siempre es de un vecino con letra.
  const full = new Set([...rows].filter(([, items]) => items.length > 2).map(([row]) => row));
  for (const [row, items] of [...rows]) {
    if (full.has(row) || !full.size) continue;
    const stay = items.filter((e) => { const o = place(e, xh, shift, full); if (!o || o.cost > 1.3) return true; put(o.row, e); return false; });
    if (stay.length) rows.set(row, stay); else rows.delete(row);
  }
  // Puntos, tildes, barras y signos: según lo que tengan debajo o al lado.
  for (const e of entries) {
    if (height(e) >= typical * 0.5) continue;
    const y = (e.b.y0 + e.b.y1) / 2;
    let pick = null;
    for (const [row, items] of rows) {
      const base = top + row * spacing + shift;
      const over = items.some((o) => o.b.x0 < e.b.x1 + xh * 0.35 && o.b.x1 > e.b.x0 - xh * 0.35);
      const reach = Math.min(...items.map((o) => Math.max(o.b.x0 - e.b.x1, e.b.x0 - o.b.x1, 0))) / xh;
      const up = (base - y) / xh;
      const cost = (over ? Math.min(Math.abs(up - 1.6), Math.abs(up - 1.05) + 0.15, Math.abs(up - 0.4) + 0.25) : Math.min(Math.abs(up), Math.abs(up - 0.5) + 0.2, Math.abs(up - 1.6) + 0.6)) + Math.min(reach, 6) * 0.15;
      if (!pick || cost < pick.cost) pick = { cost, row };
    }
    if (pick && pick.cost < 2) put(pick.row, e);
  }
  return [...rows].map(([row, items]) => ({ items, typical, rule: top + row * spacing - 2 }));
}

export const box = (points) => {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

export function groupLines(entries, { spacing = 0, top = 100 } = {}) {
  const ruled = spacing && ruledLines(entries, spacing, top);
  if (ruled) return ruled;
  const lines = [];
  // Primero las letras; después puntos, tildes y barras, que se unen al renglón más cercano.
  const height = (e) => e.b.y1 - e.b.y0;
  const typical = quantile(entries.map(height), 0.7) || 20;
  const big = entries.filter((e) => height(e) >= typical * 0.5);
  const small = entries.filter((e) => height(e) < typical * 0.5);
  // De izquierda a derecha, comparando con la letra más próxima: así un renglón inclinado no se parte.
  const mid = (e) => (e.b.y0 + e.b.y1) / 2;
  for (const e of [...big].sort((a, b) => a.b.x0 - b.b.x0)) {
    // Una «l» y una «g» tienen el centro a distinta altura, pero comparten buena parte del renglón.
    const shared = (o) => (Math.min(e.b.y1, o.b.y1) - Math.max(e.b.y0, o.b.y0)) / Math.min(height(e), height(o));
    const line = lines.find((l) => Math.abs(mid(e) - mid(l.items.at(-1))) < typical * 0.8 || l.items.slice(-2).some((o) => shared(o) > 0.45));
    if (line) line.items.push(e);
    else lines.push({ items: [e] });
  }
  for (const l of lines) l.center = l.items.reduce((sum, e) => sum + mid(e), 0) / l.items.length;
  for (const e of small) {
    const center = (e.b.y0 + e.b.y1) / 2;
    const line = [...lines].sort((a, b) => Math.abs(center - a.center) - Math.abs(center - b.center))[0];
    if (line && Math.abs(center - line.center) < typical * 1.5) line.items.push(e);
  }
  // Una tilde grande y suelta no es un renglón: pertenece al que tiene justo debajo.
  for (const l of [...lines]) {
    if (l.items.length > 2 || l.items.some((e) => height(e) > typical * 0.85 || e.b.x1 - e.b.x0 > typical)) continue;
    const b = box(l.items.flatMap((e) => e.points));
    const host = lines.find((o) => o !== l && o.items.length >= l.items.length && o.center > l.center && o.center - l.center < typical * 1.9
      && o.items.some((e) => e.b.x0 < b.x1 + typical * 0.5 && e.b.x1 > b.x0 - typical * 0.5));
    if (host) { host.items.push(...l.items); lines.splice(lines.indexOf(l), 1); }
  }
  return lines.map((l) => ({ items: l.items, typical }));
}

function groupWords(items, gap) {
  const words = [];
  for (const e of [...items].sort((a, b) => a.b.x0 - b.b.x0)) {
    const w = words.at(-1);
    if (w && e.b.x0 - w.x1 < gap) { w.items.push(e); w.x1 = Math.max(w.x1, e.b.x1); }
    else words.push({ items: [e], x1: e.b.x1 });
  }
  return words;
}

function fitLine(pts) {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  const den = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const m = den ? pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / den : 0;
  return { m, at: (x) => my + m * (x - mx) };
}

// Inclinación media de los palos verticales (cuánto avanza a la derecha por cada punto que sube).
export function slantOf(entries) {
  let sum = 0, weight = 0;
  for (const { points } of entries) {
    for (let i = 1; i < points.length; i++) {
      const dx = points[i][0] - points[i - 1][0], dy = points[i][1] - points[i - 1][1];
      if (Math.abs(dy) > 1.3 * Math.abs(dx)) { sum += -dx * Math.sign(dy); weight += Math.abs(dy); }
    }
  }
  return weight > 20 ? sum / weight : null;
}

const map = (entries, fn) => entries.forEach((e) => {
  e.points = e.points.map((p) => [...fn(p[0], p[1]), p[2]]);
  e.b = box(e.points);
});

/**
 * Ordena la escritura de `strokes`. Devuelve un Map trazo original -> trazo nuevo.
 * Ignora dibujos grandes. `spacing` es la separación de las líneas del papel (o 0).
 */
export function tidy(strokes, { spacing = 0, top = 100 } = {}) {
  const entries = strokes
    .map((s) => ({ source: s, points: s.points, b: box(s.points) }))
    .filter((e) => e.b.y1 - e.b.y0 < 130 && e.b.x1 - e.b.x0 < 450);
  const result = new Map();
  if (entries.length < 2) return result;

  for (const { items, typical } of groupLines(entries, { spacing, top })) {
    const bounds = box(items.flatMap((e) => e.points));
    if (items.length < 2 || bounds.x1 - bounds.x0 < typical * 1.5) continue;

    // 1. Línea base: se ajusta a los pies de las letras descartando las que bajan (p, q, g).
    let feet = items.filter((e) => e.b.y1 - e.b.y0 >= typical * 0.5).map((e) => [(e.b.x0 + e.b.x1) / 2, e.b.y1]);
    if (feet.length < 2) continue;
    let line = fitLine(feet);
    const close = feet.filter((p) => Math.abs(p[1] - line.at(p[0])) < typical * 0.3);
    if (close.length >= 2) { feet = close; line = fitLine(feet); }
    const angle = Math.abs(line.m) < 0.36 && bounds.x1 - bounds.x0 > typical * 3 ? Math.atan(line.m) : 0;
    const px = bounds.x0, py = line.at(px);
    const c = Math.cos(-angle), s = Math.sin(-angle);
    map(items, (x, y) => [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c]);

    const bottoms = items.filter((e) => e.b.y1 - e.b.y0 >= typical * 0.5).map((e) => e.b.y1);
    const base = quantile(bottoms, 0.4);

    // 2. Palabras: misma base, misma inclinación y tamaño parecido.
    const words = groupWords(items, typical * 0.55);
    const slant = slantOf(items);
    const bodies = words.map((w) => {
      const own = quantile(w.items.filter((e) => e.b.y1 - e.b.y0 >= typical * 0.5).map((e) => e.b.y1), 0.5) ?? base;
      const above = w.items.flatMap((e) => e.points).map((p) => own - p[1]).filter((h) => h > 1);
      return { w, own, body: above.length ? quantile(above, 0.75) : 0 };
    });
    const target = quantile(bodies.map((b) => b.body).filter(Boolean), 0.5);
    for (const { w, own, body } of bodies) {
      const dy = clamp(base - own, -typical * 0.4, typical * 0.4);
      const mine = slantOf(w.items);
      const shear = slant === null || mine === null ? 0 : clamp(slant - mine, -0.25, 0.25) * 0.8;
      const k = body && target && words.length > 1 ? clamp(Math.sqrt(target / body), 0.9, 1.1) : 1;
      const left = Math.min(...w.items.map((e) => e.b.x0));
      map(w.items, (x, y) => [left + (x + shear * (own - y) - left) * k, base + (y + dy - base) * k]);
    }

    // Espacios parejos entre palabras, sin empujar el renglón más de media letra.
    const edges = words.map((w) => ({ w, x0: Math.min(...w.items.map((e) => e.b.x0)), x1: Math.max(...w.items.map((e) => e.b.x1)) }));
    const gaps = edges.slice(1).map((e, i) => e.x0 - edges[i].x1);
    if (gaps.length > 1) {
      const usual = quantile(gaps, 0.5);
      let shift = 0;
      edges.slice(1).forEach((e, i) => {
        if (gaps[i] < typical * 3) shift = clamp(shift + (usual - gaps[i]) * 0.5, -typical * 0.5, typical * 0.5);
        map(e.w.items, (x, y) => [x + shift, y]);
      });
    }

    const sitting = items.filter((e) => e.b.y1 - e.b.y0 >= typical * 0.5 && Math.abs(e.b.y1 - base) < typical * 0.25);
    const heights = sitting.map((e) => base - e.b.y0);
    const small = quantile(heights, 0.5);
    const tall = quantile(heights.filter((h) => h > small * 1.35), 0.5);
    for (const e of sitting) {
      const h = base - e.b.y0;
      const goal = Math.abs(h - small) < small * 0.3 ? small : tall && Math.abs(h - tall) < tall * 0.22 ? tall : 0;
      if (!goal || h < 1) continue;
      const k = 1 + (goal / h - 1) * 0.65;
      map([e], (x, y) => [x, base + (y - base) * k]);
    }

    // 3. En papel rayado, el renglón se apoya en la línea más cercana.
    if (spacing) {
      const rule = top + Math.round((base - top) / spacing) * spacing - 2;
      if (rule >= top - 2) map(items, (x, y) => [x, y + rule - base]);
    }
    for (const e of items) {
      result.set(e.source, { ...e.source, points: e.points.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, p[2]]) });
    }
  }
  return result;
}

/** Separación de renglones según la plantilla de la hoja. */
export const ruleFor = (page) => (!page.pdf && ['lines', 'narrow'].includes(page.template) ? page.spacing || (page.template === 'lines' ? 40 : 28) : 0);
