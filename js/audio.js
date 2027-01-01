// Grabación de audio sincronizada con la escritura.
import * as db from './db.js';
import { el, icon, iconButton, modal, confirmAction, toast } from './ui.js';

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createAudio(ed, app) {
  let recorder = null, stopped = null;
  let playing = null; // { rec, audio }
  const button = iconButton('mic', 'Grabar audio', () => (recorder ? stopRecording() : record()), 'record');
  const player = el('div', { class: 'player', hidden: true });

  async function record() {
    stopPlayback();
    const nb = ed.nb;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return toast('No hay acceso al micrófono. Requiere HTTPS y tu permiso.');
    }
    if (ed.nb !== nb) return stream.getTracks().forEach((t) => t.stop());
    const chunks = [];
    const start = Date.now();
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    stopped = new Promise((resolve) => {
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const asset = { id: db.uid(), blob: new Blob(chunks, { type: recorder.mimeType }) };
        await db.put('assets', asset);
        nb.recordings.push({ id: db.uid(), asset: asset.id, start, duration: (Date.now() - start) / 1000 });
        nb.updated = Date.now();
        await db.put('notebooks', nb);
        recorder = null;
        resolve();
      };
    });
    recorder.start(1000);
    button.innerHTML = icon('stop');
    button.classList.add('recording');
    toast('Grabando. Lo que escribas quedará sincronizado.');
  }

  async function stopRecording() {
    if (!recorder) return;
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    button.innerHTML = icon('mic');
    button.classList.remove('recording');
  }

  function stopPlayback() {
    if (!playing) return;
    playing.audio.pause();
    URL.revokeObjectURL(playing.audio.src);
    playing = null;
    player.hidden = true;
    app.schedule(true);
  }

  async function play(rec) {
    await stopRecording();
    stopPlayback();
    const asset = await db.get('assets', rec.asset);
    if (!asset) return toast('No se encontró la grabación.');
    const audio = new Audio(URL.createObjectURL(asset.blob));
    playing = { rec, audio };
    const toggle = iconButton('pause', 'Pausar', () => (audio.paused ? audio.play() : audio.pause()));
    const seek = el('input', { type: 'range', min: 0, max: rec.duration, step: 0.1, value: 0, 'aria-label': 'Posición' });
    const time = el('span', {}, '0:00');
    seek.oninput = () => { audio.currentTime = +seek.value; };
    audio.onplay = () => { toggle.innerHTML = icon('pause'); };
    audio.onpause = () => { toggle.innerHTML = icon('play'); };
    audio.ontimeupdate = () => { seek.value = audio.currentTime; time.textContent = clock(audio.currentTime); app.schedule(true); };
    player.replaceChildren(toggle, seek, time, iconButton('close', 'Cerrar', stopPlayback));
    player.hidden = false;
    audio.play().catch(() => { toggle.innerHTML = icon('play'); });
  }

  function list() {
    const rows = el('div', { class: 'stack' });
    const draw = () => rows.replaceChildren(...(ed.nb.recordings.length ? ed.nb.recordings.map((r, i) => el('div', { class: 'row' },
      el('button', { class: 'btn', onclick: () => { rows.closest('dialog').close_(null); play(r); } },
        el('span', { html: icon('play') }), `Grabación ${i + 1} · ${clock(r.duration)} · ${new Date(r.start).toLocaleDateString('es')}`),
      iconButton('trash', 'Eliminar grabación', async () => {
        if (!await confirmAction('Eliminar grabación', 'El audio no se podrá recuperar.')) return;
        stopPlayback();
        ed.nb.recordings = ed.nb.recordings.filter((x) => x !== r);
        await db.put('notebooks', ed.nb);
        draw();
      }))) : [el('p', {}, 'Aún no hay grabaciones. Toca el micrófono para empezar.')]));
    draw();
    modal({ title: 'Grabaciones', body: rows });
  }

  return {
    button, player, list,
    async stop() { await stopRecording(); stopPlayback(); },
    /** Durante la reproducción, atenúa lo que aún no se había escrito. */
    alphaOf() {
      if (!playing) return null;
      const { rec, audio } = playing;
      const now = rec.start + audio.currentTime * 1000;
      const end = rec.start + rec.duration * 1000;
      return (item) => (item.ts > now && item.ts <= end ? 0.15 : 1);
    },
  };
}
