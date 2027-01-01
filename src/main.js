// Arranque del navegador: carga los datos, crea la aplicación y registra el service worker.

import { loadData } from './engine/data.js';
import { loadI18n } from './ui/i18n.js';
import { createApp } from './ui/app.js';
import { createBrowserStorage } from './ui/storage.js';

async function fetchJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function boot() {
  const root = document.getElementById('app');
  try {
    await Promise.all([loadData(fetchJson), loadI18n(fetchJson)]);
    const manifest = await fetchJson('assets/portraits/index.json').catch(() => ({ images: [] }));
    const app = createApp({
      root, manifest, storage: createBrowserStorage(), now: () => Date.now(),
      seedFn: () => (Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0,
    });
    app.go('title');
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch (e) {
    root.textContent = `No se pudo cargar el juego: ${e.message}`;
  }
}

boot();
