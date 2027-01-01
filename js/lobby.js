// Pantalla principal: carpetas, cuadernos, favoritos y papelera.
import * as db from './db.js';
import { el, icon, iconButton, menu, modal, ask, confirmAction, toast, pickFile, spacingControl } from './ui.js';
import { TEMPLATES, INK, drawPaper, spacingOf, pageCanvas } from './render.js';
import { settings, saveSettings } from './settings.js';
import { importPdf, backup, restore } from './files.js';
import { checkForUpdate, version } from './update.js';

const COVER_COLORS = [
  '#5b5bf0', '#2563eb', '#00b4d8', '#0f9d8a', '#14b87a', '#84b80f', '#f5b700', '#ff8a1f',
  '#f4623a', '#ff4d6d', '#d6245b', '#ff4fb0', '#a44ee0', '#8b5e3c', '#64748b', '#23252f',
];
const STICKERS = ['', '📚', '✏️', '📝', '🧠', '🔬', '🧪', '🧮', '📐', '🌍', '🏛️', '⚖️', '🩺', '🎨', '🎵', '🎬',
  '💼', '💻', '🤖', '📈', '💡', '🌱', '🌸', '🌈', '🌙', '⭐', '❤️', '🔥', '🚀', '⚽', '🐱', '🐶', '🦋', '☕', '🎓', '✈️'];
const COVER_STYLES = {
  band: 'Banda', solid: 'Lisa', dots: 'Lunares', stripes: 'Rayas', waves: 'Ondas', grid: 'Cuadros',
  checker: 'Ajedrez', zigzag: 'Zigzag', circles: 'Círculos', bubbles: 'Burbujas', triangles: 'Triángulos',
  diamonds: 'Rombos', confetti: 'Confeti', leather: 'Cuero', kraft: 'Kraft', marble: 'Mármol',
  sunset: 'Atardecer', ocean: 'Océano', aurora: 'Aurora', galaxy: 'Galaxia', rainbow: 'Arcoíris',
  pastel: 'Pastel', neon: 'Neón',
};
const PAPER_LABELS = { white: 'Blancas', black: 'Negras', cream: 'Crema' };

let root, openNotebook;
let section = { type: 'all' }; // all | recent | favorites | trash | folder
let query = '';
let folders = [];
let books = [];
let renderId = 0;
let lastSection = null;

export function initLobby(node, onOpen) {
  root = node;
  openNotebook = onOpen;
}

export async function showLobby() {
  [folders, books] = await Promise.all([db.all('folders'), db.all('notebooks')]);
  if (section.type === 'folder' && !folders.some((f) => f.id === section.id && !f.trashed)) section = { type: 'all' };
  render();
}

const currentFolder = () => (section.type === 'folder' ? section.id : null);
const alive = (x) => !x.trashed;
const byName = (a, b) => (a.title || a.name).localeCompare(b.title || b.name, 'es', { numeric: true });

function navItem(type, ic, label) {
  return el('button', {
    class: 'nav' + (section.type === type ? ' active' : ''),
    onclick: () => { section = { type }; query = ''; render(); },
  }, el('span', { html: icon(ic) }), label);
}

function folderTree(parentId = null, depth = 0) {
  return folders.filter((f) => alive(f) && f.parentId === parentId).sort(byName).flatMap((f) => [
    el('button', {
      class: 'nav' + (section.id === f.id ? ' active' : ''), style: `padding-left:${12 + depth * 18}px`,
      onclick: () => { section = { type: 'folder', id: f.id }; query = ''; render(); },
    }, el('span', { html: icon('folder'), style: `color:${f.color}` }), f.name),
    ...folderTree(f.id, depth + 1),
  ]);
}

