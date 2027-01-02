// Piezas de interfaz: iconos, diálogos, menús y avisos.
const P = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  pen: '<path d="M4 20l1-5L16.5 3.5a2.1 2.1 0 013 3L8 18l-4 2zM14 6l3 3"/>',
  highlighter: '<path d="M9 14l-2 4h5l1.500-2M9 14l8-10 4 3.500-7.500 10L9 14zM4 21h16"/>',
  eraser: '<path d="M8 20l-5-5L14 4l7 7-9 9H8zM9 9l7 7M12 20h9"/>',
  lasso: '<path d="M7 16c-2.500-1-4-3-4-5.500C3 6.400 7 4 12 4s9 2.400 9 6.500S17 17 12 17c-1 0-2-.1-2.800-.3M7 16a2 2 0 104 0 2 2 0 10-4 0zM8 18c0 2-1 3-3 3"/>',
  shape: '<rect x="3" y="11" width="10" height="10" rx="1"/><circle cx="16" cy="8" r="5"/>',
  text: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
  sticky: '<path d="M4 4h16v10l-6 6H4V4zM20 14h-6v6"/>',
  tape: '<path d="M3 8l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1 2-1v9l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1-2 1V7"/>',
  laser: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2"/>',
  ruler: '<path d="M3 16L16 3l5 5L8 21l-5-5zM7 12l2 2M10 9l2 2M13 6l2 2"/>',
  undo: '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-2" transform="translate(0 -3)"/>',
  redo: '<path d="M15 7l5 5-5 5M20 12H9a5 5 0 000 10h2" transform="translate(0 -3)"/>',
  pages: '<rect x="4" y="3" width="7" height="8" rx="1"/><rect x="13" y="3" width="7" height="8" rx="1"/><rect x="4" y="13" width="7" height="8" rx="1"/><rect x="13" y="13" width="7" height="8" rx="1"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  play: '<path d="M7 5l12 7-12 7V5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  share: '<path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/>',
  folder: '<path d="M3 6a2 2 0 012-2h4l2 3h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V6z"/>',
  book: '<path d="M5 4a2 2 0 012-2h12v18H7a2 2 0 00-2 2V4zM5 20a2 2 0 012-2h12"/>',
  all: '<path d="M4 11l8-7 8 7v9H4v-9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  star: '<path d="M12 3l2.700 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.800 6.400 20l1.300-6.200L3 9.500l6.300-.7L12 3z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M16 16l5 5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  finger: '<path d="M9 11V5a1.500 1.500 0 013 0v5l5 1c1.500.4 2 1.200 2 2.500l-1 6c-.3 1-1 1.500-2 1.500h-5c-1 0-1.500-.4-2-1l-4-6c-.6-1 .6-2.300 1.800-1.500L9 14v-3z"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4V3z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  paste: '<path d="M9 4H6v17h12V4h-3M9 2h6v4H9V2z"/>',
  front: '<rect x="9" y="9" width="11" height="11" rx="1" fill="currentColor"/><path d="M15 5V4H4v11h1"/>',
  palette: '<path d="M12 3a9 9 0 100 18c1.500 0 2-1 1.500-2.200S14 16 15.500 16H18a3 3 0 003-3c0-6-4-10-9-10z"/><circle cx="7.500" cy="11" r="1"/><circle cx="11" cy="7.500" r="1"/><circle cx="15.500" cy="8.500" r="1"/>',
  wand: '<path d="M4 20L15 9M14 6l4 4M19 2v4M17 4h4M7 3v3M5.500 4.500h3M20 13v3M18.500 14.500h3"/>',
  eye: '<path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5"/>',
  tag: '<path d="M3 4h8l10 10-7 7L4 11l-1-7z"/><circle cx="8" cy="8.500" r="1.300"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.500 6h.01M3.500 12h.01M3.500 18h.01"/>',
  check: '<path d="M4 12.500l5 5L20 6.500"/>',
  cards: '<rect x="3" y="7" width="14" height="13" rx="2"/><path d="M7 4h12a2 2 0 012 2v10"/>',
  letter: '<path d="M4 19L9.500 5h1L16 19M6 14h8M19 12v7M17 15.500h4"/>',
  hide: '<path d="M4 4l16 16M9.500 5.500A10 10 0 0112 5c6.500 0 10 7 10 7a17 17 0 01-3 3.700M6 7.500A17 17 0 002 12s3.500 7 10 7c1.500 0 2.900-.4 4-.9"/>',
  calendar: '<rect x="3.500" y="5" width="17" height="15.500" rx="3"/><path d="M3.500 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 2.300 3 4 3s3-1 4-3M9 9.500h.01M15 9.500h.01"/>',
  bulb: '<path d="M9 18h6M10 21h4M8.500 15C6.800 13.800 6 12 6 10a6 6 0 0112 0c0 2-.8 3.800-2.500 5H8.500z"/>',
  diary: '<path d="M6 3h12a1.500 1.500 0 011.500 1.500v15A1.500 1.500 0 0118 21H6a1.500 1.500 0 01-1.500-1.500v-15A1.500 1.500 0 016 3zM16 3v18M8.500 9.500c0-2 2-2 2.250-.5.25-1.500 2.250-1.500 2.250.5 0 1.500-2.250 3-2.250 3s-2.250-1.500-2.250-3z"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01"/>',
  bolt: '<path d="M13 3L5 13.500h6L10 21l8-10.500h-6L13 3z"/>',
  sheet: '<path d="M6 3h8l5 5v13H6V3zM14 3v5h5M9 13h7M9 17h5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
};

