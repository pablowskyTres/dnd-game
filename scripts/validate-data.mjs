#!/usr/bin/env node
// Uso: node scripts/validate-data.mjs [--override <dir>]
// --override: directorio cuyos archivos (ruta relativa bajo data/) sustituyen a los reales.
import { resolve } from 'node:path';
import { loadRaw } from './lib/node-data.mjs';
import { validateData } from './lib/validate.mjs';

const args = process.argv.slice(2);
const i = args.indexOf('--override');
const overrideDir = i >= 0 ? resolve(args[i + 1] ?? '') : null;

const { raw, errors } = loadRaw({ overrideDir });
const all = [...errors];
if (errors.length === 0) all.push(...validateData(raw));
if (all.length) {
  console.error(`Validación fallida: ${all.length} error(es)`);
  for (const e of all) console.error(` - ${e}`);
  process.exit(1);
}
console.log('Datos válidos: todas las referencias se resuelven.');
