import { registerData } from '../../src/engine/data.js';
import { loadDataFromDisk } from '../../scripts/lib/node-data.mjs';

let cached = null;

/** Registra los datos reales una sola vez por proceso de test. */
export function useData() {
  if (!cached) cached = loadDataFromDisk();
  registerData(cached);
  return cached;
}
