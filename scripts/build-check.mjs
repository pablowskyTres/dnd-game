#!/usr/bin/env node
// Comprobación de "compilación": importa todos los módulos de src/ (motor, retratos, interfaz),
// verifica que el motor no usa el DOM y valida los datos.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadRaw } from './lib/node-data.mjs';
import { validateData } from './lib/validate.mjs';
import { checkWeb } from './check-ui-imports.mjs';

const failures = [];

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : [];
  });
}

const files = ['src/engine', 'src/portraits', 'src/ui'].flatMap((d) => walk(join(ROOT, d)));
for (const file of files) {
  try {
    await import(pathToFileURL(file).href);
  } catch (e) {
    failures.push(`${relative(ROOT, file)}: no se pudo importar (${e.message})`);
  }
}

// El motor no puede usar globales del navegador (se ignoran los comentarios).
const FORBIDDEN = /\b(document|window|localStorage|sessionStorage|navigator)\b/;
for (const file of walk(join(ROOT, 'src/engine'))) {
  const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\/\/ .*$/gm, '');
  const m = FORBIDDEN.exec(code);
  if (m) failures.push(`${relative(ROOT, file)}: usa "${m[1]}" (el motor no puede tocar el DOM)`);
}

failures.push(...await checkWeb());

const { raw, errors } = loadRaw();
failures.push(...errors);
if (!errors.length) failures.push(...validateData(raw));

if (failures.length) {
  console.error(`Comprobación fallida (${failures.length}):`);
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log(`Comprobación correcta: ${files.length} módulos importados, datos válidos.`);
