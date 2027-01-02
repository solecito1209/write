// Pantalla principal: carpetas, cuadernos, favoritos y papelera.
import * as db from './db.js';
import { el, icon, iconButton, menu, modal, ask, confirmAction, toast, pickFile, spacingControl, switchRow, group, shortcuts, templatePicker } from './ui.js';
import { TEMPLATES, INK, drawPaper, spacingOf, pageCanvas } from './render.js';
import { settings, saveSettings } from './settings.js';
import { importPdf, backup, restore } from './files.js';
import { checkForUpdate, version } from './update.js';
import { calendarDialog, isDiary, summary, today } from './diary.js';
import { addSheet, isNote, loadSheets, sheetGrid } from './sheets.js';
import { letterSettings } from './lettering.js';

const COVER_COLORS = [
  '#5b5bf0', '#2563eb', '#00b4d8', '#0f9d8a', '#14b87a', '#84b80f', '#f5b700', '#ff8a1f',
  '#f4623a', '#ff4d6d', '#d6245b', '#ff4fb0', '#a44ee0', '#8b5e3c', '#64748b', '#23252f',
];
const STICKERS = ['', '📚', '✏️', '📝', '🧠', '🔬', '🧪', '🧮', '📐', '🌍', '🏛️', '⚖️', '🩺', '🎨', '🎵', '🎬',
  '💼', '💻', '🤖', '📈', '💡', '🌱', '🌸', '🌈', '🌙', '⭐', '❤️', '🔥', '🚀', '⚽', '🐱', '🐶', '🦋', '☕', '🎓', '✈️'];
const COVER_STYLES = {
  'Clásicas': { band: 'Banda', solid: 'Lisa', journal: 'Diario', leather: 'Cuero', kraft: 'Kraft', marble: 'Mármol' },
  'Estampadas': { dots: 'Lunares', stripes: 'Rayas', waves: 'Ondas', grid: 'Cuadros', checker: 'Ajedrez', zigzag: 'Zigzag',
    circles: 'Círculos', bubbles: 'Burbujas', triangles: 'Triángulos', diamonds: 'Rombos', confetti: 'Confeti' },
  'Con su propio color': { sunset: 'Atardecer', ocean: 'Océano', aurora: 'Aurora', galaxy: 'Galaxia', rainbow: 'Arcoíris', pastel: 'Pastel', neon: 'Neón' },
};
const QUICK = { id: 'quick', name: 'Notas rápidas', color: '#f5a300' }; // carpeta fija, solo de hojas sueltas
const PAPER_LABELS = { white: 'Blancas', black: 'Negras', cream: 'Crema' };

let root, openNotebook;
let section = { type: 'all' }; // all | quick | recent | favorites | trash | folder | tag | book
let sheets = null; // hojas del cuaderno que se está mirando
let onlyMarked = false;
let picked = null; // selección múltiple: Map id -> [almacén, objeto]
let query = '';
let folders = [];
let books = [];
let renderId = 0;
let typed = new Map(); // id de cuaderno -> texto de sus hojas
let lastSection = null;

export function initLobby(node, onOpen) {
  root = node;
  openNotebook = onOpen;
}

/** `left` es el cuaderno del que se vuelve. */
export async function showLobby(left) {
  [folders, books] = await Promise.all([db.all('folders'), db.all('notebooks')]);
  typed = new Map();
  if (query.trim()) await indexText();
  if (section.type === 'folder' && !folders.some((f) => f.id === section.id && !f.trashed)) section = { type: 'all' };
  if (section.type === 'book') {
    // Si dentro se cambió de pestaña, se vuelve al último cuaderno.
    const nb = books.find((n) => n.id === (left || section.id) && alive(n));
    if (nb && !isNote(nb)) { section.id = nb.id; sheets = await loadSheets(nb); } else section = section.from;
  }
  render();
}

