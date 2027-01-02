// Ajustes de la corrección de letra, con un sitio para probarla.
import { el, icon, switchRow } from './ui.js';
import { settings, saveSettings } from './settings.js';
import { STYLES } from './alphabet.js';
import { beautify, toText } from './beautify.js';
import { drawItem } from './render.js';
import { ready, teachDialog, writeText } from './myletters.js';

const LABELS = { none: 'Solo limpiar', ...STYLES };
const HINTS = {
  none: 'Quita el temblor y ordena, sin cambiar tus letras.',
  mine: 'Reescribe con las letras que le enseñaste.',
  round: 'Letra de imprenta, redonda y clara.',
  elegant: 'Cursiva inclinada, con curvas de caligrafía.',
};

/** Hoja de prueba: escribes una palabra y ves cómo queda con lo que elijas. */
function trial(h) {
  const W = 680, H = 170, LINE = 112;
  const canvas = el('canvas', { class: 'trial', width: W * 2, height: H * 2, 'aria-label': 'Prueba tu letra aquí' });
  const note = el('small', {});
  const ctx = canvas.getContext('2d');
  const color = getComputedStyle(document.documentElement);
  let raw = [], current = null, shown = [], timer = null, turn = 0;
  const pen = () => ({ kind: settings.pen.kind, color: color.getPropertyValue('--text').trim(), size: 4 });
  const page = { paperColor: 'white' };
  const draw = (list) => {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = color.getPropertyValue('--line');
    ctx.beginPath(); ctx.moveTo(20, LINE); ctx.lineTo(W - 20, LINE); ctx.stroke();
    for (const s of list) drawItem(ctx, s, page);
  };
  async function update() {
    const id = ++turn;
    if (!raw.length) {
      const style = h.style === 'none' || (h.style === 'mine' && !ready()) ? 'round' : h.style;
      shown = writeText('Querido diario', { left: 60, right: W, first: LINE, spacing: 110, bottom: H, pen: { ...pen(), kind: 'ball' }, style }).strokes;
      note.textContent = 'Escribe aquí una palabra y mira cómo queda.';
      return draw(shown);
    }
    const nicer = await beautify(raw, { style: h.smooth ? h.style : 'none', amount: h.amount, align: h.align }).catch(() => new Map());
    const out = raw.flatMap((s) => nicer.get(s) || [s]);
    const text = h.smooth && h.style !== 'none' ? await toText(raw).catch(() => '') : '';
    if (id !== turn || current) return;
    shown = out;
    // Se dice qué palabras no ha tocado, para que no parezca un fallo.
    const kept = text && raw.some((s) => nicer.get(s)?.some((n) => !n.xh)) ? ' Lo que no lee con seguridad lo deja con tu letra.' : '';
    note.textContent = text ? `Write lee: «${text}». Toca para escribir otra.${kept}` : 'Toca para escribir otra.';
    draw(shown);
  }
  const point = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H, e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5]; };
  let fresh = true; // tras ver el resultado, el siguiente trazo empieza de cero
  canvas.onpointerdown = (e) => {
    e.preventDefault();
    clearTimeout(timer);
    canvas.setPointerCapture(e.pointerId);
    if (fresh) { raw = []; fresh = false; }
    const p = pen();
    current = { t: 'stroke', tool: 'pen', pen: p.kind, color: p.color, size: p.size, points: [point(e)] };
    draw([...raw, current]);
  };
  canvas.onpointermove = (e) => {
    if (!current) return;
    const all = e.getCoalescedEvents?.() || [];
    for (const ev of all.length ? all : [e]) current.points.push(point(ev));
    draw([...raw, current]);
  };
  const finish = () => {
    if (!current) return;
    raw.push(current);
    current = null;
    timer = setTimeout(() => { fresh = true; update(); }, 900);
  };
  canvas.onpointerup = canvas.onpointercancel = finish;
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  update();
  return { node: el('div', { class: 'trial-box' }, canvas, note), update };
}

/** El punto recomendado: letra cuidada, a tu tamaño y con un poco de tu inclinación. */
const BEST = { style: 'round', amount: 0.85 };

/** Apartado «Tu letra» de los ajustes. */
export function letterSettings() {
  const h = settings.handwriting;
  const test = trial(h);
  const changed = () => { saveSettings(); drawStyle(); test.update(); };
  const styles = el('div', { class: 'seg styles' });
  const hint = el('small', {});
  const range = el('input', { type: 'range', min: 0.2, max: 1, step: 0.05, value: h.amount, 'aria-label': 'Intensidad' });
  range.oninput = () => { h.amount = +range.value; saveSettings(); drawBest(); test.update(); };
  const best = el('button', { class: 'chip', onclick: () => { Object.assign(h, BEST); range.value = h.amount; changed(); } }, 'Volver al punto recomendado');
  const drawBest = () => { best.hidden = h.style === BEST.style && Math.abs(h.amount - BEST.amount) < 0.01; };
  const strength = el('div', { class: 'strength' }, el('span', {}, 'Más suelta'), range, el('span', {}, 'Más perfecta'));
  const teach = el('button', { class: 'btn', onclick: async () => { await teachDialog(); drawStyle(); test.update(); } });
  const drawStyle = () => {
    drawBest();
    styles.replaceChildren(...Object.entries(LABELS).map(([key, label]) =>
      el('button', { class: key === h.style ? 'active' : '', onclick: () => { h.style = key; changed(); } }, label)));
    hint.textContent = h.style === 'mine' && !ready() ? 'Enséñale primero tus letras para que las use de modelo.' : HINTS[h.style];
    strength.hidden = h.style === 'none';
    teach.replaceChildren(el('span', { html: icon('letter') }), ready() ? 'Repasar mi letra' : 'Enseñar mi letra');
  };
  drawStyle();
  const toggle = (key, label, text) => switchRow(label, text, h[key], (v) => { h[key] = v; changed(); });
  const wait = el('select', { 'aria-label': 'Cuándo corregir la letra' },
    [[1000, 'Tras 1 s sin escribir'], [1500, 'Tras 1,5 s sin escribir'], [2000, 'Tras 2 s sin escribir'], [3000, 'Tras 3 s sin escribir'], [0, 'Solo al cambiar de renglón']]
      .map(([v, label]) => el('option', { value: v }, label)));
  wait.value = h.wait;
  wait.onchange = () => { h.wait = +wait.value; saveSettings(); };
  return el('div', { class: 'stack' },
    test.node, styles, hint, strength, best, teach,
    toggle('smooth', 'Embellecer la letra', 'Reescribe con letra bonita las palabras que lee con seguridad. Las demás las deja con la tuya.'),
    toggle('align', 'Ordenar renglones y tamaños', 'Apoya cada palabra en la línea e iguala los tamaños.'),
    el('h4', {}, 'Cuándo se corrige'), wait,
    el('small', {}, 'Si no te gusta un cambio, toca Deshacer.'));
}
