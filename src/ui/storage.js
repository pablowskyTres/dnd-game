// Adaptador de almacenamiento para src/engine/save.js. Usa localStorage si existe y funciona;
// si no (modo privado, cuota), recurre a memoria para que el juego siga funcionando.

import { MemoryStorage } from '../engine/save.js';

export function createBrowserStorage(scope = globalThis) {
  try {
    const ls = scope.localStorage;
    if (!ls) return new MemoryStorage();
    const probe = '__brumaceda_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return {
      getItem: (k) => ls.getItem(k),
      setItem: (k, v) => ls.setItem(k, v),
      removeItem: (k) => ls.removeItem(k),
    };
  } catch {
    return new MemoryStorage();
  }
}