export const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

/** Crea un elemento: el('button', {class:'x', onclick}, hijos...) */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node[k] = v;
    else if (k === 'html') node.innerHTML = v; // solo para iconos propios
    else if (k === 'style') node.style.cssText = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const iconButton = (name, title, onclick, cls = '') =>
  el('button', { class: 'icon-btn ' + cls, title, 'aria-label': title, html: icon(name), onclick });

/** Botón con el nombre debajo del icono. */
export const toolButton = (name, label, title, onclick, cls = '') =>
  el('button', { class: 'icon-btn labeled ' + cls, title, 'aria-label': title, html: `<i>${icon(name)}</i><span>${label}</span>`, onclick });

/** Diálogo. Devuelve el valor de la acción pulsada, o null si se cierra. */
export function modal({ title, body, actions = [], wide = false, cls = '' }) {
  return new Promise((resolve) => {
    let closed = false;
    const close = (value) => {
      if (closed) return;
      closed = true;
      resolve(value);
      dlg.classList.add('closing');
      setTimeout(() => { dlg.close(); dlg.remove(); }, 170);
    };
    const dlg = el('dialog', { class: (wide ? 'wide ' : '') + cls },
      el('header', {}, el('h2', {}, title), iconButton('close', 'Cerrar', () => close(null))),
      el('div', { class: 'dialog-body' }, body),
      actions.length ? el('footer', {}, actions.map((a) =>
        el('button', { class: 'btn ' + (a.kind || ''), onclick: () => close(a.value) }, a.label))) : null);
    dlg.oncancel = (e) => { e.preventDefault(); close(null); };
    dlg.close_ = close;
    document.body.append(dlg);
    dlg.showModal();
  });
}
export const closeModals = () => document.querySelectorAll('dialog').forEach((d) => d.close_?.(null));

export async function ask(title, value = '', label = 'Nombre') {
  const input = el('input', { class: 'field', value, 'aria-label': label, placeholder: label });
  input.onkeydown = (e) => { if (e.key === 'Enter') input.closest('dialog').close_(true); };
  setTimeout(() => input.select(), 50);
  const ok = await modal({ title, body: input, actions: [{ label: 'Cancelar', value: false }, { label: 'Aceptar', value: true, kind: 'primary' }] });
  return ok ? input.value.trim() : null;
}

export const confirmAction = async (title, message, label = 'Eliminar') => Boolean(await modal({
  title, body: el('p', {}, message),
  actions: [{ label: 'Cancelar', value: false }, { label, value: true, kind: 'danger' }],
}));

/** Panel flotante bajo un botón; `render(refresh)` devuelve su contenido. */
export function popover(anchor, render) {
  document.querySelector('.menu-layer')?.remove();
  const layer = el('div', { class: 'menu-layer' });
  const box = el('div', { class: 'menu panel' });
  const refresh = () => box.replaceChildren(...render(refresh));
  refresh();
  layer.onpointerdown = (e) => { if (e.target === layer) layer.remove(); };
  layer.append(box);
  const a = anchor.getBoundingClientRect();
  document.body.append(layer);
  const b = { width: box.offsetWidth, height: box.offsetHeight }; // sin la escala de la animación de entrada
  box.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, a.left + a.width / 2 - b.width / 2)) + 'px';
  box.style.top = (a.bottom + b.height + 8 < innerHeight ? a.bottom + 6 : Math.max(8, a.top - b.height - 6)) + 'px';
}