function render() {
  const title = { all: 'Mis apuntes', recent: 'Recientes', favorites: 'Favoritos', trash: 'Papelera' }[section.type]
    || folders.find((f) => f.id === section.id)?.name;
  const search = el('input', { class: 'search', type: 'search', placeholder: 'Buscar cuadernos y carpetas', value: query, 'aria-label': 'Buscar' });
  search.oninput = () => { query = search.value; renderGrid(); };
  const folder = folders.find((f) => f.id === currentFolder());

  root.replaceChildren(
    el('aside', { class: 'sidebar' },
      el('h1', {}, el('img', { class: 'logo', src: 'icon-180.png', alt: '' }), el('span', {}, 'Write')),
      navItem('all', 'all', 'Mis apuntes'),
      navItem('recent', 'clock', 'Recientes'),
      navItem('favorites', 'star', 'Favoritos'),
      navItem('trash', 'trash', 'Papelera'),
      el('h3', {}, 'Carpetas'),
      el('div', { class: 'tree' }, folderTree()),
      el('button', { class: 'nav', onclick: settingsDialog }, el('span', { html: icon('gear') }), 'Ajustes')),
    el('section', { class: 'content' },
      el('header', {},
        folder && iconButton('back', 'Subir', () => {
          section = folder.parentId ? { type: 'folder', id: folder.parentId } : { type: 'all' };
          render();
        }),
        el('h2', {}, title),
        iconButton('gear', 'Ajustes', settingsDialog, 'only-narrow'),
        section.type === 'trash'
          ? el('button', { class: 'btn danger', onclick: emptyTrash }, 'Vaciar papelera')
          : el('button', { class: 'btn primary', onclick: (e) => newMenu(e.currentTarget) }, el('span', { html: icon('plus') }), 'Nuevo')),
      section.type === 'all' && hero(),
      el('div', { class: 'toolbar-row' },
        search,
        el('button', {
          class: 'btn', onclick: () => { settings.sort = settings.sort === 'recent' ? 'name' : 'recent'; saveSettings(); render(); },
        }, settings.sort === 'recent' ? 'Orden: fecha' : 'Orden: nombre')),
      el('div', { class: 'chips only-narrow' },
        navItem('all', 'all', 'Todo'), navItem('recent', 'clock', 'Recientes'),
        navItem('favorites', 'star', 'Favoritos'), navItem('trash', 'trash', 'Papelera')),
      el('div', { class: 'grid' + (lastSection !== (section.id || section.type) ? ' enter' : '') })));
  lastSection = section.id || section.type;
  renderGrid();
}

function hero() {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const tile = (cls, ic, label, run) => el('button', { class: 'tile ' + cls, onclick: run }, el('span', { html: icon(ic) }), label);
  return el('div', { class: 'hero' },
    el('p', {}, `${greeting} ✨ ¿Qué vas a escribir hoy?`),
    el('div', { class: 'tiles' },
      tile('t1', 'book', 'Cuaderno', newNotebook),
      tile('t2', 'folder', 'Carpeta', newFolder),
      tile('t3', 'upload', 'Importar PDF', addPdf)));
}

function visible() {
  const q = query.trim().toLocaleLowerCase('es');
  let fs = [], ns = [];
  if (section.type === 'trash') {
    fs = folders.filter((f) => f.trashed);
    ns = books.filter((n) => n.trashed);
  } else if (q) {
    fs = folders.filter((f) => alive(f) && f.name.toLocaleLowerCase('es').includes(q));
    ns = books.filter((n) => alive(n) && n.title.toLocaleLowerCase('es').includes(q));
  } else if (section.type === 'recent') {
    ns = books.filter(alive).sort((a, b) => b.updated - a.updated).slice(0, 20);
  } else if (section.type === 'favorites') {
    ns = books.filter((n) => alive(n) && n.favorite);
  } else {
    fs = folders.filter((f) => alive(f) && f.parentId === currentFolder());
    ns = books.filter((n) => alive(n) && n.folderId === currentFolder());
  }
  if (section.type !== 'recent') ns.sort(settings.sort === 'name' ? byName : (a, b) => b.updated - a.updated);
  return { fs: fs.sort(byName), ns };
}

