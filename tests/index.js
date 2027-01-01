// Punto de entrada para `node --test tests/`: en Node 24 un directorio se ejecuta
// como módulo (tests/index.js), así que este archivo importa todos los *.test.js.
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
for (const file of readdirSync(dir).filter((f) => f.endsWith('.test.js')).sort()) {
  await import(pathToFileURL(join(dir, file)).href);
}
