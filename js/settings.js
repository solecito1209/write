// Preferencias del usuario.
const defaults = {
  tool: 'pen',
  pen: { kind: 'fountain', color: '#1c1c1e', size: 3.5, press: 1, steady: 0 },
  highlighter: { color: '#ffd60a', size: 24, straight: false, alpha: 0.45, tip: 'round' },
  eraser: { size: 16, mode: 'stroke', onlyHighlighter: false, back: false },
  shape: { kind: 'rect', color: '#0a5bd3', size: 3.5, fill: false, dash: 'solid', regular: false },
  text: { color: '#1c1c1e', size: 28, font: 'plain', align: 'left', bold: false },
  sticky: { color: '#ffe58a', size: 26 },
  tape: { color: '#f4a259', size: 36, pattern: 'stripes' },
  laser: { color: '#ff2d55', mode: 'trail', fade: 700 },
  lasso: { mode: 'free', only: 'all' },
  pens: [],
  sheet: { template: 'lines', paperColor: 'white', spacing: null }, // papel de las hojas sueltas
  colors: ['#1c1c1e', '#0a5bd3', '#d12f2f', '#1f8a4c', '#7b3fb5', '#e8700a'],
  finger: true,
  penSeen: false,
  snap: true,
  handwriting: { smooth: true, align: true, wait: 1500, style: 'round', amount: 0.85, v: 2 },
  quick: { ink: ['#1c1c1e', '#0a5bd3', '#d12f2f'], highlighter: ['#ffd60a', '#5ee06b', '#5ac8fa'] },
  autoUpdate: true,
  sort: 'recent',
  view: 'grid',
  tabs: [],
};

let stored = {};
try { stored = JSON.parse(localStorage.getItem('apuntes-settings-v2')) || {}; } catch {}

// La intensidad cambió de significado: se parte del nuevo punto recomendado.
if (stored.handwriting && stored.handwriting.v !== 2) Object.assign(stored.handwriting, { amount: defaults.handwriting.amount, v: 2 });

export const settings = structuredClone(defaults);
for (const [k, v] of Object.entries(stored)) {
  if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(settings[k] ||= {}, v);
  else settings[k] = v;
}
export const saveSettings = () => localStorage.setItem('apuntes-settings-v2', JSON.stringify(settings));