async function renderGrid() {
  const id = ++renderId;
  const grid = root.querySelector('.grid');
  const { fs, ns } = visible();
  const cards = [...fs.map(folderCard), ...ns.map(bookCard)];
  cards.forEach((c, i) => c.style.setProperty('--i', Math.min(i, 14)));
  if (!cards.length) {
    cards.push(el('div', { class: 'empty' }, el('span', { html: icon(section.type === 'trash' ? 'trash' : 'book') }),
      el('p', {}, query ? 'Sin resultados.' : section.type === 'trash' ? 'La papelera está vacía.' : 'Aún no hay nada aquí. Toca «Nuevo» para empezar.')));
  }
  grid.replaceChildren(...cards);
  // Miniatura de la primera hoja en las portadas importadas de PDF.
  for (const n of ns.filter((x) => x.cover.style === 'pdf')) {
    const page = await db.get('pages', n.pageIds[0]);
    if (!page || id !== renderId) return;
    const canvas = await pageCanvas(page, 300);
    grid.querySelector(`[data-id="${CSS.escape(n.id)}"] .cover`)?.append(canvas);
  }
}

const date = (t) => new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });

function folderCard(f) {
  const count = books.filter((n) => alive(n) && n.folderId === f.id).length + folders.filter((x) => alive(x) && x.parentId === f.id).length;
  return el('div', { class: 'card folder', 'data-id': f.id },
    el('button', {
      class: 'open', onclick: (e) => {
        if (f.trashed) return itemMenu(e.currentTarget, 'folders', f);
        section = { type: 'folder', id: f.id }; query = ''; render();
      },
    }, el('div', { class: 'folder-art', style: `--c:${f.color}` }, el('span', {}, String(count)))),
    el('div', { class: 'meta' },
      el('div', {}, el('strong', {}, f.name), el('small', {}, 'Carpeta')),
      iconButton('more', 'Opciones', (e) => itemMenu(e.currentTarget, 'folders', f))));
}

function coverNode(cover, title) {
  const photo = cover.style === 'photo' && String(cover.image).startsWith('data:image/');
  const node = el('div', { class: `cover ${cover.style}`, style: `--c:${cover.color}` },
    cover.style !== 'pdf' && title && el('span', {}, title),
    cover.emoji && el('b', { class: 'sticker' }, cover.emoji));
  if (photo) node.style.backgroundImage = `url("${cover.image}")`;
  return node;
}

function bookCard(n) {
  return el('div', { class: 'card', 'data-id': n.id },
    el('button', { class: 'open', onclick: (e) => (n.trashed ? itemMenu(e.currentTarget, 'notebooks', n) : openNotebook(n.id)) },
      coverNode(n.cover, n.title), n.favorite && el('i', { class: 'fav', html: icon('star') })),
    el('div', { class: 'meta' },
      el('div', {}, el('strong', {}, n.title), el('small', {}, `${n.pageIds.length} ${n.pageIds.length === 1 ? 'hoja' : 'hojas'} · ${date(n.updated)}`)),
      iconButton('more', 'Opciones', (e) => itemMenu(e.currentTarget, 'notebooks', n))));
}

const save = async (store, item) => { item.updated = Date.now(); await db.put(store, item); render(); };

