#!/usr/bin/env node
// Comprueba la capa web sin navegador:
//  1. Importa cada módulo de src/portraits y src/ui con `document` y `window` bloqueados
//     (cualquier acceso al DOM al importar lanza un error).
//  2. Comprueba que todo lo que referencian index.html, manifest.webmanifest, styles.css y la lista
//     PRECACHE de sw.js existe, y que el precaché incluye todos los archivos de src/, data/ y assets/icons/.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative, dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, filter = () => true) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((name) => {
    const rel = join(dir, name);
    return statSync(join(ROOT, rel)).isDirectory() ? walk(rel, filter) : filter(rel) ? [rel] : [];
  });
}

const isExternal = (ref) => /^([a-z][a-z0-9+.-]*:|\/\/|#|data:)/i.test(ref);

function fileExists(ref, base = '') {
  const clean = ref.split(/[?#]/)[0];
  if (!clean || clean === './' || clean === '.') return existsSync(join(ROOT, 'index.html'));
  return existsSync(resolve(ROOT, base, clean));
}

/** Importa los módulos con un documento que falla al usarse. Devuelve la lista de errores. */
export async function checkUiImports() {
  const failures = [];
  const trap = (name) => new Proxy({}, { get(_, prop) { throw new Error(`acceso a ${name}.${String(prop)} al importar`); } });
  const saved = { document: globalThis.document, window: globalThis.window };
  globalThis.document = trap('document');
  globalThis.window = trap('window');
  try {
    for (const file of [...walk('src/portraits', (f) => f.endsWith('.js')), ...walk('src/ui', (f) => f.endsWith('.js'))]) {
      try {
        await import(pathToFileURL(join(ROOT, file)).href);
      } catch (e) {
        failures.push(`${file}: falla al importar sin DOM (${e.message})`);
      }
    }
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  }
  return failures;
}

/** Comprueba referencias de index.html, manifiesto, CSS y service worker. */
export function checkStaticRefs() {
  const failures = [];
  const need = (ref, from, base = '') => {
    if (!isExternal(ref) && !fileExists(ref, base)) failures.push(`${from}: no existe "${ref}"`);
  };

  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) need(m[1], 'index.html');
  if (!/<html[^>]*lang="es"/.test(html)) failures.push('index.html: falta lang="es"');

  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  for (const key of ['name', 'icons', 'start_url', 'display', 'lang']) if (!manifest[key]) failures.push(`manifest.webmanifest: falta "${key}"`);
  if (manifest.display !== 'standalone') failures.push('manifest.webmanifest: display debe ser standalone');
  if (manifest.lang !== 'es') failures.push('manifest.webmanifest: lang debe ser es');
  need(manifest.start_url ?? '', 'manifest.webmanifest start_url');
  for (const icon of manifest.icons ?? []) need(icon.src, 'manifest.webmanifest icons');

  const css = readFileSync(join(ROOT, 'styles.css'), 'utf8');
  for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    if (!isExternal(m[1])) need(m[1], 'styles.css');
    else if (!m[1].startsWith('data:')) failures.push(`styles.css: recurso externo ${m[1]}`);
  }
  if (/@import|fonts\.googleapis|cdn\./i.test(css + html)) failures.push('index.html/styles.css: no se permiten fuentes ni CDN externos');

  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const block = /const PRECACHE = \[([\s\S]*?)\];/.exec(sw);
  if (!block) failures.push('sw.js: no se encuentra PRECACHE');
  else {
    const listed = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const ref of listed) need(ref, 'sw.js PRECACHE');
    const set = new Set(listed);
    const required = [
      'index.html', 'styles.css', 'manifest.webmanifest', 'assets/portraits/index.json',
      ...walk('src', (f) => f.endsWith('.js')), ...walk('data', (f) => f.endsWith('.json')), ...walk('assets/icons'),
    ];
    for (const f of required) if (!set.has(f.replaceAll('\\', '/'))) failures.push(`sw.js: PRECACHE no incluye ${f.replaceAll('\\', '/')}`);
  }
  if (!/const VERSION = '[^']+'/.test(sw)) failures.push('sw.js: falta la constante VERSION');

  // Cada import relativo de src/ debe existir.
  for (const file of walk('src', (f) => f.endsWith('.js'))) {
    const code = readFileSync(join(ROOT, file), 'utf8');
    for (const m of code.matchAll(/from\s+'(\.[^']+)'/g)) {
      if (!existsSync(resolve(ROOT, dirname(file), m[1]))) failures.push(`${relative(ROOT, join(ROOT, file))}: import inexistente ${m[1]}`);
    }
  }
  return failures;
}

export async function checkWeb() {
  return [...checkStaticRefs(), ...(await checkUiImports())];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const failures = await checkWeb();
  if (failures.length) {
    console.error(`Comprobación web fallida (${failures.length}):`);
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
  console.log('Comprobación web correcta: módulos sin DOM al importar y referencias existentes.');
}