/** Muestra las hojas de un cuaderno para elegir por cuál entrar. */
async function openBook(nb, cover) {
  const from = cover?.getBoundingClientRect();
  sheets = await loadSheets(nb);
  if (!sheets.length) return openNotebook(nb.id);
  onlyMarked = false;
  section = { type: 'book', id: nb.id, from: section.type === 'book' ? section.from : section };
  query = '';
  render();
  const mini = root.querySelector('.book-head .cover'), to = mini.getBoundingClientRect();
  if (!from?.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  mini.animate([{ transformOrigin: '0 0', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.32,.72,0,1)' });
}

async function indexText() {
  const map = new Map();
  for (const p of await db.all('pages')) {
    const text = p.items.filter((i) => i.t === 'text' || i.t === 'sticky').map((i) => i.text).join(' ');
    if (text) map.set(p.nbId, (map.get(p.nbId) || '') + ' ' + text.toLocaleLowerCase('es'));
  }
  typed = map;
}

const currentFolder = () => (section.type === 'folder' ? section.id : section.type === 'quick' ? QUICK.id : null);
const alive = (x) => !x.trashed;
/** «Cuaderno 1», «Cuaderno 2»… el primer número libre. Lo que está en la papelera no cuenta. */
function freeName(base, list = books) {
  const used = new Set(list.filter(alive).map((x) => x.title || x.name));
  let n = 1;
  while (used.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
const byName = (a, b) => (a.title || a.name).localeCompare(b.title || b.name, 'es', { numeric: true });

function navItem(type, ic, label) {
  return el('button', {
    class: `nav nav-${type}` + (section.type === type ? ' active' : ''),
    onclick: () => { section = { type }; query = ''; render(); },
  }, el('span', { html: icon(ic) }), label);
}

const allTags = () => [...new Set(books.filter(alive).flatMap((n) => n.tags || []))].sort((a, b) => a.localeCompare(b, 'es'));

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
  if (section.type === 'book') return renderBook();
  if (section.type === 'trash') picked = null;
  const title = { all: 'Mis apuntes', quick: QUICK.name, recent: 'Recientes', favorites: 'Favoritos', trash: 'Papelera' }[section.type]
    || section.tag || folders.find((f) => f.id === section.id)?.name;
  const search = el('input', { class: 'search', type: 'search', placeholder: 'Buscar por nombre o texto escrito', value: query, 'aria-label': 'Buscar' });
  search.oninput = async () => { query = search.value; if (query.trim() && !typed.size) await indexText(); renderGrid(); };
  const folder = folders.find((f) => f.id === currentFolder());

  root.replaceChildren(
    sidebar(),
    el('section', { class: 'content' },
      el('header', {},
        folder && iconButton('back', 'Subir', () => {
          section = folder.parentId ? { type: 'folder', id: folder.parentId } : { type: 'all' };
          render();
        }),
        el('h2', {}, title),
        iconButton('gear', 'Ajustes', () => settingsDialog(), 'only-narrow'),
        section.type === 'trash'
          ? el('button', { class: 'btn danger', onclick: emptyTrash }, 'Vaciar papelera')
          : section.type === 'quick'
            ? el('button', { class: 'btn primary', onclick: () => newNote() }, el('span', { html: icon('plus') }), 'Nueva hoja')
            : el('button', { class: 'btn primary', onclick: (e) => newMenu(e.currentTarget) }, el('span', { html: icon('plus') }), 'Nuevo')),
      section.type === 'all' && hero(),
      el('div', { class: 'toolbar-row' },
        search,
        iconButton(settings.view === 'list' ? 'list' : 'pages', 'Orden y vista', (e) => viewMenu(e.currentTarget), 'boxed')),
      el('div', { class: 'chips only-narrow' },
        navItem('all', 'all', 'Todo'), navItem('quick', 'bolt', 'Rápidas'), navItem('recent', 'clock', 'Recientes'),
        navItem('favorites', 'star', 'Favoritos'), navItem('trash', 'trash', 'Papelera'),
        allTags().map((t) => el('button', { class: 'nav' + (section.tag === t ? ' active' : ''), onclick: () => { section = { type: 'tag', id: '#' + t, tag: t }; query = ''; render(); } }, el('span', { html: icon('tag') }), t))),
      picked && pickBar(),
      el('div', { class: 'grid' + (settings.view === 'list' ? ' list' : '') + (lastSection !== (section.id || section.type) ? ' enter' : '') })));
  lastSection = section.id || section.type;
  renderGrid();
}

function sidebar() {
  return el('aside', { class: 'sidebar' },
      el('h1', {}, el('img', { class: 'logo', src: 'icon-180.png', alt: '' }), el('span', {}, 'Write')),
      navItem('all', 'all', 'Mis apuntes'),
      navItem('quick', 'bolt', QUICK.name),
      navItem('recent', 'clock', 'Recientes'),
      navItem('favorites', 'star', 'Favoritos'),
      navItem('trash', 'trash', 'Papelera'),
      el('h3', {}, 'Carpetas'),
      el('div', { class: 'tree' }, folderTree()),
      allTags().length > 0 && el('h3', {}, 'Etiquetas'),
      allTags().length > 0 && el('div', { class: 'tags' }, allTags().map((t) => el('button', {
        class: 'tag' + (section.tag === t ? ' active' : ''), onclick: () => { section = { type: 'tag', id: '#' + t, tag: t }; query = ''; render(); },
      }, t))),
      el('button', { class: 'nav', onclick: () => settingsDialog() }, el('span', { html: icon('gear') }), 'Ajustes'));
}

/* Un cuaderno por dentro: sus hojas, para elegir por dónde entrar. */
function renderBook() {
  const nb = books.find((n) => n.id === section.id);
  const scroll = lastSection === nb.id ? root.querySelector('.sheets')?.scrollTop || 0 : 0;
  const open = (page, from) => openNotebook(nb.id, { page, from });
  const last = sheets[Math.min(nb.lastPage || 0, sheets.length - 1)];
  const marked = sheets.some((p) => p.bookmark);
  onlyMarked &&= marked;
  const grid = sheetGrid(nb, sheets, { open, refresh: render, onlyMarked });
  const back = () => { section = section.from; render(); };
  root.replaceChildren(sidebar(), el('section', { class: 'content' },
    el('header', { class: 'book-head' },
      iconButton('back', 'Volver', back),
      coverNode(nb.cover),
      el('div', { class: 'book-name' }, el('h2', {}, nb.title), el('small', {}, about(nb))),
      isDiary(nb) && iconButton('calendar', 'Calendario', async () => {
        const date = await calendarDialog(sheets, last.date);
        if (date) open(sheets.find((p) => p.date === date)?.id || await addSheet(nb, sheets, date));
      }),
      iconButton('more', 'Opciones del cuaderno', (e) => itemMenu(e.currentTarget, 'notebooks', nb)),
      el('button', { class: 'btn primary', onclick: () => open(last.id, grid.querySelector(`[data-page="${CSS.escape(last.id)}"]`)) },
        el('span', { html: icon('pen') }), 'Seguir')),
    marked && el('div', { class: 'toolbar-row' }, el('div', { class: 'seg' }, [[false, 'Todas'], [true, 'Marcadas']].map(([on, label]) =>
      el('button', { class: on === onlyMarked ? 'active' : '', onclick: () => { onlyMarked = on; render(); } }, label)))),
    grid));
  if (nb.cover.style === 'pdf') pageCanvas(sheets[0], 120).then((c) => root.querySelector('.book-head .cover')?.prepend(c));
  if (lastSection !== nb.id) grid.classList.add('enter');
  grid.scrollTop = scroll;
  lastSection = nb.id;
}

/* Arriba del todo, la última hoja escrita: un toque y se sigue donde se quedó. */
function hero() {
  const last = books.filter(alive).sort((a, b) => b.updated - a.updated)[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const quick = (cls, ic, label, run) => el('button', { class: 'quick ' + cls, onclick: run }, el('span', { html: icon(ic) }), label);
  const actions = el('div', { class: 'quicks' },
    quick('t1', 'book', 'Cuaderno', () => newNotebook()),
    quick('t4', 'bolt', 'Nota rápida', () => newNote(QUICK.id)),
    quick('t2', 'folder', 'Carpeta', newFolder),
    quick('t3', 'upload', 'Importar PDF', addPdf));
  if (!last) {
    return el('div', { class: 'hero first' },
      el('div', { class: 'hero-text' },
        el('h3', {}, 'Tu primer cuaderno te espera'),
        el('p', {}, 'Elige la tapa y las hojas, y empieza a escribir.'),
        actions));
  }
  const sheet = el('button', { class: 'hero-sheet', 'data-page': last.pageIds[last.lastPage || 0] || last.pageIds[0], 'aria-label': 'Abrir ' + last.title, onclick: () => openNotebook(last.id, { from: sheet }) });
  db.get('pages', last.pageIds[last.lastPage || 0] || last.pageIds[0]).then(async (page) => {
    if (page) sheet.append(await pageCanvas(page, 420));
  });
  return el('div', { class: 'hero', style: `--nb:${last.cover.color}` },
    el('div', { class: 'hero-text' },
      el('p', {}, greeting + '. Sigue donde quedaste:'),
      el('h3', {}, last.title),
      el('button', { class: 'btn go', onclick: () => openNotebook(last.id, { from: sheet }) }, el('span', { html: icon('pen') }), 'Seguir escribiendo'),
      actions),
    sheet);
}

function viewMenu(anchor) {
  const set = (key, value) => () => { settings[key] = value; saveSettings(); render(); };
  const mark = (on, ic) => (on ? 'check' : ic);
  menu(anchor, [
    { icon: mark(settings.sort === 'recent', 'clock'), label: 'Ordenar por fecha', run: set('sort', 'recent') },
    { icon: mark(settings.sort === 'name', 'text'), label: 'Ordenar por nombre', run: set('sort', 'name') },
    { icon: mark(settings.view === 'grid', 'pages'), label: 'Ver portadas', run: set('view', 'grid') },
    { icon: mark(settings.view === 'list', 'list'), label: 'Ver como lista', run: set('view', 'list') },
    section.type !== 'trash' && { icon: 'check', label: 'Seleccionar varios', run: () => { picked = new Map(); render(); } },
  ]);
}

function pickBar() {
  const end = () => { picked = null; render(); };
  const act = (run) => async () => { const list = [...picked.values()]; if (list.length && await run(list) !== false) end(); };
  return el('div', { class: 'pick-bar' },
    el('strong', {}, picked.size === 1 ? '1 seleccionado' : `${picked.size} seleccionados`),
    el('button', { class: 'btn', disabled: !picked.size, onclick: act(moveMany) }, 'Mover'),
    el('button', { class: 'btn danger', disabled: !picked.size, onclick: act(trashMany) }, 'Papelera'),
    el('button', { class: 'btn', onclick: end }, 'Cancelar'));
}
function pick(store, item) {
  if (!picked.delete(item.id)) picked.set(item.id, [store, item]);
  root.querySelector(`.grid [data-id="${CSS.escape(item.id)}"]`).classList.toggle('picked', picked.has(item.id));
  root.querySelector('.pick-bar').replaceWith(pickBar());
}

function visible() {
  const q = query.trim().toLocaleLowerCase('es');
  let fs = [], ns = [];
  if (section.type === 'trash') {
    fs = folders.filter((f) => f.trashed);
    ns = books.filter((n) => n.trashed);
  } else if (q) {
    fs = folders.filter((f) => alive(f) && f.name.toLocaleLowerCase('es').includes(q));
    ns = books.filter((n) => alive(n) && (n.title.toLocaleLowerCase('es').includes(q) || n.tags?.some((t) => t.toLocaleLowerCase('es').includes(q)) || typed.get(n.id)?.includes(q)));
  } else if (section.type === 'recent') {
    ns = books.filter(alive).sort((a, b) => b.updated - a.updated).slice(0, 20);
  } else if (section.type === 'tag') {
    ns = books.filter((n) => alive(n) && n.tags?.includes(section.tag));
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
  if (section.type === 'all' && !query.trim()) cards.unshift(quickCard());
  cards.forEach((c, i) => c.style.setProperty('--i', Math.min(i, 14)));
  if (!cards.length) {
    cards.push(el('div', { class: 'empty' }, el('span', { html: icon(section.type === 'trash' ? 'trash' : 'book') }),
      el('p', {}, query ? `Nada coincide con «${query}».` : { trash: 'La papelera está vacía.', quick: 'Hojas sueltas para apuntar algo sin abrir un cuaderno.', favorites: 'Marca un cuaderno con ⋯ y «Añadir a favoritos» para tenerlo aquí.', recent: 'Aquí verás los últimos cuadernos que abras.' }[section.type] || 'Aún no hay nada aquí.'),
      !query && ['all', 'folder'].includes(section.type) && el('button', { class: 'btn primary', onclick: () => newNotebook() }, 'Crear un cuaderno'),
      !query && section.type === 'quick' && el('button', { class: 'btn primary', onclick: () => newNote() }, 'Crear una hoja')));
  }
  grid.replaceChildren(...cards);
  // Las hojas sueltas y los PDF enseñan su primera hoja.
  for (const n of ns.filter((x) => isNote(x) || x.cover.style === 'pdf')) {
    const page = await db.get('pages', n.pageIds[0]);
    if (!page || id !== renderId) return;
    const canvas = await pageCanvas(page, 300);
    grid.querySelector(`[data-id="${CSS.escape(n.id)}"] .cover`)?.prepend(canvas);
  }
}

const date = (t) => new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });

const about = (n) => (isDiary(n) ? summary(n.diary) : isNote(n) ? date(n.updated) : `${n.pageIds.length} ${n.pageIds.length === 1 ? 'hoja' : 'hojas'} · ${date(n.updated)}`);

function quickCard() {
  const count = books.filter((n) => alive(n) && n.folderId === QUICK.id).length;
  return el('div', { class: 'card folder' },
    el('button', { class: 'open', 'aria-label': QUICK.name, onclick: () => { if (!picked) { section = { type: 'quick' }; render(); } } },
      el('div', { class: 'folder-art' + (count ? ' full' : ''), style: `--c:${QUICK.color}` }, el('span', { html: icon('bolt') }))),
    el('div', { class: 'meta' }, el('div', {}, el('strong', {}, QUICK.name), el('small', {}, count ? `${count} ${count === 1 ? 'hoja' : 'hojas'}` : 'Hojas sueltas'))));
}

function folderCard(f) {
  const count = books.filter((n) => alive(n) && n.folderId === f.id).length + folders.filter((x) => alive(x) && x.parentId === f.id).length;
  return el('div', { class: 'card folder' + (picked?.has(f.id) ? ' picked' : ''), 'data-id': f.id },
    el('button', {
      class: 'open', onclick: (e) => {
        if (picked) return pick('folders', f);
        if (f.trashed) return itemMenu(e.currentTarget, 'folders', f);
        section = { type: 'folder', id: f.id }; query = ''; render();
      },
    }, el('div', { class: 'folder-art' + (count ? ' full' : ''), style: `--c:${f.color}` })),
    el('div', { class: 'meta' },
      el('div', {}, el('strong', {}, f.name), el('small', {}, count ? `${count} ${count === 1 ? 'elemento' : 'elementos'}` : 'Vacía')),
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
  return el('div', { class: 'card' + (picked?.has(n.id) ? ' picked' : ''), 'data-id': n.id },
    el('button', { class: 'open', onclick: (e) => {
      const cover = e.currentTarget.querySelector('.cover');
      if (picked) pick('notebooks', n);
      else if (n.trashed) itemMenu(e.currentTarget, 'notebooks', n);
      else if (isNote(n)) openNotebook(n.id, { from: cover });
      else openBook(n, cover);
    } },
      isNote(n) ? el('div', { class: 'cover sheet', 'data-page': n.pageIds[0] }) : coverNode(n.cover, n.title), n.favorite && el('i', { class: 'fav', html: icon('star') })),
    el('div', { class: 'meta' },
      el('div', {}, el('strong', {}, n.title), el('small', {}, about(n))),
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
    isNote(item) ? { icon: 'book', label: 'Convertir en cuaderno', run: () => coverDialog(item, 'Elige su portada') } : { icon: 'palette', label: isBook ? 'Cambiar portada' : 'Cambiar color', run: () => (isBook ? coverDialog(item) : colorDialog(item)) },
    isBook && { icon: 'tag', label: 'Etiquetas', run: async () => {
      const text = await ask('Etiquetas', (item.tags || []).join(', '), 'Separadas por comas');
      if (text === null) return;
      item.tags = [...new Set(text.split(',').map((t) => t.trim()).filter(Boolean))];
      if (section.type === 'tag' && !allTags().includes(section.tag)) section = { type: 'all' };
      save(store, item);
    } },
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
  if (item[key] !== QUICK.id && (!parent || parent.trashed)) item[key] = null;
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

const trash = (store, item) => trashMany([[store, item]]);
async function trashMany(list) {
  const now = Date.now();
  const puts = { folders: new Set(), notebooks: new Set() };
  for (const [store, item] of list) {
    puts[store].add(item);
    if (store !== 'folders') continue;
    // El contenido de la carpeta va a la papelera junto con ella.
    const inner = descendants(item.id).filter(alive);
    const ids = new Set([item.id, ...inner.map((f) => f.id)]);
    inner.forEach((f) => puts.folders.add(f));
    books.filter((n) => alive(n) && ids.has(n.folderId)).forEach((n) => puts.notebooks.add(n));
  }
  const put = { folders: [...puts.folders], notebooks: [...puts.notebooks] };
  const all = [...put.folders, ...put.notebooks];
  all.forEach((x) => { x.trashed = now; });
  await db.batch({ put });
  if (section.type === 'book') section = section.from;
  render();
  toast('Movido a la papelera', 'Deshacer', async () => {
    all.forEach((x) => { x.trashed = 0; });
    await db.batch({ put });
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
  if (!await confirmAction('Vaciar papelera', `Se eliminarán para siempre ${ns.length} cuadernos u hojas y ${fs.length} carpetas.`, 'Vaciar')) return;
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

/** Elegir la tapa. `peek` dibuja la hoja que asoma por detrás. */
function coverPicker(cover, title, peek) {
  const book = el('div', { class: 'studio-book' });
  const controls = el('div', { class: 'stack' });
  const stage = el('div', { class: 'studio-stage' }, peek, book,
    el('button', { class: 'chip', onclick: () => {
      const any = (list) => list[Math.floor(Math.random() * list.length)];
      Object.assign(cover, { color: any(COVER_COLORS), style: any(Object.values(COVER_STYLES).flatMap(Object.keys)), emoji: any(STICKERS) });
      draw();
    } }, el('span', { html: icon('dice') }), 'Sorpréndeme'));
  const update = () => { stage.style.setProperty('--c', cover.color); book.replaceChildren(coverNode(cover, title())); };
  const option = (style, label, art) => el('button', { class: 'style-option' + (cover.style === style ? ' active' : ''), 'aria-pressed': String(cover.style === style), onclick: () => { cover.style = style; draw(); } }, art || coverNode({ color: cover.color, style }), el('small', {}, label));
  const draw = () => {
    update();
    const photo = option('photo', 'Tu foto', el('div', { class: 'cover photo-art' }, el('i', { html: icon('image') })));
    photo.onclick = async () => {
      const file = await pickFile('image/*');
      if (!file) return;
      try { cover.image = await coverPhoto(file); cover.style = 'photo'; draw(); }
      catch { toast('No se pudo abrir la foto.'); }
    };
    const custom = el('input', { type: 'color', value: cover.color, 'aria-label': 'Otro color' });
    custom.onchange = () => { cover.color = custom.value; draw(); };
    const colors = swatches(COVER_COLORS, cover.color, (c) => { cover.color = c; draw(); });
    colors.append(el('label', { class: 'swatch custom' + (COVER_COLORS.includes(cover.color) ? '' : ' active'), style: `--c:${cover.color}`, title: 'Otro color' }, custom));
    controls.replaceChildren(el('h4', {}, 'Color'), colors,
      ...Object.entries(COVER_STYLES).flatMap(([name, styles], i) => [el('h4', {}, name),
        el('div', { class: 'style-grid' }, Object.entries(styles).map(([k, label]) => option(k, label)), i === 0 && photo)]),
      el('h4', {}, 'Pegatina'),
      el('div', { class: 'stickers' }, STICKERS.map((st) => el('button', {
        class: (cover.emoji || '') === st ? 'active' : '', 'aria-label': st || 'Sin pegatina', onclick: () => { cover.emoji = st; draw(); },
      }, st || '∅'))));
  };
  draw();
  return { stage, update, controls };
}

async function coverDialog(nb, title = 'Portada') {
  const cover = isNote(nb) ? { color: nb.cover.color, style: 'band' } : { ...nb.cover };
  const picker = coverPicker(cover, () => nb.title);
  const ok = await modal({ title, cls: 'studio-dialog', body: el('div', { class: 'studio' }, picker.stage, el('div', { class: 'studio-side' }, picker.controls)), actions: [{ label: 'Cancelar', value: false }, { label: 'Guardar', value: true, kind: 'primary' }], wide: true });
  if (!ok) return;
  if (isNote(nb)) { delete nb.kind; if (nb.folderId === QUICK.id) nb.folderId = null; toast('Ahora es un cuaderno'); }
  nb.cover = cover;
  save('notebooks', nb);
}

const moveDialog = (store, item) => moveMany([[store, item]]);
/** Devuelve false si se cancela. */
async function moveMany(list) {
  const moving = list.filter(([store]) => store === 'folders').map(([, f]) => f.id);
  const blocked = new Set(moving.flatMap((id) => [id, ...descendants(id).map((f) => f.id)]));
  const choose = (id) => body.closest('dialog').close_({ id });
  const row = (id, name, color, depth) => el('button', { class: 'nav', style: `padding-left:${12 + depth * 18}px`, onclick: () => choose(id) },
    el('span', { html: icon(id ? 'folder' : 'all'), style: `color:${color}` }), name);
  const tree = (parentId, depth) => folders.filter((f) => alive(f) && f.parentId === parentId && !blocked.has(f.id)).sort(byName)
    .flatMap((f) => [row(f.id, f.name, f.color, depth), ...tree(f.id, depth + 1)]);
  const notes = list.every(([, x]) => isNote(x));
  const body = el('div', {}, row(null, 'Mis apuntes', 'var(--accent)', 0), notes && row(QUICK.id, QUICK.name, QUICK.color, 1), tree(null, 1));
  const target = await modal({ title: list.length === 1 ? 'Mover a' : `Mover ${list.length} elementos a`, body });
  if (!target) return false;
  const put = { folders: [], notebooks: [] };
  for (const [store, item] of list) {
    item[store === 'folders' ? 'parentId' : 'folderId'] = target.id;
    put[store].push(item);
  }
  await db.batch({ put });
  render();
  toast('Movido');
}

function newMenu(anchor) {
  menu(anchor, [
    { icon: 'book', label: 'Cuaderno', run: () => newNotebook() },
    { icon: 'sheet', label: 'Hoja suelta', run: () => newNote() },
    { icon: 'diary', label: 'Diario', run: () => newNotebook('diary') },
    { icon: 'folder', label: 'Carpeta', run: newFolder },
    { icon: 'upload', label: 'Importar PDF', run: addPdf },
  ]);
}

async function newFolder() {
  const name = await ask('Nueva carpeta', freeName('Carpeta', folders));
  if (!name) return;
  const color = COVER_COLORS[folders.filter(alive).length % COVER_COLORS.length];
  await db.put('folders', { id: db.uid(), name, parentId: currentFolder(), color, trashed: 0, updated: Date.now() });
  showLobby();
}

async function addPdf() {
  const file = await pickFile('application/pdf,.pdf');
  if (!file) return;
  const note = toast('Importando PDF…', 'Ocultar', () => {}, true);
  try {
    const nb = await importPdf(file, currentFolder());
    note.remove();
    openNotebook(nb.id);
  } catch (err) {
    console.error(err);
    note.remove();
    toast('No se pudo importar el PDF. Puede estar dañado o protegido con contraseña.');
  }
}

/** Crea una hoja suelta con el último papel usado en ellas. Devuelve su id. */
export async function createNote(folderId) {
  await db.flush();
  books = await db.all('notebooks');
  const id = db.uid(), now = Date.now();
  const page = { id: db.uid(), nbId: id, w: 1000, h: 1414, ...settings.sheet, items: [] };
  await db.batch({ put: { pages: [page], notebooks: [{
    id, kind: 'note', title: freeName(folderId === QUICK.id ? 'Nota' : 'Hoja'), folderId, favorite: false, trashed: 0,
    cover: { color: COVER_COLORS[books.filter(alive).length % COVER_COLORS.length], style: 'solid' },
    created: now, updated: now, pageIds: [page.id], lastPage: 0, recordings: [],
  }] } });
  return id;
}
const newNote = async (folderId = currentFolder()) => openNotebook(await createNote(folderId));

async function newNotebook(kind) {
  const diary = kind === 'diary';
  const taken = books.some((n) => alive(n) && n.title === 'Mi diario');
  const name = el('input', { class: 'field', value: !diary ? freeName('Cuaderno') : taken ? freeName('Mi diario') : 'Mi diario', 'aria-label': 'Nombre del cuaderno', placeholder: 'Nombre' });
  const cover = diary ? { color: '#a44ee0', style: 'journal' } : { color: COVER_COLORS[books.filter(alive).length % COVER_COLORS.length], style: 'band' };
  let template = 'lines', paperColor = diary ? 'cream' : 'white';
  let spacing = null; // null: la separación propia de la plantilla
  const draft = () => ({ template, paperColor });
  const peek = el('canvas', { class: 'studio-sheet', width: 360, height: 509 });
  const drawPeek = () => {
    const ctx = peek.getContext('2d');
    ctx.setTransform(0.36, 0, 0, 0.36, 0, 0);
    drawPaper(ctx, { ...draft(), spacing, w: 1000, h: 1414 });
  };
  const picker = coverPicker(cover, () => name.value, peek);
  name.oninput = picker.update;
  const papers = el('div', { class: 'paper-choice' });
  const drawPapers = () => papers.replaceChildren(...Object.entries(PAPER_LABELS).map(([k, label]) => el('button', {
    class: 'paper-option ' + k + (paperColor === k ? ' active' : ''), 'aria-pressed': String(paperColor === k),
    onclick: () => { paperColor = k; drawPapers(); pages.draw(); gap.draw(); drawPeek(); },
  }, el('div', {}, 'Aa'), label)));
  const gap = spacingControl(draft, (v) => { spacing = v; drawPeek(); }, drawPaper, spacingOf(draft()));
  const pages = templatePicker(TEMPLATES, () => paperColor, template, (v) => { template = v; gap.draw(); drawPeek(); }, drawPaper);
  drawPapers();
  drawPeek();
  const inside = el('div', { class: 'stack' },
    el('h4', {}, 'Color de las hojas'), papers,
    el('small', {}, 'En hojas negras escribes en blanco; en hojas claras, en negro.'),
    el('h4', {}, 'Tipo de hoja'), pages.node, gap.node);
  const side = el('div', { class: 'studio-side' });
  const tabs = el('div', { class: 'seg' });
  const show = (tab) => {
    tabs.replaceChildren(...[['cover', 'Tapa'], ['pages', 'Hojas']].map(([k, label]) => el('button', { class: k === tab ? 'active' : '', 'aria-pressed': String(k === tab), onclick: () => show(k) }, label)));
    side.replaceChildren(tab === 'cover' ? picker.controls : inside);
    side.scrollTop = 0;
    picker.stage.classList.toggle('inside', tab === 'pages'); // la hoja pasa delante mientras se elige
  };
  show('cover');
  const ok = await modal({
    title: diary ? 'Nuevo diario' : 'Nuevo cuaderno', wide: true, cls: 'studio-dialog',
    body: el('div', { class: 'studio' }, picker.stage, el('div', { class: 'studio-form' },
      name,
      diary && el('small', {}, 'Cada hoja nueva lleva la fecha de hoy, y puedes cambiarla.'),
      tabs, side)),
    actions: [{ label: 'Cancelar', value: false }, { label: diary ? 'Crear diario' : 'Crear cuaderno', value: true, kind: 'primary' }],
  });
  if (!ok) return;
  const id = db.uid(), now = Date.now();
  const page = { id: db.uid(), nbId: id, w: 1000, h: 1414, template, paperColor, spacing, items: [], ...(diary && { date: today(), tint: cover.color }) };
  // Se empieza con la tinta contraria a la hoja.
  settings.pen.color = settings.text.color = settings.shape.color = INK;
  saveSettings();
  await db.batch({ put: { pages: [page], notebooks: [{
    id, title: name.value.trim() || 'Sin título', folderId: currentFolder(), cover, favorite: false, trashed: 0,
    created: now, updated: now, pageIds: [page.id], lastPage: 0, recordings: [], ...(diary && { kind }),
  }] } });
  openNotebook(id);
}

/** Ajustes de la app. Desde un cuaderno abierto no se ofrece restaurar copias. */
export async function settingsDialog(inNotebook = false) {
  inNotebook = inNotebook === true;
  const toggle = (label, key, hint) => switchRow(label, hint, settings[key], (v) => { settings[key] = v; saveSettings(); });
  const part = (label, key, hint) => switchRow(label, hint, settings.swap[key], (v) => { settings.swap[key] = v; saveSettings(); });
  const swapChoice = () => {
    const row = el('div', { class: 'seg styles' });
    const draw = () => row.replaceChildren(...[['eraser', 'Borrador'], ['last', 'La anterior'], ['wheel', 'Rueda']].map(([k, label]) =>
      el('button', { class: settings.swap.what === k ? 'active' : '', 'aria-pressed': String(settings.swap.what === k), onclick: () => { settings.swap.what = k; saveSettings(); draw(); } }, label)));
    draw();
    return row;
  };
  const storage = el('small', {}, '');
  navigator.storage?.estimate?.().then(({ usage }) => { storage.textContent = `Espacio usado: ${(usage / 1048576).toFixed(1)} MB`; });
  const ver = el('small', {}, '');
  version().then((v) => { ver.textContent = 'Versión: ' + v; });
  const copied = () => (settings.lastBackup ? 'Última copia: ' + date(settings.lastBackup) : 'Aún no has guardado ninguna copia.');
  const lastCopy = el('small', {}, copied());

  await modal({
    title: 'Ajustes',
    body: el('div', { class: 'stack' },
      group('Tu letra', letterSettings()),
      group('Lápiz y dedo',
        toggle('Dibujar con el dedo', 'finger', 'Se desactiva solo al usar el Apple Pencil.'),
        toggle('Enderezar formas', 'snap', 'Deja el lápiz quieto al final del trazo.')),
      group('Cambio rápido de herramienta',
        swapChoice(),
        part('Doble toque con la punta', 'tap', 'Toca dos veces seguidas el mismo punto de la hoja.'),
        part('Botón flotante', 'button', 'Un toque cambia. Mientras lo mantienes, el lápiz borra. Arrástralo a donde te quede cómodo.'),
        el('p', { class: 'note' }, 'El doble toque en el cuerpo del Pencil y el apretón no funcionan aquí: Apple solo se los entrega a las apps nativas.')),
      group('Tus apuntes',
        el('p', { class: 'note' }, 'Se guardan solo en este dispositivo. Haz una copia de vez en cuando.'),
        el('button', { class: 'btn primary', onclick: async () => {
          if (!await backup()) return;
          settings.lastBackup = Date.now();
          saveSettings();
          lastCopy.textContent = copied();
        } }, 'Guardar copia de seguridad'),
        !inNotebook && el('button', {
          class: 'btn', onclick: async () => {
            const file = await pickFile('.json,application/json');
            if (!file) return;
            try { toast(`Cuadernos restaurados: ${await restore(file)}`); showLobby(); }
            catch (err) { toast('No se pudo restaurar: ' + err.message); }
          },
        }, 'Restaurar una copia'),
        lastCopy, storage),
      group('Gestos',
        shortcuts([
          ['Toque con 2 dedos', 'Deshacer'], ['Toque con 3 dedos', 'Rehacer'],
          ['Doble toque con 1 dedo', 'Cambiar de herramienta'], ['Doble toque con la punta', 'Cambiar de herramienta'],
          ['Mantener y soltar una forma', 'Enderezarla'], ['Tocar la fecha de un diario', 'Cambiar de día'],
          ['Pellizcar', 'Acercar o alejar'], ['Deslizar de lado', 'Pasar de hoja'],
        ])),
      group('Aplicación',
        toggle('Actualizaciones automáticas', 'autoUpdate', 'Instala la versión nueva al volver a esta pantalla.'),
        el('button', { class: 'btn', onclick: () => checkForUpdate(true) }, 'Buscar actualizaciones'),
        ver)),
  });
}
