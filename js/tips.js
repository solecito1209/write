// Lo que se ve bajo el Apple Pencil al flotar: la marca a tamaño real y la silueta de la herramienta.
import { drawItem, inkColor, penWidth } from './render.js';

const RISE = 170; // ms que tarda en aparecer la silueta
const ease = (t) => 1 - (1 - t) ** 3;

// Siluetas en píxeles de pantalla: la punta está en (0, 0) y el cuerpo sube.
const BODIES = {
  fountain(c, color) {
    fill(c, '#d8b25a', 'M0 0C-1.500-5-6-9-5.500-17H5.500C6-9 1.500-5 0 0Z');
    line(c, '#7a5a1c', 'M0-2V-10', 1);
    fill(c, '#7a5a1c', 'M0-9a1.600 1.600 0 100-3.200a1.600 1.600 0 100 3.200Z');
    fill(c, '#2b2b33', 'M-6-17H6L7-24H-7Z');
    fill(c, color, 'M-7-24H7V-52Q7-58 0-58T-7-52Z');
    shine(c, -4.500, -51, 2.500, 25);
  },
  ball(c, color) {
    fill(c, '#c9ccd6', 'M0 0L-1.300-3L-4.500-14H4.500L1.300-3Z');
    fill(c, '#55586a', 'M-5-14H5L6-20H-6Z');
    fill(c, color, 'M-6-20H6V-52Q6-57 0-57T-6-52Z');
    shine(c, -4, -50, 2, 27);
  },
  brush(c, color) {
    fill(c, color, 'M0 0C-7-6-7-12-4.500-18H4.500C7-12 7-6 0 0Z');
    fill(c, '#c9ccd6', 'M-4.500-18H4.500L5.500-28H-5.500Z');
    line(c, '#8b8fa0', 'M-5-21.500H5M-5-24.500H5', 1);
    fill(c, '#a8713c', 'M-5.500-28H5.500L2.500-62Q0-65-2.500-62Z');
    shine(c, -3.500, -50, 1.800, 20);
  },
  pencil(c, color) {
    fill(c, '#f0cf9f', 'M0 0L-6.500-17H6.500Z');
    fill(c, color, 'M0 0L-2.300-6H2.300Z');
    fill(c, '#f2b61f', 'M-6.500-17Q-4.300-15-2.200-17T2.200-17T6.500-17V-50H-6.500Z');
    line(c, '#c98e0c', 'M-2.200-17V-50M2.200-17V-50', 1);
    fill(c, '#c9ccd6', 'M-6.500-50H6.500V-54H-6.500Z');
    fill(c, '#ff8fa8', 'M-6.500-54H6.500V-58Q6.500-61 3-61H-3Q-6.500-61-6.500-58Z');
  },
  highlighter(c, color) {
    fill(c, color, 'M-5 0L5-4V-12H-5Z');
    fill(c, '#33343f', 'M-6-12H6L8.500-21H-8.500Z');
    fill(c, color, 'M-8.500-21H8.500V-50Q8.500-55 4-55H-4Q-8.500-55-8.500-50Z');
    shine(c, -6, -49, 3, 25);
  },
  eraser(c) {
    fill(c, '#ff8fa8', 'M-8-3Q-8 0-5 0H5Q8 0 8-3V-15H-8Z');
    fill(c, '#3f7cf0', 'M-8-15H8V-42Q8-45 5-45H-5Q-8-45-8-42Z');
    line(c, '#fff', 'M-8-21H8M-8-25H8', 1.500);
    shine(c, -5.500, -41, 2.500, 13);
  },
  laser(c, color) {
    fill(c, '#c9ccd6', 'M-3-7H3L4.500-12H-4.500Z');
    fill(c, '#2b2b33', 'M-4.500-12H4.500V-50Q4.500-54 0-54T-4.500-50Z');
    fill(c, color, 'M0-22a2.400 2.400 0 100-4.800a2.400 2.400 0 100 4.800Z');
    shine(c, -3, -48, 1.500, 18);
  },
};
function fill(c, color, d) { c.fillStyle = color; c.fill(new Path2D(d)); }
function line(c, color, d, w) { c.strokeStyle = color; c.lineWidth = w; c.stroke(new Path2D(d)); }
function shine(c, x, y, w, h) { c.fillStyle = '#ffffff55'; c.fillRect(x, y, w, h); }

const round = (c, r) => { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); };

/**
 * Dibuja la punta en `at`. `lean` es hacia dónde se inclina el lápiz: la silueta sale por el otro lado para que la mano no la tape.
 * Devuelve true mientras siga animándose.
 */
