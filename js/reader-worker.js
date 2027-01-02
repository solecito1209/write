// Lee palabras en segundo plano para no frenar el lápiz.
import { ready, readBest } from './reader.js';
self.onmessage = async ({ data: { id, words } }) => {
  try {
    await ready();
    self.postMessage({ id, result: words.map(({ strokes, m }) => readBest(strokes, m)) });
  } catch (error) { self.postMessage({ id, error: String(error) }); }
};
