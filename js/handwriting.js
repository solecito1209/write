// Geometría de la escritura: renglones, inclinación y medidas. No lee el texto.

const quantile = (list, q) => {
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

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

/** Separación de renglones según la plantilla de la hoja. */
export const ruleFor = (page) => (!page.pdf && ['lines', 'narrow'].includes(page.template) ? page.spacing || (page.template === 'lines' ? 40 : 28) : 0);
