// Proveedor de retratos: imágenes del usuario (assets/portraits) o SVG procedural.
//
// Contrato de `entity` (PNJ, enemigo, compañero o jugador):
//   {id, portrait?, appearance?, portraitSeed?, speciesId?, classId?, animal?, portraitKind?|kind?, name?}
// `manifest` es el contenido de assets/portraits/index.json: {images: ["archivo.png", ...]}.
//
// Contrato de un proveedor asíncrono (registerProvider):
//   async (entity, {manifest}) => {type:'image', src} | {type:'svg', markup} | null
// Devolver null (o lanzar) pasa al siguiente proveedor y, al final, al generador procedural.
// Los resultados se guardan en caché por `entity.id` (ver resolvePortraitAsync).

import { generatePortraitSvg, randomAppearance, ANIMAL_IDS } from './generator.js';

export const PORTRAIT_DIR = 'assets/portraits/';
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|svg)$/i;

const providers = new Map();
const cache = new Map();

/** Comprueba que `file` es un nombre relativo seguro y está listado en el manifiesto. */
export function isListedImage(file, manifest) {
  if (typeof file !== 'string' || !file || !IMAGE_EXT.test(file)) return false;
  if (file.startsWith('/') || file.includes('\\') || file.split('/').includes('..') || /^[a-z]+:/i.test(file)) return false;
  const name = file.startsWith(PORTRAIT_DIR) ? file.slice(PORTRAIT_DIR.length) : file;
  const list = Array.isArray(manifest?.images) ? manifest.images : [];
  return list.includes(name);
}

/** Opciones del generador para una entidad. */
export function portraitOptions(entity, extra = {}) {
  const isAnimal = entity?.portraitKind === 'animal' || entity?.kind === 'animal' || (!!entity?.animal && !entity?.appearance);
  return {
    kind: isAnimal ? 'animal' : 'humanoid',
    speciesId: entity?.speciesId,
    classId: entity?.classId,
    animal: entity?.animal,
    label: entity?.name,
    ...extra,
  };
}

/** Retrato generado (siempre funciona, incluso con datos incompletos). */
export function generatedPortrait(entity, extra = {}) {
  const opts = portraitOptions(entity, extra);
  const appearance = entity?.appearance ?? (opts.kind === 'animal' ? null : randomAppearance(entity?.portraitSeed ?? entity?.id ?? 'anonimo', entity?.speciesId));
  if (opts.kind === 'animal' && !ANIMAL_IDS.includes(opts.animal)) opts.animal = 'wolf';
  return { type: 'svg', markup: generatePortraitSvg(appearance, opts) };
}

/** Síncrono: {type:'image', src} si `entity.portrait` está en el manifiesto; si no, {type:'svg', markup}. */
export function resolvePortrait(entity, manifest, extra = {}) {
  const file = entity?.portrait;
  if (isListedImage(file, manifest)) {
    const name = file.startsWith(PORTRAIT_DIR) ? file.slice(PORTRAIT_DIR.length) : file;
    return { type: 'image', src: PORTRAIT_DIR + name };
  }
  return generatedPortrait(entity, extra);
}

/** Registra un proveedor asíncrono (p. ej. un generador con IA). Sustituye al del mismo nombre. */
export function registerProvider(name, asyncFn) {
  if (typeof name !== 'string' || !name) throw new Error('El proveedor necesita un nombre');
  if (typeof asyncFn !== 'function') throw new Error('El proveedor debe ser una función');
  providers.set(name, asyncFn);
}

export function unregisterProvider(name) {
  providers.delete(name);
}

export function listProviders() {
  return [...providers.keys()];
}

export function getCachedPortrait(id) {
  return cache.get(id) ?? null;
}

export function clearPortraitCache() {
  cache.clear();
}

/**
 * Asíncrono: imagen del usuario > proveedores registrados (en orden) > SVG generado.
 * Con `entity.id` el resultado queda en caché; los errores de un proveedor se ignoran.
 */
export async function resolvePortraitAsync(entity, manifest, extra = {}) {
  const id = entity?.id;
  if (id !== undefined && cache.has(id)) return cache.get(id);
  let result = null;
  if (isListedImage(entity?.portrait, manifest)) result = resolvePortrait(entity, manifest, extra);
  else {
    for (const fn of providers.values()) {
      try {
        const r = await fn(entity, { manifest });
        if (r && (r.type === 'image' || r.type === 'svg')) { result = r; break; }
      } catch {
        // Un proveedor roto no debe impedir mostrar el retrato generado.
      }
    }
  }
  result ??= generatedPortrait(entity, extra);
  if (id !== undefined) cache.set(id, result);
  return result;
}
