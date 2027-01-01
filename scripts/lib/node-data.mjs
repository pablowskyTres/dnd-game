// Carga los JSON del juego desde disco (solo Node). El motor no usa este módulo.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_FILES, buildData } from '../../src/engine/data.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Lee los JSON crudos. Si `overrideDir` existe, sus archivos (misma ruta relativa
 * bajo `data/`) sustituyen a los reales; se usa para probar datos rotos.
 * Los errores de lectura o de JSON se recogen en `errors`.
 */
export function loadRaw({ root = ROOT, overrideDir = null } = {}) {
  const raw = {};
  const errors = [];
  for (const [key, rel] of Object.entries(DATA_FILES)) {
    let file = join(root, rel);
    if (overrideDir) {
      const candidate = join(overrideDir, rel.replace(/^data\//, ''));
      if (existsSync(candidate)) file = candidate;
    }
    try {
      raw[key] = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      errors.push(`${rel}: no se pudo leer o no es JSON válido (${e.message})`);
    }
  }
  return { raw, errors };
}

export function loadDataFromDisk(options) {
  const { raw, errors } = loadRaw(options);
  if (errors.length) throw new Error(errors.join('\n'));
  return buildData(raw);
}