/** Menú flotante junto a un botón. items: [{label, icon, run, danger}] */
export function menu(anchor, items) {
  document.querySelector('.menu-layer')?.remove();
  const layer = el('div', { class: 'menu-layer' });
  const box = el('div', { class: 'menu' }, items.filter(Boolean).map((it) =>
    el('button', { class: it.danger ? 'danger' : '', onclick: () => { layer.remove(); it.run(); } },
      el('span', { html: icon(it.icon) }), it.label)));
  layer.onpointerdown = (e) => { if (e.target === layer) layer.remove(); };
  layer.append(box);
  // Dentro de un diálogo abierto, el menú debe colgar de él para quedar encima.
  (anchor.closest('dialog') || document.body).append(layer);
  const a = anchor.getBoundingClientRect();
  const b = { width: box.offsetWidth, height: box.offsetHeight }; // sin la escala de la animación de entrada
  box.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, a.right - b.width)) + 'px';
  box.style.top = (a.bottom + b.height + 8 < innerHeight ? a.bottom + 4 : Math.max(8, a.top - b.height - 4)) + 'px';
}

/** Control de separación de renglones con vista previa. */
export function spacingControl(getPage, onChange, drawPaper, initial) {
  const canvas = el('canvas', { class: 'spacing-preview', width: 600, height: 180 });
  const range = el('input', { type: 'range', min: 24, max: 80, step: 2, value: initial, 'aria-label': 'Separación entre renglones' });
  const label = el('small', {});
  const draw = () => {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(0.6, 0, 0, 0.6, 0, -30);
    drawPaper(ctx, { ...getPage(), w: 1000, h: 1414, pdf: undefined, spacing: +range.value });
    label.textContent = `Separación entre renglones: ${range.value}`;
  };
  range.oninput = () => { onChange(+range.value); draw(); };
  draw();
  return { draw, value: () => +range.value, node: el('div', { class: 'spacing' }, label, range, canvas) };
}

/** Galería de plantillas de hoja, dibujadas con el papel elegido. */
export function templatePicker(templates, getPaper, value, onChange, drawPaper) {
  const node = el('div', { class: 'template-grid' });
  const draw = () => node.replaceChildren(...Object.entries(templates).map(([key, label]) => {
    const canvas = el('canvas', { width: 150, height: 190 });
    const ctx = canvas.getContext('2d');
    ctx.scale(0.25, 0.25);
    ctx.lineWidth = 3;
    drawPaper(ctx, { w: 600, h: 760, template: key, paperColor: getPaper(), bold: true });
    return el('button', { class: 'template-option' + (key === value ? ' active' : ''), 'aria-pressed': String(key === value), onclick: () => { value = key; onChange(key); draw(); } }, canvas, el('small', {}, label));
  }));
  draw();
  return { node, draw };
}

/** Fila con interruptor. */
export function switchRow(label, hint, value, onChange) {
  const input = el('input', { type: 'checkbox', role: 'switch' });
  input.checked = value;
  input.onchange = () => onChange(input.checked);
  return el('label', { class: 'toggle' }, el('div', {}, el('strong', {}, label), el('small', {}, hint)), input);
}
export const group = (title, ...children) => el('section', { class: 'group-box' }, el('h4', {}, title), el('div', { class: 'box' }, children));
export const shortcuts = (rows) => el('dl', { class: 'shortcuts' }, rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));

addEventListener('keydown', (e) => {
  const layer = e.key === 'Escape' && document.querySelector('.menu-layer');
  if (layer) { e.preventDefault(); layer.remove(); }
});

/** Aviso breve. Con `sticky` se queda hasta que termine la tarea. */
export function toast(message, actionLabel, action, sticky = false) {
  document.querySelector('.toast')?.remove();
  const node = el('div', { class: 'toast', role: 'status' }, el('span', {}, message),
    actionLabel && el('button', { onclick: () => { node.remove(); action(); } }, actionLabel));
  document.body.append(node);
  if (!sticky) setTimeout(() => node.remove(), actionLabel ? 6000 : 3500);
  return node;
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept, hidden: true });
    input.onchange = () => { resolve(input.files[0] || null); input.remove(); };
    input.oncancel = () => { resolve(null); input.remove(); };
    document.body.append(input);
    input.click();
  });
}
