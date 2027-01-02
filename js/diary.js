// Cuadernos diario: hojas sueltas con fecha, ánimo, ideas para escribir y calendario.
import { el, icon, iconButton, modal, popover } from './ui.js';

export const MOODS = [['😄', 'Feliz'], ['😊', 'Bien'], ['😌', 'En calma'], ['🥰', 'Con amor'], ['🤩', 'Con ilusión'],
  ['😐', 'Normal'], ['😴', 'Con sueño'], ['😢', 'Triste'], ['😣', 'Con estrés'], ['😡', 'Con rabia']];

const IDEAS = [
  '¿Qué fue lo mejor de hoy?', 'Tres cosas que agradezco hoy', '¿Qué aprendí hoy?', '¿Qué me hizo reír?',
  'Algo que quiero recordar de este día', '¿Cómo me siento ahora mismo, y por qué?', '¿Qué me preocupa? ¿Qué puedo hacer yo?',
  'Una conversación que se me quedó grabada', '¿Qué haría distinto si repitiera el día?', 'Algo bonito que vi hoy',
  '¿En qué quiero poner mi energía mañana?', 'Una carta corta para mi yo de dentro de un año', '¿Quién me hizo bien hoy?',
  'Un pequeño logro que merece celebrarse', '¿Qué necesito soltar?', 'La canción de hoy y por qué', '¿Qué me dio paz?',
  'Un lugar al que quiero volver', '¿De qué tengo ganas últimamente?', 'Describe el día en cinco palabras',
  '¿Qué me sorprendió?', 'Algo que hoy hice por mí', '¿Qué estoy evitando?', 'Un sueño que tuve o que tengo',
];

const pad = (n) => String(n).padStart(2, '0');
export const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => keyOf(new Date());
export const dateOf = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const shift = (key, days) => { const d = dateOf(key); d.setDate(d.getDate() + days); return keyOf(d); };
const say = (key, options) => dateOf(key).toLocaleDateString('es', options);
export const shortDate = (key) => say(key, { day: 'numeric', month: 'short' });
const upper = (s) => s[0].toUpperCase() + s.slice(1);

export const isDiary = (nb) => nb?.kind === 'diary';
const written = (p) => Boolean(p.date && (p.items.length || p.mood));
/** Días escritos y racha de días seguidos hasta hoy (o hasta ayer, si hoy aún no has escrito). */
export function stats(pages, now = today()) {
  const days = new Set(pages.filter(written).map((p) => p.date));
  let day = days.has(now) ? now : shift(now, -1), streak = 0;
  while (days.has(day)) { streak++; day = shift(day, -1); }
  return { days: days.size, streak, last: [...days].sort().at(-1) || null };
}
/** Texto para la portada. La racha guardada caduca si pasa un día sin escribir. */
export function summary({ days = 0, streak = 0, last } = {}) {
  if (!days) return 'Empieza hoy';
  if (streak > 1 && last >= shift(today(), -1)) return `${streak} días seguidos`;
  return `${days} ${days === 1 ? 'día escrito' : 'días escritos'}`;
}

/** Dónde va una hoja con esa fecha: detrás de las de ese día y de los anteriores. */
export function placeFor(pages, date) {
  let at = 0;
  pages.forEach((p, i) => { if (p.date && p.date <= date) at = i + 1; });
  return at;
}

/* ---------- Fecha ---------- */

