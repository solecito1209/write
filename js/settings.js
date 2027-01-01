// Preferencias del usuario.
const defaults = {
  tool: 'pen',
  pen: { kind: 'fountain', color: '#1c1c1e', size: 3.5 },
  highlighter: { color: '#ffd60a', size: 24, straight: false },
  eraser: { size: 16, mode: 'stroke', onlyHighlighter: false },
  shape: { kind: 'rect', color: '#0a5bd3', size: 3.5, fill: false },
  text: { color: '#1c1c1e', size: 28 },
  sticky: { color: '#ffe58a' },
  tape: { color: '#f4a259', size: 36 },
  laser: { color: '#ff2d55' },
  colors: ['#1c1c1e', '#0a5bd3', '#d12f2f', '#1f8a4c', '#7b3fb5', '#e8700a'],
  finger: true,
  penSeen: false,
  snap: true,
  handwriting: { smooth: true, align: true, wait: 1500 },
  quick: { ink: ['#1c1c1e', '#0a5bd3', '#d12f2f'], highlighter: ['#ffd60a', '#5ee06b', '#5ac8fa'] },
  autoUpdate: true,
  sort: 'recent',
  view: 'grid',
  tabs: [],
};

let stored = {};
try { stored = JSON.parse(localStorage.getItem('apuntes-settings-v2')) || {}; } catch {}

export const settings = structuredClone(defaults);
for (const [k, v] of Object.entries(stored)) {
  if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(settings[k] ||= {}, v);
  else settings[k] = v;
}
export const saveSettings = () => localStorage.setItem('apuntes-settings-v2', JSON.stringify(settings));