function itemMenu(anchor, store, item) {
  const isBook = store === 'notebooks';
  if (item.trashed) {
    return menu(anchor, [
      { icon: 'undo', label: 'Restaurar', run: () => restoreFromTrash(store, item) },
      { icon: 'trash', label: 'Eliminar para siempre', danger: true, run: async () => {
        if (await confirmAction('Eliminar para siempre', `«${item.title || item.name}» no se podrá recuperar.`)) await destroy(store, [item]);
      } },
    ]);
  }
  menu(anchor, [
    { icon: 'text', label: 'Cambiar nombre', run: async () => {
      const name = await ask('Cambiar nombre', item.title || item.name);
      if (name) { item[isBook ? 'title' : 'name'] = name; save(store, item); }
    } },
    isBook && { icon: 'star', label: item.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos', run: () => { item.favorite = !item.favorite; db.put(store, item).then(render); } },
    { icon: 'palette', label: isBook ? 'Cambiar portada' : 'Cambiar color', run: () => (isBook ? coverDialog(item) : colorDialog(item)) },
    { icon: 'folder', label: 'Mover a…', run: () => moveDialog(store, item) },
    isBook && { icon: 'copy', label: 'Duplicar', run: () => duplicate(item) },
    { icon: 'trash', label: 'Mover a la papelera', danger: true, run: () => trash(store, item) },
  ]);
}

async function restoreFromTrash(store, item) {
  const stamp = item.trashed;
  const puts = { [store]: [item] };
  const key = store === 'folders' ? 'parentId' : 'folderId';
  const parent = folders.find((f) => f.id === item[key]);
  if (!parent || parent.trashed) item[key] = null;
  if (store === 'folders') {
    // Vuelve también lo que se tiró junto con la carpeta.
    const inner = descendants(item.id).filter((f) => f.trashed === stamp);
    const ids = new Set([item.id, ...inner.map((f) => f.id)]);
    puts.folders = [item, ...inner];
    puts.notebooks = books.filter((n) => n.trashed === stamp && ids.has(n.folderId));
  }
  Object.values(puts).flat().forEach((x) => { x.trashed = 0; });
  await db.batch({ put: puts });
  render();
}

const descendants = (id) => folders.filter((f) => f.parentId === id).flatMap((f) => [f, ...descendants(f.id)]);

async function trash(store, item) {
  const now = Date.now();
  const puts = { [store]: [item] };
  item.trashed = now;
  if (store === 'folders') {
    // El contenido de la carpeta va a la papelera junto con ella.
    const inner = descendants(item.id).filter(alive);
    const ids = new Set([item.id, ...inner.map((f) => f.id)]);
    const innerBooks = books.filter((n) => alive(n) && ids.has(n.folderId));
    [...inner, ...innerBooks].forEach((x) => { x.trashed = now; });
    puts.folders = [item, ...inner];
    puts.notebooks = innerBooks;
  }
  await db.batch({ put: puts });
  render();
  toast('Movido a la papelera', 'Deshacer', async () => {
    Object.values(puts).flat().forEach((x) => { x.trashed = 0; });
    await db.batch({ put: puts });
    showLobby();
  });
}

async function destroy(store, items) {
  const fIds = store === 'folders' ? items.map((f) => f.id) : [];
  const nbs = store === 'notebooks' ? items : [];
  await db.batch({ del: { folders: fIds, notebooks: nbs.map((n) => n.id), pages: nbs.flatMap((n) => n.pageIds) } });
  await db.collectGarbage();
  await showLobby();
}

async function emptyTrash() {
  const ns = books.filter((n) => n.trashed);
  const fs = folders.filter((f) => f.trashed);
  if (!ns.length && !fs.length) return;
  if (!await confirmAction('Vaciar papelera', `Se eliminarán para siempre ${ns.length} cuadernos y ${fs.length} carpetas.`, 'Vaciar')) return;
  await db.batch({ del: { folders: fs.map((f) => f.id) } });
  await destroy('notebooks', ns);
}

async function duplicate(n) {
  const pages = await Promise.all(n.pageIds.map((id) => db.get('pages', id)));
  const id = db.uid();
  const copies = pages.map((p) => ({ ...p, id: db.uid(), nbId: id }));
  const now = Date.now();
  const nb = { ...n, id, title: n.title + ' (copia)', pageIds: copies.map((p) => p.id), created: now, updated: now, recordings: [...(n.recordings || [])] };
  await db.batch({ put: { pages: copies, notebooks: [nb] } });
  showLobby();
}

function swatches(colors, selected, onPick) {
  const row = el('div', { class: 'swatches' });
  const draw = (sel) => row.replaceChildren(...colors.map((c) =>
    el('button', { class: 'swatch' + (c === sel ? ' active' : ''), style: `--c:${c}`, 'aria-label': c, onclick: () => { onPick(c); draw(c); } })));
  draw(selected);
  return row;
}

async function colorDialog(folder) {
  let color = folder.color;
  const ok = await modal({ title: 'Color de la carpeta', body: swatches(COVER_COLORS, color, (c) => { color = c; }), actions: [{ label: 'Guardar', value: true, kind: 'primary' }] });
  if (ok) { folder.color = color; save('folders', folder); }
}

/** Reduce la foto elegida para guardarla dentro del cuaderno. */
async function coverPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = el('canvas', { width: 450, height: 600 });
    const k = Math.max(450 / img.width, 600 / img.height);
    canvas.getContext('2d').drawImage(img, (450 - img.width * k) / 2, (600 - img.height * k) / 2, img.width * k, img.height * k);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function coverPicker(cover, title) {
  const preview = el('div', { class: 'preview' });
  const styles = el('div', { class: 'style-grid' });
  const stickers = el('div', { class: 'stickers' });
  const update = () => preview.replaceChildren(coverNode(cover, title()));
  const draw = () => {
    update();
    styles.replaceChildren(
      el('button', {
        class: 'style-option photo-option' + (cover.style === 'photo' ? ' active' : ''), onclick: async () => {
          const file = await pickFile('image/*');
          if (!file) return;
          try { cover.image = await coverPhoto(file); cover.style = 'photo'; draw(); }
          catch { toast('No se pudo abrir la foto.'); }
        },
      }, el('div', { class: 'cover' }, el('i', { html: icon('image') })), el('small', {}, 'Tu foto')),
      ...Object.entries(COVER_STYLES).map(([k, label]) => el('button', {
        class: 'style-option' + (cover.style === k ? ' active' : ''),
        onclick: () => { cover.style = k; draw(); },
      }, coverNode({ color: cover.color, style: k }), el('small', {}, label))));
    stickers.replaceChildren(...STICKERS.map((st) => el('button', {
      class: (cover.emoji || '') === st ? 'active' : '', 'aria-label': st || 'Sin pegatina',
      onclick: () => { cover.emoji = st; draw(); },
    }, st || '∅')));
  };
  const custom = el('input', { type: 'color', value: cover.color, 'aria-label': 'Otro color' });
  custom.onchange = () => { cover.color = custom.value; draw(); };
  draw();
  const node = el('div', { class: 'stack' },
    el('h4', {}, 'Color'), swatches(COVER_COLORS, cover.color, (c) => { cover.color = c; draw(); }),
    el('label', { class: 'custom-color' }, custom, 'Otro color'),
    el('h4', {}, 'Diseño'), styles,
    el('h4', {}, 'Pegatina'), stickers);
  return { preview, update, node };
}

async function coverDialog(nb) {
  const cover = { ...nb.cover };
  const picker = coverPicker(cover, () => nb.title);
  const ok = await modal({ title: 'Portada', body: el('div', { class: 'split' }, picker.preview, picker.node), actions: [{ label: 'Guardar', value: true, kind: 'primary' }], wide: true });
  if (ok) { nb.cover = cover; save('notebooks', nb); }
}

async function moveDialog(store, item) {
  const blocked = new Set(store === 'folders' ? [item.id, ...descendants(item.id).map((f) => f.id)] : []);
  const key = store === 'folders' ? 'parentId' : 'folderId';
  const options = [el('option', { value: '' }, 'Mis apuntes (raíz)'),
    ...folders.filter((f) => alive(f) && !blocked.has(f.id)).sort(byName).map((f) => el('option', { value: f.id }, f.name))];
  const select = el('select', { class: 'field', 'aria-label': 'Carpeta de destino' }, options);
  select.value = item[key] || '';
  const ok = await modal({ title: 'Mover a', body: select, actions: [{ label: 'Mover', value: true, kind: 'primary' }] });
  if (ok) { item[key] = select.value || null; save(store, item); }
}

function newMenu(anchor) {
  menu(anchor, [
    { icon: 'book', label: 'Cuaderno', run: newNotebook },
    { icon: 'folder', label: 'Carpeta', run: newFolder },
    { icon: 'upload', label: 'Importar PDF', run: addPdf },
  ]);
}

async function newFolder() {
  const name = await ask('Nueva carpeta', 'Carpeta');
  if (!name) return;
  const color = COVER_COLORS[folders.length % COVER_COLORS.length];
  await db.put('folders', { id: db.uid(), name, parentId: currentFolder(), color, trashed: 0, updated: Date.now() });
  showLobby();
}

async function addPdf() {
  const file = await pickFile('application/pdf,.pdf');
  if (!file) return;
  const note = toast('Importando PDF…', 'Ocultar', () => {});
  try {
    const nb = await importPdf(file, currentFolder());
    note.remove();
    openNotebook(nb.id);
  } catch (err) {
    console.error(err);
    toast('No se pudo importar el PDF. Puede estar dañado o protegido con contraseña.');
  }
}

async function newNotebook() {
  const name = el('input', { class: 'field', value: 'Cuaderno ' + (books.length + 1), 'aria-label': 'Nombre del cuaderno' });
  const cover = { color: COVER_COLORS[books.length % COVER_COLORS.length], style: 'band' };
  const picker = coverPicker(cover, () => name.value);
  name.oninput = picker.update;
  const template = el('select', { class: 'field', 'aria-label': 'Plantilla' }, Object.entries(TEMPLATES).map(([k, v]) => el('option', { value: k }, v)));
  template.value = 'lines';
  let paperColor = 'white';
  const papers = el('div', { class: 'paper-choice' });
  const drawPapers = () => papers.replaceChildren(...Object.entries(PAPER_LABELS).map(([k, label]) => el('button', {
    class: 'paper-option ' + k + (paperColor === k ? ' active' : ''), 'aria-pressed': String(paperColor === k),
    onclick: () => { paperColor = k; drawPapers(); },
  }, el('div', {}, 'Aa'), label)));
  const draft = () => ({ template: template.value, paperColor });
  let spacing = null; // null: la separación propia de la plantilla
  const gap = spacingControl(draft, (v) => { spacing = v; }, drawPaper, spacingOf(draft()));
  template.onchange = () => gap.draw();
  papers.onclick = () => gap.draw();
  drawPapers();
  const ok = await modal({
    title: 'Nuevo cuaderno', wide: true,
    body: el('div', { class: 'split' }, picker.preview, el('div', { class: 'stack' },
      name,
      el('h4', {}, '¿Hojas blancas o negras?'), papers,
      el('small', {}, 'En hojas negras escribes en blanco; en hojas claras, en negro.'),
      el('h4', {}, 'Tipo de hoja'), template, gap.node,
      picker.node)),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Crear', value: true, kind: 'primary' }],
  });
  if (!ok) return;
  const id = db.uid(), now = Date.now();
  const page = { id: db.uid(), nbId: id, w: 1000, h: 1414, template: template.value, paperColor, spacing, items: [] };
  // Se empieza con la tinta contraria a la hoja.
  settings.pen.color = settings.text.color = settings.shape.color = INK;
  saveSettings();
  await db.batch({ put: { pages: [page], notebooks: [{
    id, title: name.value.trim() || 'Sin título', folderId: currentFolder(), cover, favorite: false, trashed: 0,
    created: now, updated: now, pageIds: [page.id], lastPage: 0, recordings: [],
  }] } });
  openNotebook(id);
}

async function settingsDialog() {
  const toggle = (label, key, hint) => {
    const input = el('input', { type: 'checkbox' });
    input.checked = settings[key];
    input.onchange = () => { settings[key] = input.checked; saveSettings(); };
    return el('label', { class: 'toggle' }, el('div', {}, el('strong', {}, label), el('small', {}, hint)), input);
  };
  const storage = el('small', {}, '');
  navigator.storage?.estimate?.().then(({ usage }) => { storage.textContent = `Espacio usado: ${(usage / 1048576).toFixed(1)} MB`; });
  const ver = el('small', {}, '');
  version().then((v) => { ver.textContent = 'Versión: ' + v; });

  await modal({
    title: 'Ajustes',
    body: el('div', { class: 'stack' },
      toggle('Actualizaciones automáticas', 'autoUpdate', 'Instala la versión nueva al volver a esta pantalla.'),
      toggle('Dibujar con el dedo', 'finger', 'Se desactiva al usar el Apple Pencil.'),
      toggle('Enderezar formas', 'snap', 'Mantén el lápiz quieto al final del trazo.'),
      el('button', { class: 'btn', onclick: () => checkForUpdate(true) }, 'Buscar actualizaciones'),
      el('button', { class: 'btn', onclick: backup }, 'Guardar copia de seguridad'),
      el('button', {
        class: 'btn', onclick: async () => {
          const file = await pickFile('.json,application/json');
          if (!file) return;
          try { toast(`Cuadernos restaurados: ${await restore(file)}`); showLobby(); }
          catch (err) { toast('No se pudo restaurar: ' + err.message); }
        },
      }, 'Restaurar copia'),
      storage, ver),
  });
}