/** Elige el día de una hoja. Devuelve la fecha, o null. */
export async function dateDialog(current) {
  let value = current;
  const input = el('input', { type: 'date', class: 'field', value, 'aria-label': 'Fecha de la hoja' });
  const name = el('strong', { class: 'date-name' });
  const chips = el('div', { class: 'seg' });
  const draw = () => {
    name.textContent = upper(say(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    input.value = value;
    chips.replaceChildren(...[[0, 'Hoy'], [-1, 'Ayer'], [-2, 'Anteayer']].map(([by, label]) => {
      const date = shift(today(), by);
      return el('button', { class: date === value ? 'active' : '', onclick: () => { value = date; draw(); } }, label);
    }));
  };
  input.onchange = () => { if (input.value) value = input.value; draw(); };
  const step = (by) => () => { value = shift(value, by); draw(); };
  draw();
  const ok = await modal({
    title: 'Fecha de la hoja',
    body: el('div', { class: 'stack' }, el('div', { class: 'month-nav' }, iconButton('back', 'Un día antes', step(-1)), name, iconButton('next', 'Un día después', step(1))), chips, input),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Poner esta fecha', value: true, kind: 'primary' }],
  });
  return ok ? value : null;
}

/* ---------- Ánimo e ideas ---------- */

/** Panel con el ánimo del día y una idea para empezar. `change` recibe lo que cambia en la entrada. */
export const moodPanel = (anchor, entry, change) => popover(anchor, (redraw) => [
  el('h4', {}, '¿Cómo estuvo el día?'),
  el('div', { class: 'moods' }, MOODS.map(([face, label]) => el('button', {
    class: entry().mood === face ? 'active' : '', 'aria-pressed': String(entry().mood === face),
    onclick: () => { change({ mood: entry().mood === face ? undefined : face }); redraw(); },
  }, el('span', {}, face), el('small', {}, label)))),
  el('button', { class: 'btn', onclick: () => {
    const others = IDEAS.filter((i) => i !== entry().prompt);
    change({ prompt: others[Math.floor(Math.random() * others.length)] });
    redraw();
  } }, el('span', { html: icon('bulb') }), entry().prompt ? 'Otra idea' : 'Dame una idea para escribir'),
  entry().prompt && el('p', { class: 'idea' }, entry().prompt),
  entry().prompt && el('button', { class: 'chip', onclick: () => { change({ prompt: undefined }); redraw(); } }, 'Quitar la idea'),
].filter(Boolean));

/* ---------- Calendario ---------- */

/** Devuelve el día elegido, o null. */
export function calendarDialog(pages, current) {
  const now = today();
  const entries = new Map();
  for (const p of pages) if (p.date && (!entries.has(p.date) || (p.mood && !entries.get(p.date).mood))) entries.set(p.date, p);
  const full = new Set(pages.filter(written).map((p) => p.date));
  const { days, streak } = stats(pages);
  let month = (current || now).slice(0, 7);
  const grid = el('div', { class: 'calendar' });
  const name = el('strong', {});
  const memories = el('div', { class: 'stack' });
  const pick = (date) => grid.closest('dialog').close_(date);
  const move = (by) => { const d = dateOf(month + '-01'); d.setMonth(d.getMonth() + by); month = keyOf(d).slice(0, 7); draw(); };
  const next = iconButton('next', 'Mes siguiente', () => move(1));
  const draw = () => {
    const first = dateOf(month + '-01');
    name.textContent = upper(first.toLocaleDateString('es', { month: 'long', year: 'numeric' }));
      const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    grid.replaceChildren(
      ...['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => el('small', {}, d)),
      ...Array.from({ length: (first.getDay() + 6) % 7 }, () => el('i', {})),
      ...Array.from({ length: count }, (_, i) => {
        const date = `${month}-${pad(i + 1)}`;
        const mood = entries.get(date)?.mood;
        return el('button', {
          class: (full.has(date) ? 'full' : '') + (date === now ? ' today' : '') + (date === current ? ' current' : ''),
          'aria-label': say(date, { day: 'numeric', month: 'long' }) + (full.has(date) ? ', con entrada' : ''),
          onclick: () => pick(date),
        }, el('span', {}, String(i + 1)), mood && el('b', {}, mood));
      }));
  };
  draw();
  // El mismo día de otros meses y años.
  const same = [...full].filter((d) => d !== now && d.slice(8) === now.slice(8)).sort().reverse().slice(0, 4);
  if (same.length) {
    memories.append(el('h4', {}, 'Un día como hoy'), ...same.map((d) => el('button', { class: 'index-row', onclick: () => pick(d) },
      el('strong', {}, upper(say(d, { day: 'numeric', month: 'long', year: 'numeric' }))), el('span', {}, entries.get(d)?.mood || ''))));
  }
  return modal({
    title: 'Mi calendario',
    body: el('div', { class: 'stack' },
      el('div', { class: 'diary-stats' },
        el('div', {}, el('strong', {}, String(streak)), el('small', {}, streak === 1 ? 'día seguido' : 'días seguidos')),
        el('div', {}, el('strong', {}, String(days)), el('small', {}, days === 1 ? 'día escrito' : 'días escritos'))),
      el('div', { class: 'month-nav' }, iconButton('back', 'Mes anterior', () => move(-1)), name, next),
      grid, memories),
    actions: [{ label: 'Ir a hoy', value: now, kind: 'primary' }],
  });
}
