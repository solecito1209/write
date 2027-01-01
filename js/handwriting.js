// Mejora de caligrafía: suaviza trazos y ordena los renglones sin cambiar las letras.
// Es geometría pura sobre la tinta; no reconoce texto.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const quantile = (list, q) => {
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

/** Quita el temblor de un trazo conservando sus extremos y su forma. */
export function smooth(points) {
  if (points.length < 3) return points;
  // Puntos equidistantes, para suavizar igual al escribir rápido o despacio.
  const even = [points[0]];
  let last = points[0];
  for (const p of points.slice(1)) {
    const d = Math.hypot(p[0] - last[0], p[1] - last[1]);
    const n = Math.floor(d / 2);
    for (let k = 1; k <= n; k++) {
      const t = k * 2 / d;
      even.push([last[0] + (p[0] - last[0]) * t, last[1] + (p[1] - last[1]) * t, last[2] + (p[2] - last[2]) * t]);
    }
    if (n) last = even.at(-1);
  }
  even.push(points.at(-1));
  let out = even;
  for (let pass = 0; pass < 3; pass++) {
    out = out.map((p, i) => {
      if (!i || i === out.length - 1) return p;
      const a = out[i - 1], b = out[i + 1];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, (a[2] + 2 * p[2] + b[2]) / 4];
    });
  }
  return out.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, Math.round(p[2] * 100) / 100]);
}

const box = (points) => {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

function groupLines(entries) {
  const lines = [];
  // Primero las letras; después puntos, tildes y barras, que se unen al renglón más cercano.
  const height = (e) => e.b.y1 - e.b.y0;
  const typical = quantile(entries.map(height), 0.7) || 20;
  const big = entries.filter((e) => height(e) >= typical * 0.5);
  const small = entries.filter((e) => height(e) < typical * 0.5);
  // De izquierda a derecha, comparando con la letra más próxima: así un renglón inclinado no se parte.
  const mid = (e) => (e.b.y0 + e.b.y1) / 2;
  for (const e of [...big].sort((a, b) => a.b.x0 - b.b.x0)) {
    const line = lines.find((l) => Math.abs(mid(e) - mid(l.items.at(-1))) < typical * 0.8);
    if (line) line.items.push(e);
    else lines.push({ items: [e] });
  }
  for (const l of lines) l.center = l.items.reduce((sum, e) => sum + mid(e), 0) / l.items.length;
  for (const e of small) {
    const center = (e.b.y0 + e.b.y1) / 2;
    const line = [...lines].sort((a, b) => Math.abs(center - a.center) - Math.abs(center - b.center))[0];
    if (line && Math.abs(center - line.center) < typical * 1.5) line.items.push(e);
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
function slantOf(entries) {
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

  for (const { items, typical } of groupLines(entries)) {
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
