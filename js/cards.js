// Tarjetas de estudio de un cuaderno, con repaso espaciado.
import * as db from './db.js';
import { el, icon, iconButton, modal } from './ui.js';

const DAYS = [0, 1, 3, 7, 16, 35]; // días hasta el siguiente repaso según lo aprendida que esté
const DAY = 86400000;

export async function cardsDialog(nb) {
  nb.cards ||= [];
  const body = el('div', { class: 'stack' });
  const save = () => { nb.updated = Date.now(); db.saveSoon('notebooks', nb); };
  const due = () => nb.cards.filter((c) => (c.due || 0) <= Date.now());

  function list() {
    const q = el('input', { class: 'field', placeholder: 'Pregunta', 'aria-label': 'Pregunta' });
    const a = el('input', { class: 'field', placeholder: 'Respuesta', 'aria-label': 'Respuesta' });
    const add = () => {
      if (!q.value.trim() || !a.value.trim()) return (q.value.trim() ? a : q).focus();
      nb.cards.push({ id: db.uid(), q: q.value.trim(), a: a.value.trim(), box: 0, due: 0 });
      save();
      list();
      body.querySelector('input').focus();
    };
    a.onkeydown = (e) => { if (e.key === 'Enter') add(); };
    const ready = due();
    body.replaceChildren(
      nb.cards.length
        ? el('button', { class: 'btn primary', onclick: () => study(ready.length ? ready : nb.cards) },
          ready.length ? `Repasar ${ready.length} de ${nb.cards.length}` : 'Todo al día. Repasar igualmente')
        : el('p', { class: 'note' }, 'Crea preguntas de este cuaderno. Las que falles volverán a salir antes.'),
      el('div', { class: 'card-form' }, q, a, el('button', { class: 'btn', onclick: add }, el('span', { html: icon('plus') }), 'Añadir')),
      ...nb.cards.map((c) => el('div', { class: 'card-row' },
        el('div', {}, el('strong', {}, c.q), el('small', {}, c.a)),
        iconButton('trash', 'Eliminar tarjeta', () => { nb.cards = nb.cards.filter((x) => x !== c); save(); list(); }))));
  }

  function study(cards) {
    const queue = [...cards].sort(() => Math.random() - 0.5);
    const total = queue.length;
    let known = 0;
    const next = () => {
      const c = queue[0];
      if (!c) {
        body.replaceChildren(el('div', { class: 'study-end' }, el('h3', {}, 'Repaso terminado'), el('p', {}, `${total} ${total === 1 ? 'tarjeta repasada' : 'tarjetas repasadas'}.`),
          el('button', { class: 'btn primary', onclick: list }, 'Volver a las tarjetas')));
        return;
      }
      const answer = (ok) => {
        queue.shift();
        c.box = ok ? Math.min(DAYS.length - 1, (c.box || 0) + 1) : 0;
        c.due = ok ? Date.now() + DAYS[c.box] * DAY : 0;
        if (ok) known++; else queue.push(c);
        save();
        next();
      };
      const choices = el('div', { class: 'study-actions', hidden: true },
        el('button', { class: 'btn', onclick: () => answer(false) }, 'Otra vez'),
        el('button', { class: 'btn primary', onclick: () => answer(true) }, 'Me la sé'));
      const flip = el('button', { class: 'flip', 'aria-label': 'Dar la vuelta', onclick: () => { flip.classList.toggle('turned'); choices.hidden = false; } },
        el('div', {}, el('span', {}, c.q), el('span', { class: 'back-side' }, c.a)));
      body.replaceChildren(el('progress', { max: total, value: known }), flip, choices, el('small', { class: 'center' }, 'Toca la tarjeta para ver la respuesta.'));
    };
    next();
  }

  list();
  await modal({ title: 'Tarjetas de estudio', body });
  await db.flush();
}