export function drawTip(ctx, { at, tool, o, page, scale, born, lean = 1 }) {
  const t = Math.min(1, (performance.now() - born) / RISE), k = ease(t);
  const dark = page.paperColor === 'black';
  const color = o?.color ? inkColor(o.color, page) : '#7a4df0';
  const edge = dark ? '#ffffffb0' : '#00000070';
  const px = 1 / scale;
  let reach = 0; // radio de la marca, en píxeles, para que la silueta no la tape
  let body = tool;
  ctx.save();
  ctx.translate(at[0], at[1]);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = 1.5 * px;
  const halo = (r) => { ctx.globalAlpha = 0.9; ctx.strokeStyle = edge; ctx.lineWidth = px; round(ctx, r); ctx.stroke(); };
  const own = { color: o?.color, size: o?.size };
  switch (tool) {
    case 'pen': {
      const r = penWidth({ pen: o.kind, size: o.size, press: o.press }, 0.5) / 2;
      ctx.globalAlpha = o.kind === 'pencil' ? 0.72 : 1;
      round(ctx, r); ctx.fill();
      halo(r + 1.5 * px);
      body = o.kind; reach = r * scale;
      break;
    }
    case 'highlighter': {
      const r = o.size / 2;
      ctx.globalAlpha = Math.max(0.35, o.alpha ?? 0.45);
      if (o.tip === 'chisel') { ctx.fillRect(-r * 0.35, -r, r * 0.7, r * 2); ctx.globalAlpha = 0.8; ctx.strokeRect(-r * 0.35, -r, r * 0.7, r * 2); } else { round(ctx, r); ctx.fill(); halo(r); }
      reach = o.tip === 'chisel' ? r * 0.35 * scale : r * scale;
      break;
    }
    case 'eraser':
      ctx.fillStyle = dark ? '#ffffff2e' : '#ffffffb0';
      round(ctx, o.size); ctx.fill();
      ctx.strokeStyle = o.mode === 'pixel' ? '#ff4d6d' : '#6b6b75';
      if (o.mode === 'pixel') ctx.setLineDash([4 * px, 3 * px]);
      ctx.stroke();
      ctx.setLineDash([]);
      reach = o.size * scale;
      break;
    case 'laser':
      ctx.shadowColor = color; ctx.shadowBlur = 18;
      round(ctx, 6 * px); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#fff';
      round(ctx, 2.4 * px); ctx.fill();
      reach = 4;
      break;
    case 'shape': {
      // La forma elegida, con su grosor, su trazo y su relleno.
      round(ctx, o.size / 2); ctx.fill();
      ctx.lineWidth = px;
      ctx.beginPath();
      for (const [a, b] of [[-11, -5], [5, 11]]) { ctx.moveTo(a * px, 0); ctx.lineTo(b * px, 0); ctx.moveTo(0, a * px); ctx.lineTo(0, b * px); }
      ctx.stroke();
      ctx.globalAlpha = k * 0.95;
      const s = 34 * px * (0.6 + 0.4 * k), x = lean > 0 ? -16 * px - s : 16 * px, y = -14 * px - s * 0.8;
      drawItem(ctx, { ...own, t: 'shape', shape: o.kind, dash: o.dash, fill: o.fill, size: Math.min(o.size, 4 * px), x1: x, y1: y + (['line', 'arrow', 'double'].includes(o.kind) ? s * 0.8 : 0), x2: x + s, y2: y + (['line', 'arrow', 'double'].includes(o.kind) ? 0 : s * 0.8) }, page);
      break;
    }
    case 'text': {
      const h = o.size * 0.62, w = o.size / 6;
      ctx.beginPath();
      ctx.moveTo(-w, -h); ctx.lineTo(w, -h); ctx.moveTo(0, -h); ctx.lineTo(0, h); ctx.moveTo(-w, h); ctx.lineTo(w, h);
      ctx.stroke();
      ctx.globalAlpha = 0.55 * k;
      drawItem(ctx, { ...own, t: 'text', text: 'Aa', bold: o.bold, font: o.font, x: w * 2, y: -o.size * 0.6, w: 400 }, page);
      break;
    }
    case 'sticky': {
      // La nota a su tamaño, con la esquina doblada.
      const s = 0.25 + 0.75 * k, w = 280 * s, h = 220 * s, f = 34 * s;
      ctx.globalAlpha = 0.75 * k;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h - f); ctx.lineTo(w - f, h); ctx.lineTo(0, h); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#00000026';
      ctx.beginPath(); ctx.moveTo(w, h - f); ctx.lineTo(w - f, h - f); ctx.lineTo(w - f, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1c1c1e66';
      for (let i = 0; i < 3; i++) ctx.fillRect(16 * s, (26 + i * 34) * s, (i === 2 ? 110 : 200) * s, 7 * s);
      break;
    }
    case 'tape':
      ctx.globalAlpha = 0.85 * k;
      drawItem(ctx, { ...own, t: 'tape', pattern: o.pattern, x1: -o.size * 0.9, y1: 0, x2: o.size * 0.9, y2: 0 }, page);
      break;
    case 'lasso': {
      ctx.scale(px, px);
      ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, Math.PI * 2); ctx.fillStyle = '#0a84ff'; ctx.fill();
      ctx.setLineDash([5, 4]); ctx.lineDashOffset = -performance.now() / 60;
      ctx.beginPath();
      const side = lean > 0 ? -1 : 1;
      if (o?.mode === 'rect') ctx.rect(side > 0 ? 6 : -36, -30 * k, 30, 24 * k); else { ctx.moveTo(0, 0); ctx.bezierCurveTo(side * 6, -34 * k, side * 46, -36 * k, side * 38, -14 * k); ctx.bezierCurveTo(side * 32, 2, side * 12, 0, 0, 0); }
      ctx.stroke();
      break;
    }
    default: break;
  }
  ctx.restore();
  if (BODIES[body]) {
    ctx.save();
    ctx.translate(at[0], at[1]);
    ctx.scale(px, px);
    const angle = (lean > 0 ? -1 : 1) * 0.72;
    ctx.rotate(angle);
    ctx.translate(0, -Math.min(reach, 60) - 3 - (1 - k) * 14);
    ctx.scale(0.86, 0.86);
    ctx.globalAlpha = k * 0.95;
    ctx.shadowColor = '#00000055'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    ctx.lineJoin = 'round';
    BODIES[body](ctx, color);
    ctx.restore();
  }
  return t < 1;
}

/** Lado del cuadrado que ocupa la punta, en píxeles de pantalla. */
export const tipReach = (tool, o, scale) => 84 + (tool === 'sticky' ? 290 * scale : (o?.size || 0) * scale * (tool === 'text' ? 2 : 1.2));
