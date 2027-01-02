// Lo que se ve bajo el Apple Pencil al flotar: solo la marca que va a dejar, a tamaño real.
import { drawItem, inkColor, penWidth } from './render.js';

const RISE = 170; // ms que tarda en aparecer
const ease = (t) => 1 - (1 - t) ** 3;

const round = (c, r) => { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); };

/**
 * Dibuja la marca en `at`. `lean` es hacia dónde se inclina el lápiz: lo que se dibuja al lado sale por el otro para que la mano no lo tape.
 * Devuelve true mientras siga animándose.
 */
export function drawTip(ctx, { at, tool, o, page, scale, born, lean = 1 }) {
  const t = Math.min(1, (performance.now() - born) / RISE), k = ease(t);
  const dark = page.paperColor === 'black';
  const color = o?.color ? inkColor(o.color, page) : '#7a4df0';
  const edge = dark ? '#ffffffb0' : '#00000070';
  const px = 1 / scale;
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
      break;
    }
    case 'highlighter': {
      const r = o.size / 2;
      ctx.globalAlpha = Math.max(0.35, o.alpha ?? 0.45);
      if (o.tip === 'chisel') { ctx.fillRect(-r * 0.35, -r, r * 0.7, r * 2); ctx.globalAlpha = 0.8; ctx.strokeRect(-r * 0.35, -r, r * 0.7, r * 2); } else { round(ctx, r); ctx.fill(); halo(r); }
      break;
    }
    case 'eraser':
      ctx.fillStyle = dark ? '#ffffff2e' : '#ffffffb0';
      round(ctx, o.size); ctx.fill();
      ctx.strokeStyle = o.mode === 'pixel' ? '#ff4d6d' : '#6b6b75';
      if (o.mode === 'pixel') ctx.setLineDash([4 * px, 3 * px]);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    case 'laser':
      ctx.shadowColor = color; ctx.shadowBlur = 18;
      round(ctx, 6 * px); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#fff';
      round(ctx, 2.4 * px); ctx.fill();
      break;
    case 'shape': {
      // La forma elegida sale de la punta, con su grosor, su trazo y su relleno.
      const line = ['line', 'arrow', 'double'].includes(o.kind), s = 46 * px * (0.6 + 0.4 * k), h = line ? -s * 0.7 : s * 0.8;
      ctx.globalAlpha = 0.9 * k;
      drawItem(ctx, { ...own, t: 'shape', shape: o.kind, dash: o.dash, fill: o.fill, size: Math.min(o.size, 4 * px), x1: 0, y1: 0, x2: lean > 0 ? -s : s, y2: h }, page);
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
  return t < 1;
}

/** Lado del cuadrado que ocupa la punta, en píxeles de pantalla. */
export const tipReach = (tool, o, scale) => 64 + (tool === 'sticky' ? 290 * scale : (o?.size || 0) * scale * (tool === 'text' ? 2 : 1.2));
